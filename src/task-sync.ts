import { collection, doc, onSnapshot, runTransaction, serverTimestamp, type Firestore } from 'firebase/firestore'
import type { Task, TaskLists } from './storage'

export type StoredTask = Task & { listKey: string; position: number; revision: number; deletedBy: string | null }
export type Records = Record<string, StoredTask>
export type Change = { opId: string; listKey: string; taskId: string } & (
  | { kind: 'add' | 'import'; task: Task; position: number }
  | { kind: 'edit'; text: string }
  | { kind: 'task-note'; text: string }
  | { kind: 'complete'; completed: boolean }
  | { kind: 'delete' }
  | { kind: 'restore'; task: Task; deletion: string }
)

export const newId = () => Array.from(crypto.getRandomValues(new Uint32Array(4)),
  part => part.toString(16).padStart(8, '0')).join('')
export const recordKey = (list: string, id: string) => `${list}_${encodeURIComponent(id)}`

export function applyChange(previous: StoredTask | undefined, change: Change, strict = false): StoredTask | undefined {
  const revision = (previous?.revision ?? 0) + 1
  if (change.kind === 'add' || change.kind === 'import') {
    return previous ?? { ...change.task, listKey: change.listKey, position: change.position, revision, deletedBy: null }
  }
  if (change.kind === 'restore') {
    if (previous?.deletedBy === change.deletion) {
      return { ...previous, text: change.task.text, completed: change.task.completed, revision, deletedBy: null }
    }
    if (strict) throw new Error('This deletion has already changed on another device.')
    return previous
  }
  if (!previous || previous.deletedBy) {
    if (strict && change.kind !== 'delete') throw new Error('This task was deleted on another device.')
    return previous
  }
  if (change.kind === 'delete') return { ...previous, revision, deletedBy: change.opId }
  if (change.kind === 'edit') return { ...previous, revision, text: change.text }
  if (change.kind === 'task-note') {
    const next = { ...previous, revision }
    if (change.text) next.note = change.text
    else delete next.note
    return next
  }
  if (change.kind === 'complete') return { ...previous, revision, completed: change.completed }
  return previous
}

export function toLists(records: Records): TaskLists {
  const lists: TaskLists = {}
  const tasks = Object.values(records).filter(task => !task.deletedBy)
  tasks.sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
  for (const { listKey, id, text, completed, note } of tasks) {
    (lists[listKey] ??= []).push(note === undefined ? { id, text, completed } : { id, text, completed, note })
  }
  return lists
}

export function watchTasks(db: Firestore, receive: (records: Records, cached: boolean) => void, fail: (error: Error) => void) {
  return onSnapshot(collection(db, 'daymarkTasks'), { includeMetadataChanges: true }, snapshot => {
    receive(Object.fromEntries(snapshot.docs.map(task => [task.id, task.data() as StoredTask])), snapshot.metadata.fromCache)
  }, fail)
}

export async function saveChange(db: Firestore, change: Change) {
  const key = recordKey(change.listKey, change.taskId)
  const task = doc(db, 'daymarkTasks', key)
  const receipt = change.kind === 'import' ? null : doc(db, 'daymarkOperations', change.opId)
  const result = await runTransaction(db, async transaction => {
    const [current, applied] = await Promise.all([transaction.get(task), receipt ? transaction.get(receipt) : null])
    const previous = current.data() as StoredTask | undefined
    if (applied?.exists()) return previous

    const next = applyChange(previous, change, true)
    if (next && next !== previous) transaction.set(task, next)
    if (receipt) transaction.set(receipt, { savedAt: serverTimestamp() })
    return next
  })
  return { key, task: result }
}
