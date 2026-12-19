import path from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { build } from 'vite'

const here = path.dirname(fileURLToPath(import.meta.url))
const repo = path.resolve(here, '../..')
const directory = process.argv[2] ?? 'dist'
if (directory !== 'dist' && !/^build-[a-zA-Z0-9_-]+$/.test(directory)) throw Error('Invalid fixture build directory')
process.chdir(repo)
await build({
  configFile: false, root: here, envDir: false, envPrefix: '__OFFLINE_CALENDAR_', publicDir: false,
  plugins: [react()],
  define: { 'import.meta.env.VITE_SUPABASE_URL': JSON.stringify('https://fixture.invalid') },
  resolve: { alias: [
    { find: '@/lib/supabaseClient', replacement: path.join(here, 'client.js') },
    { find: '@', replacement: path.join(repo, 'src') },
  ] },
  css: { postcss: repo },
  build: { outDir: path.join(repo, '.tmp/calendar-browser', directory), emptyOutDir: true, minify: false },
})
