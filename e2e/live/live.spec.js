// 라이브 모드 E2E: 화면의 데이터 전환 버튼으로 '실제 센서'를 고르고, /api/live를 가짜 응답으로 바꿔서 확인한다.
// - 받은 값만 보이고, 더미 교실·시나리오·시연 프리셋은 보이지 않는다
// - 값이 없으면 "데이터 없음", 1분 넘게 새 값이 없으면 "끊김" 안내
// 실제 센서·엣지 서버는 쓰지 않는다 (CI에는 하드웨어가 없음). 응답 형태는 shared/live.js의 약속을 따른다.
import { test, expect, login, DEMO_ACCOUNT } from '../fixtures/test.js'
import { sampleLive } from '../../shared/live.js'

const APP_URL = 'http://localhost:5299/app/' // playwright.config.js의 APP_PORT

// 더미 견본을 바탕으로, 더미에 없는 값(PM2.5 42, CO₂ 1,234)을 넣은 "실제" 응답
function payload({ pm25 = 42, co2 = 1234, agoMs = 0 } = {}) {
  const s = sampleLive('2-2')
  const measuredAt = new Date(Date.now() - agoMs).toISOString()
  return { ...s, room: { ...s.room, name: '미니어처 교실', sensor: { ...s.room.sensor, pm25, co2, measuredAt } } }
}

// MQTT 연결 전 서버 응답: 실외(공공 API·날씨)만 있고 실내 센서·팬·창문·실외 센서는 null
function outdoorOnly() {
  const s = sampleLive('2-2')
  return {
    room: { ...s.room, name: '미니어처 교실', sensor: null },
    outdoor: {
      sensor: null,
      api: { ...s.outdoor.api, pm25: null, pm25Flag: '통신장애', station: '종로구', measuredAt: '2026-12-10T06:00:00.000Z' },
      weather: { ...s.outdoor.weather, temperature: 3.7, humidity: 92, rainType: 1, observedAt: '2026-12-10T06:00:00.000Z' },
    },
    purifier: null,
    window: null,
  }
}

// 센서 하나만 연결(PMS7003만): PM2.5만 숫자, CO₂·온습도는 null (MQTT.md 6번 7항)
function pmOnly() {
  const p = payload({ pm25: 17 })
  return { ...p, room: { ...p.room, sensor: { ...p.room.sensor, co2: null, temperature: null, humidity: null } } }
}

// /api/live 응답을 바꿔 끼운다. body가 함수면 요청마다 새로 만든다.
async function serveLive(page, body) {
  await page.route('**/api/live', (r) => r.fulfill({ json: typeof body === 'function' ? body() : body }))
  await page.route('**/api/health', (r) => r.fulfill({ json: { ok: true, keySet: false } }))
  await page.route('**/api/automation', (r) => r.fulfill({ json: { schedules: [] } }))
}

// 가짜 장치: /api/control에 온 요청을 모으고, board.power를 공기청정기 상태로 보고한다 (창문은 명령대로 바로 움직임)
async function serveControl(page, board) {
  const sent = []
  await serveLive(page, () => {
    const p = payload({ pm25: 12, co2: 600 })
    return { ...p, purifier: { ...p.purifier, online: true, power: board.power }, window: { ...p.window, online: true, open: Boolean(board.open) } }
  })
  await page.route('**/api/control', (r) => {
    const body = r.request().postDataJSON()
    sent.push(body)
    if (body.password !== 'e2e-pw') return r.fulfill({ status: 401, json: { error: '조작 비밀번호가 맞지 않아요' } })
    if (body.device === 'window') board.open = body.action === 'open'
    return r.fulfill({ json: { ok: true } })
  })
  return sent
}

// 관리자 웹: 로그인 → 왼쪽 아래 '데이터' 전환에서 '실제 센서'
async function webLive(page) {
  await login(page)
  await page.getByRole('group', { name: '데이터 모드' }).getByRole('button', { name: '실제 센서' }).click()
}

test.describe('관리자 웹 (라이브)', () => {
  test('아직 받은 값이 없으면 더미 대신 "데이터 없음"', async ({ page }) => {
    await serveLive(page, {}) // 서버는 켜졌지만 약속한 형태가 아님 → 받지 않음
    await webLive(page)
    await expect(page.getByRole('heading', { name: '데이터 없음' })).toBeVisible()
    await expect(page.getByText('아직 받은 데이터가 없어요').first()).toBeVisible()
    await expect(page.locator('.live-badge')).toHaveText('LIVE')
    // 더미 화면·시나리오가 섞이지 않는다
    await expect(page.getByRole('navigation', { name: '주 메뉴' }).getByRole('link')).toHaveText(['대시보드', '교실별 모니터링', '장치 제어', '알림 이력', '설정'])
    await expect(page.getByText('시연용 시나리오')).toHaveCount(0)
    await expect(page.getByText('2학년 4반')).toHaveCount(0)
  })

  test('시연 데이터로 돌아오면 원래 화면, 선택은 새로고침해도 유지', async ({ page }) => {
    await serveLive(page, () => payload())
    await webLive(page)
    await expect(page.getByRole('heading', { name: '미니어처 교실' })).toBeVisible()
    await page.reload()
    await expect(page.getByRole('heading', { name: '미니어처 교실' })).toBeVisible() // 마지막 선택 기억
    await page.getByRole('group', { name: '데이터 모드' }).getByRole('button', { name: '시연 데이터' }).click()
    await expect(page.getByRole('heading', { name: '전체 교실 공기질 현황' })).toBeVisible()
    await expect(page.locator('.live-badge')).toHaveCount(0)
    await expect(page.getByText('미니어처 교실')).toHaveCount(0)
  })

  test('받은 실제 값만 보여 준다', async ({ page }) => {
    await serveLive(page, () => payload())
    await webLive(page)
    await expect(page.getByRole('heading', { name: '미니어처 교실' })).toBeVisible()
    await expect(page.locator('.stat', { hasText: '실내 PM2.5' })).toContainText('42')
    await expect(page.locator('.stat', { hasText: '실내 CO₂' })).toContainText('1,234')
    await expect(page.getByText('방금 받았어요')).toBeVisible()
    await expect(page.getByText('공기청정기로 정화하고 있어요')).toBeVisible() // PM2.5 42 ≥ 35 → 규칙 1
    await expect(page.getByRole('alert')).toHaveCount(0)
  })

  test('메뉴마다 실제 값만 보이고, 제어 버튼은 비밀번호 전까지 잠겨 있다', async ({ page }) => {
    await serveLive(page, () => payload())
    await webLive(page)
    const menu = (name) => page.getByRole('navigation', { name: '주 메뉴' }).getByRole('link', { name }).click()
    await menu('교실별 모니터링')
    await expect(page.getByRole('row')).toHaveCount(2) // 머리글 + 실제 교실 1개
    await expect(page.getByRole('row', { name: /미니어처 교실/ })).toContainText('1,234ppm')
    await menu('장치 제어')
    await expect(page.getByRole('button', { name: '공기청정기 켜기' })).toBeDisabled()
    await expect(page.getByRole('button', { name: '창문 닫기' })).toBeDisabled()
    await menu('알림 이력')
    await expect(page.getByRole('heading', { name: '저장된 알림이 없어요' })).toBeVisible()
    await menu('설정')
    await expect(page.getByRole('heading', { name: '판단 기준값' })).toBeVisible()
    await page.getByRole('main').getByRole('button', { name: '로그아웃' }).click()
    await expect(page).toHaveURL(/\/login/)
  })

  test('원격 제어: 틀린 비밀번호는 다시 잠기고, 장치가 켜졌다고 보고해야 성공', async ({ page, consoleErrors }) => {
    const board = { power: false }
    const sent = await serveControl(page, board)
    await webLive(page)
    await page.getByRole('navigation', { name: '주 메뉴' }).getByRole('link', { name: '장치 제어' }).click()
    const on = page.getByRole('button', { name: '공기청정기 켜기' })
    const unlock = async (pw) => {
      await page.getByLabel('조작 비밀번호').fill(pw)
      await page.getByRole('button', { name: '조작 시작하기' }).click()
    }
    await unlock('wrong')
    await on.click()
    await expect(page.getByText('조작 비밀번호가 맞지 않아요')).toBeVisible()
    await expect(on).toBeDisabled()
    // 일부러 낸 401은 브라우저가 콘솔 에러로 남긴다. 그 한 건만 확인하고 뺀다
    expect(consoleErrors.splice(0)).toEqual([expect.stringContaining('401')])
    await unlock('e2e-pw')
    await on.click()
    await expect(page.getByText('명령을 보내고 장치를 확인하고 있어요')).toBeVisible()
    await expect(page.locator('.live-rows', { hasText: '공기청정기' })).toContainText('꺼짐') // 보고 전에는 화면이 먼저 바뀌지 않는다
    board.power = true
    await expect(page.getByText('공기청정기를 켰어요')).toBeVisible()
    expect(sent.at(-1)).toEqual({ device: 'purifier', action: 'on', password: 'e2e-pw' })
  })

  test('가상 센서: 비밀번호가 있어야 켜지고, 켜져 있는 동안 가상 센서라고 표시한다', async ({ page }) => {
    let virtual = false
    const sent = []
    await serveLive(page, () => ({ ...payload(), virtual }))
    await page.route('**/api/control', (r) => {
      const { device, action } = r.request().postDataJSON()
      sent.push(`${device}:${action}`)
      virtual = action === 'start'
      return r.fulfill({ json: { ok: true } })
    })
    await webLive(page)
    await page.getByRole('navigation', { name: '주 메뉴' }).getByRole('link', { name: '장치 제어' }).click()
    const start = page.getByRole('button', { name: '가상 센서 시작' })
    const badge = page.locator('.live-badge')
    await expect(start).toBeDisabled()
    await expect(badge).toHaveText('LIVE')
    await page.getByLabel('조작 비밀번호').fill('e2e-pw')
    await page.getByRole('button', { name: '조작 시작하기' }).click()
    await start.click()
    await expect(badge).toHaveText('가상 센서')
    await expect(page.getByText(/가상 센서값 \(시연용\)/)).toBeVisible()
    await expect(page.getByText(/가상 센서를 켰어요/)).toBeVisible()
    await page.getByRole('button', { name: '정지' }).click()
    await expect(badge).toHaveText('LIVE')
    expect(sent).toEqual(['sim:start', 'sim:stop'])
  })

  test('값이 바뀌면 다시 받아 온다', async ({ page }) => {
    let pm25 = 20
    await serveLive(page, () => payload({ pm25 }))
    await webLive(page)
    const pm = page.locator('.stat', { hasText: '실내 PM2.5' })
    await expect(pm).toContainText('20')
    pm25 = 51
    await expect(pm).toContainText('51', { timeout: 12_000 }) // 5초마다 받아 옴
  })

  test('실내 센서 미연결: 실외 값·날씨만 보이고 나머지는 "센서 미연결"', async ({ page }) => {
    await serveLive(page, outdoorOnly)
    await webLive(page)
    await expect(page.getByRole('heading', { name: '미니어처 교실' })).toBeVisible()
    await expect(page.locator('.stat', { hasText: '실내 CO₂' })).toContainText('센서 미연결')
    await expect(page.getByText('실내 센서 연결을 기다리는 중이에요')).toBeVisible()
    await expect(page.getByText('측정 중단: 통신장애 · 종로구 (오후 3:00)')).toBeVisible() // UTC 06시 → 한국 시간
    await expect(page.getByText('기온 3.7°C · 습도 92% · 비 (오후 3:00)')).toBeVisible()
    await expect(page.locator('.live-rows', { hasText: '공기청정기' })).toContainText('센서 미연결')
    await expect(page.getByRole('alert')).toHaveCount(0) // 실내 측정 시각이 없어도 수신 시각 기준으로 '끊김' 아님
  })

  test('센서 하나만 연결: 받은 값은 보이고, 없는 값만 "데이터 없음"', async ({ page }) => {
    await serveLive(page, pmOnly)
    await webLive(page)
    await expect(page.locator('.stat', { hasText: '실내 PM2.5' })).toContainText('17')
    await expect(page.locator('.stat', { hasText: '실내 CO₂' })).toContainText('데이터 없음')
    await expect(page.locator('.stat', { hasText: '온도' })).toContainText('데이터 없음')
    await expect(page.getByRole('heading', { name: '데이터 없음' })).toHaveCount(0) // 응답 전체를 버리지 않는다
  })

  test('1분 넘게 새 값이 없으면 끊김을 알린다', async ({ page }) => {
    await serveLive(page, () => payload({ agoMs: 3 * 60_000 }))
    await webLive(page)
    await expect(page.getByRole('alert')).toContainText('새 값이 들어오지 않아요')
    await expect(page.getByRole('alert')).toContainText('마지막 수신 3분 전')
  })
})

test.describe('사용자 앱 (라이브)', () => {
  test.use({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true })

  async function appLogin(page) {
    await page.goto(APP_URL)
    await page.getByPlaceholder('아이디').fill(DEMO_ACCOUNT.id)
    await page.getByPlaceholder('비밀번호').fill(DEMO_ACCOUNT.pw)
    await page.getByRole('button', { name: '로그인', exact: true }).click()
    await expect(page.getByRole('button', { name: '로그인', exact: true })).toHaveCount(0)
    // 설정 탭 → '데이터'에서 '실제 센서' → 홈
    await page.getByRole('tab', { name: '설정' }).click()
    await page.getByRole('radio', { name: '실제 센서' }).click()
    await page.getByRole('tab', { name: '홈' }).click()
  }

  test('아직 받은 값이 없으면 "데이터 없음", 탭은 시연 모드와 같다', async ({ page }) => {
    await serveLive(page, {})
    await appLogin(page)
    await expect(page.getByText('데이터 없음', { exact: true })).toBeVisible()
    await expect(page.getByRole('tab')).toHaveText(['홈', '제어', 'AirChat', '기록', '설정'])
  })

  test('받은 실제 값만 보이고 시연 전환은 숨긴다', async ({ page }) => {
    await serveLive(page, () => payload())
    await appLogin(page)
    const v = (t) => page.getByText(t, { exact: true }).filter({ visible: true }).first()
    await expect(v('미니어처 교실')).toBeVisible()
    await expect(v('LIVE')).toBeVisible()
    await expect(v('1,234')).toBeVisible()
    await expect(v('방금 받았어요')).toBeVisible()
    await expect(page.getByText('시연용 상태 전환')).toHaveCount(0)
  })

  test('가상 센서: 설정 탭에서 비밀번호가 있어야 켜고 끌 수 있다', async ({ page }) => {
    let virtual = false
    const sent = []
    await serveLive(page, () => ({ ...payload(), virtual }))
    await page.route('**/api/control', (r) => {
      const { device, action } = r.request().postDataJSON()
      sent.push(`${device}:${action}`)
      virtual = action === 'start'
      return r.fulfill({ json: { ok: true } })
    })
    await appLogin(page)
    const settings = page.getByRole('tab', { name: '설정' })
    const sw = page.getByRole('switch', { name: '가상 센서' })
    await settings.click()
    await expect(sw).toBeDisabled()
    await page.getByRole('button', { name: '비밀번호 입력하기' }).click() // 제어 탭으로 간다
    await page.getByLabel('조작 비밀번호').fill('e2e-pw')
    await page.getByRole('button', { name: '조작 시작하기' }).click()
    await settings.click()
    await sw.click()
    await expect(page.getByText('켜짐 · 10분 뒤 저절로 꺼져요')).toBeVisible()
    await expect(sw).toBeChecked()
    await sw.click()
    await expect(sw).not.toBeChecked()
    expect(sent).toEqual(['sim:start', 'sim:stop'])
    await page.getByRole('radio', { name: '시연 데이터' }).click()
    await expect(sw).toHaveCount(0) // 시연 데이터에서는 보이지 않는다
  })

  test('가상 센서가 켜져 있으면 LIVE 대신 가상 센서라고 표시한다', async ({ page }) => {
    await serveLive(page, () => ({ ...payload(), virtual: true }))
    await appLogin(page)
    const v = page.getByText('가상 센서', { exact: true }).filter({ visible: true })
    await expect(v.first()).toBeVisible()
    await expect(page.getByText('LIVE', { exact: true }).filter({ visible: true })).toHaveCount(0)
    await page.getByRole('tab', { name: '제어' }).click()
    await expect(v.first()).toBeVisible()
  })

  test('제어는 실제 상태만, 기록은 더미 대신 안내', async ({ page }) => {
    await serveLive(page, () => payload())
    await appLogin(page)
    const v = (t) => page.getByText(t, { exact: true }).filter({ visible: true }).first()
    await page.getByRole('tab', { name: '제어' }).click()
    await expect(page.getByText('미니어처 교실 · 방금 받았어요').filter({ visible: true })).toBeVisible()
    await expect(page.getByRole('radio', { name: '창문 열기' })).toBeDisabled()
    await expect(page.getByRole('switch', { name: '공기청정기 전원' })).toBeDisabled()
    await page.getByRole('tab', { name: '기록' }).click()
    await expect(v('저장된 기록이 없어요')).toBeVisible()
  })

  test('AirChat: 실제 값만 보내고, 모르는 상태는 추측하지 않고, 비밀번호 없이는 예약할 수 없다', async ({ page }) => {
    await serveLive(page, () => ({ ...payload(), purifier: null }))
    let context
    await page.route('**/api/chat', (r) => {
      context = r.request().postDataJSON().context
      return r.fulfill({ json: { text: '이렇게 예약할까요?', proposal: { type: 'schedule', input: { device: 'purifier', action: 'on', delay_seconds: 600 } } } })
    })
    await appLogin(page)
    await page.getByRole('tab', { name: 'AirChat' }).click()
    await page.getByLabel('AirChat에 보낼 메시지').fill('10분 뒤에 청정기 켜줘')
    await page.getByRole('button', { name: '보내기' }).click()
    await expect(page.getByText('미니어처 교실 공기청정기').filter({ visible: true })).toBeVisible()
    await expect(page.getByRole('button', { name: '비밀번호 입력하기' })).toBeVisible()
    await expect(page.getByRole('button', { name: '예약하기' })).toHaveCount(0)
    expect(context).toMatchObject({ roomName: '미니어처 교실', pm25: 42, co2: 1234, purifierOn: null, timetable: '정보 없음', events: [], schedules: [], rules: [] })
  })

  test('AirChat: 창문 예약은 비밀번호가 있어야 서버에 저장되고, 서버가 실행한 결과를 보여 준다', async ({ page }) => {
    await serveLive(page, () => payload())
    const ops = []
    let row = null
    await page.route('**/api/automation', (r) => {
      const { op, password, ...b } = r.request().postDataJSON()
      expect(password).toBe('e2e-pw')
      if (op !== 'list') ops.push(op)
      if (op === 'add') row = { id: 7, ...b, status: 'pending', reason: null, createdAt: Date.now(), ranAt: null, pmAtRun: null }
      else if (row?.status === 'pending' && Date.now() >= row.at) row = { ...row, status: 'sent', ranAt: Date.now() }
      else if (row?.status === 'sent') row = { ...row, status: 'done' }
      return r.fulfill({ json: { schedules: row ? [row] : [], ...(op === 'add' && { id: 7 }) } })
    })
    await page.route('**/api/chat', (r) => r.fulfill({ json: { text: '이렇게 예약할까요?', proposal: { type: 'schedule', input: { device: 'window', action: 'open', delay_seconds: 8 } } } }))
    await appLogin(page)
    await page.getByRole('tab', { name: 'AirChat' }).click()
    await page.getByLabel('AirChat에 보낼 메시지').fill('8초 뒤에 창문 열어줘')
    await page.getByRole('button', { name: '보내기' }).click()
    await page.getByRole('button', { name: '비밀번호 입력하기' }).click()
    await page.getByLabel('조작 비밀번호').fill('e2e-pw')
    await page.getByRole('button', { name: '조작 시작하기' }).click()
    await page.getByRole('tab', { name: 'AirChat' }).click()
    await page.getByRole('button', { name: '예약하기' }).click()
    await expect(page.getByRole('button', { name: '내 자동화 1개' })).toBeVisible()
    await expect(page.getByRole('button', { name: '예약 취소' })).toBeVisible()
    await expect(page.getByText('예약대로 창문을 열었어요').filter({ visible: true })).toBeVisible({ timeout: 25_000 })
    expect(ops).toEqual(['add']) // 실행은 서버가 한다. 앱은 명령을 따로 보내지 않는다
  })

  test('AirChat: 서버가 안 되면 시연용 답변 대신 안내한다', async ({ page }) => {
    await serveLive(page, () => payload())
    await page.route('**/api/chat', (r) => r.fulfill({ json: {} })) // 약속과 다른 응답
    await appLogin(page)
    await page.getByRole('tab', { name: 'AirChat' }).click()
    await page.getByRole('button', { name: '청정기 왜 켜졌어?' }).click()
    await expect(page.getByText(/지금은 AirChat 서버에 연결할 수 없어요/).filter({ visible: true })).toBeVisible()
  })

  test('원격 제어: 비밀번호를 넣으면 창문 버튼이 열리고, 홈에서도 조작된다', async ({ page }) => {
    const sent = await serveControl(page, { power: false })
    await appLogin(page)
    await page.getByRole('tab', { name: '제어' }).click()
    await page.getByLabel('조작 비밀번호').fill('e2e-pw')
    await page.getByRole('button', { name: '조작 시작하기' }).click()
    await page.getByRole('radio', { name: '창문 열기' }).click()
    await expect(page.getByText('창문을 열었어요').filter({ visible: true }).first()).toBeVisible()
    await page.getByRole('tab', { name: '홈' }).click()
    await page.getByRole('button', { name: '창문 닫기' }).click()
    await expect(page.getByText('창문을 닫았어요').filter({ visible: true }).first()).toBeVisible()
    expect(sent.map((s) => s.action)).toEqual(['open', 'close'])
  })

  test('실내 센서 미연결: 숫자 대신 "-", 창문 버튼은 비활성화, 날씨 한 줄', async ({ page }) => {
    await serveLive(page, outdoorOnly)
    await appLogin(page)
    const v = (t) => page.getByText(t, { exact: true }).filter({ visible: true }).first()
    await expect(v('미니어처 교실')).toBeVisible()
    await expect(page.getByText('기다리는 중이에요').filter({ visible: true }).first()).toBeVisible()
    await expect(page.getByText('측정 중단: 통신장애', { exact: false }).filter({ visible: true }).first()).toBeVisible()
    await expect(page.getByText('3.7°C · 습도 92% · 비', { exact: false }).filter({ visible: true }).first()).toBeVisible()
    await expect(v('센서 미연결')).toBeVisible()
    await expect(page.getByRole('button', { name: '창문 열기' })).toBeDisabled()
  })

  test('센서 하나만 연결: PM2.5는 보이고 CO₂는 "데이터 없음"', async ({ page }) => {
    await serveLive(page, pmOnly)
    await appLogin(page)
    const v = (t) => page.getByText(t, { exact: true }).filter({ visible: true }).first()
    await expect(v('17')).toBeVisible()
    await expect(v('데이터 없음')).toBeVisible()
  })

  test('시연 데이터로 돌아오면 탭과 시연 전환이 다시 보인다', async ({ page }) => {
    await serveLive(page, () => payload())
    await appLogin(page)
    await page.getByRole('tab', { name: '설정' }).click()
    await page.getByRole('radio', { name: '시연 데이터' }).click()
    await expect(page.getByRole('tab')).toHaveText(['홈', '제어', 'AirChat', '기록', '설정'])
    await page.getByRole('tab', { name: '홈' }).click()
    await expect(page.getByText('시연용 상태 전환').filter({ visible: true })).toBeVisible()
  })
})
