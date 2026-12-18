/// <reference types="vite/client" />
import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth } from 'firebase/auth'
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore'

const env = import.meta.env
export const emulatorMode = env.VITE_DAYMARK_EMULATORS === '1'
const config = emulatorMode
  ? { apiKey: 'demo-daymark-key', projectId: 'demo-daymark', authDomain: 'demo-daymark.firebaseapp.com' }
  : {
    apiKey: env.VITE_FIREBASE_API_KEY,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    appId: env.VITE_FIREBASE_APP_ID,
  }

function configureFirebase() {
  if (!config.apiKey || !config.projectId || !config.authDomain) return null
  if (emulatorMode && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') return null
  const app = initializeApp(config)
  const auth = getAuth(app)
  const db = getFirestore(app)
  if (emulatorMode) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
    connectFirestoreEmulator(db, '127.0.0.1', 8080)
  }
  return { auth, db, project: config.projectId }
}

export const firebase = configureFirebase()
