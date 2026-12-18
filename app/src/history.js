// 추세·알림 탭 데이터
// - 지금은 시연용 하루치 기록(09:00~14:30)을 만들어 쓴다. 라이브는 서버 기록(liveDay)을 쓴다. 다른 출처로 바꿀 때
//   getTrend()가 같은 모양({ start, end, co2, pmIn, pm, events })만 돌려주면 화면은 그대로 쓸 수 있다.
// - 기간(창문 열림·청정기 가동)과 사건 묶기는 이벤트 목록에서 코드로 계산한다.
import { THRESHOLDS } from '../../shared/rules';
import { alertText, controlText } from '../../shared/live';

// 'HH:MM' ↔ 분
export const toMin = (s) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
export const hm = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

// 몇 개의 기준점 사이를 직선으로 이어 10분 간격 값을 만든다
function series(points, start, end, step = 10) {
  const at = (m) => {
    for (let i = 0; i < points.length - 1; i++) {
      const [a, va] = points[i];
      const [b, vb] = points[i + 1];
      if (m >= a && m <= b) return Math.round(va + ((vb - va) * (m - a)) / (b - a));
    }
    return points[points.length - 1][1];
  };
  const out = [];
  for (let m = start; m <= end; m += step) out.push({ m, v: at(m) });
  return { list: out, at };
}

// 시연용 하루
// - 09:50 CO₂ 높음 → 환기로 해결
// - 10:40 체육 수업 뒤 실내 미세먼지 높음 → 공기청정기로 해결
// - 11:40 CO₂ 높음 + 실외 나쁨 → 청정기로 버티다 실외 회복 후 환기
const DEMO = (() => {
  const start = toMin('09:00');
  const end = toMin('14:30');
  const co2 = series([[540, 560], [590, 1060], [600, 980], [620, 640], [660, 1020], [700, 1130], [710, 1150],
    [730, 1210], [760, 1240], [780, 900], [800, 700], [840, 980], [870, 1050]], start, end);
  // 실내 PM2.5: 체육 뒤 상승 → 청정기로 하강, 창문 열 때 살짝 오름
  const pmIn = series([[540, 12], [620, 16], [640, 38], [650, 42], [660, 30], [680, 18], [700, 22], [720, 17],
    [760, 15], [780, 22], [800, 20], [840, 14], [870, 13]], start, end);
  const pm = series([[540, 18], [600, 22], [660, 30], [700, 41], [730, 50], [745, 52], [765, 35], [780, 33],
    [800, 31], [840, 26], [870, 24]], start, end);
  // kind: alert(환기 알림) | dust(실내 미세먼지 높음) | open(창문 열림) | close(창문 닫힘)
  //       purOn(공기청정기 켬) | purOff(공기청정기 끔)
  const events = [
    { id: 'e1', m: toMin('09:50'), kind: 'alert', title: '환기 알림', desc: 'CO₂ 1,060 ppm 기준 초과' },
    { id: 'e2', m: toMin('09:52'), kind: 'open', title: '창문 열림', desc: '실외 PM2.5 22 보통' },
    { id: 'e3', m: toMin('10:20'), kind: 'close', title: '창문 닫힘', desc: 'CO₂ 640 ppm 정상' },
    { id: 'd1', m: toMin('10:40'), kind: 'dust', title: '실내 미세먼지 높음', desc: '실내 PM2.5 38 기준 초과 (체육 수업 뒤)' },
    { id: 'd2', m: toMin('10:42'), kind: 'purOn', title: '공기청정기 켬', desc: '규칙 R1 · 풍량 강' },
    { id: 'd3', m: toMin('11:20'), kind: 'purOff', title: '공기청정기 끔', desc: '실내 PM2.5 18 정상' },
    { id: 'e4', m: toMin('11:40'), kind: 'alert', title: '환기 알림', desc: 'CO₂ 1,130 ppm 기준 초과' },
    { id: 'e5', m: toMin('11:42'), kind: 'purOn', title: '공기청정기 켬', desc: '실외 PM2.5 41 나쁨 → 창문 대신' },
    { id: 'e6', m: toMin('12:45'), kind: 'open', title: '창문 열림', desc: '실외 PM2.5 35로 회복' },
    { id: 'e7', m: toMin('13:20'), kind: 'close', title: '창문 닫힘', desc: 'CO₂ 700 ppm 정상' },
  ];
  return { start, end, co2: co2.list, pmIn: pmIn.list, pm: pm.list, co2At: co2.at, pmInAt: pmIn.at, events, demo: true };
})();

// 교실별 하루 기록 (지금은 모든 교실이 같은 시연 데이터)
export function getTrend(_roomId) {
  return DEMO;
}

// ─── 라이브: 서버 기록 → getTrend()와 같은 모양 ───
// trend: /api/trend 응답 (서버 SQLite, 10분 평균), history: /api/history 응답 (서버 SQLite). 최근 24시간만.
// m은 '어제 0시(한국 시간)'부터 센 분이라, 자정을 넘어도 그래프가 이어진다 (hm은 24로 나눈 나머지로 표시)
const HOUR = 3600_000;
const KST_MIN = 9 * 60;
// 장치 기록 → 화면 사건 종류
const LIVE_KIND = {
  'window:open': ['open', '창문 열림'], 'window:close': ['close', '창문 닫힘'],
  'purifier:on': ['purOn', '공기청정기 켬'], 'purifier:off': ['purOff', '공기청정기 끔'],
  'alert:co2': ['alert', '환기 알림'], 'alert:pm25': ['dust', '실내 미세먼지 높음'],
};
// 사건 결과의 '분 단위' 값은 알 수 없다 (추이는 10분 평균이라 몇 분짜리 변화가 평평하게 묻힌다).
// 그래서 라이브 사건은 알림에 기록된 값(최고)과 걸린 시간만 보여 준다
const unknownAt = () => NaN;

export function liveDay(trend, history, now = Date.now()) {
  const toMin = (t) => Math.floor(t / 60000) + KST_MIN;
  const base = Math.floor((toMin(now) - 1440) / 1440) * 1440;
  const m = (t) => toMin(t) - base;
  const from = now - 24 * HOUR;
  const points = (trend?.points ?? []).filter((p) => p.t >= from);
  const list = (k) => points.filter((p) => p[k] != null).map((p) => ({ m: m(p.t), v: p[k] }));
  const co2 = list('co2');
  const pmIn = list('pm25');
  const events = (history?.events ?? []).filter((e) => e.at >= from).reverse().flatMap((e) => {
    const k = LIVE_KIND[e.kind === 'alert' ? `alert:${e.metric}` : `${e.device}:${e.action}`];
    if (!k) return []; // 가상 센서 시작·정지 등
    const desc = e.kind === 'alert' ? alertText(e) : `${controlText(e).by}${e.by === 'auto' ? ' (Rule 엔진)' : ''}`;
    return [{ id: `h${e.id}`, m: m(e.at), kind: k[0], title: k[1], desc: e.sim ? `${desc} · 가상 센서` : desc, value: e.value ?? undefined }];
  });
  const start = m(from);
  const end = m(now);
  return { start, end, live: true, co2, pmIn, pm: list('outPm25'), co2At: unknownAt, pmInAt: unknownAt, events };
}

// 최근 hours시간만 크게 보기: 그래프에 넘길 시작 시각·눈금·자르는 함수
export function zoom(day, hours) {
  const start = Math.max(day.start, day.end - hours * 60);
  const step = hours > 6 ? 360 : 60;
  // step마다 눈금 (양끝에 가까우면 글자가 겹쳐서 뺀다)
  const ticks = [start];
  for (let t = Math.ceil(start / step) * step; t < day.end; t += step) if (t - start > step / 2 && day.end - t > step / 2) ticks.push(t);
  ticks.push(day.end);
  return {
    start, ticks,
    points: (list) => list.filter((p) => p.m >= start),
    periods: (list) => list.filter((p) => p.b >= start).map((p) => ({ ...p, a: Math.max(p.a, start) })),
  };
}

// 이벤트 → 기간 목록. 창문은 열림~닫힘, 청정기는 켬~(끔 또는 창문 열림 또는 하루 끝)
export function buildPeriods(events, end) {
  const out = [];
  let openAt = null;
  let purAt = null;
  for (const e of events) {
    if (e.kind === 'purOn' && purAt == null) purAt = e.m;
    if (e.kind === 'purOff' && purAt != null) { out.push({ kind: 'purifier', a: purAt, b: e.m }); purAt = null; }
    if (e.kind === 'open') {
      if (purAt != null) { out.push({ kind: 'purifier', a: purAt, b: e.m }); purAt = null; }
      if (openAt == null) openAt = e.m;
    }
    if (e.kind === 'close' && openAt != null) { out.push({ kind: 'window', a: openAt, b: e.m }); openAt = null; }
  }
  if (purAt != null) out.push({ kind: 'purifier', a: purAt, b: end, ongoing: true });
  if (openAt != null) out.push({ kind: 'window', a: openAt, b: end, ongoing: true });
  return out.sort((x, y) => x.a - y.a);
}

// 이벤트 → 사건.
// - 환기 알림(alert)에서 시작 → 창문 닫힘(close)에서 끝: 결과는 CO₂
// - 실내 미세먼지(dust)에서 시작 → 공기청정기 끔(purOff)에서 끝: 결과는 실내 PM2.5
// - 두 종류는 따로 센다. 공기청정기 동작은 열린 미세먼지 사건이 있으면 그쪽, 아니면 환기 사건에 붙인다
// - 같은 종류 알림이 또 오면 앞 사건은 그 사이에 기준 아래로 내려간 것이다 (서버는 충분히 내려간 뒤에만 새로 기록).
//   끝 시각은 값이 처음 내려간 때. 값으로 알 수 없으면 걸린 시간을 보여 주지 않는다
// at: { co2At, pmInAt } 시각별 값을 구하는 함수
const CLEAR = { alert: THRESHOLDS.co2Clear, dust: THRESHOLDS.indoorPm25Clear };
export function buildEpisodes(events, at) {
  const END = { alert: 'close', dust: 'purOff' };
  const valueOf = (type) => (type === 'dust' ? at.pmInAt : at.co2At);
  const out = [];
  const open = {};
  const finish = (type, end) => { open[type].end = end; out.push(open[type]); delete open[type]; };
  for (const e of events) {
    if (END[e.kind]) {
      const prev = open[e.kind];
      if (prev) {
        let end = null;
        for (let m = prev.start; m < e.m; m += 5) if (valueOf(e.kind)(m) < CLEAR[e.kind]) { end = m; break; }
        prev.settled = true;
        prev.endKnown = end != null;
        finish(e.kind, end ?? e.m);
      }
      open[e.kind] = { id: e.id, type: e.kind, start: e.m, steps: [e] };
      continue;
    }
    const type = (e.kind === 'purOn' || e.kind === 'purOff') && open.dust ? 'dust' : open.alert ? 'alert' : null;
    if (!type) continue; // 알림 없이 일어난 동작은 사건에 넣지 않음
    open[type].steps.push(e);
    if (e.kind === END[type]) finish(type, e.m);
  }
  out.push(...Object.values(open)); // 아직 진행 중
  out.sort((a, b) => a.start - b.start);
  return out.map((ep) => {
    const dust = ep.type === 'dust';
    const valueAt = dust ? at.pmInAt : at.co2At;
    const done = ep.end != null;
    let peak = valueAt(ep.start);
    for (let m = ep.start; m <= (ep.end ?? ep.start); m += 5) peak = Math.max(peak, valueAt(m));
    const usedPurifier = ep.steps.some((s) => s.kind === 'purOn');
    let title = '대응 중';
    if (ep.settled) title = '기준 아래로 내려감';
    else if (done) title = dust ? '실내 미세먼지를 공기청정기로 해결' : usedPurifier ? '실외가 나빠 공기청정기로 대응' : '환기로 해결';
    return {
      ...ep,
      done,
      title,
      metric: dust ? '실내 PM2.5' : 'CO₂',
      unit: dust ? '㎍/㎥' : 'ppm',
      from: ep.steps[0].value ?? peak, // 라이브는 알림에 기록된 값
      to: done ? valueAt(ep.end) : null,
      minutes: done && (!ep.settled || ep.endKnown) ? ep.end - ep.start : null,
    };
  });
}

// 기준 초과 시간(분): 10분 간격 값 중 기준 이상인 칸 수 × 10
export function minutesOver(list, threshold, step = 10) {
  return list.filter((p) => p.v >= threshold).length * step;
}

// 90 → '1시간 30분', 30 → '30분'
export const duration = (min) => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h}시간${m ? ` ${m}분` : ''}` : `${m}분`;
};

export const CO2_LIMIT = THRESHOLDS.co2High;
export const PM_LIMIT = THRESHOLDS.outdoorPm25Bad;
export const PM_IN_LIMIT = THRESHOLDS.indoorPm25Bad;
