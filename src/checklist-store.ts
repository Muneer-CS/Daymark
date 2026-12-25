import { deleteDoc, deleteField, doc, FieldPath, onSnapshot, runTransaction, setDoc, updateDoc, type Firestore } from 'firebase/firestore'
import { newId } from './task-sync'
import { workspaceCollection, type Workspace } from './workspace'

export type ChecklistItem = { text: string; checked: boolean; created: number }
type ChecklistData = { title: string; created: number; items: Record<string, ChecklistItem> }
export type SavedChecklist = ChecklistData & { id: string }
type ItemChange = { kind: 'edit'; text: string } | { kind: 'check'; checked: boolean } | { kind: 'remove' }

export function checklistStore(db: Firestore, scope: Workspace) {
  const collection = workspaceCollection(db, scope, 'daymarkLists')
  return {
    watch: (receive: (lists: SavedChecklist[]) => void, fail: () => void) =>
      onSnapshot(collection, { includeMetadataChanges: true }, snapshot => {
        if (snapshot.metadata.fromCache) return
        const lists = snapshot.docs.map(list => ({ ...list.data() as ChecklistData, id: list.id }))
        receive(lists.sort((a, b) => a.created - b.created || a.id.localeCompare(b.id)))
      }, fail),
    create: (title: string) => setDoc(doc(collection, newId()), { title, created: Date.now(), items: {} }),
    rename: (id: string, title: string) => updateDoc(doc(collection, id), { title }),
    remove: (id: string) => deleteDoc(doc(collection, id)),
    addItem: (id: string, text: string) => updateDoc(doc(collection, id), new FieldPath('items', newId()), {
      text, checked: false, created: Date.now(),
    } satisfies ChecklistItem),
    changeItem: (id: string, itemId: string, change: ItemChange) => {
      const list = doc(collection, id)
      return runTransaction(db, async transaction => {
        const snapshot = await transaction.get(list)
        const data = snapshot.data() as ChecklistData | undefined
        if (!data?.items[itemId]) {
          if (change.kind === 'remove') return
          throw new Error('Item no longer exists.')
        }
        // A retry sees the latest list. Write just the changed item field so other entries stay intact.
        if (change.kind === 'edit') transaction.update(list, new FieldPath('items', itemId, 'text'), change.text)
        if (change.kind === 'check') transaction.update(list, new FieldPath('items', itemId, 'checked'), change.checked)
        if (change.kind === 'remove') transaction.update(list, new FieldPath('items', itemId), deleteField())
      })
    },
  }
}
