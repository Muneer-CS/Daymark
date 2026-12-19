/// <reference types="vite/client" />
import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth } from 'firebase/auth'
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore'

export const emulatorMode = import.meta.env.VITE_DAYMARK_EMULATORS === '1'
const config = emulatorMode
  ? { apiKey: 'demo-daymark-key', projectId: 'demo-daymark', authDomain: 'demo-daymark.firebaseapp.com' }
  : {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
  }

function configureFirebase() {
  if (!config.apiKey || !config.projectId || !config.authDomain) return null
  if (emulatorMode && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') return null
  const app = initializeApp(config)
  const auth = getAuth(app)
  const db = getFirestore(app)
  if (emulatorMode) {
    // Keep emulator traffic on the preview origin, including in embedded browsers.
    connectAuthEmulator(auth, location.origin, { disableWarnings: true })
    connectFirestoreEmulator(db, location.hostname, Number(location.port) || 80)
  }
  return { auth, db, project: config.projectId }
}

export const firebase = configureFirebase()
