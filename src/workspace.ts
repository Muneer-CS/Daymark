import { collection, doc, getDocFromServer, type Firestore } from 'firebase/firestore'

export type Workspace = { kind: 'owner' } | { kind: 'personal'; uid: string }

export async function resolveWorkspace(db: Firestore, uid: string): Promise<Workspace> {
  try {
    const owner = await getDocFromServer(doc(db, 'daymarkConfig', 'owner'))
    if (owner.data()?.uid === uid) return { kind: 'owner' }
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'permission-denied')) throw error
  }
  return { kind: 'personal', uid }
}

export function workspaceCollection(db: Firestore, scope: Workspace, name: 'daymarkTasks' | 'daymarkNotes' | 'daymarkOperations' | 'daymarkLists') {
  return scope.kind === 'owner' ? collection(db, name) : collection(db, 'daymarkAccounts', scope.uid, name)
}
