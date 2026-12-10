// AirClass 공용 더미 데이터 (웹·앱 공통)
// 나중에 라즈베리파이 FastAPI 응답으로 교체할 예정이므로, 필드 이름을 API 응답 형태와 맞춰 둔다.

// ─────────────────────────────────────────────
// 기본 정보
// ─────────────────────────────────────────────
export const school = {
  name: '○○초등학교',
  building: '본관',
  updatedAt: '2026-11-10T09:51:00+09:00', // 화면의 "오전 9:51 기준"
};

export const FLOORS = [
  { id: '1', label: '1층' },
  { id: '2', label: '2층' },
  { id: '3', label: '3층' },
  { id: 's', label: '특별실' },
];

// ─────────────────────────────────────────────
// 교실 24개
// [id, 이름, 층, PM2.5, CO₂, 담임]
// 기본 상태: 정상 20 / 주의 3 (1-3, 2-2, 컴퓨터실) / 경고 1 (2-4)
// ─────────────────────────────────────────────
const ROOM_ROWS = [
  ['1-1', '1학년 1반', '1', 14, 720, '박지민'], ['1-2', '1학년 2반', '1', 17, 810, '최유나'],
  ['1-3', '1학년 3반', '1', 21, 1040, '정하늘'], ['1-4', '1학년 4반', '1', 12, 690, '강도윤'],
  ['1-5', '1학년 5반', '1', 19, 760, '윤서아'], ['1-6', '1학년 6반', '1', 16, 840, '임준호'],
  ['2-1', '2학년 1반', '2', 15, 880, '한소율'], ['2-2', '2학년 2반', '2', 18, 1180, '이지은'],
  ['2-3', '2학년 3반', '2', 13, 930, '오민재'], ['2-4', '2학년 4반', '2', 41, 890, '서예린'],
  ['2-5', '2학년 5반', '2', 22, 790, '신태양'], ['2-6', '2학년 6반', '2', 11, 650, '권나래'],
  ['3-1', '3학년 1반', '3', 16, 770, '조은우'], ['3-2', '3학년 2반', '3', 20, 820, '배수빈'],
  ['3-3', '3학년 3반', '3', 14, 700, '황지호'], ['3-4', '3학년 4반', '3', 18, 910, '송하린'],
  ['3-5', '3학년 5반', '3', 12, 680, '안시우'], ['3-6', '3학년 6반', '3', 17, 750, '유다은'],
  ['s-1', '과학실', 's', 15, 610, null], ['s-2', '음악실', 's', 13, 580, null],
  ['s-3', '컴퓨터실', 's', 19, 1020, null], ['s-4', '도서실', 's', 10, 540, null],
  ['s-5', '미술실', 's', 16, 640, null], ['s-6', '강당', 's', 21, 700, null],
];

export const rooms = ROOM_ROWS.map(([id, name, floor, pm25, co2, teacher], i) => ({
  id,
  name,
  floor,
  teacher, // null이면 공용 교실
  sensor: {
    pm25,
    co2,
    // 2학년 2반은 디자인 기준값(24.0℃, 45%)에 맞춤, 나머지는 자연스러운 범위로 생성
    temperature: id === '2-2' ? 24.0 : Number((22.8 + (i % 5) * 0.4).toFixed(1)),
    humidity: id === '2-2' ? 45 : 40 + ((i * 3) % 12),
    measuredAt: school.updatedAt,
  },
}));

// ─────────────────────────────────────────────
// 공기청정기 (교실당 1대)
// mode: 'auto' | 'manual', speed: 0 약 / 1 중 / 2 강 / 3 터보
// ─────────────────────────────────────────────
export const SPEEDS = ['약', '중', '강', '터보'];

export const purifiers = rooms.map((r) => ({
  id: `AP-${r.id.toUpperCase()}`,
  roomId: r.id,
  online: r.id !== '3-5', // 3학년 5반은 연결 끊김 상태 (장치 제어 화면 시연용)
  power: r.id === '2-4' || r.id === '1-3',
  mode: r.id === '1-3' ? 'manual' : 'auto',
  speed: r.id === '2-4' ? 2 : 1,
  filterLife: 30 + ((ROOM_ROWS.findIndex((x) => x[0] === r.id) * 37) % 68), // %
  lastAction:
    r.id === '2-4' ? '09:32 규칙 1로 자동 가동'
    : r.id === '1-3' ? '09:15 수동으로 풍량 중'
    : r.id === '3-5' ? '09:39 연결 끊김'
    : '어제 16:30 절전 대기',
}));

// ─────────────────────────────────────────────
// 창문 (교실당 1개, 축소 모형에서는 서보모터로 여닫음)
// 반자동: Rule 엔진은 열기·닫기를 추천만 하고, 실행은 앱·웹에서 사람이 버튼을 눌러서 한다.
// online: 제어 노드 연결 상태 (공기청정기와 같은 ESP32 제어 노드를 씀)
// ─────────────────────────────────────────────
const OPEN_WINDOWS = ['1-1', '2-5', '3-2'];

export const windows = rooms.map((r) => ({
  id: `WD-${r.id.toUpperCase()}`,
  roomId: r.id,
  online: r.id !== '3-5',
  open: OPEN_WINDOWS.includes(r.id),
  lastAction:
    r.id === '2-5' ? '09:45 신태양 선생님: 앱에서 열기'
    : OPEN_WINDOWS.includes(r.id) ? '09:20 담임: 앱에서 열기'
    : r.id === '3-5' ? '09:39 연결 끊김'
    : '08:50 닫힘',
}));

// ─────────────────────────────────────────────
// 실외 미세먼지
// sensor: 학교 앞 실외 센서 / api: 공공 API(측정소)
// ─────────────────────────────────────────────
export const outdoor = {
  sensor: { pm25: 28, humidity: 55, online: true, measuredAt: school.updatedAt },
  // 서버 GET /api/outdoor의 api·weather와 같은 형태 (shared/live.js 상단 주석)
  api: { pm25: 27, pm10: 41, pm25Flag: null, pm10Flag: null, station: '○○동 측정소', measuredAt: '2026-11-10T00:11:00.000Z', ageMinutes: 40 },
  // 날씨 (기상청 초단기실황). rainType: 0 없음, 1 비, 2 비/눈, 3 눈, 5 빗방울, 6 빗방울눈날림, 7 눈날림
  weather: { temperature: 8.4, humidity: 55, windSpeed: 2.1, windDir: 270, rain1h: 0, rainType: 0, observedAt: '2026-11-10T00:00:00.000Z' },
  // 시간대별 값 (과거 5시간 측정 + 현재 + 미래 5시간 예측)
  // ※ 예측(ML)은 이번 구현 범위에서 제외 → 화면에는 "향후 확장" 표시와 함께 더미로만 사용
  history: [16, 19, 21, 24, 26],
  now: 28,
  forecast: [38, 52, 60, 51, 35], // +1h ~ +5h
  // 어제 10시 ~ 지금(오전 9:51), 1시간 간격 24개. 교실 추이(roomHistory24h)와 같은 시간축.
  // 마지막 6개는 history + now와 같다.
  history24h: [22, 25, 28, 30, 29, 27, 24, 21, 19, 17, 15, 14, 13, 12, 12, 13, 14, 15, 16, 19, 21, 24, 26, 28],
};

// ─────────────────────────────────────────────
// 2학년 2반 24시간 추이 (교실 상세 화면)
// 어제 10시 ~ 지금(오전 9:51), 1시간 간격 24개
// ─────────────────────────────────────────────
export const roomHistory24h = {
  '2-2': {
    co2: [820, 960, 1040, 980, 890, 760, 620, 540, 500, 480, 470, 460, 450, 450, 440, 440, 450, 460, 470, 520, 680, 870, 1020, 1180],
    pm25: [16, 18, 21, 19, 17, 15, 14, 13, 12, 12, 11, 11, 10, 10, 10, 11, 11, 12, 13, 14, 15, 17, 18, 18],
  },
};

// ─────────────────────────────────────────────
// 실시간 알림
// tag: '경고' | '주의' | '제어'
// ─────────────────────────────────────────────
export const alerts = [
  { id: 'a1', tag: '경고', roomId: '2-4', text: '2학년 4반 PM2.5 41. 공기청정기를 자동으로 켰어요.', time: '09:32' },
  { id: 'a2', tag: '주의', roomId: '2-2', text: '2학년 2반 CO₂ 1,180ppm. 담임 선생님께 환기 권장 알림을 보냈어요.', time: '09:28' },
  { id: 'a3', tag: '제어', roomId: '1-3', text: '1학년 3반 공기청정기 풍량을 중으로 바꿨어요.', time: '09:15' },
];

// ─────────────────────────────────────────────
// 알림 이력 (관리자 웹 '알림 이력' 화면, 최신순)
// status: 'auto'(규칙이 자동 처리) | 'done'(사람이 대응) | 'open'(아직 아무도 확인 안 함)
// metric: 추이 그래프에 쓸 수치 ('pm25' | 'co2' | null), trend: 알림 전후 6개 값
// steps: 알림 뒤에 일어난 일. pending: true면 아직 일어나지 않은 단계
// ─────────────────────────────────────────────
export const alertHistory = [
  {
    id: 'h1', day: '오늘', time: '09:32', roomId: '2-4', tag: '경고', status: 'auto',
    text: 'PM2.5 41㎍/㎥ (기준 35)', action: '공기청정기 자동 가동 (풍량 강)',
    metric: 'pm25', trend: [18, 20, 24, 31, 38, 41],
    steps: [
      { time: '09:32', text: 'PM2.5가 41로 기준을 넘었어요' },
      { time: '09:32', text: '규칙 1에 따라 공기청정기를 강으로 켰어요' },
      { time: '09:51', text: '공기청정기 가동 중, 수치가 내려가는지 지켜보는 중' },
    ],
  },
  {
    id: 'h2', day: '오늘', time: '09:28', roomId: '2-2', tag: '주의', status: 'open',
    text: 'CO₂ 1,180ppm (기준 1,000)', action: '담임 선생님께 환기 알림 보냄',
    metric: 'co2', trend: [620, 680, 870, 1020, 1150, 1180],
    steps: [
      { time: '09:28', text: 'CO₂가 1,180ppm으로 기준을 넘었어요' },
      { time: '09:28', text: '이지은 선생님께 환기 알림을 보냈어요' },
      { time: '-', text: '아직 확인하지 않았어요', pending: true },
    ],
  },
  {
    id: 'h3', day: '오늘', time: '09:20', roomId: '1-3', tag: '주의', status: 'done',
    text: 'CO₂ 1,040ppm (기준 1,000)', action: '정하늘 선생님이 알림 확인 (09:24)',
    metric: 'co2', trend: [700, 780, 900, 1010, 1030, 1040],
    steps: [
      { time: '09:20', text: 'CO₂가 1,040ppm으로 기준을 넘었어요' },
      { time: '09:20', text: '정하늘 선생님께 환기 알림을 보냈어요' },
      { time: '09:24', text: '정하늘 선생님이 알림을 확인했어요' },
    ],
  },
  {
    id: 'h4', day: '오늘', time: '09:15', roomId: '1-3', tag: '제어', status: 'done',
    text: '공기청정기 풍량을 중으로 변경', action: '김민수 주무관 수동 변경',
    metric: null, trend: null,
    steps: [{ time: '09:15', text: '김민수 주무관이 웹에서 풍량을 중으로 바꿨어요' }],
  },
  {
    id: 'h5', day: '오늘', time: '08:47', roomId: 's-3', tag: '주의', status: 'open',
    text: 'CO₂ 1,020ppm (기준 1,000)', action: '환기 권장 (공용 교실이라 담임 없음)',
    metric: 'co2', trend: [640, 720, 830, 950, 1000, 1020],
    steps: [
      { time: '08:47', text: 'CO₂가 1,020ppm으로 기준을 넘었어요' },
      { time: '08:47', text: '공용 교실이라 담임 알림 대신 환기 권장만 했어요' },
      { time: '-', text: '행정실 확인이 필요해요', pending: true },
    ],
  },
  {
    id: 'h6', day: '어제', time: '15:40', roomId: '3-2', tag: '경고', status: 'auto',
    text: 'PM2.5 38㎍/㎥ (기준 35)', action: '공기청정기 자동 가동, 16:05 정상',
    metric: 'pm25', trend: [22, 27, 33, 38, 30, 21],
    steps: [
      { time: '15:40', text: 'PM2.5가 38로 기준을 넘었어요' },
      { time: '15:40', text: '규칙 1에 따라 공기청정기를 켰어요' },
      { time: '16:05', text: 'PM2.5 21로 정상으로 돌아왔어요' },
    ],
  },
  {
    id: 'h7', day: '어제', time: '13:10', roomId: '2-2', tag: '주의', status: 'done',
    text: 'CO₂ 1,090ppm (기준 1,000)', action: '이지은 선생님이 창문 열기 (13:14)',
    metric: 'co2', trend: [800, 900, 1000, 1090, 870, 720],
    steps: [
      { time: '13:10', text: 'CO₂가 1,090ppm으로 기준을 넘었어요' },
      { time: '13:10', text: '이지은 선생님께 환기 알림을 보냈어요' },
      { time: '13:14', text: '이지은 선생님이 앱에서 창문을 열었어요' },
      { time: '13:40', text: 'CO₂ 720ppm으로 정상으로 돌아왔어요' },
    ],
  },
  {
    id: 'h8', day: '어제', time: '11:02', roomId: null, tag: '제어', status: 'auto',
    text: '실외 PM2.5 41로 나쁨', action: 'CO₂ 높은 교실 3곳은 환기 대신 공기청정기 가동',
    metric: null, trend: null,
    steps: [
      { time: '11:02', text: '실외 PM2.5가 41로 나빠졌어요' },
      { time: '11:02', text: '규칙 3에 따라 CO₂가 높은 교실 3곳은 창문 대신 공기청정기를 켰어요' },
    ],
  },
];

// ─────────────────────────────────────────────
// 시연용 시나리오 (관리자 웹의 "시연용 시나리오" 버튼)
// 기본 데이터 위에 덮어쓸 값만 적는다.
// ─────────────────────────────────────────────
export const scenarios = {
  base: { label: '처음 상태', roomPatch: {}, outdoorPatch: {}, newAlerts: [] },
  pm: {
    label: '미세먼지 상승',
    roomPatch: { '2-5': { pm25: 47 } },
    outdoorPatch: {},
    newAlerts: [{ id: 's-pm', tag: '경고', roomId: '2-5', text: '2학년 5반 PM2.5 47. 공기청정기를 자동으로 켰어요.', time: '09:51' }],
  },
  co2: {
    label: 'CO₂ 상승',
    roomPatch: { '2-1': { co2: 1240 }, '2-3': { co2: 1090 } },
    outdoorPatch: {},
    newAlerts: [
      { id: 's-co2a', tag: '주의', roomId: '2-1', text: '2학년 1반 CO₂ 1,240ppm. 실외 공기가 양호해 환기 권장 알림을 보냈어요.', time: '09:51' },
      { id: 's-co2b', tag: '주의', roomId: '2-3', text: '2학년 3반 CO₂ 1,090ppm. 환기 권장 알림을 보냈어요.', time: '09:51' },
    ],
  },
  outdoorBad: {
    label: '실외 악화',
    roomPatch: {},
    outdoorPatch: { sensor: { pm25: 41 }, api: { pm25: 39 } },
    newAlerts: [
      { id: 's-out', tag: '제어', roomId: null, text: '실외 PM2.5가 41로 나빠졌어요. CO₂가 높은 교실은 환기 대신 공기청정기를 가동했어요.', time: '09:51' },
    ],
  },
};

// ─────────────────────────────────────────────
// 사용자 앱 홈 3가지 상태 (앱 디자인 기준값)
// ─────────────────────────────────────────────
export const appHomeStates = {
  // windowOpen: 시연 시작 시 창문 상태 (실외 나쁨은 열려 있는 상태에서 닫기 추천을 보여 주려고 열림)
  normal: { roomId: '2-2', sensor: { pm25: 12, co2: 620, temperature: 23.5, humidity: 46 }, outdoorPm25: 18, windowOpen: false },
  co2: { roomId: '2-2', sensor: { pm25: 18, co2: 1180, temperature: 24.0, humidity: 45 }, outdoorPm25: 28, windowOpen: false },
  outdoorBad: { roomId: '2-2', sensor: { pm25: 22, co2: 1080, temperature: 24.3, humidity: 43 }, outdoorPm25: 58, windowOpen: true },
};

// 사용자 앱 로그인 사용자 (더미)
export const currentTeacher = { name: '이지은', roomIds: ['2-2', 's-1'], defaultRoomId: '2-2' };
export const currentAdmin = { name: '김민수', role: '주무관', org: '○○초등학교 행정실' };

// 교실별 24시간 추이. 2학년 2반 외에는 2학년 2반 곡선을 현재값 비율로 늘이거나 줄여 만든다.
// shortcut: 실제 기록이 아닌 모양만 비슷한 더미, FastAPI 연결 시 서버 기록으로 교체
export function historyFor(room) {
  if (roomHistory24h[room.id]) return roomHistory24h[room.id];
  const base = roomHistory24h['2-2'];
  return {
    co2: base.co2.map((v) => Math.round((v * room.sensor.co2) / 1180)),
    pm25: base.pm25.map((v) => Math.round((v * room.sensor.pm25) / 18)),
  };
}

// ─────────────────────────────────────────────
// 장치 제어 기록 (최신순)
// by: 'auto'(규칙) | 'manual'(사람), rule: 적용된 규칙 번호, roomId null이면 여러 교실
// ─────────────────────────────────────────────
export const controlLog = [
  { id: 'w1', time: '09:48', roomId: '2-2', device: '창문', action: '창문 열기 추천 (CO₂ 1,180ppm, 실외 양호)', by: 'auto', rule: 2 },
  { id: 'w2', time: '09:45', roomId: '2-5', device: '창문', action: '앱에서 창문 열기 (추천 실행)', by: 'manual', who: '신태양 선생님' },
  { id: 'c1', time: '09:32', roomId: '2-4', device: '공기청정기', action: '꺼짐에서 가동, 풍량 강', by: 'auto', rule: 1, detail: '오늘 09:32, PM2.5 41' },
  { id: 'c2', time: '09:28', roomId: '2-2', device: '환기 알림', action: '담임 선생님께 환기 권장 알림 발송', by: 'auto', rule: 2, detail: '오늘 09:28, CO₂ 1,180ppm, 실외 28' },
  { id: 'c3', time: '09:15', roomId: '1-3', device: '공기청정기', action: '풍량을 중으로 변경', by: 'manual', who: '김민수 주무관' },
  { id: 'c4', time: '08:40', roomId: null, device: '공기청정기', action: '정상 교실 20곳을 절전 대기로 전환', by: 'auto', rule: 5 },
  { id: 'c5', time: '08:12', roomId: '2-2', device: '공기청정기', action: '꺼짐에서 가동, 풍량 중', by: 'manual', who: '이지은 선생님' },
  { id: 'c6', time: '어제 16:30', roomId: '2-2', device: '공기청정기', action: '절전 대기로 전환', by: 'auto', rule: 5, detail: '어제 16:30' },
  { id: 'c7', time: '어제 13:05', roomId: '2-2', device: '공기청정기', action: '풍량 중에서 강', by: 'manual', who: '이지은 선생님' },
];

// 자동 제어 규칙 설명 (장치 제어 화면, 앱 설정)
// 규칙 4(ML 예측)는 이번 범위에서 빠져서 목록에 없다. 번호는 제안서와 맞추려고 그대로 둔다 (1·2·3·5).
export const RULES = [
  { id: 1, title: '실내 PM2.5 35 이상', desc: '공기청정기 켜기, 35 아래면 끄기' },
  { id: 2, title: 'CO₂ 1,000ppm 이상, 실외 양호', desc: '창문 열기 추천, 앱에서 눌러서 실행' },
  { id: 3, title: 'CO₂ 1,000ppm 이상, 실외 나쁨', desc: '창문 닫기 추천, 공기청정기 가동' },
  { id: 5, title: '모든 수치 정상', desc: '공기청정기 절전 대기' },
];
