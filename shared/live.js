// 라이브 모드 데이터 (웹·앱 공용): 엣지 서버 응답 형태(약속) + 주기적으로 받아 오는 저장소
//
// 엣지 서버(라즈베리파이)의 GET /api/live 응답 형태. 필드 이름·구조는 dummyData.js의 같은 항목과 맞춘다.
// 형태를 바꾸면 dummyData.js와 아래 sampleLive()도 함께 고친다 (CLAUDE.md "데이터 모드").
// {
//   room:     { id, name, floor, teacher, sensor: { pm25, co2, temperature, humidity, measuredAt } },  // dummyData.rooms[n]
//   outdoor:  { sensor: { pm25, humidity, online, measuredAt } | null,                                // dummyData.outdoor.sensor
//               api: { pm25, station, ageMinutes } | null },                                        // dummyData.outdoor.api
//   purifier: { id, roomId, online, power, mode, speed, filterLife, lastAction },                   // dummyData.purifiers[n]
//   window:   { id, roomId, online, open, lastAction },                                             // dummyData.windows[n]
// }
//
// React를 쓰지 않는 순수 JS라 웹·앱·Node 테스트 어디서나 import 할 수 있다.
// 화면 쪽 hook(useSyncExternalStore)은 각자의 api.js에 둔다.

import * as d from './dummyData.js';
import { judgeRoom, decide, pickOutdoorPm, outdoorStatus, recommendWindow } from './rules.js';

export const LIVE_URL = '/api/live';
export const LIVE_POLL_MS = 5000; // 5초마다 받아 온다
export const LIVE_STALE_MS = 60000; // 1분 넘게 못 받으면 '끊김'으로 본다

// 응답이 약속한 형태인지 확인. 하나라도 빠지면 화면에 쓰지 않는다 (더미로 채우지 않음).
export function isLivePayload(x) {
  const s = x?.room?.sensor;
  return Boolean(
    x && x.room && typeof x.room.id === 'string' && typeof x.room.name === 'string' &&
    s && ['pm25', 'co2', 'temperature', 'humidity'].every((k) => typeof s[k] === 'number') &&
    x.outdoor && 'sensor' in x.outdoor && 'api' in x.outdoor &&
    x.purifier && typeof x.purifier.power === 'boolean' &&
    x.window && typeof x.window.open === 'boolean',
  );
}

// 더미 데이터로 만든 라이브 응답 견본. 테스트에서 "더미와 라이브의 형태가 같은지" 확인하는 기준이다.
export function sampleLive(roomId = '2-2') {
  const room = d.rooms.find((r) => r.id === roomId);
  return {
    room,
    outdoor: { sensor: d.outdoor.sensor, api: d.outdoor.api },
    purifier: d.purifiers.find((p) => p.roomId === roomId),
    window: d.windows.find((w) => w.roomId === roomId),
  };
}

// 라이브 응답 → 화면용 값. 앱 getRoomView()와 같은 이름을 써서 홈 화면을 그대로 쓸 수 있게 한다.
// 판정은 더미 모드와 같은 rules.js를 거친다 (실외값은 실외 센서 우선, 이상하면 공공 API).
export function liveView(data) {
  const { room, outdoor, purifier, window } = data;
  const sensor = room.sensor;
  const pm = pickOutdoorPm(outdoor);
  const outState = outdoorStatus(pm.pm25);
  return {
    room, sensor, outdoor, purifier, window,
    outPm: pm.pm25, // 판정에 쓴 실외 PM2.5 (없으면 null)
    outSource: pm.source, // 'sensor' | 'api' | 'unknown'
    outState,
    judge: judgeRoom(sensor),
    decision: decide({ sensor, outdoor: outState, purifierMode: purifier.mode }),
    windowRec: window.online ? recommendWindow({ sensor, outdoor: outState, windowOpen: window.open }) : null,
    isDemo: false,
  };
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
  const at = Date.parse(state.data.room.sensor.measuredAt) || state.lastReceivedAt;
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

  async function poll() {
    try {
      const res = await (fetchFn ?? globalThis.fetch)(url, { headers: { accept: 'application/json' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = await res.json();
      if (!isLivePayload(body)) throw new Error('응답 형태가 약속과 달라요');
      set({ data: body, lastReceivedAt: Date.now(), error: null });
    } catch (e) {
      set({ error: e.message }); // 이전 data는 그대로 두고, 화면에서 끊김으로 표시
    }
  }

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
    poll, // 테스트용
  };
}

// ─────────────────────────────────────────────
// 데이터 모드 저장소: 'dummy' | 'live'
// 처음 값은 빌드 환경변수(라즈베리파이 배포는 live), 화면의 전환 버튼으로 바꿀 수 있다.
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
