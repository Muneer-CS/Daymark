import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { onAuthStateChanged, signInWithEmailAndPassword, signOut, type User } from 'firebase/auth'
import { emulatorMode, firebase } from './firebase-client'
import { useTaskSync } from './use-task-sync'
import { ThemeControl } from './theme'

export type Sync = ReturnType<typeof useTaskSync>

function AccountScreen({ children, onSignOut }: { children: ReactNode; onSignOut?: () => void }) {
  return (
    <main className="shell account-shell">
      <section className="card account-card">
        <div className="account-heading">
          <div className="brand"><img className="brand-icon" src="/daymark-icon.png" alt="" width="34" height="34" />Daymark</div>
          <ThemeControl />
        </div>
        {children}
        {onSignOut && <button type="button" className="secondary" onClick={onSignOut}>Sign out</button>}
      </section>
    </main>
  )
}

function SignIn() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!firebase || busy) return
    const fields = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      await signInWithEmailAndPassword(firebase.auth, String(fields.get('email')).trim(), String(fields.get('password')))
    } catch {
      setError('Sign-in failed. Check your email and password, or try again if you’re offline.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <AccountScreen>
      <h1>Sign in</h1>
      {emulatorMode && <p>Local Firebase emulator preview</p>}
      <form className="account-form" onSubmit={submit}>
        <label>Email<input name="email" type="email" autoComplete="username" required /></label>
        <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
        {error && <p className="field-error" role="alert">{error}</p>}
        <button type="submit" className="primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </AccountScreen>
  )
}

type RenderWorkspace = (sync: Sync, onSignOut: () => void) => ReactNode

function AccountAccess({ user, onSignOut, children }: { user: User; onSignOut: () => void; children: RenderWorkspace }) {
  const client = firebase!
  const sync = useTaskSync(client.db, client.project, user.uid)
  if (sync.status === 'ready') return children(sync, onSignOut)
  return (
    <AccountScreen onSignOut={onSignOut}>
      {sync.status === 'denied' ? <>
        <h1>Access denied</h1>
        <p>This account hasn’t been given a Daymark workspace. Ask the person who created your account to finish setting it up.</p>
      </> : <>
        <h1>{sync.status === 'error' ? 'Connection failed' : 'Connecting…'}</h1>
        <p role="status">{sync.status === 'loading' ? 'Waiting for Firestore to verify access to your private checklists.' : 'Daymark couldn’t reach your checklists.'}</p>
        {sync.status === 'error' && <button type="button" className="primary" onClick={sync.retryConnection}>Try again</button>}
      </>}
    </AccountScreen>
  )
}

export function AccessGate({ children }: { children: RenderWorkspace }) {
  const [user, setUser] = useState<User | null | undefined>()
  const [signOutError, setSignOutError] = useState(false)
  useEffect(() => {
    if (firebase) return onAuthStateChanged(firebase.auth, setUser)
  }, [])

  if (!firebase) return <AccountScreen>
    <h1>{emulatorMode ? 'Open on this laptop' : 'Set up Firebase'}</h1>
    <p>{emulatorMode ? 'Use http://localhost:4173/ for the local emulator preview.' : 'Configure the Firebase web app before signing in.'}</p>
  </AccountScreen>
  if (user === undefined) return <AccountScreen><p role="status">Checking sign-in…</p></AccountScreen>
  if (!user) return <SignIn />
  return <>
    {signOutError && <p className="save-error shell" role="alert">Sign-out failed. Please try again.</p>}
    <AccountAccess key={user.uid} user={user} onSignOut={() => {
      setSignOutError(false)
      if (firebase) void signOut(firebase.auth).catch(() => setSignOutError(true))
    }}>{children}</AccountAccess>
  </>
}

export function SyncNotice({ sync, compact = false }: { sync: Sync; compact?: boolean }) {
  const issue = sync.failure || sync.browserError || sync.cached
  if (compact && !issue && !sync.pendingCount) return null
  return (
    <div className={compact ? 'sync-notice sync-compact' : 'sync-notice'}>
      <div role={sync.failure || sync.browserError ? 'alert' : 'status'}>
        {sync.failure ? `${sync.failure} Your pending changes are still on this device.`
          : sync.pendingCount ? `${sync.pendingCount} ${sync.pendingCount === 1 ? 'change' : 'changes'} not synced yet.`
            : sync.cached ? 'Offline. Showing the last synced checklists and notes.'
              : 'All changes synced'}
        {sync.browserError && <div>{sync.browserError}</div>}
      </div>
      {sync.failure && <div className="sync-actions">
        <button className="secondary" type="button" onClick={sync.retry}>Retry save</button>
        <button className="secondary" type="button" onClick={sync.discard}>Discard failed change</button>
      </div>}
    </div>
  )
}
