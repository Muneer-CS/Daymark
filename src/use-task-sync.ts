import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Firestore } from 'firebase/firestore'
import { changeRecordId, newId, projectChange, saveChange, watchTasks, type Change, type ListedTask, type Records } from './task-sync'
import { saveNote, watchNotes, type NoteChange, type Notes } from './note-sync'
import type { TaskLists } from './storage'
import { resolveWorkspace, type Workspace } from './workspace'

type SyncChange = Change | NoteChange
type Pending = { change: SyncChange; order: number; failed?: string }

function sameNote(left: SyncChange, right: SyncChange) {
  if (left.kind === 'note') return right.kind === 'note' && left.day === right.day
  return left.kind === 'task-note' && right.kind === 'task-note'
    && changeRecordId(left) === changeRecordId(right)
}

function loadPending(key: string): Pending[] {
  const queue: Pending[] = []
  for (let index = 0; index < localStorage.length; index++) {
    const name = localStorage.key(index)
    if (!name?.startsWith(key)) continue
    const raw = localStorage.getItem(name)
    if (!raw) continue
    const entry = JSON.parse(raw) as Pending
    if (!entry?.change?.opId || !Number.isFinite(entry.order)) throw new Error('Invalid pending change')
    queue.push(entry)
  }
  return queue.sort((a, b) => a.order - b.order)
}

function merge<T extends { revision: number }>(current: Record<string, T>, incoming: Record<string, T>) {
  const next = { ...current }
  for (const [key, task] of Object.entries(incoming)) {
    if (!current[key] || current[key].revision <= task.revision) next[key] = task
  }
  return next
}

export function useTaskSync(db: Firestore, project: string, uid: string) {
  const key = `daymark.pending.v1.${project}.${uid}.`
  const [initial] = useState(() => {
    try { return { pending: loadPending(key), error: '' } }
    catch { return { pending: [], error: 'This browser couldn’t read saved pending changes.' } }
  })
  const [queue, setQueue] = useState<Pending[]>(initial.pending)
  const pending = useRef(queue)
  const sending = useRef<string | null>(null)
  const order = useRef(initial.pending.at(-1)?.order ?? 0)
  const [records, setRecords] = useState<Records>({})
  const [notes, setNotes] = useState<Notes>({})
  const [workspace, setWorkspace] = useState<Workspace | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'denied' | 'error'>('loading')
  const [cached, setCached] = useState(false)
  const [browserError, setBrowserError] = useState(initial.error)
  const [connectionAttempt, reconnect] = useState(0)
  const [importStatus, setImportStatus] = useState<'idle' | 'running' | 'done' | 'failed'>('idle')
  const importing = useRef(false)
  const secured = useRef(false)

  const changeQueue = useCallback((update: (items: Pending[]) => Pending[]) => {
    const before = pending.current
    const next = update(before)
    pending.current = next
    setQueue(next)
    if (initial.error) return
    try {
      const nextIds = new Set(next.map(item => item.change.opId))
      for (const item of next) {
        // Store separate entries so independent tabs cannot overwrite each other's unsynced changes.
        if (!before.includes(item)) localStorage.setItem(key + item.change.opId, JSON.stringify(item))
      }
      for (const item of before) {
        if (!nextIds.has(item.change.opId)) localStorage.removeItem(key + item.change.opId)
      }
      setBrowserError('')
    } catch {
      setBrowserError('This browser couldn’t keep a recovery copy. Keep this tab open while changes sync.')
    }
  }, [initial.error, key])

  useEffect(() => {
    secured.current = false
    const cache = { tasks: true, notes: true }
    const verified = { tasks: false, notes: false }
    let active = true
    let stopTasks = () => {}
    let stopNotes = () => {}
    function receive(source: keyof typeof cache, fromCache: boolean) {
      if (!active) return false
      cache[source] = fromCache
      if (!fromCache) verified[source] = true
      setCached(cache.tasks || cache.notes)
      if (verified.tasks && verified.notes) {
        secured.current = true
        setStatus('ready')
      }
      return verified[source]
    }
    function fail(error: unknown) {
      if (!active) return
      if (import.meta.env.VITE_DAYMARK_EMULATORS === '1') {
        const code = error instanceof Error && 'code' in error ? error.code : 'unknown'
        const offline = error instanceof Error && /client is offline/i.test(error.message)
        console.warn(`Daymark emulator workspace error: ${code}${offline ? ' (client is offline)' : ''}`)
      }
      active = false
      secured.current = false
      stopTasks()
      stopNotes()
      setWorkspace(null)
      setRecords({})
      setNotes({})
      setStatus(error instanceof Error && 'code' in error && error.code === 'permission-denied' ? 'denied' : 'error')
    }
    void resolveWorkspace(db, uid).then(scope => {
      if (!active) return
      setWorkspace(scope)
      stopTasks = watchTasks(db, scope, (tasks, cached) => {
        if (receive('tasks', cached)) setRecords(current => merge(current, tasks))
      }, fail)
      stopNotes = watchNotes(db, scope, (incoming, cached) => {
        if (receive('notes', cached)) setNotes(current => merge(current, incoming))
      }, fail)
    }).catch(fail)
    return () => {
      active = false
      secured.current = false
      stopTasks()
      stopNotes()
    }
  }, [db, connectionAttempt, uid])

  const first = queue[0]
  useEffect(() => {
    if (status !== 'ready' || !workspace || !first || first.failed) return
    let active = true
    const change = first.change
    const timer = window.setTimeout(async () => {
      if (pending.current[0]?.change.opId !== change.opId) return
      sending.current = change.opId
      try {
        if (change.kind === 'note') {
          const saved = await saveNote(db, workspace, change)
          if (active && saved) setNotes(current => merge(current, { [change.day]: saved }))
        } else {
          const { key: id, task } = await saveChange(db, workspace, change)
          if (active && task) setRecords(current => merge(current, { [id]: task }))
        }
        if (active) changeQueue(items => items.filter(item => item.change.opId !== change.opId))
      } catch (error) {
        if (!active) return
        const message = change.kind === 'note' ? `The note for ${change.day} couldn’t be saved.`
          : change.kind === 'task-note' ? 'A task note couldn’t be saved.'
          : error instanceof Error && !('code' in error) ? error.message : 'A change couldn’t be saved.'
        changeQueue(items => items.map(item => item.change.opId === change.opId ? { ...item, failed: message } : item))
      } finally {
        if (sending.current === change.opId) sending.current = null
      }
    }, change.kind === 'note' || change.kind === 'task-note' ? 450 : 0)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [db, first, status, changeQueue, workspace])

  const projectedRecords = useMemo(() => {
    const projected = { ...records }
    for (const { change } of queue) {
      if (change.kind === 'note') continue
      projectChange(projected, change)
    }
    return projected
  }, [records, queue])

  const noteText = useMemo(() => {
    const text = Object.fromEntries(Object.entries(notes).map(([day, note]) => [day, note.text]))
    for (const { change } of queue) {
      if (change.kind === 'note') text[change.day] = change.text
    }
    return text
  }, [notes, queue])

  function enqueue(change: SyncChange) {
    order.current = Math.max(order.current + 1, Date.now())
    changeQueue(items => {
      const last = items.at(-1)
      // Persist each draft immediately, but replace a draft whose network write hasn't started.
      if (last && sameNote(last.change, change) && last.change.opId !== sending.current) {
        return [...items.slice(0, -1), { ...last, change, order: order.current }]
      }
      return [...items, { change, order: order.current }]
    })
  }

  const taskNoteState = useMemo(() => {
    const expanded: Record<string, 'pending' | 'failed'> = {}
    for (const { change, failed } of queue) {
      if (change.kind !== 'task-note') continue
      const id = changeRecordId(change)
      if (expanded[id] !== 'failed') expanded[id] = failed ? 'failed' : 'pending'
    }
    return expanded
  }, [queue])

  async function importTasks(local: TaskLists) {
    if (workspace?.kind !== 'owner' || importing.current) return
    importing.current = true
    setImportStatus('running')
    let position = Date.now()
    try {
      for (const [listKey, tasks] of Object.entries(local)) {
        for (const task of tasks) {
          if (!secured.current) throw new Error('Owner access changed during import')
          const result = await saveChange(db, workspace, {
            kind: 'import', listKey, taskId: task.id, opId: newId(), task, position: position++,
          })
          if (result.task) {
            const imported = result.task
            setRecords(current => merge(current, { [result.key]: imported }))
          }
        }
      }
      setImportStatus('done')
    } catch {
      setImportStatus('failed')
    } finally {
      importing.current = false
    }
  }

  function retryConnection() {
    setStatus('loading')
    reconnect(attempt => attempt + 1)
  }

  return {
    status, workspace, cached, records: projectedRecords, enqueue, noteText, browserError, pendingCount: queue.length, failure: first?.failed,
    editNote: (day: string, text: string) => enqueue({ kind: 'note', opId: newId(), day, text }),
    editTaskNote: (listKey: string, task: ListedTask, text: string) => enqueue({
      kind: 'task-note', opId: newId(), listKey, taskId: task.id, recordId: task.recordId, occurrence: task.occurrence, text,
    }),
    taskNoteState: (task: ListedTask) => taskNoteState[task.recordId],
    notePending: (day: string) => queue.some(({ change }) => change.kind === 'note' && change.day === day),
    noteFailed: (day: string) => first?.change.kind === 'note' && first.change.day === day && Boolean(first.failed),
    importTasks, importStatus, retryConnection, canImport: workspace?.kind === 'owner',
    retry: () => changeQueue(items => items.map((item, index) => index === 0 ? { ...item, failed: undefined } : item)),
    discard: () => changeQueue(items => items.slice(1)),
  }
}
