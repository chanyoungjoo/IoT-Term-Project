import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@shared': fileURLToPath(new URL('../shared', import.meta.url)) } },
  // web/ 밖의 shared/를 dev 서버가 읽을 수 있게 허용
  // /api는 로컬 API 서버(server/, 3000번)로 넘긴다. 배포에서는 nginx가 같은 일을 한다 (deploy/nginx.conf)
  server: { fs: { allow: ['..'] }, proxy: { '/api': 'http://localhost:3000' } },
})
