// GET /api/outdoor : 실외 공기(에어코리아) · 날씨(기상청 초단기실황)를 공공 API에서 받아 메모리에 캐시한다.
// 응답의 api 항목은 shared/live.js의 outdoor.api 형식({ pm25, station, ageMinutes })과 맞춘다.
// 인증키(DATA_GO_KR_KEY)는 로그·응답·에러 메시지 어디에도 나오지 않게 한다.

const AIRKOREA_URL = 'https://apis.data.go.kr/B552584/ArpltnInforInqireSvc/getMsrstnAcctoRltmMesureDnsty';
const KMA_URL = 'https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0/getUltraSrtNcst';
const TIMEOUT_MS = 10_000; // 요청 하나당 타임아웃
const RETRY_MS = 60_000; // 한쪽이라도 실패했으면 캐시 시간을 기다리지 않고 1분 뒤 다시 시도
const KST_OFFSET_MS = 9 * 60 * 60 * 1000; // 한국은 서머타임이 없어서 항상 UTC+9

// ── 변환 함수 ──

// 공공 API 값(문자열) → 숫자. "-", 빈 값, 숫자가 아닌 값은 null
export function toNum(v) {
  if (v === null || v === undefined || v === '' || v === '-') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

// 에어코리아 dataTime("2026-12-10 24:00", KST) → Date.
// 24시는 Date.UTC가 다음 날 00시로 넘겨 주므로 따로 분기하지 않아도 된다.
export function parseAirkoreaTime(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(s ?? '');
  if (!m) return null;
  const [, y, mo, d, h, mi] = m.map(Number);
  return new Date(Date.UTC(y, mo - 1, d, h, mi) - KST_OFFSET_MS);
}

// 기상청 base_date/base_time: 지금(또는 hoursBack시간 전)의 KST 정시. 서버가 UTC로 돌아도 맞다.
export function kstBase(now = new Date(), hoursBack = 0) {
  const k = new Date(now.getTime() + KST_OFFSET_MS - hoursBack * 3600_000); // getUTC*가 KST 값을 내도록 9시간 민다
  const p = (n) => String(n).padStart(2, '0');
  return {
    base_date: `${k.getUTCFullYear()}${p(k.getUTCMonth() + 1)}${p(k.getUTCDate())}`,
    base_time: `${p(k.getUTCHours())}00`,
  };
}

// 기상청 base_date + base_time(KST) → Date
export function parseKmaBase({ base_date: d, base_time: t }) {
  return new Date(Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8), +t.slice(0, 2)) - KST_OFFSET_MS);
}

// ── API 호출 ──

const key = () => process.env.DATA_GO_KR_KEY;

// 에러 메시지에 키가 섞여 나오지 않게 지운다 (fetch 오류가 URL을 담는 경우 대비)
const clean = (msg) => (key() ? String(msg).split(key()).join('***') : String(msg));

async function getJson(url, params) {
  const qs = new URLSearchParams({ serviceKey: key(), ...params });
  const res = await fetch(`${url}?${qs}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  // 키 오류 등은 JSON을 요청해도 XML로 오는 경우가 있다
  const body = await res.json().catch(() => { throw new Error('JSON이 아닌 응답 (키·파라미터 확인)'); });
  const header = body?.response?.header;
  return { code: header?.resultCode, msg: header?.resultMsg, body: body?.response?.body };
}

async function fetchAir() {
  const station = process.env.AIRKOREA_STATION;
  if (!station) return null;
  const { code, msg, body } = await getJson(AIRKOREA_URL, {
    returnType: 'json', numOfRows: 1, pageNo: 1, stationName: station, dataTerm: 'DAILY', ver: '1.3',
  });
  if (code !== '00') throw new Error(`resultCode ${code} ${msg ?? ''}`.trim());
  const it = body?.items?.[0];
  if (!it) throw new Error('측정값 없음');
  // Flag(통신장애·점검및교정 등)가 있으면 값은 믿지 않는다
  return {
    pm25: it.pm25Flag ? null : toNum(it.pm25Value),
    pm10: it.pm10Flag ? null : toNum(it.pm10Value),
    pm25Flag: it.pm25Flag ?? null,
    pm10Flag: it.pm10Flag ?? null,
    station,
    measuredAt: parseAirkoreaTime(it.dataTime)?.toISOString() ?? null,
  };
}

async function fetchWeather(now) {
  const { KMA_NX: nx, KMA_NY: ny } = process.env;
  if (!nx || !ny) return null;
  for (const hoursBack of [0, 1]) { // 이번 정시 자료가 아직 없으면 1시간 전 정시로 한 번 더
    const base = kstBase(now, hoursBack);
    const { code, msg, body } = await getJson(KMA_URL, { pageNo: 1, numOfRows: 10, dataType: 'JSON', ...base, nx, ny });
    const items = body?.items?.item;
    if (code === '00' && items?.length) {
      const v = Object.fromEntries(items.map((i) => [i.category, toNum(i.obsrValue)]));
      const ok = (n) => (n === undefined || n === null || Math.abs(n) >= 900 ? null : n); // 기상청 결측값(-999 등)
      return {
        temperature: ok(v.T1H), humidity: ok(v.REH), windSpeed: ok(v.WSD), windDir: ok(v.VEC),
        rain1h: ok(v.RN1), rainType: ok(v.PTY), observedAt: parseKmaBase(base).toISOString(),
      };
    }
    if (code !== '00' && code !== '03') throw new Error(`resultCode ${code} ${msg ?? ''}`.trim()); // 03 = 데이터 없음
  }
  throw new Error('최근 2시간 실황 자료 없음');
}

// ── 캐시 ──

let cache = null; // { air, weather, fetchedAt, stale, expiresAt }
let inflight = null; // 동시에 여러 요청이 와도 공공 API는 한 번만 부른다

async function refresh() {
  const now = new Date();
  const [air, weather] = await Promise.allSettled([key() ? fetchAir() : null, key() ? fetchWeather(now) : null]);
  let failed = false;
  // 두 API는 따로 처리: 실패한 쪽만 예전 값(있으면)으로 두고 stale 표시
  const pick = (r, name, prev) => {
    if (r.status === 'fulfilled') return r.value;
    failed = true;
    console.warn(`[outdoor] ${name} 실패: ${clean(r.reason?.message ?? r.reason)}`);
    return prev ?? null;
  };
  const next = {
    air: pick(air, '에어코리아', cache?.air),
    weather: pick(weather, '기상청', cache?.weather),
    fetchedAt: now.toISOString(),
  };
  next.stale = failed && Boolean((air.status === 'rejected' && cache?.air) || (weather.status === 'rejected' && cache?.weather));
  const minutes = Number(process.env.OUTDOOR_CACHE_MINUTES) || 30;
  next.expiresAt = now.getTime() + (failed ? RETRY_MS : minutes * 60_000);
  cache = next;
}

export async function getOutdoor() {
  if (!cache || Date.now() >= cache.expiresAt) {
    inflight ??= refresh().finally(() => { inflight = null; });
    await inflight;
  }
  const { air, weather, fetchedAt, stale } = cache;
  // ageMinutes는 캐시된 값이어도 요청 시점 기준으로 다시 계산한다
  const api = air && {
    ...air,
    ageMinutes: air.measuredAt ? Math.max(0, Math.floor((Date.now() - Date.parse(air.measuredAt)) / 60_000)) : null,
  };
  return { api, weather, fetchedAt, stale };
}
