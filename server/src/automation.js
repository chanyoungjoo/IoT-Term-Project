// POST /api/automation : AirChat 예약 저장(SQLite)과 실행. { op: 'list'|'add'|'cancel'|'run', password, ... }
// 앱이 꺼져 있어도 서버가 시간에 맞춰 실행한다. 창문은 자동으로 움직이지 않고, 사람이 'run'을 눌러야 명령이 나간다.
// 상태: pending → sent → done | failed(장치 응답 없음)
//       pending → skipped(실행 안 함) | canceled | confirm(창문: 사람 확인 대기) → sent | canceled
import { DatabaseSync } from 'node:sqlite';
import { THRESHOLDS } from '../../shared/rules.js';
import { allowed, samePassword, sendCommand } from './control.js';

const DAY = 24 * 3600_000;
const LATE_MS = 5 * 60_000; // 서버가 꺼져 있다가 이보다 늦게 켜지면 뒤늦게 실행하지 않는다
const CONFIRM_MS = 15_000; // 보내고 이 시간 안에 장치가 바뀐 상태를 보고해야 완료
const MAX_OPEN = 20; // 기다리는 예약 최대 개수

const COLUMNS = `id, device, action, at, quote, status, reason,
  created_at AS createdAt, ran_at AS ranAt, pm_at_run AS pmAtRun`;

// device(id) → { online, value: true|false|null(모름), at(마지막 보고 시각) }, pm() → 실내 PM2.5 | null
export function createAutomation({ path, device, pm, publish, now = Date.now }) {
  const db = new DatabaseSync(path);
  db.exec(`CREATE TABLE IF NOT EXISTS schedules (
    id INTEGER PRIMARY KEY, device TEXT NOT NULL, action TEXT NOT NULL, at INTEGER NOT NULL, quote TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending', reason TEXT, created_at INTEGER NOT NULL, ran_at INTEGER, pm_at_run REAL)`);

  const byStatus = (status) => db.prepare(`SELECT ${COLUMNS} FROM schedules WHERE status = ?`).all(status);
  // from 상태일 때만 바꾼다 (취소와 실행이 겹쳐도 하나만 이긴다)
  const move = (id, from, to, reason = null) =>
    db.prepare('UPDATE schedules SET status = ?, reason = ? WHERE id = ? AND status = ?').run(to, reason, id, from).changes === 1;
  const list = () => db.prepare(`SELECT ${COLUMNS} FROM schedules
    WHERE status IN ('pending', 'sent', 'confirm') OR created_at > ? ORDER BY at DESC LIMIT 100`).all(now() - DAY);

  async function execute(s) {
    const value = pm();
    const skip = (reason) => move(s.id, s.status, 'skipped', reason);
    if (!device(s.device).online) return skip('장치 연결이 끊겨 있어서 실행하지 않았어요');
    if (s.action === 'off' && value == null) return skip('실내 PM2.5를 알 수 없어서 끄지 않았어요');
    if (s.action === 'off' && value >= THRESHOLDS.indoorPm25Bad) return skip(`PM2.5가 ${value}이라 안전을 위해 끄지 않았어요`);
    // 보내기 전에 기록한다. 그 사이 서버가 꺼져도 같은 명령을 두 번 보내지 않는다
    if (!move(s.id, s.status, 'sent')) return undefined;
    db.prepare('UPDATE schedules SET ran_at = ?, pm_at_run = ? WHERE id = ?').run(now(), value, s.id);
    try {
      await sendCommand(publish, s.device, s.action);
      console.log(`[automation] 예약 ${s.id}: ${s.device} ${s.action}`);
    } catch (err) {
      console.error(`[automation] 예약 ${s.id} 전송 실패:`, err.message);
      move(s.id, 'sent', 'skipped', '명령을 보내지 못했어요');
    }
    return undefined;
  }

  return {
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
        else if (s.device === 'window') move(s.id, 'pending', 'confirm');
        else await execute(s);
      }
    },

    // return { status, body } — 성공하면 항상 최신 목록을 같이 돌려준다
    async handle(body, token) {
      const fail = (status, error) => ({ status, body: { error } });
      if (!token) return fail(503, '서버에 조작 비밀번호(CONTROL_TOKEN)가 설정되지 않았어요');
      if (!samePassword(body?.password, token)) return fail(401, '조작 비밀번호가 맞지 않아요');

      const { op, id } = body;
      const ok = (more) => ({ status: 200, body: { schedules: list(), ...more } });
      if (op === 'list') return ok();
      if (op === 'add') {
        const { device: dev, action, at } = body;
        if (!allowed(dev, action)) return fail(400, '할 수 없는 동작이에요');
        if (!Number.isSafeInteger(at) || at <= now()) return fail(400, '이미 지난 시각이에요. 다시 말씀해 주세요');
        if (at - now() > DAY) return fail(400, '24시간 안의 시각만 예약할 수 있어요');
        const open = db.prepare("SELECT count(*) AS n FROM schedules WHERE status IN ('pending', 'confirm')").get().n;
        if (open >= MAX_OPEN) return fail(409, `기다리는 예약이 ${MAX_OPEN}개예요. 쓰지 않는 예약을 취소해 주세요`);
        const quote = typeof body.quote === 'string' ? body.quote.slice(0, 300) : '';
        const r = db.prepare('INSERT INTO schedules (device, action, at, quote, created_at) VALUES (?, ?, ?, ?, ?)').run(dev, action, at, quote, now());
        return ok({ id: Number(r.lastInsertRowid) });
      }
      const s = Number.isSafeInteger(id) ? db.prepare(`SELECT ${COLUMNS} FROM schedules WHERE id = ?`).get(id) : null;
      if (op === 'cancel') {
        if (!s || !(move(id, 'pending', 'canceled') || move(id, 'confirm', 'canceled'))) return fail(409, '취소할 수 없는 예약이에요');
        return ok();
      }
      if (op === 'run') { // 창문: 시간이 된 뒤 사람이 눌렀을 때
        if (s?.status !== 'confirm') return fail(409, '지금 실행할 수 없는 예약이에요');
        await execute(s);
        return ok();
      }
      return fail(400, '알 수 없는 요청이에요');
    },
    close: () => db.close(),
  };
}
