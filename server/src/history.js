// 제어 이력·알림 기록 (SQLite, 예약과 같은 DB 파일). 센서 추이는 trend.js가 같은 파일의 다른 표에 둔다.
// - control: 장치 상태가 실제로 바뀐 순간을 기록한다. 누가 했는지(by)는 서버가 보낸 명령과 맞춰 본다
//            user(웹·앱 버튼) · schedule(AirChat 예약) · rule(AirChat 반복 규칙) · auto(공기청정기, 서버 명령 없이 바뀜 = 라파 Rule 엔진) · device(창문, 현장에서 직접)
//            가상 센서 시작·정지는 상태 보고가 따로 없어서 명령을 보낸 순간에 기록한다
// - alert:   실내 PM2.5·CO₂가 기준을 넘은 순간. Rule 엔진과 같은 히스테리시스로, 내려갔다 다시 넘을 때만 새로 기록한다
// sim=1이면 가상 센서가 켜져 있던 동안의 기록이다 (화면에서 진짜 기록과 구분).
import { DatabaseSync } from 'node:sqlite';
import { THRESHOLDS } from '../../shared/rules.js';

const DAY = 24 * 3600_000;
const KEEP_DAYS = 7;
const MATCH_MS = 20_000; // 명령을 보내고 이 안에 같은 방향으로 바뀌면 그 명령 때문으로 본다
const FRESH_MS = 15_000; // 센서 값(가상 센서 포함)이 이보다 오래 안 오면 끊긴(꺼진) 것으로 본다 (mqtt.js OFFLINE_MS와 같음)

// [기준 이상이면 기록, 이 값 미만으로 내려가야 다시 기록 가능] — rule_engine/app.py와 같은 값
const ALERTS = {
  pm25: { on: THRESHOLDS.indoorPm25Bad, off: THRESHOLDS.indoorPm25Clear, level: 'bad' },
  co2: { on: THRESHOLDS.co2High, off: THRESHOLDS.co2Clear, level: 'warn' },
};
// 장치별: 보고 필드 → 동작 이름, 서버 명령 없이 바뀌었을 때 누구로 볼지
const DEVICES = {
  purifier: { field: 'power', actions: ['off', 'on'], otherwise: 'auto' },
  window: { field: 'open', actions: ['close', 'open'], otherwise: 'device' },
};
const COLUMNS = 'id, at, kind, device, action, by, metric, value, level, sim';

export function createHistory({ path, now = Date.now }) {
  const db = new DatabaseSync(path);
  db.exec(`CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY, at INTEGER NOT NULL, kind TEXT NOT NULL,
    device TEXT, action TEXT, by TEXT, metric TEXT, value REAL, level TEXT, sim INTEGER NOT NULL DEFAULT 0)`);
  db.exec('CREATE INDEX IF NOT EXISTS events_at ON events (at)');
  const insert = db.prepare('INSERT INTO events (at, kind, device, action, by, metric, value, level, sim) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');

  const state = new Map(); // 장치 → 마지막으로 본 0/1 (서버를 다시 켜면 첫 보고는 기준으로만 쓴다)
  const active = { pm25: false, co2: false }; // 기준을 넘은 상태인지
  const expected = new Map(); // 장치 → { action, by, at } 서버가 보낸 명령
  const latest = {}; // 실내 값 이름 → { v, at } 자동 제어의 이유를 남길 때 쓴다
  let simAt = 0; // 마지막 가상 센서 값을 받은 시각

  const sim = () => (now() - simAt <= FRESH_MS ? 1 : 0);
  const add = (kind, f) => {
    insert.run(now(), kind, f.device ?? null, f.action ?? null, f.by ?? null, f.metric ?? null, f.value ?? null, f.level ?? null, sim());
    db.prepare('DELETE FROM events WHERE at < ?').run(now() - KEEP_DAYS * DAY);
  };

  // Rule 엔진이 왜 켜고 껐는지 (규칙 1·3, rule_engine/app.py). 측정값으로 설명되지 않으면 비워 둔다
  const reason = (action) => {
    const value = (m) => (latest[m] && now() - latest[m].at <= FRESH_MS ? latest[m].v : null);
    const pm25 = value('pm25');
    const co2 = value('co2');
    if (action === 'on' && pm25 != null && active.pm25) return { metric: 'pm25', value: pm25 };
    if (action === 'on' && co2 != null && active.co2) return { metric: 'co2', value: co2 };
    if (action === 'off' && pm25 != null && !active.pm25) return { metric: 'pm25', value: pm25 };
    return {};
  };

  return {
    // 서버가 명령을 보낸 직후 부른다. by: 'user' | 'schedule' | 'rule'
    sent(device, action, by) {
      if (device === 'sim') return add('control', { device, action, by });
      expected.set(device, { action, by, at: now() });
      return undefined;
    },

    // mqtt.js가 status 이벤트를 받을 때마다 부른다 (d = 페이로드의 d)
    onStatus(device, d) {
      if (device === 'indoor') {
        if (d.sim === 1) simAt = now();
        for (const [metric, a] of Object.entries(ALERTS)) {
          const v = d[metric];
          if (typeof v !== 'number') continue; // 값이 없으면 상태를 바꾸지 않는다
          latest[metric] = { v, at: now() };
          if (!active[metric] && v >= a.on) {
            active[metric] = true;
            add('alert', { metric, value: v, level: a.level });
          } else if (active[metric] && v < a.off) active[metric] = false;
        }
        return;
      }
      const dev = DEVICES[device];
      const v = d[dev?.field];
      if (!dev || (v !== 0 && v !== 1)) return;
      const before = state.get(device);
      state.set(device, v);
      if (before === undefined || before === v) return;
      const action = dev.actions[v];
      const e = expected.get(device);
      const mine = e && e.action === action && now() - e.at <= MATCH_MS;
      if (mine) expected.delete(device);
      const by = mine ? e.by : dev.otherwise;
      add('control', { device, action, by, ...(by === 'auto' ? reason(action) : {}) });
    },

    // 최근 n일 기록, 새것부터 (최대 500개)
    list(days = 1) {
      return db.prepare(`SELECT ${COLUMNS} FROM events WHERE at > ? ORDER BY at DESC, id DESC LIMIT 500`).all(now() - days * DAY);
    },
    close: () => db.close(),
  };
}

// ── AirChat이 "왜 켜졌어?"에 답할 때 볼 기록 ─────────────────
const DONE = { on: '켜짐', off: '꺼짐', open: '열림', close: '닫힘' };
const BY = {
  user: '사람이 웹·앱 버튼으로 조작', schedule: 'AirChat 예약 실행', rule: 'AirChat 반복 규칙 실행',
  auto: '자동 제어', device: '웹·앱을 거치지 않고 현장에서 움직임',
};
const KST = { timeZone: 'Asia/Seoul' };
const day = (t) => new Date(t).toLocaleDateString('sv-SE', KST);

function why({ action, metric, value }) {
  if (metric === 'co2') return `CO₂가 ${value}ppm으로 높고 실외 공기가 나빠서`;
  if (metric === 'pm25' && action === 'on') return `실내 PM2.5가 ${value}㎍/㎥로 높아서 (${ALERTS.pm25.on} 이상이면 켜고 ${ALERTS.pm25.off} 미만이면 끔)`;
  if (metric === 'pm25') return `실내 PM2.5가 ${value}㎍/㎥로 ${ALERTS.pm25.off} 미만이라서`;
  return '이유가 된 측정값은 기록되지 않음';
}

// 장치가 움직인 기록만 문장으로 바꾼다 (list()의 결과 → 오래된 것부터 최근 12개)
export function eventLog(rows, device, now = Date.now()) {
  return rows.filter((r) => r.kind === 'control' && r.device === device).slice(0, 12).reverse().map((r) => ({
    time: `${day(r.at) === day(now) ? '오늘' : '어제'} ${new Date(r.at).toLocaleTimeString('en-GB', { ...KST, hour: '2-digit', minute: '2-digit' })}`,
    text: `${DONE[r.action]}: ${BY[r.by]}${r.by === 'auto' ? `, ${why(r)}` : ''}${r.sim ? ' (시연용 가상 센서 값)' : ''}`,
  }));
}
