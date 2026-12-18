// GET /api/trend : 최근 24시간 센서 추이 (예약·이력과 같은 SQLite 파일).
// 서버가 MQTT로 받는 실내(indoor)·실외(outdoorpm) 값을 장치마다 1분에 한 번 적어 두고, 10분 평균으로 돌려준다.
// 가상 센서가 켜진 동안은 mqtt.js가 진짜 값을 버리므로 가상 값만 쌓인다 (sim=1로 표시).
// 서버가 꺼져 있던 동안은 기록이 비고, 그 구간은 그래프에 점이 없다 (지어내지 않음).
import { DatabaseSync } from 'node:sqlite';

const MIN = 60_000;
const STEP = 10 * MIN; // 돌려줄 때 묶는 간격
const KEEP = 7 * 24 * 60 * MIN;
const DEVICES = ['indoor', 'outdoorpm'];
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function createTrend({ path, now = Date.now }) {
  const db = new DatabaseSync(path);
  db.exec(`CREATE TABLE IF NOT EXISTS samples (
    at INTEGER NOT NULL, device TEXT NOT NULL, pm25 REAL, co2 REAL, sim INTEGER NOT NULL DEFAULT 0)`);
  db.exec('CREATE INDEX IF NOT EXISTS samples_at ON samples (at)');
  const insert = db.prepare('INSERT INTO samples (at, device, pm25, co2, sim) VALUES (?, ?, ?, ?, ?)');
  const prune = db.prepare('DELETE FROM samples WHERE at < ?');
  const query = db.prepare(`SELECT (at / ${STEP}) * ${STEP} AS t, device, AVG(pm25) AS pm25, AVG(co2) AS co2, MAX(sim) AS sim
    FROM samples WHERE at > ? GROUP BY t, device ORDER BY t`);
  const lastAt = new Map(); // 장치 → 마지막으로 적은 시각

  return {
    // mqtt.js가 status 이벤트를 받을 때마다 부른다 (d = 페이로드의 d)
    onStatus(device, d) {
      if (!DEVICES.includes(device)) return;
      const pm25 = num(d.pm25);
      const co2 = device === 'indoor' ? num(d.co2) : null;
      if (pm25 == null && co2 == null) return; // 가상 센서 끝 알림({sim:0}) 등 값 없는 메시지
      const t = now();
      if (t - (lastAt.get(device) ?? -Infinity) < MIN) return;
      lastAt.set(device, t);
      insert.run(t, device, pm25, co2, d.sim === 1 ? 1 : 0);
      prune.run(t - KEEP);
    },

    // { points: [{ t(ms), pm25, co2, outPm25, sim }], stepMinutes } — 오래된 것부터
    get() {
      const byT = new Map();
      const round = (v) => (v == null ? null : Math.round(v));
      for (const r of query.all(now() - 24 * 60 * MIN)) {
        const p = byT.get(r.t) ?? { t: r.t, pm25: null, co2: null, outPm25: null, sim: false };
        if (r.device === 'indoor') Object.assign(p, { pm25: round(r.pm25), co2: round(r.co2) });
        else p.outPm25 = round(r.pm25);
        p.sim ||= r.sim === 1;
        byT.set(r.t, p);
      }
      return { points: [...byT.values()], stepMinutes: STEP / MIN };
    },
    close: () => db.close(),
  };
}
