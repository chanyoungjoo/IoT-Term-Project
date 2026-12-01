// 모든 E2E 테스트가 쓰는 공통 준비물
// - consoleErrors: 브라우저 콘솔 에러·페이지 에러를 모아서, 테스트가 끝날 때 0개인지 자동 확인
// - login(): 시연 계정으로 로그인 (계정 값은 web/src/auth/authApi.js에서 가져옴)
import { test as base, expect } from '@playwright/test'
import { DEMO_ACCOUNT } from '../../web/src/auth/authApi.js'

export { expect, DEMO_ACCOUNT }

export const test = base.extend({
  // auto: 모든 테스트에 자동으로 적용
  consoleErrors: [
    async ({ page }, use) => {
      const errors = []
      page.on('console', (m) => { if (m.type() === 'error') errors.push(`[console] ${m.text()}`) })
      page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`))
      await use(errors)
      expect(errors, '브라우저 콘솔에 에러가 없어야 해요').toEqual([])
    },
    { auto: true },
  ],
})

// 로그인 화면에서 아이디·비밀번호를 입력해 로그인한다
export async function login(page, { id = DEMO_ACCOUNT.id, pw = DEMO_ACCOUNT.pw } = {}) {
  await page.goto('/login')
  await page.getByLabel('아이디').fill(id)
  await page.getByLabel('비밀번호', { exact: true }).fill(pw)
  await page.getByRole('button', { name: '로그인', exact: true }).click()
}

// 로그인한 뒤 대시보드가 뜰 때까지 기다린다
export async function loginAsAdmin(page) {
  await login(page)
  await expect(page.getByRole('heading', { name: '전체 교실 공기질 현황' })).toBeVisible()
}
