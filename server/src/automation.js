// POST /api/automation : AirChat 예약·반복 규칙 저장(SQLite)과 실행.
//   { op: 'list' | 'add' | 'cancel' | 'rule_add' | 'rule_toggle' | 'rule_delete', ... }
// 앱이 꺼져 있어도 서버가 시간에 맞춰 실행한다. 창문도 사람이 시각을 정한 것(예약·반복 규칙)은 시간이 되면 움직인다.
// 예약 상태: pending → sent → done | failed(장치 응답 없음)
//            pending → skipped(실행 안 함) | canceled
// 반복 규칙: 매일 또는 평일(월~금) 한국 시간 HH:MM에 하루 한 번. 결과는 last_* 칸에 (sent → done | failed, skipped)
// 우선순위: ① 안전(아래 blocked) ② 10분 안에 사람이 버튼으로 조작한 장치(규칙만 건너뜀) ③ 예약·규칙 ④ 라파 Rule 엔진
import { DatabaseSync } from 'node:sqlite';
import { THRESHOLDS } from '../../shared/rules.js';
import { allowed, sendCommand } from './control.js';

const DAY = 24 * 3600_000;
const LATE_MS = 5 * 60_000; // 서버가 꺼져 있다가 이보다 늦게 켜지면 뒤늦게 실행하지 않는다
const CONFIRM_MS = 15_000; // 보내고 이 시간 안에 장치가 바뀐 상태를 보고해야 완료
const MAX_OPEN = 20; // 기다리는 예약 최대 개수
const MAX_RULES = 20;
const MANUAL_MS = 10 * 60_000; // 사람이 버튼으로 조작한 뒤 규칙이 건너뛰는 시간 (라파 MANUAL_PAUSE_SEC와 같게)
const KST = 9 * 3600_000;
const DAYS = ['daily', 'weekdays'];
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const WANT = { on: true, open: true, off: false, close: false };

const COLUMNS = `id, device, action, at, quote, status, reason,
  created_at AS createdAt, ran_at AS ranAt, pm_at_run AS pmAtRun`;
const RULE_COLUMNS = `id, name, device, action, days, time, quote, enabled, created_at AS createdAt,
  last_day AS lastDay, last_status AS lastStatus, last_reason AS lastReason, last_at AS lastAt`;

// 한국 시간 기준 오늘 날짜·요일·분 (서버 컨테이너 시간대와 관계없이)
function kst(ms) {
  const d = new Date(ms + KST);
  return { day: d.toISOString().slice(0, 10), weekday: d.getUTCDay(), min: d.getUTCHours() * 60 + d.getUTCMinutes() };
}
const toMin = (hm) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3));

// device(id) → { online, value: true|false|null(모름), at(마지막 보고 시각) }, pm() → 실내 PM2.5 | null
// outdoor() → 'good' | 'bad' | 'unknown' (실외 공기, 창문 열기 안전 확인용. Promise여도 됨)
// sent(device, action, by): 명령을 보낸 직후 부른다 (제어 이력에 '예약'·'규칙'으로 남기기, history.js)
export function createAutomation({ path, device, pm, outdoor = () => 'unknown', publish, sent = () => {}, now = Date.now }) {
  const db = new DatabaseSync(path);
  db.exec(`CREATE TABLE IF NOT EXISTS schedules (
    id INTEGER PRIMARY KEY, device TEXT NOT NULL, action TEXT NOT NULL, at INTEGER NOT NULL, quote TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending', reason TEXT, created_at INTEGER NOT NULL, ran_at INTEGER, pm_at_run REAL)`);
  db.exec(`CREATE TABLE IF NOT EXISTS rules (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, device TEXT NOT NULL, action TEXT NOT NULL, days TEXT NOT NULL, time TEXT NOT NULL,
    quote TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL,
    last_day TEXT, last_status TEXT, last_reason TEXT, last_at INTEGER)`);
  const manualAt = new Map(); // 장치 → 사람이 웹·앱 버튼으로 조작한 시각
  // 예전 버전에서 '눌러야 실행'으로 기다리던 창문 예약이 뒤늦게 움직이지 않게 닫는다
  db.exec("UPDATE schedules SET status = 'canceled' WHERE status = 'confirm'");

  const byStatus = (status) => db.prepare(`SELECT ${COLUMNS} FROM schedules WHERE status = ?`).all(status);
  // from 상태일 때만 바꾼다 (취소와 실행이 겹쳐도 하나만 이긴다)
  const move = (id, from, to, reason = null) =>
    db.prepare('UPDATE schedules SET status = ?, reason = ? WHERE id = ? AND status = ?').run(to, reason, id, from).changes === 1;
  const list = () => db.prepare(`SELECT ${COLUMNS} FROM schedules
    WHERE status IN ('pending', 'sent') OR created_at > ? ORDER BY at DESC LIMIT 100`).all(now() - DAY);
  const rules = () => db.prepare(`SELECT ${RULE_COLUMNS} FROM rules ORDER BY time, id`).all()
    .map((r) => ({ ...r, enabled: r.enabled === 1 }));
  const setRule = (id, status, reason = null) =>
    db.prepare('UPDATE rules SET last_status = ?, last_reason = ? WHERE id = ?').run(status, reason, id);

  // ① 안전: 실행하면 안 되는 이유 (없으면 null). 예약과 규칙이 같이 쓴다
  async function blocked(dev, action, value) {
    if (!device(dev).online) return '장치 연결이 끊겨 있어서 실행하지 않았어요';
    if (action === 'off' && value == null) return '실내 PM2.5를 알 수 없어서 끄지 않았어요';
    if (action === 'off' && value >= THRESHOLDS.indoorPm25Bad) return `PM2.5가 ${value}이라 안전을 위해 끄지 않았어요`;
    if (action === 'open') {
      const o = await outdoor();
      if (o === 'bad') return '실외 공기가 나빠서 창문을 열지 않았어요';
      if (o !== 'good') return '실외 공기를 알 수 없어서 창문을 열지 않았어요';
    }
    return null;
  }

  async function execute(s) {
    const value = pm();
    const skip = (reason) => move(s.id, 'pending', 'skipped', reason);
    const why = await blocked(s.device, s.action, value);
    if (why) return skip(why);
    // 보내기 전에 기록한다. 그 사이 서버가 꺼져도 같은 명령을 두 번 보내지 않는다
    if (!move(s.id, 'pending', 'sent')) return undefined;
    db.prepare('UPDATE schedules SET ran_at = ?, pm_at_run = ? WHERE id = ?').run(now(), value, s.id);
    try {
      await sendCommand(publish, s.device, s.action);
      sent(s.device, s.action, 'schedule');
      console.log(`[automation] 예약 ${s.id}: ${s.device} ${s.action}`);
    } catch (err) {
      console.error(`[automation] 예약 ${s.id} 전송 실패:`, err.message);
      move(s.id, 'sent', 'skipped', '명령을 보내지 못했어요');
    }
    return undefined;
  }

  // shortcut: 켜기 규칙도 라파는 10분만 자동 제어를 멈춘다 (그 뒤 공기가 깨끗하면 절전으로 끌 수 있음). 시간대 유지가 필요해지면 명령에 유지 시간을 담는다 (계획 A)
  async function runRule(r, day) {
    // 오늘 실행했다고 먼저 적는다 (그 사이 서버가 꺼져도 두 번 보내지 않게)
    const claim = db.prepare("UPDATE rules SET last_day = ?, last_at = ?, last_status = 'sent', last_reason = NULL WHERE id = ? AND (last_day IS NULL OR last_day != ?)");
    if (claim.run(day, now(), r.id, day).changes !== 1) return;
    const why = await blocked(r.device, r.action, pm())
      ?? (now() - (manualAt.get(r.device) ?? -Infinity) < MANUAL_MS ? '10분 안에 직접 조작한 장치라 건너뛰었어요' : null);
    if (why) return setRule(r.id, 'skipped', why);
    if (device(r.device).value === WANT[r.action]) return setRule(r.id, 'done', '이미 그 상태라 명령을 보내지 않았어요'); // 라파 자동 제어를 괜히 멈추지 않게
    try {
      await sendCommand(publish, r.device, r.action);
      sent(r.device, r.action, 'rule');
      console.log(`[automation] 규칙 ${r.id}(${r.name}): ${r.device} ${r.action}`);
    } catch (err) {
      console.error(`[automation] 규칙 ${r.id} 전송 실패:`, err.message);
      setRule(r.id, 'skipped', '명령을 보내지 못했어요');
    }
  }

  return {
    // 사람이 웹·앱 버튼으로 장치를 조작했을 때 부른다 (② 규칙이 10분 동안 그 장치를 건너뜀)
    manual(dev) { manualAt.set(dev, now()); },

    // 1초마다 부른다
    async tick() {
      for (const s of byStatus('sent')) {
        const d = device(s.device);
        const want = s.action === 'on' || s.action === 'open';
        if (d.at > s.ranAt && d.value === want) move(s.id, 'sent', 'done');
        else if (now() - s.ranAt > CONFIRM_MS) move(s.id, 'sent', 'failed', '명령은 보냈지만 장치 상태가 바뀌지 않았어요');
      }
      for (const s of byStatus('pending').filter((x) => x.at <= now())) {
        if (now() - s.at > LATE_MS) move(s.id, 'pending', 'skipped', '서버가 꺼져 있어서 제때 실행하지 못했어요');
        else await execute(s);
      }
      const k = kst(now());
      for (const r of rules()) {
        if (r.lastStatus === 'sent') {
          const d = device(r.device);
          if (d.at > r.lastAt && d.value === WANT[r.action]) setRule(r.id, 'done');
          else if (now() - r.lastAt > CONFIRM_MS) setRule(r.id, 'failed', '명령은 보냈지만 장치 상태가 바뀌지 않았어요');
        }
        const today = r.days === 'daily' || (k.weekday >= 1 && k.weekday <= 5);
        const late = k.min - toMin(r.time); // 서버가 꺼져 있다가 5분 넘게 늦으면 오늘은 건너뜀
        if (r.enabled && today && r.lastDay !== k.day && late >= 0 && late * 60_000 < LATE_MS) await runRule(r, k.day);
      }
    },

    // return { status, body } — 성공하면 항상 최신 목록을 같이 돌려준다
    async handle(body) {
      const fail = (status, error) => ({ status, body: { error } });
      const { op, id } = body ?? {};
      const ok = (more) => ({ status: 200, body: { schedules: list(), rules: rules(), ...more } });
      if (op === 'list') return ok();
      if (op === 'add') {
        const { device: dev, action, at } = body;
        if (!allowed(dev, action)) return fail(400, '할 수 없는 동작이에요');
        if (!Number.isSafeInteger(at) || at <= now()) return fail(400, '이미 지난 시각이에요. 다시 말씀해 주세요');
        if (at - now() > DAY) return fail(400, '24시간 안의 시각만 예약할 수 있어요');
        const open = db.prepare("SELECT count(*) AS n FROM schedules WHERE status = 'pending'").get().n;
        if (open >= MAX_OPEN) return fail(409, `기다리는 예약이 ${MAX_OPEN}개예요. 쓰지 않는 예약을 취소해 주세요`);
        const quote = typeof body.quote === 'string' ? body.quote.slice(0, 300) : '';
        const r = db.prepare('INSERT INTO schedules (device, action, at, quote, created_at) VALUES (?, ?, ?, ?, ?)').run(dev, action, at, quote, now());
        return ok({ id: Number(r.lastInsertRowid) });
      }
      if (op === 'cancel') {
        if (!Number.isSafeInteger(id) || !move(id, 'pending', 'canceled')) return fail(409, '취소할 수 없는 예약이에요');
        return ok();
      }
      if (op === 'rule_add') {
        const { device: dev, action, days, time } = body;
        const name = typeof body.name === 'string' ? body.name.trim().slice(0, 40) : '';
        if (!name) return fail(400, '규칙 이름이 없어요');
        if (!allowed(dev, action)) return fail(400, '할 수 없는 동작이에요');
        if (!DAYS.includes(days) || !TIME_RE.test(time ?? '')) return fail(400, '매일·평일과 시각(HH:MM)을 정해 주세요');
        if (db.prepare('SELECT count(*) AS n FROM rules WHERE name != ?').get(name).n >= MAX_RULES) return fail(409, `규칙이 ${MAX_RULES}개예요. 쓰지 않는 규칙을 지워 주세요`);
        db.prepare('DELETE FROM rules WHERE name = ?').run(name); // 같은 이름이면 고친 규칙으로 바꾼다
        const quote = typeof body.quote === 'string' ? body.quote.slice(0, 300) : '';
        // 오늘 이미 지난 시각이면 오늘은 실행하지 않는다 (만들자마자 5분 안의 '늦은 실행'이 되지 않게)
        const k = kst(now());
        const r = db.prepare('INSERT INTO rules (name, device, action, days, time, quote, created_at, last_day) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
          .run(name, dev, action, days, time, quote, now(), toMin(time) <= k.min ? k.day : null);
        return ok({ id: Number(r.lastInsertRowid) });
      }
      if (op === 'rule_toggle') {
        if (!Number.isSafeInteger(id) || typeof body.enabled !== 'boolean') return fail(400, '알 수 없는 요청이에요');
        if (db.prepare('UPDATE rules SET enabled = ? WHERE id = ?').run(body.enabled ? 1 : 0, id).changes !== 1) return fail(409, '없는 규칙이에요');
        return ok();
      }
      if (op === 'rule_delete') {
        if (!Number.isSafeInteger(id) || db.prepare('DELETE FROM rules WHERE id = ?').run(id).changes !== 1) return fail(409, '없는 규칙이에요');
        return ok();
      }
      return fail(400, '알 수 없는 요청이에요');
    },
    close: () => db.close(),
  };
}
