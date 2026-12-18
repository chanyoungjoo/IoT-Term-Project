// AirChat 상태: 대화 · 예약 · 규칙 + 예약 실행기
// 탭을 옮겨도 대화와 예약이 유지되도록 _layout(AppState)에서 한 번만 만든다.
// - useAirChatStore: 시연 모드. 앱 안에서 1초마다 예약을 확인해 실행한다
// - useLiveAirChatStore: 실제 센서 모드. 저장·실행은 서버가 하고, 앱은 결과만 받아 보여 준다
import { useEffect, useRef, useState } from 'react';
import { automation, getPurifier, getRoomView, useDataMode } from './api';
import { DEVICE_OBJ, GREETING, PAST, RESULT_NAME, hhmm, ruleSummary } from './airchat';

const PM_BAD = 35;
let seq = 0;
const uid = (p) => `${p}${Date.now().toString(36)}${(seq++).toString(36)}`;

function useMessages() {
  const [messages, setMessages] = useState(() => [{ ...GREETING, at: Date.now() }]);
  const addMessages = (...items) =>
    setMessages((list) => [...list, ...items.map((m) => ({ id: uid('m'), at: Date.now(), ...m }))]);
  const updateMessage = (id, patch) =>
    setMessages((list) => list.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  const reset = () => setMessages([{ ...GREETING, at: Date.now() }]);
  return { messages, addMessages, updateMessage, reset };
}

// 서버가 알려 준 예약 상태 변화 → 대화에 남길 기록
function eventFor(s) {
  if (s.status === 'done') return { ok: true, text: `예약대로 ${DEVICE_OBJ[s.device]} ${PAST[s.action]}`, sub: `${hhmm(s.ranAt)} · 장치가 ‘${RESULT_NAME[s.action]}’을 보고했어요` };
  if (s.status === 'skipped') return { ok: false, text: '예약을 실행하지 않았어요', sub: s.reason };
  if (s.status === 'failed') return { ok: false, text: '예약 결과를 확인하지 못했어요', sub: s.reason };
  return null;
}

// 서버 규칙 → 화면 모양 { id, name, summary, quote, on } + 오늘 결과 한 줄
const LAST_TEXT = { done: '실행했어요', skipped: '실행 안 함', failed: '응답 없음', sent: '실행 중' };
function ruleView(r) {
  const last = r.lastStatus && r.lastAt ? ` · ${hhmm(r.lastAt)} ${LAST_TEXT[r.lastStatus]}${r.lastReason ? `: ${r.lastReason}` : ''}` : '';
  return { id: r.id, name: r.name, quote: r.quote, on: r.enabled, summary: ruleSummary(r) + last };
}
// 규칙이 한 번 돌고 결과가 정해졌을 때 대화에 남길 기록
function ruleEventFor(r) {
  if (r.lastStatus === 'done') return { ok: true, text: `‘${r.name}’ 규칙대로 ${DEVICE_OBJ[r.device]} ${PAST[r.action]}`, sub: `${hhmm(r.lastAt)}${r.lastReason ? ` · ${r.lastReason}` : ' · 장치 응답까지 확인했어요'}` };
  if (r.lastStatus === 'skipped' || r.lastStatus === 'failed') return { ok: false, text: `‘${r.name}’ 규칙을 실행하지 않았어요`, sub: r.lastReason };
  return null;
}

const CHECK_MS = 5000; // 곧 실행되거나 결과를 기다리는 예약이 있을 때
const IDLE_MS = 15000; // 그 밖에는 드물게 (서버 요청 제한: 한 주소에서 분당 120회)

// signedIn: 로그인 전에는 예약을 요청하지 않고, 로그아웃하면 목록을 비운다
export function useLiveAirChatStore(signedIn) {
  const on = useDataMode() === 'live' && signedIn;
  const { messages, addMessages, updateMessage, reset } = useMessages();
  const [schedules, setSchedules] = useState([]);
  const [rules, setRules] = useState([]); // 서버 원본 (화면에는 ruleView로)
  const latest = useRef([]); // 직전 목록 (상태가 바뀐 예약을 찾는 데 쓴다)
  const latestRules = useRef([]);
  const sent = useRef(0);
  const applied = useRef(0);

  // 성공하면 목록을 갱신한다. return { id, error }
  const call = async (payload) => {
    const n = ++sent.current;
    const { status, error, body } = await automation(payload);
    if (status !== 200) return { error: error ?? (status === 429 ? '요청이 너무 많아요. 잠시 뒤 다시 눌러 주세요' : '서버에 연결하지 못했어요') };
    if (n > applied.current) { // 늦게 도착한 옛 목록이 새 목록을 덮지 않게
      applied.current = n;
      body.schedules.forEach((s) => {
        const before = latest.current.find((x) => x.id === s.id);
        const ev = before && before.status !== s.status && eventFor(s);
        if (ev) addMessages({ role: 'event', ...ev });
      });
      latest.current = body.schedules;
      setSchedules(body.schedules);
      const next = body.rules ?? [];
      next.forEach((r) => {
        const before = latestRules.current.find((x) => x.id === r.id);
        const ev = before && (before.lastStatus !== r.lastStatus || before.lastAt !== r.lastAt) && ruleEventFor(r);
        if (ev) addMessages({ role: 'event', ...ev });
      });
      latestRules.current = next;
      setRules(next);
    }
    return { id: body.id };
  };

  useEffect(() => {
    if (!on) {
      applied.current = sent.current; // 꺼지기 전에 보낸 요청의 결과는 버린다
      latest.current = [];
      latestRules.current = [];
      setSchedules([]);
      setRules([]);
      return undefined;
    }
    let last = Date.now();
    call({ op: 'list' });
    const timer = setInterval(() => {
      const now = Date.now();
      const soon = latest.current.some((s) => s.status === 'sent' || (s.status === 'pending' && s.at - now < CHECK_MS));
      if (!soon && now - last < IDLE_MS) return;
      last = now;
      call({ op: 'list' });
    }, CHECK_MS);
    return () => clearInterval(timer);
  }, [on]); // eslint-disable-line react-hooks/exhaustive-deps

  return {
    messages, addMessages, updateMessage, reset, schedules,
    addSchedule: (card) => call({ op: 'add', device: card.device, action: card.action, at: card.at, quote: card.quote }),
    cancelSchedule: async (id) => {
      const { error } = await call({ op: 'cancel', id });
      if (error) addMessages({ role: 'event', ok: false, text: '예약을 취소하지 못했어요', sub: error });
    },
    rules: rules.map(ruleView),
    // 반복 규칙: 저장·실행은 서버가 한다 (server/src/automation.js)
    addRule: (card) => call({ op: 'rule_add', name: card.name, quote: card.quote, ...card.rule }),
    toggleRule: async (id) => {
      const r = rules.find((x) => x.id === id);
      const { error } = r ? await call({ op: 'rule_toggle', id, enabled: !r.enabled }) : { error: '없는 규칙이에요' };
      if (error) addMessages({ role: 'event', ok: false, text: '규칙을 바꾸지 못했어요', sub: error });
    },
    deleteRule: async (id) => {
      const { error } = await call({ op: 'rule_delete', id });
      if (error) addMessages({ role: 'event', ok: false, text: '규칙을 지우지 못했어요', sub: error });
    },
  };
}

export function useAirChatStore({ demo, edits, setEdits, windowEdits, setWindowOpen }) {
  const { messages, addMessages, updateMessage } = useMessages();
  const [schedules, setSchedules] = useState([]);
  const [rules, setRules] = useState([]);

  // 예약 실행기(setInterval) 안에서 항상 최신 값을 보도록 ref에 담아 둔다
  const live = useRef({});
  live.current = { demo, edits, windowEdits, schedules, setEdits, setWindowOpen };
  const ran = useRef(new Set()); // 같은 예약을 두 번 실행하지 않게

  // 예약 카드에서 [예약하기]를 누르면 등록 (사람이 승인한 것만 등록됨)
  const addSchedule = (card) => {
    const s = { ...card, id: uid('s'), status: 'pending', createdAt: Date.now() };
    setSchedules((list) => [...list, s]);
    return s;
  };
  const cancelSchedule = (id) =>
    setSchedules((list) => list.map((s) => (s.id === id && s.status === 'pending' ? { ...s, status: 'canceled' } : s)));

  // 같은 이름(id)의 규칙은 새 버전으로 교체
  const addRule = (card) =>
    setRules((list) => [...list.filter((r) => r.id !== card.id), { ...card, on: true, createdAt: Date.now() }]);
  const toggleRule = (id) => setRules((list) => list.map((r) => (r.id === id ? { ...r, on: !r.on } : r)));
  const deleteRule = (id) => setRules((list) => list.filter((r) => r.id !== id));

  // 예약 실행기: 1초마다 실행할 때가 된 예약을 찾아 처리
  useEffect(() => {
    const timer = setInterval(() => {
      const L = live.current;
      const now = Date.now();
      const due = L.schedules.filter((s) => s.status === 'pending' && s.at <= now && !ran.current.has(s.id));
      due.forEach((s) => {
        ran.current.add(s.id);
        // 실행 직전에 한 번 더 확인: 장치 연결 상태, 안전 기준
        const view = getRoomView(s.roomId, L.demo, L.windowEdits[s.roomId]);
        const purifier = { ...getPurifier(s.roomId), ...L.edits[s.roomId] };
        const online = s.device === 'window' ? view.window.online : purifier.online;
        const pm = view.sensor.pm25;
        let status = 'done';
        let reason = null;
        if (!online) {
          status = 'skipped';
          reason = '장치 연결이 끊겨 있어서 실행하지 않았어요';
        } else if (s.device === 'purifier' && s.action === 'off' && pm >= PM_BAD) {
          status = 'skipped';
          reason = `PM2.5가 ${pm}이라 안전을 위해 끄지 않았어요`;
        }
        if (status === 'done') {
          // 사람이 정한 동작이므로 공기청정기는 수동 모드로 바뀐다 (자동 규칙이 덮어쓰지 않게)
          if (s.device === 'purifier') {
            L.setEdits((e) => ({ ...e, [s.roomId]: { ...e[s.roomId], power: s.action === 'on', mode: 'manual' } }));
          } else {
            L.setWindowOpen(s.roomId, s.action === 'open');
          }
        }
        const result = { ...s, status, reason, ranAt: now, pmAtRun: pm };
        setSchedules((list) => list.map((x) => (x.id === s.id ? result : x)));
        addMessages({
          role: 'event',
          ok: status === 'done',
          text: status === 'done' ? `예약대로 ${DEVICE_OBJ[s.device]} ${PAST[s.action]}` : '예약을 실행하지 않았어요',
          sub: status === 'done' ? `${hhmm(now)} · 장치가 ‘${RESULT_NAME[s.action]}’을 보고했어요` : `${hhmm(now)} · ${reason}`,
        });
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return { messages, addMessages, updateMessage, schedules, addSchedule, cancelSchedule, rules, addRule, toggleRule, deleteRule };
}
