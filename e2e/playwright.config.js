// AirClass E2E 설정 (Playwright)
// - web: 관리자 웹 (Vite 개발 서버)
// - app: 사용자 앱 웹 빌드 (expo export → /app/ 에서 서빙, 라즈베리파이와 같은 주소 구조)
// - live: 라이브 모드(화면의 데이터 전환 버튼)를 가짜 /api/live 응답으로 확인. 웹·앱 서버를 같이 쓴다
// - 실행: 저장소 루트에서 npm run e2e (전체) / npm run e2e:web / npm run e2e:app / npm run e2e:live
// - 테스트용 서버는 Playwright가 알아서 켜고 끈다. 앱은 실행할 때마다 새로 빌드한다(1~2분).
import { defineConfig, devices } from '@playwright/test'
import { fileURLToPath } from 'node:url'

const PORT = 5199     // 관리자 웹: 개발용 5173과 겹치지 않게 따로 씀
const APP_PORT = 5299 // 사용자 앱 웹 빌드
const CI = !!process.env.CI
const here = (p) => fileURLToPath(new URL(p, import.meta.url))

// --project web / --project app 으로 하나만 돌릴 때는 그 서버만 켠다 (앱 빌드 시간 절약)
const argv = process.argv
const pi = argv.indexOf('--project')
const only = pi >= 0 ? argv[pi + 1] : argv.find((a) => a.startsWith('--project='))?.split('=')[1]

export default defineConfig({
  testDir: '.',
  outputDir: './test-results',          // 실패한 테스트의 스크린샷·녹화
  fullyParallel: true,
  forbidOnly: CI,                        // CI에서 test.only가 남아 있으면 실패
  retries: CI ? 1 : 0,                   // CI에서만 한 번 다시 시도 (일시적 실패 대비)
  workers: CI ? 2 : undefined,
  reporter: CI
    ? [['github'], ['html', { outputFolder: './report', open: 'never' }]]
    : [['list'], ['html', { outputFolder: './report', open: 'never' }]],

  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul',
    trace: 'retain-on-failure',          // 실패하면 클릭 단계별 기록을 남김
    screenshot: 'only-on-failure',
  },

  projects: [
    // 관리자 웹 (더미 데이터)
    { name: 'web', testDir: './web', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    // 사용자 앱 (웹 빌드, 휴대폰 화면 크기)
    {
      name: 'app', testDir: './app-web',
      use: { ...devices['Pixel 7'], baseURL: `http://localhost:${APP_PORT}` },
    },
    // 라이브 모드 (웹·앱): 전환 버튼으로 '실제 센서'를 고르고, /api/live를 가짜 응답으로 바꿔 확인
    { name: 'live', testDir: './live', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    // 나중에 추가: { name: 'server', testDir: './server' }, { name: 'mqtt', testDir: './mqtt' } ...
  ],

  // 테스트 전에 서버를 켠다 (이미 켜져 있으면 재사용, CI에서는 항상 새로)
  webServer: [
    only !== 'app' && {
      name: 'web',
      command: `npm run dev -- --port ${PORT} --strictPort`,
      cwd: here('../web'), // 실행 위치와 상관없이 web/에서 실행
      url: `http://localhost:${PORT}`,
      reuseExistingServer: !CI,
      timeout: 60_000,
    },
    only !== 'web' && {
      name: 'app',
      // 앱을 웹으로 빌드(app/dist)한 뒤 /app/ 아래로 서빙 (e2e/serve-app.mjs)
      command: `npm run build:web && node ${JSON.stringify(here('./serve-app.mjs'))} ${APP_PORT}`,
      cwd: here('../app'),
      url: `http://localhost:${APP_PORT}/app/`,
      reuseExistingServer: !CI,
      timeout: 300_000, // 앱 빌드 시간 포함
    },
  ].filter(Boolean),
})
