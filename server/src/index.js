// AirClass API 서버 (라즈베리파이 Docker 컨테이너에서 실행, nginx가 /api/ 로 연결)
// - POST /api/chat   : AirChat 대화 → Claude Haiku
// - GET  /api/health : 상태 확인 (키 설정 여부, 오늘 사용량)
// - GET  /api/outdoor: 실외 공기·날씨 (공공 API, outdoor.js)
// - POST /api/control: 공기청정기·창문 명령 (control.js)
// - POST /api/automation: AirChat 예약·반복 규칙 저장·실행 (automation.js)
// - GET  /api/live   : 라이브 모드 값 (live.js, 형태는 shared/live.js)
// - GET  /api/history: 제어 이력·알림 (history.js, ?days=1|7)
// - GET  /api/trend  : 최근 24시간 센서 추이 (trend.js, 같은 SQLite에 1분마다 저장)
// HTTP는 Node 기본 http 모듈, 장치 값은 mqtt.js(io7 브로커 구독)로 받는다.
import http from 'node:http';
import { chat, MODEL } from './chat.js';
import { getOutdoor } from './outdoor.js';
import { getLive, readOutdoorSensor, readRoomSensor } from './live.js';
import { outdoorStatus, pickOutdoorPm } from '../../shared/rules.js';
import { control } from './control.js';
import { createAutomation } from './automation.js';
import { createHistory, eventLog } from './history.js';
import { createTrend } from './trend.js';
import { getLast, isFresh, publishCommand, startMqtt } from './mqtt.js';

const PORT = Number(process.env.PORT || 3000);
const DAILY_LIMIT = Number(process.env.DAILY_LIMIT || 300); // 하루 최대 호출 수 (비용 안전장치)
const MAX_BODY = 32 * 1024; // 요청 본문 최대 크기
const MAX_MESSAGE = 300; // 메시지 최대 글자 수

// ── 하루 사용량 (한국 날짜 기준, 메모리에만 보관 → 재시작하면 0부터) ──
const todayKST = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' }); // 2026-11-23
let quota = { day: todayKST(), count: 0 };
function takeQuota() {
  const day = todayKST();
  if (quota.day !== day) quota = { day, count: 0 };
  if (quota.count >= DAILY_LIMIT) return false;
  quota.count += 1;
  return true;
}

// 사용자에게 보여도 되는 오류 (status + 한국어 메시지)
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function sendJson(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    // 맥에서 expo start로 개발할 때 라파 주소로 바로 붙을 수 있게 허용
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  });
  res.end(body === null ? undefined : JSON.stringify(body));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new HttpError(413, '요청이 너무 커요'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch {
        reject(new HttpError(400, 'JSON 형식이 아니에요'));
      }
    });
    req.on('error', reject);
  });
}

// 장치가 보고한 켜짐·열림. 1/0이 아니면 null(모름)
function deviceState(id) {
  const e = getLast(id);
  const v = id === 'purifier' ? e?.d.power : e?.d.open;
  return { online: isFresh(e), value: v === 1 ? true : v === 0 ? false : null, at: e?.at ?? 0 };
}
// DB를 못 열어도 나머지 API는 계속 돈다 (예약·기록만 503)
const DB_PATH = process.env.DB_PATH || 'airclass.db';
let history = null;
try {
  history = createHistory({ path: DB_PATH });
} catch (err) {
  console.error('[history] DB를 열지 못했어요:', err.message);
}
let trend = null;
try {
  trend = createTrend({ path: DB_PATH });
} catch (err) {
  console.error('[trend] DB를 열지 못했어요:', err.message);
}
let automation = null;
try {
  automation = createAutomation({
    path: DB_PATH, device: deviceState, pm: () => readRoomSensor()?.pm25 ?? null, publish: publishCommand,
    // 창문 열기 전 실외 공기 확인: 화면과 같은 규칙(실외 센서 → 공공 API)으로 고른다
    outdoor: async () => {
      const { api, weather } = await getOutdoor();
      return outdoorStatus(pickOutdoorPm({ sensor: readOutdoorSensor(), api, weather }).pm25);
    },
    sent: (device, action, by) => history?.sent(device, action, by),
  });
} catch (err) {
  console.error('[automation] DB를 열지 못했어요:', err.message);
}

const server = http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  try {
    if (req.method === 'OPTIONS') return sendJson(res, 204, null);

    if (req.method === 'GET' && pathname === '/api/health') {
      if (quota.day !== todayKST()) quota = { day: todayKST(), count: 0 };
      return sendJson(res, 200, {
        ok: true, model: MODEL, keySet: Boolean(process.env.ANTHROPIC_API_KEY),
        outdoorKeySet: Boolean(process.env.DATA_GO_KR_KEY),
        dbSet: Boolean(automation && history),
        trendSet: Boolean(trend),
        today: quota.count, dailyLimit: DAILY_LIMIT,
      });
    }

    if (req.method === 'GET' && pathname === '/api/outdoor') {
      return sendJson(res, 200, await getOutdoor()); // 공공 API 실패는 outdoor.js 안에서 null·stale로 처리
    }

    if (req.method === 'GET' && pathname === '/api/live') {
      return sendJson(res, 200, await getLive());
    }

    if (req.method === 'POST' && pathname === '/api/control') {
      const input = await readJson(req);
      const { status, body } = await control(input, {
        isOnline: (id) => isFresh(getLast(id)), publish: publishCommand,
      });
      if (status === 200) {
        history?.sent(input.device, input.action, 'user');
        automation?.manual(input.device); // 사람이 방금 누른 장치는 반복 규칙이 10분 동안 건너뜀
      }
      return sendJson(res, status, body);
    }

    if (req.method === 'POST' && pathname === '/api/automation') {
      if (!automation) throw new HttpError(503, '예약 저장소를 열 수 없어요');
      const { status, body } = await automation.handle(await readJson(req));
      return sendJson(res, status, body);
    }

    if (req.method === 'GET' && pathname === '/api/history') {
      if (!history) throw new HttpError(503, '기록 저장소를 열 수 없어요');
      const days = new URL(req.url, 'http://localhost').searchParams.get('days') === '7' ? 7 : 1;
      return sendJson(res, 200, { events: history.list(days) });
    }

    if (req.method === 'GET' && pathname === '/api/trend') {
      if (!trend) throw new HttpError(503, '추이 저장소를 열 수 없어요');
      return sendJson(res, 200, trend.get());
    }

    if (req.method === 'POST' && pathname === '/api/chat') {
      if (!process.env.ANTHROPIC_API_KEY) throw new HttpError(503, '서버에 API 키가 설정되지 않았어요');
      const body = await readJson(req);
      const message = typeof body.message === 'string' ? body.message.trim() : '';
      if (!message) throw new HttpError(400, '메시지가 비어 있어요');
      if (message.length > MAX_MESSAGE) throw new HttpError(400, `메시지는 ${MAX_MESSAGE}자 이내로 보내 주세요`);
      if (!takeQuota()) throw new HttpError(429, '오늘 AirChat 사용량을 모두 썼어요');
      // 시연 데이터 대화에는 실제 장치 기록을 섞지 않는다
      const log = body.context?.live === true && history ? (device) => eventLog(history.list(1), device) : undefined;
      const result = await chat({ message, history: body.history, context: body.context, log });
      return sendJson(res, 200, result);
    }

    throw new HttpError(404, '없는 주소예요');
  } catch (err) {
    if (err instanceof HttpError) return sendJson(res, err.status, { error: err.message });
    // Claude API 오류(키 오류, 크레딧 부족, 한도 초과 등)는 로그에만 자세히 남기고 앱에는 502로
    console.error(`[api] ${req.method} ${pathname} 실패:`, err.status ?? '', err.message);
    return sendJson(res, 502, { error: 'AI 응답을 받지 못했어요' });
  }
});

startMqtt(process.env, (dev, d) => { history?.onStatus(dev, d); trend?.onStatus(dev, d); }); // MQTT_URL이 없으면 건너뜀 (장치 값은 null)
if (automation) setInterval(() => automation.tick().catch((err) => console.error('[automation] 실행 오류:', err.message)), 1000);

server.listen(PORT, () => {
  console.log(`AirClass API :${PORT} · model ${MODEL} · key ${process.env.ANTHROPIC_API_KEY ? 'OK' : '없음'} · 하루 ${DAILY_LIMIT}회`);
});

// docker stop 시 바로 종료 (Node가 PID 1이면 SIGTERM을 직접 처리해야 함)
for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => {
    server.close(() => process.exit(0));
    server.closeAllConnections(); // 열려 있는 연결이 종료를 붙잡지 않게
  });
}
