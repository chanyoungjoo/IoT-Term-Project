// 라이브 모드 데이터 (웹·앱 공용): API 서버 응답 형태(약속) + 주기적으로 받아 오는 저장소
//
// API 서버(EC2)의 GET /api/live 응답 형태. 장치 값이 어느 필드로 오는지는 MQTT.md 7번 매핑. 필드 이름·구조는 dummyData.js의 같은 항목과 맞춘다.
// 형태를 바꾸면 dummyData.js와 아래 sampleLive()도 함께 고친다 (CLAUDE.md "데이터 모드").
// {
//   room:     { id, name, floor, teacher,
//               sensor: { pm25, co2, temperature, humidity, measuredAt } | null },                 // dummyData.rooms[n]
//               (센서 하나만 고장이면 그 값만 null — 예: PMS7003만 있으면 co2·temperature·humidity가 null)
//   outdoor:  { sensor: { pm25, humidity, online, measuredAt } | null,                            // dummyData.outdoor.sensor
//               api: { pm25, pm10, pm25Flag, pm10Flag, station, measuredAt, ageMinutes } | null, // dummyData.outdoor.api
//               weather: { temperature, humidity, windSpeed, windDir, rain1h, rainType, observedAt } | null }, // dummyData.outdoor.weather
//   purifier: { id, roomId, online, power, mode, speed, filterLife, lastAction } | null,         // dummyData.purifiers[n]
//   window:   { id, roomId, online, open, lastAction } | null,                                   // dummyData.windows[n]
//   virtual:  true | false,   // 시연용 가상 센서 값인지 (MQTT.md 8-1번). 화면은 LIVE 대신 '가상 센서'로 표시한다
// }
// null = 그 장치가 아직 연결되지 않음(MQTT 연결 전). 화면은 "센서 미연결"로 표시하고 더미로 채우지 않는다.
// 시각(measuredAt, observedAt)은 UTC ISO 문자열. 화면에는 kstTime()으로 한국 시간을 보여 준다.
//
// React를 쓰지 않는 순수 JS라 웹·앱·Node 테스트 어디서나 import 할 수 있다.
// 화면 쪽 hook(useSyncExternalStore)은 각자의 api.js에 둔다.

import * as d from './dummyData.js';
import { judgeRoom, decide, pickOutdoorPm, outdoorStatus, recommendWindow, THRESHOLDS } from './rules.js';

export const LIVE_URL = '/api/live';
export const LIVE_POLL_MS = 1000; // 1초마다 받아 온다 (장치는 5초마다 + 움직인 직후에 보고)
const LIVE_TIMEOUT_MS = 15000; // 서버가 공공 API를 기다리는 시간(10초)보다 조금 길게
export const LIVE_STALE_MS = 60000; // 1분 넘게 못 받으면 '끊김'으로 본다

// 응답이 약속한 형태인지 확인. 하나라도 빠지면 화면에 쓰지 않는다 (더미로 채우지 않음).
export function isLivePayload(x) {
  const s = x?.room?.sensor;
  const nullOr = (v, check) => v === null || (v != null && check(v)); // null(미연결)은 통과, 값이 있으면 타입 검사
  return Boolean(
    x && x.room && typeof x.room.id === 'string' && typeof x.room.name === 'string' &&
    nullOr(s, () => ['pm25', 'co2', 'temperature', 'humidity'].every((k) => s[k] === null || typeof s[k] === 'number')) && // 값 하나만 null(그 센서 고장)도 받는다. 빠진 것(undefined)은 거부
    x.outdoor && 'sensor' in x.outdoor && 'api' in x.outdoor &&
    nullOr(x.purifier, (p) => typeof p.power === 'boolean') &&
    nullOr(x.window, (w) => typeof w.open === 'boolean'),
  );
}

// 더미 데이터로 만든 라이브 응답 견본. 테스트에서 "더미와 라이브의 형태가 같은지" 확인하는 기준이다.
export function sampleLive(roomId = '2-2') {
  const room = d.rooms.find((r) => r.id === roomId);
  return {
    room,
    outdoor: { sensor: d.outdoor.sensor, api: d.outdoor.api, weather: d.outdoor.weather },
    purifier: d.purifiers.find((p) => p.roomId === roomId),
    window: d.windows.find((w) => w.roomId === roomId),
    virtual: false,
  };
}

// 라이브 응답 → 화면용 값. 앱 getRoomView()와 같은 이름을 써서 홈 화면을 그대로 쓸 수 있게 한다.
// 판정은 더미 모드와 같은 rules.js를 거친다 (실외값은 실외 센서 우선, 이상하면 공공 API).
// 실내 센서가 없으면(null) 판정(judge, decision, windowRec)도 null — 추측해서 판단하지 않는다.
export function liveView(data) {
  const { room, outdoor, purifier, window } = data;
  const sensor = room.sensor ?? null;
  const pm = pickOutdoorPm(outdoor);
  const outState = outdoorStatus(pm.pm25);
  return {
    room, sensor, outdoor, purifier: purifier ?? null, window: window ?? null,
    outPm: pm.pm25, // 판정에 쓴 실외 PM2.5 (없으면 null)
    outSource: pm.source, // 'sensor' | 'api' | 'unknown'
    outState,
    judge: sensor ? judgeRoom(sensor) : null,
    decision: sensor ? withPurifier(decide({ sensor, outdoor: outState, purifierMode: purifier?.mode }), purifier) : null,
    windowRec: sensor && window?.online ? recommendWindow({ sensor, outdoor: outState, windowOpen: window.open }) : null,
    isDemo: false,
    virtual: data.virtual === true,
  };
}

// 규칙 1(PM2.5 높음)인데 공기청정기가 실제로 켜져 있지 않으면 "정화하고 있어요" 대신 사실대로 말한다
function withPurifier(decision, purifier) {
  if (decision.rule !== 1 || (purifier?.online && purifier.power)) return decision;
  return {
    ...decision,
    title: '실내 미세먼지가 높아요',
    message: purifier?.online ? '공기청정기가 꺼져 있어요.' : '공기청정기가 연결되지 않아 켤 수 없어요.',
  };
}

// 장치 상태 한 줄 (웹·앱 공용). 모드를 아직 모르면(null) 지어내지 않고 뺀다
export function purifierText(p) {
  if (!p) return '센서 미연결';
  if (!p.online) return '연결 끊김';
  const mode = { auto: ' · 자동', manual: ' · 수동' }[p.mode] ?? '';
  return `${p.power ? '켜짐' : '꺼짐'}${mode}`;
}
export function windowText(w) {
  if (!w) return '센서 미연결';
  return !w.online ? '연결 끊김' : w.open ? '열림' : '닫힘';
}

// 기상청 강수형태(PTY) 코드 → 글자
const RAIN_TYPES = { 0: '강수 없음', 1: '비', 2: '비/눈', 3: '눈', 5: '빗방울', 6: '빗방울눈날림', 7: '눈날림' };
export const rainText = (code) => RAIN_TYPES[code] ?? '강수 정보 없음';

// UTC ISO 문자열 → 한국 시간 "오후 3:00". 값이 없거나 이상하면 null
export function kstTime(iso) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  return new Date(t).toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour: 'numeric', minute: '2-digit' });
}

// 마지막 수신 시각 → "방금 받았어요" / "마지막 수신 3분 전"
export function liveAgeText(lastReceivedAt, now = Date.now()) {
  if (!lastReceivedAt) return '아직 받은 데이터가 없어요';
  const sec = Math.max(0, Math.round((now - lastReceivedAt) / 1000));
  if (sec < 10) return '방금 받았어요';
  if (sec < 60) return `마지막 수신 ${sec}초 전`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `마지막 수신 ${min}분 전`;
  return `마지막 수신 ${Math.floor(min / 60)}시간 전`;
}

// 지금 화면에 보여 줄 상태. 기준 시각은 센서 측정 시각(measuredAt), 없으면 마지막 수신 시각이다.
// 서버가 응답은 하는데 센서가 멈춘 경우도 '끊김'으로 잡기 위해서다.
// status: 'connecting'(아직 한 번도 못 받음) | 'ok' | 'stale'(1분 넘게 새 값 없음)
export function liveFreshness(state, now = Date.now(), staleMs = LIVE_STALE_MS) {
  if (!state.data) return { status: 'connecting', ageText: liveAgeText(null, now) };
  const at = Date.parse(state.data.room.sensor?.measuredAt) || state.lastReceivedAt; // 실내 센서 미연결이면 수신 시각
  return { status: now - at > staleMs ? 'stale' : 'ok', ageText: liveAgeText(at, now) };
}

// data는 마지막으로 받은 정상 응답이다. 끊겨도 지우지 않고, 화면이 liveFreshness로 "끊김"을 함께 표시한다.
export function createLiveStore({ url = LIVE_URL, intervalMs = LIVE_POLL_MS, fetchFn } = {}) {
  let state = { data: null, lastReceivedAt: null, error: null, tick: 0 };
  const listeners = new Set();
  let timer = null;

  const set = (patch) => {
    state = { ...state, ...patch, tick: state.tick + 1 }; // tick: 값이 같아도 "몇 초 전" 문구는 다시 그리기 위해
    listeners.forEach((l) => l());
  };

  async function request() {
    const ctrl = new AbortController();
    const limit = setTimeout(() => ctrl.abort(), LIVE_TIMEOUT_MS); // 응답이 영영 안 와도 다음 요청이 막히지 않게
    try {
      const res = await (fetchFn ?? globalThis.fetch)(url, { headers: { accept: 'application/json' }, signal: ctrl.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = await res.json();
      if (!isLivePayload(body)) throw new Error('응답 형태가 약속과 달라요');
      set({ data: body, lastReceivedAt: Date.now(), error: null });
    } catch (e) {
      set({ error: e.message }); // 이전 data는 그대로 두고, 화면에서 끊김으로 표시
    } finally {
      clearTimeout(limit);
    }
  }

  // 앞 요청이 끝나기 전에는 새로 보내지 않는다: 느린 망에서 요청이 쌓이거나, 늦게 온 옛 값이 새 값을 덮지 않게
  let running = null;
  const poll = () => (running ??= request().finally(() => { running = null; }));

  return {
    getState: () => state,
    // 첫 구독 때 받아 오기 시작하고, 구독이 모두 끝나면 멈춘다
    subscribe(listener) {
      listeners.add(listener);
      if (!timer) { poll(); timer = setInterval(poll, intervalMs); }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) { clearInterval(timer); timer = null; }
      };
    },
    poll, // 장치 조작 확인(control.js)과 테스트용
  };
}

// ─────────────────────────────────────────────
// 데이터 모드 저장소: 'dummy' | 'live'
// 처음 값은 빌드 환경변수(EC2 배포처럼 실제 센서가 기본이면 live), 화면의 전환 버튼으로 바꿀 수 있다.
// 브라우저(웹, 앱 웹 빌드)에서는 마지막 선택을 기억하고, 휴대폰 앱은 앱을 다시 켜면 처음 값으로 돌아간다.
// ─────────────────────────────────────────────
export const DATA_MODES = ['dummy', 'live'];
const MODE_KEY = 'airclass.dataMode';

function storage() {
  try { return globalThis.localStorage ?? null; } catch { return null; } // 일부 환경은 접근만 해도 오류
}

export function createModeStore(initial = 'dummy') {
  let saved = null;
  try { saved = storage()?.getItem(MODE_KEY); } catch { /* 저장소를 못 쓰면 처음 값 */ }
  let mode = DATA_MODES.includes(saved) ? saved : DATA_MODES.includes(initial) ? initial : 'dummy';
  const listeners = new Set();
  return {
    get: () => mode,
    set(next) {
      if (!DATA_MODES.includes(next) || next === mode) return;
      mode = next;
      try { storage()?.setItem(MODE_KEY, next); } catch { /* 기억 못 해도 전환은 된다 */ }
      listeners.forEach((l) => l());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

// ─── 기록 (서버 SQLite: /api/history 제어 이력·알림, /api/trend 센서 추이) ───
// /api/history → { events: [{ id, at(ms), kind:'control'|'alert', device, action, by, metric, value, level, sim(0|1) }] } (새것부터)
// /api/trend   → { stepMinutes, points: [{ t(ms), pm25, co2, outPm25, sim }] } (10분 평균, 오래된 것부터)
export const HISTORY_URL = '/api/history';
export const TREND_URL = '/api/trend';
export const HISTORY_POLL_MS = 15000; // 기록은 자주 바뀌지 않아서 15초마다

const DEVICE_NAMES = { purifier: '공기청정기', window: '창문', sim: '가상 센서' };
const ACTION_NAMES = { on: '켜짐', off: '꺼짐', open: '열림', close: '닫힘', start: '시작', stop: '정지' };
// user: 웹·앱 버튼, schedule: AirChat 예약, rule: AirChat 반복 규칙, auto: 라파 Rule 엔진, device: 서버 명령 없이 창문이 움직임
const BY_NAMES = { user: '버튼', schedule: '예약', rule: '규칙', auto: '자동', device: '현장' };

// ms → 한국 시간 "오후 3:05"
export const kstAt = (ms) => kstTime(new Date(ms).toISOString());

// 제어 이력 한 줄: { device: '공기청정기', action: '켜짐', by: '자동' }
export function controlText(e) {
  return { device: DEVICE_NAMES[e.device] ?? e.device, action: ACTION_NAMES[e.action] ?? e.action, by: BY_NAMES[e.by] ?? e.by };
}

// 알림 한 줄: "PM2.5 38㎍/㎥ (기준 35)" / "CO₂ 1,012ppm (기준 1,000)"
export function alertText(e) {
  return e.metric === 'pm25'
    ? `PM2.5 ${e.value}㎍/㎥ (기준 ${THRESHOLDS.indoorPm25Bad})`
    : `CO₂ ${Math.round(e.value).toLocaleString('ko-KR')}ppm (기준 ${THRESHOLDS.co2High.toLocaleString('ko-KR')})`;
}

// 실외 값 출처 한 줄 (웹·앱 공용): 센서를 쓰면 "실외 센서", 공공 API로 바꿨으면 왜 바꿨는지까지
// pickOutdoorPm(rules.js)과 같은 순서로 판단한다
export function outdoorSourceText(outdoor) {
  const { pm25, source } = pickOutdoorPm(outdoor);
  if (source === 'sensor') return '실외 센서';
  const s = outdoor?.sensor;
  const why = !s ? '실외 센서 미연결'
    : !s.online ? '실외 센서 연결 끊김'
    : s.pm25 == null ? '실외 센서 값 없음'
    : s.humidity != null ? `실외 습도 ${s.humidity}%라 센서 대신` // 고습이면 미세먼지 센서가 높게 읽는다
    : `기상청 습도 ${outdoor.weather?.humidity}%라 센서 대신`;
  return pm25 == null ? `받은 값 없음 (${why})` : `공공 API (${why})`;
}
