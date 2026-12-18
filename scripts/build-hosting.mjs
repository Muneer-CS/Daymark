import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { build, loadEnv } from 'vite'

const root = fileURLToPath(new URL('../', import.meta.url))
const env = loadEnv('hosting', root, 'VITE_')
const required = [
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_APP_ID',
]
const missing = required.filter(key => !env[key]?.trim())
if (env.VITE_DAYMARK_EMULATORS !== '0' || missing.length || env.VITE_FIREBASE_PROJECT_ID === 'demo-daymark') {
  throw new Error(
    'Hosting needs a live Firebase web app. Set VITE_DAYMARK_EMULATORS=0 and all four Firebase values in .env.hosting.local.',
  )
}

// The Firebase CLI supplies the selected project ID to its predeploy hooks.
if (process.env.GCLOUD_PROJECT && process.env.GCLOUD_PROJECT !== env.VITE_FIREBASE_PROJECT_ID) {
  throw new Error('The Firebase web project in .env.hosting.local must match the selected deployment project.')
}

const typescript = fileURLToPath(new URL('../node_modules/typescript/bin/tsc', import.meta.url))
const check = spawnSync(process.execPath, [typescript, '-b'], { cwd: root, stdio: 'inherit' })
if (check.error) throw check.error
if (check.status !== 0) process.exit(check.status ?? 1)

await build({ root, mode: 'hosting', build: { outDir: 'dist-hosting' } })
console.log(`Hosting build uses Firebase project ${env.VITE_FIREBASE_PROJECT_ID}.`)
