// GET /api/trend : 최근 24시간 센서 추이. io7이 InfluxDB에 저장한 값을 읽기만 한다 (쓰기는 io7 API 서버가 함).
// io7 저장 형식: bucket01 / measurement alldevices / tag device / 숫자 필드 (io7-api-server dynsec/event_shadow.py)
// 10분 평균으로 줄여서 돌려준다. 가상 센서 값(sim)이 하나라도 섞인 구간은 sim: true로 표시한다.
// shortcut: 가상 센서가 켜진 동안 io7은 진짜 값도 같이 저장해서, 그 구간의 평균은 둘이 섞일 수 있다. 화면은 그 구간을 '가상'으로 표시해 구분한다
const STEP_MIN = 10;
const HOURS = 24;
const CACHE_MS = 30_000; // 화면 여러 개가 불러도 InfluxDB에는 30초에 한 번만 묻는다

const QUERY = `from(bucket: "BUCKET")
  |> range(start: -${HOURS}h)
  |> filter(fn: (r) => r._measurement == "alldevices" and (r.device == "indoor" or r.device == "outdoorpm"))
  |> filter(fn: (r) => r._field == "pm25" or r._field == "co2" or r._field == "sim")
  |> aggregateWindow(every: ${STEP_MIN}m, fn: mean, createEmpty: false)
  |> pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value")`;

// InfluxDB의 annotated CSV → [{ 열 이름: 값 }] (표마다 머리글 줄이 다시 나온다)
export function parseCsv(text) {
  const rows = [];
  let head = null;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) { head = null; continue; }
    const cells = line.split(',');
    if (!head) { head = cells; continue; }
    rows.push(Object.fromEntries(head.map((h, i) => [h, cells[i]])));
  }
  return rows;
}

const num = (v) => (v === undefined || v === '' ? null : Number(v));

// 장치별 줄 → 시각별 점 { t(ms), pm25, co2, outPm25, sim }
export function toPoints(rows) {
  const byTime = new Map();
  for (const r of rows) {
    const t = Date.parse(r._time);
    if (!Number.isFinite(t)) continue;
    const p = byTime.get(t) ?? { t, pm25: null, co2: null, outPm25: null, sim: false };
    if (r.device === 'indoor') {
      p.pm25 = num(r.pm25);
      p.co2 = num(r.co2);
      p.sim = num(r.sim) > 0;
    } else if (r.device === 'outdoorpm') p.outPm25 = num(r.pm25);
    byTime.set(t, p);
  }
  const round = (v) => (v == null ? null : Math.round(v));
  return [...byTime.values()].sort((a, b) => a.t - b.t).map((p) => ({ ...p, pm25: round(p.pm25), co2: round(p.co2), outPm25: round(p.outPm25) }));
}

export function createTrend({ url, token, org = 'io7org', bucket = 'bucket01', fetchFn = globalThis.fetch, now = Date.now }) {
  let cache = null; // { at, body }
  return {
    // return { points, stepMinutes }. InfluxDB가 응답하지 않으면 throw
    async get() {
      if (cache && now() - cache.at < CACHE_MS) return cache.body;
      const res = await fetchFn(`${url.replace(/\/$/, '')}/api/v2/query?org=${encodeURIComponent(org)}`, {
        method: 'POST',
        headers: { Authorization: `Token ${token}`, Accept: 'application/csv', 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'flux', query: QUERY.replace('BUCKET', bucket) }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(`InfluxDB HTTP ${res.status}`);
      const body = { points: toPoints(parseCsv(await res.text())), stepMinutes: STEP_MIN };
      cache = { at: now(), body };
      return body;
    },
  };
}
