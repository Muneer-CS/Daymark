import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const appDirectory = fileURLToPath(new URL('.', import.meta.url))
  const emulatorMode = mode !== 'hosting' && loadEnv(mode, appDirectory, 'VITE_').VITE_DAYMARK_EMULATORS === '1'
  const proxy = emulatorMode ? {
    '/identitytoolkit.googleapis.com/': 'http://127.0.0.1:9099',
    '/securetoken.googleapis.com/': 'http://127.0.0.1:9099',
    '/google.firestore.v1.Firestore/': 'http://127.0.0.1:8080',
    '/v1/projects/demo-daymark/databases/': 'http://127.0.0.1:8080',
  } : undefined

  return {
    server: { proxy },
    preview: { proxy },
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              { name: 'firestore', test: /[\\/]@firebase[\\/]firestore[\\/]/ },
              { name: 'firebase-auth', test: /[\\/]@firebase[\\/]auth[\\/]/ },
            ],
          },
        },
      },
    },
  }
})
