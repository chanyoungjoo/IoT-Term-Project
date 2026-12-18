// io7 클라우드 브로커 구독: 장치마다 마지막 값(d)과 받은 시각을 기억한다.
// 장치 ID·토픽·필드는 MQTT.md 2·4번, 끊김 기준(15초)은 6번을 따른다. 화면용 변환은 live.js가 한다.
// 접속 정보(MQTT_URL·MQTT_USER·MQTT_PASS)가 없거나 브로커가 끊겨도 서버는 죽지 않고, 값만 null이 된다.
import mqtt from 'mqtt';

export const DEVICES = ['indoor', 'outdoorpm', 'window', 'purifier'];
export const OFFLINE_MS = 15_000; // 5초 주기 × 3

const STATUS_TOPIC = /^iot3\/([a-z0-9]+)\/evt\/status\/fmt\/json$/;
const last = new Map(); // 장치 ID → { d, at }
let client = null;

// 메시지 하나 기록. 약속에 없는 토픽·장치, JSON이 아니거나 d가 없는 메시지는 버린다 (false).
export function record(topic, payload, now = Date.now()) {
  const m = STATUS_TOPIC.exec(topic);
  if (!m || !DEVICES.includes(m[1])) return false;
  let d;
  try {
    d = JSON.parse(payload.toString()).d;
  } catch {
    return false;
  }
  if (!d || typeof d !== 'object' || Array.isArray(d)) return false;
  // 가상 센서(sim: 1)가 켜져 있는 동안 진짜 센서 값은 버린다 (MQTT.md 8-1번)
  const prev = last.get(m[1]);
  if (prev?.d.sim === 1 && isFresh(prev, now) && !('sim' in d)) return false;
  last.set(m[1], { d, at: now });
  return true;
}

// 한 번도 받은 적 없으면 null
export const getLast = (devId) => last.get(devId) ?? null;
export const isFresh = (entry, now = Date.now()) => Boolean(entry) && now - entry.at <= OFFLINE_MS;
export const clearForTest = () => last.clear();

// 명령 보내기. 끊긴 동안 쌓였다가 나중에 창문이 갑자기 움직이지 않게, 연결돼 있을 때만 보낸다.
export async function publishCommand(topic, payload) {
  if (!client?.connected) throw new Error('브로커에 연결돼 있지 않아요');
  await client.publishAsync(topic, payload);
}

// onStatus(장치 ID, d): 받아들인 status 이벤트마다 부른다 (제어 이력·알림 기록, history.js)
export function startMqtt(env = process.env, onStatus = () => {}) {
  const { MQTT_URL, MQTT_USER, MQTT_PASS } = env;
  if (!MQTT_URL) {
    console.log('[mqtt] MQTT_URL이 없어 장치 값 없이 실행해요');
    return null;
  }
  client = mqtt.connect(MQTT_URL, {
    username: MQTT_USER,
    password: MQTT_PASS,
    reconnectPeriod: 5000, // 끊기면 5초마다 다시 접속
    connectTimeout: 10_000,
  });
  client.on('connect', () => {
    console.log(`[mqtt] 접속: ${MQTT_URL}`); // 비밀번호는 로그에 남기지 않는다
    client.subscribe(DEVICES.map((id) => `iot3/${id}/evt/status/fmt/json`), (err, granted) => {
      if (err) return console.error('[mqtt] 구독 실패:', err.message);
      const denied = granted?.filter((g) => g.qos === 128).map((g) => g.topic) ?? [];
      if (denied.length) console.error('[mqtt] 구독 거부 (계정 권한 확인):', denied.join(', '));
    });
  });
  client.on('message', (topic, payload) => {
    if (!record(topic, payload)) return;
    const dev = topic.split('/')[1];
    try { onStatus(dev, getLast(dev).d); } catch (err) { console.error('[history] 기록 실패:', err.message); }
  });
  client.on('error', (err) => console.error('[mqtt] 오류:', err.message));
  client.on('offline', () => console.warn('[mqtt] 브로커 연결 끊김, 다시 접속 시도 중'));
  return client;
}
