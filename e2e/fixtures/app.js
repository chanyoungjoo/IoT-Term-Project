// 사용자 앱(웹 빌드) E2E 공통 준비물
// - 앱은 /app/ 아래에서 동작한다 (라즈베리파이 nginx와 같은 주소 구조)
// - AirChat 서버(/api/*)는 테스트에서 가짜 응답으로 바꾼다: 진짜 Claude를 부르면 돈이 들고 답이 매번 달라서
//   → 서버 "키 없음" 상태로 만들어, 앱의 기본 응답(모의 엔진)으로 항상 같은 답이 나오게 한다
// - 계정 값은 app/src/auth/authApi.js와 같은 시연 계정 (웹과 같은 값을 웹 파일에서 가져옴)
import { test as base, expect, DEMO_ACCOUNT } from './test.js'

export { expect, DEMO_ACCOUNT }

export const APP = '/app/'

export const test = base.extend({
  page: async ({ page }, use) => {
    await page.route('**/api/health', (r) => r.fulfill({ json: { ok: true, keySet: false } }))
    await page.route('**/api/chat', (r) => r.fulfill({ json: {} })) // 형식이 달라서 앱이 기본 응답으로 대신함
    await use(page)
  },
})

// 앱을 열고 로그인 화면이 준비될 때까지 기다림 (스플래시가 끝나야 눌림)
export async function openApp(page) {
  await page.goto(APP)
  await expect(page.getByRole('button', { name: '로그인', exact: true })).toBeVisible()
}

export async function appLogin(page, { id = DEMO_ACCOUNT.id, pw = DEMO_ACCOUNT.pw } = {}) {
  await openApp(page)
  await page.getByPlaceholder('아이디').fill(id)
  await page.getByPlaceholder('비밀번호').fill(pw)
  await page.getByRole('button', { name: '로그인', exact: true }).click()
}

// 로그인 후 로그인 화면이 사라지고 탭바가 보일 때까지
export async function appLoginAsTeacher(page) {
  await appLogin(page)
  await expect(page.getByRole('button', { name: '로그인', exact: true })).toHaveCount(0)
  await expect(page.getByRole('tab', { name: '홈' })).toBeVisible()
  await expect(visible(TAB_READY.홈(page))).toBeVisible()
}

// 탭 이동: 누른 뒤 그 화면의 제목이 보일 때까지 기다림
// (react-native-web 탭바는 선택 상태를 aria 속성으로 내보내지 않아서 화면 제목으로 확인)
const TAB_READY = {
  홈: (page) => page.getByRole('button', { name: /^교실 선택/ }),
  제어: (page) => page.getByRole('heading', { name: '장치 제어', exact: true }),
  AirChat: (page) => page.getByRole('heading', { name: 'AirChat', exact: true }),
  기록: (page) => page.getByRole('heading', { name: '오늘의 공기 기록', exact: true }),
  설정: (page) => page.getByRole('heading', { name: '설정', exact: true }),
}
export async function goTab(page, name) {
  await page.getByRole('tab', { name }).click()
  await expect(visible(TAB_READY[name](page))).toBeVisible()
}

// 지금 보이는 요소만 (탭 화면이 숨은 채로 남아 있을 수 있음)
export const visible = (locator) => locator.filter({ visible: true })
