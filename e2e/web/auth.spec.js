// 로그인·접근 제한 E2E
// 시연 계정 규칙(web/src/auth/authApi.js): 5번 틀리면 1분 잠금, 로그인 안 하면 로그인 화면으로 보냄
import { test, expect, login, loginAsAdmin, DEMO_ACCOUNT } from '../fixtures/test.js'

test.describe('로그인', () => {
  test('시연 계정으로 로그인하면 대시보드로 간다', async ({ page }) => {
    await loginAsAdmin(page)
    await expect(page).toHaveURL('/')
    await expect(page.getByRole('navigation', { name: '주 메뉴' })).toBeVisible()
  })

  test('아이디·비밀번호를 비우면 안내 문구가 뜬다', async ({ page }) => {
    await login(page, { id: '', pw: '' })
    await expect(page.getByText('아이디와 비밀번호를 입력해 주세요.')).toBeVisible()
    await expect(page).toHaveURL(/\/login$/)
  })

  test('비밀번호가 틀리면 틀린 횟수를 알려 준다', async ({ page }) => {
    await login(page, { pw: 'wrong-pw' })
    await expect(page.getByText('아이디 또는 비밀번호가 맞지 않아요. (5번 중 1번 틀림)')).toBeVisible()
    await expect(page).toHaveURL(/\/login$/)
  })

  test('5번 틀리면 잠기고, 맞는 비밀번호도 받지 않는다', async ({ page }) => {
    await page.goto('/login')
    await page.getByLabel('아이디').fill(DEMO_ACCOUNT.id)
    const pw = page.getByLabel('비밀번호', { exact: true })
    const submit = page.getByRole('button', { name: '로그인', exact: true })
    for (let i = 1; i <= 4; i++) {
      await pw.fill('wrong-pw')
      await submit.click()
      await expect(page.getByText(`(5번 중 ${i}번 틀림)`)).toBeVisible()
    }
    await pw.fill('wrong-pw')
    await submit.click()
    await expect(page.getByText('여러 번 틀려서 잠시 잠갔어요.')).toBeVisible()

    // 잠긴 동안에는 맞는 비밀번호로도 로그인되지 않아야 한다
    await pw.fill(DEMO_ACCOUNT.pw)
    await submit.click()
    await expect(page.getByText('여러 번 틀려서 잠시 잠갔어요.')).toBeVisible()
    await expect(page).toHaveURL(/\/login$/)
  })
})

test.describe('접근 제한', () => {
  test('브라우저에 남은 예전 로그인 정보도 지금 이름·학교로 보인다', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('airclass.admin', JSON.stringify({ id: 'admin', name: '예전 이름', school: '예전 학교' })))
    await page.goto('/')
    await expect(page.locator('.profile')).toContainText('admin')
    await expect(page.locator('.profile')).toContainText('OO학교')
    await expect(page.locator('.profile')).not.toContainText('예전')
  })

  test('로그인하지 않고 들어가면 로그인 화면으로 보내고, 로그인 후 원래 화면으로 돌아온다', async ({ page }) => {
    await page.goto('/monitoring')
    await expect(page).toHaveURL(/\/login$/)

    await page.getByLabel('아이디').fill(DEMO_ACCOUNT.id)
    await page.getByLabel('비밀번호', { exact: true }).fill(DEMO_ACCOUNT.pw)
    await page.getByRole('button', { name: '로그인', exact: true }).click()
    await expect(page).toHaveURL(/\/monitoring$/)
    await expect(page.getByRole('heading', { name: '교실별 모니터링' })).toBeVisible()
  })

  test('로그아웃하면 다시 로그인해야 들어갈 수 있다', async ({ page }) => {
    await loginAsAdmin(page)
    await page.getByRole('button', { name: '로그아웃' }).click()
    await expect(page).toHaveURL(/\/login$/)

    await page.goto('/devices')
    await expect(page).toHaveURL(/\/login$/)
  })
})
