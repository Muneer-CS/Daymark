import { defineConfig } from 'vite'

export default defineConfig({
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
})
