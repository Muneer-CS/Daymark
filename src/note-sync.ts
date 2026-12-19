import { doc, onSnapshot, runTransaction, serverTimestamp, type Firestore } from 'firebase/firestore'
import { workspaceCollection, type Workspace } from './workspace'

export const noteLimit = 20_000
export type NoteChange = { kind: 'note'; opId: string; day: string; text: string }
export type StoredNote = { text: string; revision: number }
export type Notes = Record<string, StoredNote>

export function watchNotes(db: Firestore, scope: Workspace, receive: (notes: Notes, cached: boolean) => void, fail: (error: Error) => void) {
  return onSnapshot(workspaceCollection(db, scope, 'daymarkNotes'), { includeMetadataChanges: true }, snapshot => {
    receive(Object.fromEntries(snapshot.docs.map(note => [note.id, note.data() as StoredNote])), snapshot.metadata.fromCache)
  }, fail)
}

export function saveNote(db: Firestore, scope: Workspace, change: NoteChange) {
  const note = doc(workspaceCollection(db, scope, 'daymarkNotes'), change.day)
  const receipt = doc(workspaceCollection(db, scope, 'daymarkOperations'), change.opId)
  return runTransaction(db, async transaction => {
    const [current, applied] = await Promise.all([transaction.get(note), transaction.get(receipt)])
    const previous = current.data() as StoredNote | undefined
    if (applied.exists()) return previous

    const next = { text: change.text, revision: (previous?.revision ?? 0) + 1 }
    transaction.set(note, next)
    transaction.set(receipt, { savedAt: serverTimestamp() })
    return next
  })
}
