// 사용자 앱 웹 빌드(app/dist)를 E2E용으로 띄우는 작은 정적 서버 (추가 패키지 없음)
// - 앱은 app.json의 baseUrl 때문에 /app/ 아래에서 동작한다 (라즈베리파이 nginx와 같은 주소 구조)
// - 없는 경로는 index.html을 돌려줘서 새로고침·직접 접속도 되게 한다 (nginx의 try_files와 같은 역할)
// 실행: node e2e/serve-app.mjs [포트]   (먼저 cd app && npm run build:web)
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'

const DIST = fileURLToPath(new URL('../app/dist', import.meta.url))
const BASE = '/app'
const PORT = Number(process.argv[2] ?? 5299)
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.ttf': 'font/ttf', '.woff': 'font/woff', '.woff2': 'font/woff2', '.map': 'application/json',
}

async function fileFor(urlPath) {
  // /app/... → dist/... (dist 밖으로 나가는 경로는 막음)
  const rel = normalize(decodeURIComponent(urlPath.slice(BASE.length))).replace(/^(\.\.[/\\])+/, '')
  const p = join(DIST, rel)
  if (!p.startsWith(DIST)) return null
  try { if ((await stat(p)).isFile()) return p } catch { /* 없는 파일 */ }
  return null
}

createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost')
  if (pathname === '/' ) { res.writeHead(302, { Location: `${BASE}/` }); return res.end() }
  if (!pathname.startsWith(BASE)) { res.writeHead(404); return res.end('not found') }
  const p = (await fileFor(pathname)) ?? join(DIST, 'index.html')
  try {
    const body = await readFile(p)
    res.writeHead(200, { 'Content-Type': TYPES[extname(p)] ?? 'application/octet-stream' })
    res.end(body)
  } catch {
    res.writeHead(500); res.end('app/dist가 없어요. 먼저 cd app && npm run build:web')
  }
}).listen(PORT, () => console.log(`앱 웹 빌드: http://localhost:${PORT}${BASE}/`))
