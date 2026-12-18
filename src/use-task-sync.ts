import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Firestore } from 'firebase/firestore'
import { applyChange, newId, recordKey, saveChange, toLists, watchTasks, type Change, type Records } from './task-sync'
import type { TaskLists } from './storage'

type Pending = { change: Change; order: number; failed?: string }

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

function merge(current: Records, incoming: Records): Records {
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
  const order = useRef(initial.pending.at(-1)?.order ?? 0)
  const [records, setRecords] = useState<Records>({})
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
    const stop = watchTasks(db, (tasks, fromCache) => {
      setCached(fromCache)
      if (!fromCache) secured.current = true
      if (secured.current) {
        setRecords(current => merge(current, tasks))
        setStatus('ready')
      }
    }, error => {
      secured.current = false
      setRecords({})
      setStatus('code' in error && error.code === 'permission-denied' ? 'denied' : 'error')
    })
    return () => {
      secured.current = false
      stop()
    }
  }, [db, connectionAttempt])

  const first = queue[0]
  useEffect(() => {
    if (status !== 'ready' || !first || first.failed) return
    let active = true
    void saveChange(db, first.change).then(result => {
      if (!active) return
      const { key: id, task } = result
      if (task) setRecords(current => merge(current, { [id]: task }))
      changeQueue(items => items.filter(item => item.change.opId !== first.change.opId))
    }, (error: unknown) => {
      if (!active) return
      const message = error instanceof Error && !('code' in error)
        ? error.message : 'A change couldn’t be saved.'
      changeQueue(items => items.map(item => item.change.opId === first.change.opId ? { ...item, failed: message } : item))
    })
    return () => { active = false }
  }, [db, first, status, changeQueue])

  const lists = useMemo(() => {
    const projected = { ...records }
    for (const { change } of queue) {
      const id = recordKey(change.listKey, change.taskId)
      const next = applyChange(projected[id], change)
      if (next) projected[id] = next
    }
    return toLists(projected)
  }, [records, queue])

  function enqueue(change: Change) {
    order.current = Math.max(order.current + 1, Date.now())
    changeQueue(items => [...items, { change, order: order.current }])
  }

  async function importTasks(local: TaskLists) {
    if (importing.current) return
    importing.current = true
    setImportStatus('running')
    let position = Date.now()
    try {
      for (const [listKey, tasks] of Object.entries(local)) {
        for (const task of tasks) {
          if (!secured.current) throw new Error('Owner access changed during import')
          const result = await saveChange(db, {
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
    status, cached, lists, enqueue, browserError, pendingCount: queue.length, failure: first?.failed,
    importTasks, importStatus, retryConnection,
    retry: () => changeQueue(items => items.map((item, index) => index === 0 ? { ...item, failed: undefined } : item)),
    discard: () => changeQueue(items => items.slice(1)),
  }
}
