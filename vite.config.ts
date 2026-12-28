import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  // Cloudflare says which commit it is building. Elsewhere this stays empty.
  define: { 'import.meta.env.VITE_VERSION': JSON.stringify((process.env.WORKERS_CI_COMMIT_SHA ?? '').slice(0, 7)) },
  // Tests never talk to a real database.
  test: { environment: 'jsdom', env: { VITE_SUPABASE_URL: '', VITE_SUPABASE_PUBLISHABLE_KEY: '' } },
})
