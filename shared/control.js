// 실제 장치 조작 (웹·앱 공용, 라이브 모드): POST /api/control 로 명령을 보내고,
// 장치가 보고한 상태(/api/live)가 바뀐 걸 확인해야 "성공"으로 본다. 화면만 먼저 바꾸지 않는다.
// 비밀번호는 메모리에만 둔다 (새로고침·로그아웃하면 다시 입력).

export const CONTROL_URL = '/api/control';
export const CONFIRM_MS = 12000; // 이 시간 안에 장치 상태가 안 바뀌면 실패로 알린다
const CHECK_MS = 1000;
const REQUEST_MS = 10000;

// 동작마다: 성공 문구, 장치가 그 상태가 됐는지 (data = /api/live 응답)
const ACTIONS = {
  'purifier:on': { done: '공기청정기를 켰어요', reached: (d) => d?.purifier?.online && d.purifier.power },
  'purifier:off': { done: '공기청정기를 껐어요', reached: (d) => d?.purifier?.online && !d.purifier.power },
  'window:open': { done: '창문을 열었어요', reached: (d) => d?.window?.online && d.window.open },
  'window:close': { done: '창문을 닫았어요', reached: (d) => d?.window?.online && !d.window.open },
  'sim:start': { done: '가상 센서를 켰어요. 10분 뒤 저절로 꺼져요', reached: (d) => d?.virtual },
  'sim:stop': { done: '가상 센서를 껐어요', reached: (d) => d && !d.virtual },
};

// liveStore: createLiveStore()가 만든 저장소
export function createControlStore({ url = CONTROL_URL, liveStore, fetchFn, confirmMs = CONFIRM_MS, checkMs = CHECK_MS }) {
  // pending: 확인 중인 장치('purifier' | 'window' | 'sim') | null, message: { ok, text } | null
  const initial = { unlocked: false, pending: null, message: null };
  let state = initial;
  let password = null;
  let session = 0; // 로그아웃하면 바뀐다. 그 전에 보낸 요청의 결과는 버린다
  const listeners = new Set();
  const set = (patch) => { state = { ...state, ...patch }; listeners.forEach((l) => l()); };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function post(to, payload) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), REQUEST_MS);
    try {
      const res = await (fetchFn ?? globalThis.fetch)(to, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctrl.signal,
        body: JSON.stringify({ ...payload, password }),
      });
      const body = await res.json().catch(() => ({}));
      return { status: res.status, error: body.error, body };
    } catch {
      return { status: 0 };
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    getState: () => state,
    subscribe(l) { listeners.add(l); return () => listeners.delete(l); },
    unlock(pw) { password = pw; set({ unlocked: true, message: null }); }, // 맞는지는 첫 명령 때 서버가 확인한다
    lock() { password = null; session += 1; state = initial; listeners.forEach((l) => l()); },
    // 같은 비밀번호가 필요한 다른 요청 (예약). return { status, error, body }. 비밀번호가 틀리면 다시 잠근다
    async call(to, payload) {
      if (!state.unlocked) return { status: 401, error: '조작 비밀번호를 입력해 주세요' };
      const mine = session;
      const r = await post(to, payload);
      if (mine !== session) return { status: 0 }; // 그 사이 로그아웃함
      if (r.status === 401) { password = null; set({ unlocked: false, message: { ok: false, text: r.error ?? '조작 비밀번호가 맞지 않아요' } }); }
      return r;
    },
    async send(device, action) {
      if (!state.unlocked || state.pending) return;
      const mine = session;
      const act = ACTIONS[`${device}:${action}`];
      const finish = (ok, text, more) => { if (mine === session) set({ pending: null, message: { ok, text }, ...more }); };
      set({ pending: device, message: null });

      const { status, error } = await post(url, { device, action });
      if (status === 401) {
        if (mine === session) password = null;
        return finish(false, error ?? '조작 비밀번호가 맞지 않아요', { unlocked: false });
      }
      if (status === 429) return finish(false, '너무 자주 눌렀어요. 잠시 뒤 다시 눌러 주세요');
      if (status !== 200) return finish(false, error ?? '서버에 연결하지 못했어요');

      for (let waited = 0; waited < confirmMs; waited += checkMs) {
        await sleep(checkMs);
        if (mine !== session) return;
        await liveStore.poll();
        if (act.reached(liveStore.getState().data)) return finish(true, act.done);
      }
      finish(false, '명령은 보냈지만 장치 상태가 바뀌지 않았어요. 장치를 확인해 주세요');
    },
  };
}
