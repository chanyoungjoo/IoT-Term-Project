// GET /api/live : 웹·앱 라이브 모드가 5초마다 받아 가는 값. 형태는 shared/live.js 상단 주석을 따른다.
// 지금은 실외 공공 API(outdoor.js 캐시)만 실제 값이고, MQTT로 받을 값(실내 센서·팬·창문·실외 센서)은 null이다.
// MQTT를 연결하면 아래 read* 함수만 최신 값을 돌려주게 바꾸면 된다.
import { getOutdoor } from './outdoor.js';

// 교실 정보 (고정값). TODO: io7 장치 등록 정보나 설정 파일에서 읽도록 바꿀 위치
const ROOM = { id: 'mini-1', name: '미니어처 교실', floor: '1', teacher: null };

// ── MQTT 연결 전 자리 (null = 센서 미연결) ──
// TODO(MQTT): 실내 센서 최신 값 { pm25, co2, temperature, humidity, measuredAt }
export const readRoomSensor = () => null;
// TODO(MQTT): 실외 센서 최신 값 { pm25, humidity, online, measuredAt }
export const readOutdoorSensor = () => null;
// TODO(MQTT): 공기청정기 상태 { id, roomId, online, power, mode, speed, filterLife, lastAction }
export const readPurifier = () => null;
// TODO(MQTT): 창문 상태 { id, roomId, online, open, lastAction }
export const readWindow = () => null;

export async function getLive() {
  const { api, weather } = await getOutdoor(); // 캐시를 쓰므로 5초마다 불려도 공공 API는 캐시 시간에 한 번만 호출
  return {
    room: { ...ROOM, sensor: readRoomSensor() },
    outdoor: { sensor: readOutdoorSensor(), api, weather },
    purifier: readPurifier(),
    window: readWindow(),
  };
}
