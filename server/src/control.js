// POST /api/control : 웹·앱 버튼 → 장치 명령 (MQTT.md 5번), 가상 센서 시작·정지 (8-1번). { device, action }
// shortcut: 주소를 아는 누구나 조작할 수 있다 (팀만 쓰는 시연용). 팀 밖에 공개하면 서버 로그인을 먼저 붙인다

const ACTIONS = { purifier: ['on', 'off'], window: ['open', 'close'] };

export const allowed = (device, action) => Object.hasOwn(ACTIONS, device) && ACTIONS[device].includes(action);
// 사람이 정한 명령 (버튼, 예약). 실패하면 reject
export const sendCommand = (publish, device, action) =>
  publish(`iot3/${device}/cmd/${device}/fmt/json`, JSON.stringify({ d: { [device]: action, by: 'user' } }));

// isOnline(device) → boolean, publish(topic, payload) → Promise (브로커에 못 보내면 reject)
// return { status, body }
export async function control(body, { isOnline, publish }) {
  const fail = (status, error) => ({ status, body: { error } });
  const { device, action } = body ?? {};
  // 가상 센서는 진짜 센서가 끊겼을 때 쓰는 것이라 장치 연결을 확인하지 않는다. 예약(allowed)에는 넣지 않는다
  const sim = device === 'sim' && ['start', 'stop'].includes(action);
  if (!sim && !allowed(device, action)) return fail(400, '할 수 없는 동작이에요');
  if (!sim && !isOnline(device)) return fail(409, '장치 연결이 끊겨 있어요');

  try {
    if (sim) await publish('iot3/indoor/cmd/sim/fmt/json', JSON.stringify({ d: { sim: action, by: 'user' } }));
    else await sendCommand(publish, device, action);
  } catch (err) {
    console.error('[control] 전송 실패:', err.message);
    return fail(503, '명령을 보내지 못했어요. 잠시 뒤 다시 눌러 주세요');
  }
  console.log(`[control] ${device} ${action}`);
  return { status: 200, body: { ok: true } }; // 보냈다는 뜻일 뿐. 실제로 움직였는지는 /api/live의 장치 상태로 확인한다
}
