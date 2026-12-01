// 사용자 앱 로그인 E2E (app/src/auth/authApi.js 규칙: 5번 틀리면 1분 잠금)
import { test, expect, appLogin, appLoginAsTeacher, openApp, goTab, DEMO_ACCOUNT } from '../fixtures/app.js'

test('시연 계정으로 로그인하면 홈이 보인다', async ({ page }) => {
  await appLoginAsTeacher(page) // 로그인 화면이 사라지고, 탭바와 홈(교실 선택)이 보여야 통과
})

test('아이디·비밀번호를 비우면 안내 문구가 뜬다', async ({ page }) => {
  await openApp(page)
  await page.getByRole('button', { name: '로그인', exact: true }).click()
  await expect(page.getByText('아이디와 비밀번호를 입력해 주세요.')).toBeVisible()
})

test('비밀번호가 틀리면 틀린 횟수를 알려 준다', async ({ page }) => {
  await appLogin(page, { pw: 'wrong-pw' })
  await expect(page.getByText('아이디 또는 비밀번호가 맞지 않아요. (5번 중 1번 틀림)')).toBeVisible()
  await expect(page.getByRole('button', { name: '로그인', exact: true })).toBeVisible()
})

test('5번 틀리면 잠기고, 맞는 비밀번호도 받지 않는다', async ({ page }) => {
  await openApp(page)
  await page.getByPlaceholder('아이디').fill(DEMO_ACCOUNT.id)
  const pw = page.getByPlaceholder('비밀번호')
  const submit = page.getByRole('button', { name: '로그인', exact: true })
  for (let i = 1; i <= 4; i++) {
    await pw.fill('wrong-pw')
    await submit.click()
    await expect(page.getByText(`(5번 중 ${i}번 틀림)`)).toBeVisible()
  }
  await pw.fill('wrong-pw')
  await submit.click()
  await expect(page.getByText(/여러 번 틀려서 잠시 잠갔어요/)).toBeVisible()

  await pw.fill(DEMO_ACCOUNT.pw)
  await submit.click()
  await expect(page.getByText(/여러 번 틀려서 잠시 잠갔어요/)).toBeVisible()
  await expect(submit).toBeVisible()
})

test('설정에서 로그아웃하면 로그인 화면으로 돌아간다', async ({ page }) => {
  await appLoginAsTeacher(page)
  await goTab(page, '설정')
  await page.getByRole('button', { name: '로그아웃' }).click()
  await expect(page.getByRole('button', { name: '로그인', exact: true })).toBeVisible()
})
