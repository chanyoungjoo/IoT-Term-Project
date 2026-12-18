// AirChat E2E — 서버 없이(기본 응답 모드) 제안 → 사람이 눌러야만 등록되는지
// 규칙: AirChat(LLM)은 장치를 직접 제어하지 않는다. 제안 카드만 만들고 사람이 눌러야 등록된다.
import { test, expect, appLoginAsTeacher, goTab, visible } from '../fixtures/app.js'

const autoButton = (page) => visible(page.getByRole('button', { name: /^내 자동화 \d+개$/ }))
const autoCount = async (page) => Number((await autoButton(page).getAttribute('aria-label')).match(/\d+/)[0])

test.beforeEach(async ({ page }) => {
  await appLoginAsTeacher(page)
  await goTab(page, 'AirChat')
  await expect(visible(page.getByText('기본 응답 모드', { exact: true }))).toBeVisible()
})

test('예약 제안은 "예약하기"를 눌러야 등록된다', async ({ page }) => {
  const before = await autoCount(page)
  await visible(page.getByRole('button', { name: '1분 뒤에 청정기 켜줘' })).first().click()

  await expect(visible(page.getByText('예약 확인', { exact: true }))).toBeVisible()
  expect(await autoCount(page), '누르기 전에는 등록되면 안 돼요').toBe(before)

  // 제안만 받은 상태에서 장치는 그대로 (꺼져 있음)
  await goTab(page, '제어')
  await expect(visible(page.getByRole('switch', { name: '공기청정기 전원' }))).not.toBeChecked()
  await goTab(page, 'AirChat')

  await visible(page.getByRole('button', { name: '예약하기' })).click()
  await expect(autoButton(page)).toHaveAttribute('aria-label', `내 자동화 ${before + 1}개`)
})

test('예약 제안을 취소하면 등록되지 않는다', async ({ page }) => {
  const before = await autoCount(page)
  await visible(page.getByRole('button', { name: '1분 뒤에 청정기 켜줘' })).first().click()
  await expect(visible(page.getByText('예약 확인', { exact: true }))).toBeVisible()

  await visible(page.getByRole('button', { name: '취소', exact: true })).click()
  await expect(visible(page.getByRole('button', { name: '예약하기' }))).toHaveCount(0)
  expect(await autoCount(page)).toBe(before)
})

test('직접 입력해서 보내면 답이 온다 (모르는 질문은 할 수 있는 일을 안내)', async ({ page }) => {
  const input = visible(page.getByLabel('AirChat에 보낼 메시지'))
  await input.fill('오늘 점심 메뉴 뭐야?')
  await visible(page.getByRole('button', { name: '보내기' })).click()
  await expect(visible(page.getByText('오늘 점심 메뉴 뭐야?', { exact: true }))).toBeVisible()
  await expect(visible(page.getByText(/아직 그건 잘 모르겠어요/))).toBeVisible({ timeout: 10_000 })
})

test('규칙은 "규칙 추가"를 눌러야 등록되고, 내 자동화에서 지울 수 있다', async ({ page }) => {
  const before = await autoCount(page)
  await visible(page.getByRole('button', { name: '시험 시간엔 청정기 꺼줘' })).first().click()
  await visible(page.getByRole('button', { name: '규칙 추가' })).click()
  await expect(autoButton(page)).toHaveAttribute('aria-label', `내 자동화 ${before + 1}개`)

  await autoButton(page).click()
  await visible(page.getByRole('button', { name: '시험 시간 저소음 규칙 삭제' })).click()
  await expect(visible(page.getByRole('button', { name: '시험 시간 저소음 규칙 삭제' }))).toHaveCount(0)
  await expect(autoButton(page)).toHaveAttribute('aria-label', `내 자동화 ${before}개`)
})
