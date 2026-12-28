import { cp, readFile } from 'node:fs/promises'
import { join, normalize, resolve } from 'node:path'
import { defineConfig } from 'vitest/config'
import type { Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'

/** Publishes the files that the PDF viewer fetches when a PDF needs them, under /pdfjs/. */
function pdfjsFiles(): Plugin {
  const from = join(import.meta.dirname, 'node_modules/pdfjs-dist')
  const FOLDERS = ['cmaps', 'standard_fonts', 'wasm', 'iccs']
  let out = ''
  return {
    name: 'pdfjs-files',
    configResolved(config) { out = resolve(config.root, config.build.outDir) },
    configureServer(server) {
      server.middlewares.use('/pdfjs', async (req, res, next) => {
        const name = normalize((req.url ?? '').split('?')[0]!).slice(1)
        if (!FOLDERS.some((f) => name.startsWith(f))) return next()
        try {
          if (name.endsWith('.wasm')) res.setHeader('Content-Type', 'application/wasm')
          res.end(await readFile(join(from, name)))
        } catch { next() }
      })
    },
    async writeBundle() {
      for (const f of FOLDERS) await cp(join(from, f), join(out, 'pdfjs', f), { recursive: true })
    },
  }
}

export default defineConfig({
  plugins: [vue(), pdfjsFiles()],
  // Cloudflare says which commit it is building. Elsewhere this stays empty.
  define: { 'import.meta.env.VITE_VERSION': JSON.stringify((process.env.WORKERS_CI_COMMIT_SHA ?? '').slice(0, 7)) },
  // Tests never talk to a real database.
  test: { environment: 'jsdom', env: { VITE_SUPABASE_URL: '', VITE_SUPABASE_PUBLISHABLE_KEY: '' } },
})
