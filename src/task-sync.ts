import { doc, onSnapshot, runTransaction, serverTimestamp, type Firestore } from 'firebase/firestore'
import type { Task } from './storage'
import { dateFromKey } from './calendar'
import { occurrenceId, repeatDates, type DateWindow, type Frequency, type Occurrence, type RepeatSchedule } from './repeat'
import { workspaceCollection, type Workspace } from './workspace'

export type StoredTask = Task & {
  listKey: string; position: number; revision: number; deletedBy: string | null
  repeat?: RepeatSchedule; occurrence?: Occurrence
}
export type ListedTask = Task & { recordId: string; repeat?: RepeatSchedule; occurrence?: Occurrence }
export type Records = Record<string, StoredTask>
export type Change = { opId: string; listKey: string; taskId: string; recordId?: string; occurrence?: Occurrence } & (
  | { kind: 'add' | 'import'; task: Task; position: number }
  | { kind: 'edit'; text: string }
  | { kind: 'task-note'; text: string }
  | { kind: 'complete'; completed: boolean }
  | { kind: 'star'; starred: boolean }
  | { kind: 'move'; destination: string }
  | { kind: 'repeat'; frequency: Frequency }
  | { kind: 'stop-repeat'; through: string }
  | { kind: 'delete' }
  | { kind: 'restore'; task: Task; deletion: string }
)

export const newId = () => Array.from(crypto.getRandomValues(new Uint32Array(4)),
  part => part.toString(16).padStart(8, '0')).join('')
const recordKey = (list: string, id: string) => `${list}_${encodeURIComponent(id)}`
export const changeRecordId = (change: Change) => change.recordId ?? recordKey(change.listKey, change.taskId)

function occurrenceTask(series: StoredTask, occurrence: Occurrence): StoredTask {
  const { text, note, starred } = series.repeat!
  return {
    id: occurrenceId(occurrence), listKey: occurrence.day, position: series.position, revision: 0,
    deletedBy: null, completed: false, text, occurrence,
    ...(note ? { note } : {}), ...(starred === undefined ? {} : { starred }),
  }
}

function scheduledTask(series: StoredTask | undefined, occurrence: Occurrence) {
  const date = dateFromKey(occurrence.day)
  if (date && series?.repeat && !repeatDates(series.repeat, date, date).next().done) {
    return occurrenceTask(series, occurrence)
  }
}

export function projectChange(records: Records, change: Change) {
  const key = changeRecordId(change)
  const occurrence = change.occurrence
  const previous = records[key] ?? (occurrence && scheduledTask(records[occurrence.seriesId], occurrence))
  const next = applyChange(previous, change)
  if (next) records[key] = next
}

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
  if (change.kind === 'stop-repeat') {
    const schedule = previous?.repeat
    if (previous && schedule && (!schedule.through || change.through < schedule.through)) {
      return { ...previous, revision, repeat: { ...schedule, through: change.through } }
    }
    return previous
  }
  if (!previous || previous.deletedBy) {
    if (strict && change.kind !== 'delete') throw new Error('This task was deleted on another device.')
    return previous
  }
  if (change.kind === 'delete') return { ...previous, revision, deletedBy: change.opId }
  if (change.kind === 'repeat') {
    if (previous.repeat || previous.occurrence) return previous
    if (previous.listKey !== change.listKey || !dateFromKey(previous.listKey)) {
      if (strict) throw new Error('Open the task on its current date to set a repeat.')
      return previous
    }
    const { listKey: start, text, note, starred } = previous
    return { ...previous, revision, repeat: {
      frequency: change.frequency, start, text, ...(note ? { note } : {}), ...(starred === undefined ? {} : { starred }),
    } }
  }
  if (change.kind === 'move') {
    if (previous.listKey === change.destination) return previous
    if (previous.listKey === change.listKey) return { ...previous, revision, listKey: change.destination }
    if (strict) throw new Error('This task was already moved to another date.')
    return previous
  }
  if (change.kind === 'edit') return { ...previous, revision, text: change.text }
  if (change.kind === 'task-note') {
    const next = { ...previous, revision }
    if (change.text) next.note = change.text
    else delete next.note
    return next
  }
  if (change.kind === 'complete') return { ...previous, revision, completed: change.completed }
  if (change.kind === 'star') return { ...previous, revision, starred: change.starred }
  return previous
}

export function toLists(records: Records, windows: DateWindow[] = [], searchFrom?: Date): Record<string, ListedTask[]> {
  const lists: Record<string, ListedTask[]> = {}
  const generated: Records = {}
  for (const [seriesId, series] of Object.entries(records)) {
    if (!series.repeat) continue
    function add(day: string) {
      const occurrence = { seriesId, day }
      const id = occurrenceId(occurrence)
      if (records[id] || generated[id]) return false
      generated[id] = occurrenceTask(series, occurrence)
      return true
    }
    for (const { from, through } of windows) {
      for (const day of repeatDates(series.repeat, from, through)) add(day)
    }
    if (searchFrom) {
      // Index one scheduled occurrence per series, plus all saved individual occurrences below.
      let found = false
      for (const day of repeatDates(series.repeat, searchFrom)) {
        if (add(day)) { found = true; break }
      }
      if (!found) {
        for (const day of repeatDates(series.repeat, undefined, searchFrom)) {
          if (add(day)) break
        }
      }
    }
  }
  const tasks = [...Object.entries(records), ...Object.entries(generated)].filter(([, task]) => {
    if (task.deletedBy) return false
    const end = task.occurrence && records[task.occurrence.seriesId]?.repeat?.through
    return !end || task.occurrence!.day <= end || task.listKey <= end
  })
  tasks.sort(([a, first], [b, second]) => first.position - second.position || a.localeCompare(b))
  for (const [recordId, { listKey, id, text, completed, note, starred, repeat, occurrence }] of tasks) {
    (lists[listKey] ??= []).push({
      recordId, id, text, completed, note, starred, occurrence,
      repeat: occurrence ? records[occurrence.seriesId]?.repeat : repeat,
    })
  }
  return lists
}

export function watchTasks(db: Firestore, scope: Workspace, receive: (records: Records, cached: boolean) => void, fail: (error: Error) => void) {
  return onSnapshot(workspaceCollection(db, scope, 'daymarkTasks'), { includeMetadataChanges: true }, snapshot => {
    receive(Object.fromEntries(snapshot.docs.map(task => [task.id, task.data() as StoredTask])), snapshot.metadata.fromCache)
  }, fail)
}

export async function saveChange(db: Firestore, scope: Workspace, change: Change) {
  const key = changeRecordId(change)
  const task = doc(workspaceCollection(db, scope, 'daymarkTasks'), key)
  const receipt = change.kind === 'import' ? null : doc(workspaceCollection(db, scope, 'daymarkOperations'), change.opId)
  const result = await runTransaction(db, async transaction => {
    const [current, applied] = await Promise.all([transaction.get(task), receipt ? transaction.get(receipt) : null])
    const stored = current.data() as StoredTask | undefined
    if (applied?.exists()) return stored
    let previous = stored
    if (!previous && change.occurrence) {
      const series = doc(task.parent, change.occurrence.seriesId)
      previous = scheduledTask((await transaction.get(series)).data() as StoredTask | undefined, change.occurrence)
      if (!previous) throw new Error('This occurrence is no longer scheduled.')
    }
    const next = applyChange(previous, change, true)
    if (next && next !== previous) transaction.set(task, next)
    if (receipt) transaction.set(receipt, { savedAt: serverTimestamp() })
    return next
  })
  return { key, task: result }
}
