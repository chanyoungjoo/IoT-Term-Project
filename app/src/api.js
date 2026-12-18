// 데이터 접근은 이 파일만 거친다. 더미/라이브 모드 전환도 여기서만 한다 (CLAUDE.md "데이터 모드").
import { useEffect, useState, useSyncExternalStore } from 'react';
import * as d from '../../shared/dummyData';
import { createControlStore } from '../../shared/control';
import { createLiveStore, createModeStore, HISTORY_POLL_MS, HISTORY_URL, liveFreshness, liveView, TREND_URL } from '../../shared/live';
import { judgeRoom, decide, pickOutdoorPm, outdoorStatus, recommendWindow } from '../../shared/rules';

export const { school, currentTeacher, outdoor, SPEEDS, appHomeStates, controlLog } = d;

export const getRoom = (id) => d.rooms.find((r) => r.id === id);
export const listRooms = () => d.rooms; // 회원가입에서 담당 교실 고르기
export const getPurifier = (roomId) => d.purifiers.find((p) => p.roomId === roomId);
export const getWindow = (roomId) => d.windows.find((w) => w.roomId === roomId);

// 홈·제어 화면 값. demo(normal|co2|outdoorBad)가 있고 그 교실이 시연 대상이면 시연값을 쓴다.
// windowOpen: 앱에서 직접 여닫은 상태 (없으면 장치가 보고한 값 또는 시연값)
export function getRoomView(roomId, demo, windowOpen) {
  const room = getRoom(roomId);
  const preset = demo && d.appHomeStates[demo];
  const usePreset = preset && preset.roomId === roomId;
  const sensor = usePreset ? preset.sensor : room.sensor;
  const outPm = usePreset ? preset.outdoorPm25 : pickOutdoorPm(d.outdoor).pm25;
  const outState = outdoorStatus(outPm);
  const win = getWindow(roomId);
  const open = windowOpen ?? (usePreset ? preset.windowOpen : win.open);
  const window = { ...win, open };
  return {
    room,
    sensor,
    outPm,
    outState,
    judge: judgeRoom(sensor),
    decision: decide({ sensor, outdoor: outState, purifierMode: getPurifier(roomId).mode }),
    window,
    // 반자동: 추천만 하고 실행은 사람이 버튼으로
    windowRec: window.online ? recommendWindow({ sensor, outdoor: outState, windowOpen: open }) : null,
    outdoor: { weather: d.outdoor.weather }, // 라이브 view와 같은 자리 (홈 히어로 날씨 한 줄)
    isDemo: usePreset,
  };
}

// ─────────────────────────────────────────────
// 데이터 모드: 'dummy'(시연 데이터) | 'live'(실제 센서)
// 처음 값은 환경변수(EXPO_PUBLIC_DATA_MODE=live면 라이브), 화면의 전환 버튼(setDataMode)으로 바꾼다.
// 화면은 환경변수를 직접 읽지 않고 useDataMode() / useLive()로만 분기한다.
// ─────────────────────────────────────────────
const modeStore = createModeStore(process.env.EXPO_PUBLIC_DATA_MODE === 'live' ? 'live' : 'dummy');
export const setDataMode = modeStore.set;
export const useDataMode = () => useSyncExternalStore(modeStore.subscribe, modeStore.get);

// 웹 빌드는 같은 주소의 /api/live, expo start(휴대폰)는 AirChat과 같은 EXPO_PUBLIC_API_URL을 앞에 붙인다
const API_BASE = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/$/, '');
// 라이브 값은 라이브 모드일 때만 받아 온다 (구독이 없으면 요청도 멈춤)
const liveStore = createLiveStore({ url: `${API_BASE}/api/live` });
// 실제 장치 조작 (라이브 모드 전용). control.send('purifier', 'on') / control.reset()은 로그아웃 때
export const control = createControlStore({ url: `${API_BASE}/api/control`, liveStore });
export const useControl = () => useSyncExternalStore(control.subscribe, control.getState);
// 실제 예약 (server/src/automation.js). payload: { op: 'list'|'add'|'cancel', ... }
export const automation = (payload) => control.call(`${API_BASE}/api/automation`, payload);
const NO_LIVE = { data: null };
const noSubscribe = () => () => {};
const noLive = () => NO_LIVE;

// 라이브 모드의 현재 값. 더미 모드에서는 null.
// { status: 'connecting'|'ok'|'stale', ageText, error, view } — view는 데이터가 없으면 null (더미로 채우지 않음)
export function useLive() {
  const live = useDataMode() === 'live';
  const state = useSyncExternalStore(live ? liveStore.subscribe : noSubscribe, live ? liveStore.getState : noLive);
  if (!live) return null;
  return { ...liveFreshness(state), error: state.error, view: state.data ? liveView(state.data) : null };
}

// 라이브 모드의 기록 (서버 SQLite의 제어 이력·알림, io7 InfluxDB의 센서 추이). 화면에 있는 동안만 15초마다 받는다.
// { data, error } — data는 아직 못 받았으면 null. 실패해도 마지막 값은 유지한다 (더미로 채우지 않음)
function usePoll(url) {
  const [state, setState] = useState({ data: null, error: null });
  useEffect(() => {
    let stop = false;
    const tick = async () => {
      try {
        const res = await fetch(url, { headers: { accept: 'application/json' } });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (!stop) setState({ data, error: null });
      } catch (err) {
        if (!stop) setState((s) => ({ ...s, error: err.message }));
      }
    };
    tick();
    const id = setInterval(tick, HISTORY_POLL_MS);
    return () => { stop = true; clearInterval(id); };
  }, [url]);
  return state;
}
export const useHistory = () => usePoll(`${API_BASE}${HISTORY_URL}?days=1`);
export const useTrend = () => usePoll(`${API_BASE}${TREND_URL}`);
