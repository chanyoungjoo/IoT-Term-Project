// GET /api/live : 웹·앱 라이브 모드가 1초마다 받아 가는 값. 형태는 shared/live.js 상단 주석을 따른다.
// 실외 공공 API는 outdoor.js 캐시, 장치 값은 mqtt.js가 기억한 마지막 값을 MQTT.md 7번 매핑대로 바꿔서 쓴다.
import { getOutdoor } from './outdoor.js';
import { getLast, isFresh } from './mqtt.js';

// 교실 정보 (고정값). TODO: io7 장치 등록 정보나 설정 파일에서 읽도록 바꿀 위치
const ROOM = { id: 'mini-1', name: '미니어처 교실', floor: '1', teacher: null };

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null); // 없는 값은 추측하지 않고 null
const iso = (t) => new Date(t).toISOString();

// 실내 센서(indoor): 15초 넘게 소식이 없으면 null
export function readRoomSensor(now = Date.now()) {
  const e = getLast('indoor');
  if (!isFresh(e, now)) return null;
  const { d } = e;
  return { pm25: num(d.pm25), co2: num(d.co2), temperature: num(d.temperature), humidity: num(d.humidity), measuredAt: iso(e.at) };
}

// 실외 센서(outdoorpm): 끊기면 null → 판정은 공공 API 값으로 대신 (rules.js pickOutdoorPm)
export function readOutdoorSensor(now = Date.now()) {
  const e = getLast('outdoorpm');
  if (!isFresh(e, now)) return null;
  return { pm25: num(e.d.pm25), humidity: num(e.d.humidity), online: true, measuredAt: iso(e.at) }; // 진짜 보드는 습도를 보내지 않아 null, 가상 센서만 보낸다
}

// 공기청정기(purifier): 받은 적 없으면 null, 끊기면 마지막 값 + online:false
export function readPurifier(now = Date.now()) {
  const e = getLast('purifier');
  if (!e) return null;
  return { id: 'purifier', roomId: ROOM.id, online: isFresh(e, now), power: e.d.power === 1, mode: null, speed: null, filterLife: null, lastAction: null };
}

// 창문(window): 받은 적 없으면 null, 끊기면 마지막 값 + online:false
export function readWindow(now = Date.now()) {
  const e = getLast('window');
  if (!e) return null;
  return { id: 'window', roomId: ROOM.id, online: isFresh(e, now), open: e.d.open === 1, lastAction: null };
}

export async function getLive(now = Date.now()) {
  const { api, weather } = await getOutdoor(); // 캐시를 쓰므로 1초마다 불려도 공공 API는 캐시 시간에 한 번만 호출
  return {
    room: { ...ROOM, sensor: readRoomSensor(now) },
    outdoor: { sensor: readOutdoorSensor(now), api, weather },
    purifier: readPurifier(now),
    window: readWindow(now),
    virtual: isFresh(getLast('indoor'), now) && getLast('indoor').d.sim === 1, // 가상 센서 값인지 (화면에 표시)
  };
}
