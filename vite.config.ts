import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { planData } from './vite.plan-data';

// /api 요청은 내 PC에서 돌아가는 Cloudflare 함수(8788번)로 넘긴다.
// 배포본과 실제 연결 모드는 교육과정 자료를 연간계획 사이트의 공개 자료에서 읽는다. 시험 모드는 plan-data를 쓴다.
export default defineConfig(({ mode }) => ({
  plugins: [react(), planData()],
  define: mode === 'production' ? { 'import.meta.env.VITE_DATA_BASE': JSON.stringify('https://ieum-plan.pages.dev/data') } : {},
  build: { outDir: 'dist-base' }, // 학교 값을 채운 dist는 scripts/fill-school.mjs가 만든다
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:8788' },
  },
}));
