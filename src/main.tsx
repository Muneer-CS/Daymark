import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { calendarDays, dateFromKey, dayKey, dayLabel, localDate, monthKey, monthLabel, monthStart } from './calendar'
import { DailyPopup, TaskPreview, dateButtonId, usePhoneLayout } from './daily-overlays'
import { DateTaskDialog, type TaskCommand } from './date-task-dialog'
import { taskStorage, type Task, type TaskLists } from './storage'
import { AccessGate, SyncNotice, type Sync } from './access'
import { newId, toLists, type Change, type ListedTask } from './task-sync'
import { noteLimit } from './note-sync'
import { ImportantTasks, TaskOverview } from './task-overview'
import { ListsScreen } from './lists-screen'
import { firebase } from './firebase-client'
import { TaskSearch, type SearchResult } from './task-search'
import { RepeatDialog } from './repeat-dialog'
import { repeatLabel } from './repeat'
import { ThemeControl, ThemeProvider } from './theme'
import './styles.css'

const weekdays = [
  ['Sun', 'Sunday'], ['Mon', 'Monday'], ['Tue', 'Tuesday'], ['Wed', 'Wednesday'],
  ['Thu', 'Thursday'], ['Fri', 'Friday'], ['Sat', 'Saturday'],
]

type Removal = { listKey: string; task: ListedTask; deletion: string; skipped?: boolean }
type Preview = { day: string; source: 'pointer' | 'focus' }

function loadTasks() {
  try {
    return { lists: taskStorage.load(), error: '' }
  } catch {
    return { lists: {}, error: 'Saved browser tasks couldn’t be opened. The original browser data was kept.' }
  }
}

function Calendar({ month, today, selected, lists, notes, preview, onPreview, onDismissPreview, onMove, onToday, onSelect }: {
  month: Date
  today: Date
  selected: Date | null
  lists: TaskLists
  notes: Record<string, string>
  preview: Preview | null
  onPreview: (preview: Preview) => void
  onDismissPreview: (preview: Preview) => void
  onMove: (offset: number) => void
  onToday: () => void
  onSelect: (date: Date) => void
}) {
  const todayKey = dayKey(today)
  const selectedKey = selected && dayKey(selected)
  return (
    <section className="calendar card" aria-label="Calendar">
      <div className="calendar-header">
        <h2 aria-live="polite">{monthLabel(month)}</h2>
        <div className="calendar-controls">
          <button type="button" className="today-button" onClick={onToday}>Today</button>
          <button type="button" className="arrow" aria-label="Previous month" onClick={() => onMove(-1)}>
            <span className="chevron left" aria-hidden="true" />
          </button>
          <button type="button" className="arrow" aria-label="Next month" onClick={() => onMove(1)}>
            <span className="chevron" aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className="calendar-body">
        <div className="calendar-grid">
          {weekdays.map(([short, full]) => <abbr key={full} title={full} className="weekday">{short}</abbr>)}
          {calendarDays(month).map((date, index) => {
            if (!date) return <span key={`blank-${index}`} aria-hidden="true" />
            const key = dayKey(date)
            const count = lists[key]?.length ?? 0
            const hasNote = Boolean(notes[key]?.trim())
            return (
              <button
                key={key}
                id={dateButtonId(key)}
                type="button"
                className="date"
                aria-label={dayLabel(date) + (count ? `, ${count} ${count === 1 ? 'task' : 'tasks'}` : '') + (hasNote ? ', has note' : '')}
                aria-current={key === todayKey ? 'date' : undefined}
                aria-pressed={key === selectedKey}
                aria-haspopup="dialog"
                aria-expanded={key === selectedKey}
                aria-controls={key === selectedKey ? 'daily-popup' : undefined}
                aria-describedby={preview?.day === key ? 'date-task-preview' : undefined}
                onPointerEnter={event => {
                  if (event.pointerType === 'mouse') onPreview({ day: key, source: 'pointer' })
                }}
                onPointerLeave={() => onDismissPreview({ day: key, source: 'pointer' })}
                onFocus={event => {
                  if (event.currentTarget.matches(':focus-visible')) onPreview({ day: key, source: 'focus' })
                }}
                onBlur={() => onDismissPreview({ day: key, source: 'focus' })}
                onClick={() => onSelect(date)}
              >
                <span>{date.getDate()}</span>
                <span className="date-markers" aria-hidden="true">
                  {count > 0 && <span className="task-dot" />}
                  {hasNote && <span className="note-mark" />}
                </span>
              </button>
            )
          })}
        </div>
        <div className="calendar-legend">
          <span><i className="task-dot" aria-hidden="true" />Has tasks</span>
          <span><i className="note-mark" aria-hidden="true" />Has note</span>
        </div>
      </div>
    </section>
  )
}

type TaskAction = { kind: 'add'; task: Task } | { task: ListedTask } & (
  | { kind: 'edit'; text: string } | { kind: 'complete'; completed: boolean }
  | { kind: 'star'; starred: boolean } | { kind: 'delete'; skipped?: boolean } | { kind: 'move'; destination: string }
)

const checklistTaskId = (daily: boolean, task: ListedTask) => `${daily ? 'daily' : 'monthly'}-task-${task.recordId}`

type NoteEditor = {
  text: string
  pending: boolean
  failed: boolean
  update: (text: string) => void
  retry: () => void
}

function NoteField({ editor, label, id, inline = false }: { editor: NoteEditor; label: string; id: string; inline?: boolean }) {
  return (
    <div className={inline ? 'note-editor task-note-editor' : 'note-editor'}>
      <textarea id={id} aria-label={label} placeholder="Write a note…" value={editor.text}
        autoFocus={inline} maxLength={noteLimit} onChange={event => editor.update(event.target.value)} />
      <div className="note-feedback">
        {editor.failed ? <>
          <span role="alert">Note couldn’t sync. Your text is still here.</span>
          <button type="button" className="secondary" onClick={editor.retry}>Retry note</button>
        </> : <span role="status">{editor.pending ? 'Note waiting to sync…' : editor.text ? 'Note synced' : ''}</span>}
      </div>
    </div>
  )
}

function Checklist({ title, context, tasks, note, taskNote, target, onClose, footer, notice, onAction, onMove, onRepeat }: {
  title: string
  context?: string
  tasks: ListedTask[]
  note?: NoteEditor
  taskNote: (task: ListedTask) => NoteEditor
  target?: SearchResult
  onClose?: () => void
  footer?: ReactNode
  notice?: ReactNode
  onAction: (action: TaskAction) => void
  onMove: (task: ListedTask) => void
  onRepeat?: (task: ListedTask) => void
}) {
  const [draft, setDraft] = useState('')
  const [addError, setAddError] = useState(false)
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null)
  const [pane, setPane] = useState<'tasks' | 'notes'>('tasks')
  const [expandedNote, setExpandedNote] = useState<string | null>(null)
  const addField = useRef<HTMLInputElement>(null)
  const editButton = useRef<HTMLButtonElement | null>(null)
  const completed = tasks.filter(task => task.completed).length
  const headingId = onClose ? 'daily-title' : 'checklist-title'
  const errorId = `${headingId}-add-error`

  useEffect(() => {
    if (!target) return
    setEditing(null)
    setPane(target.kind === 'daily-note' ? 'notes' : 'tasks')
    setExpandedNote(target.kind === 'task-note' ? target.task.recordId : null)
    const id = target.kind === 'daily-note' ? 'daily-note-field'
      : checklistTaskId(headingId === 'daily-title', target.task) + (target.kind === 'task-note' ? '-note' : '')
    const frame = requestAnimationFrame(() => document.getElementById(id)?.focus())
    return () => cancelAnimationFrame(frame)
  }, [target, headingId])

  function addTask(event: FormEvent) {
    event.preventDefault()
    const text = draft.trim()
    if (!text) {
      setAddError(true)
      addField.current?.focus()
      return
    }
    onAction({ kind: 'add', task: { id: newId(), text, completed: false } })
    setDraft('')
    setAddError(false)
    addField.current?.focus()
  }

  function finishEditing() {
    setEditing(null)
    const trigger = editButton.current
    requestAnimationFrame(() => trigger?.focus())
  }

  const taskContent = (
    tasks.length === 0 ? (
      <div className="empty"><span className="empty-icon" aria-hidden="true">✓</span><p>No tasks yet</p></div>
    ) : (
      <ul className="task-list">
        {tasks.map((task, index) => {
          const noteOpen = expandedNote === task.recordId
          const noteLabel = noteOpen ? 'Hide note' : task.note ? 'Note' : 'Add note'
          const repeatDate = task.repeat && dateFromKey(task.repeat.start)
          return (
            <li key={task.recordId} className="task">
              <label className={`task-label${task.completed ? ' completed' : ''}`}
                hidden={Boolean(onClose && editing?.id === task.recordId)}>
                {onClose && <span className="task-number">{index + 1}.</span>}
                <input id={checklistTaskId(Boolean(onClose), task)} type="checkbox" checked={task.completed} aria-label={task.text}
                  onChange={event => onAction({ kind: 'complete', task, completed: event.target.checked })} />
                <span className="task-text">{task.text}
                  {task.repeat && repeatDate && <small className="task-schedule">
                    {repeatLabel(task.repeat.frequency, repeatDate)}{task.repeat.through ? ' · Ended' : ''}
                  </small>}
                </span>
              </label>
              <div className="task-actions" hidden={Boolean(onClose && editing?.id === task.recordId)}>
                <button type="button" className="star-button" aria-label={`Star ${task.text}`} aria-pressed={Boolean(task.starred)}
                  onClick={() => onAction({ kind: 'star', task, starred: !task.starred })}>
                  <span aria-hidden="true">{task.starred ? '★' : '☆'}</span>
                </button>
                <button type="button" className="task-note-button" aria-label={`${noteLabel} for ${task.text}`}
                  aria-expanded={noteOpen} onClick={() => setExpandedNote(noteOpen ? null : task.recordId)}>
                  {noteLabel}
                </button>
                <button type="button" className="edit-button" aria-label={`Edit ${task.text}`}
                  aria-expanded={editing?.id === task.recordId}
                  onClick={event => {
                    editButton.current = event.currentTarget
                    setExpandedNote(null)
                    setEditing({ id: task.recordId, text: task.text })
                  }}>Edit</button>
                <button type="button" aria-label={`Move ${task.text}`} aria-haspopup="dialog"
                  onClick={() => onMove(task)}>Move</button>
                {onRepeat && <button type="button" aria-label={`Repeat ${task.text}`} aria-haspopup="dialog"
                  onClick={() => onRepeat(task)}>Repeat</button>}
                <button type="button" className="delete-button" aria-label={`Delete ${task.text}`}
                  onClick={() => {
                    if (editing?.id === task.recordId) setEditing(null)
                    if (noteOpen) setExpandedNote(null)
                    onAction({ kind: 'delete', task })
                  }}>Delete</button>
              </div>
              {editing?.id === task.recordId && (
                <form className="edit-form" onSubmit={event => {
                  event.preventDefault()
                  const text = editing.text.trim()
                  if (!text) return
                  onAction({ kind: 'edit', task, text })
                  finishEditing()
                }} onKeyDown={event => {
                  if (event.key === 'Escape' && !onClose) finishEditing()
                }}>
                  <input autoFocus aria-label="Edit task" value={editing.text}
                    onChange={event => setEditing({ id: task.recordId, text: event.target.value })} />
                  <div className="edit-actions">
                    <button type="submit" className="primary" disabled={!editing.text.trim()}>Save</button>
                    <button type="button" className="secondary" onClick={finishEditing}>Cancel</button>
                  </div>
                </form>
              )}
              {noteOpen && <NoteField inline editor={taskNote(task)} label={`Task note for ${task.text}`}
                id={`${checklistTaskId(Boolean(onClose), task)}-note`} />}
            </li>
          )
        })}
      </ul>
    )
  )

  return (
    <section className={onClose ? 'checklist daily-checklist' : 'checklist card'} aria-labelledby={headingId}>
      <div className="checklist-header">
        {context && <p className="list-context">{context}</p>}
        {onClose ? (
          <div className="daily-heading">
            <h2 id={headingId}>{title}</h2>
            <button type="button" className="secondary close-day" onClick={onClose}>Close</button>
          </div>
        ) : <h2 id={headingId}>{title}</h2>}
        {!onClose && tasks.length > 0 && <p className="progress">{completed} of {tasks.length} complete</p>}
      </div>
      {note && <div className="daily-switch" role="group" aria-label="Daily editor view">
        <button type="button" aria-pressed={pane === 'tasks'} onClick={() => setPane('tasks')}>Tasks</button>
        <button type="button" aria-pressed={pane === 'notes'} onClick={() => { setPane('notes'); setExpandedNote(null) }}>Notes</button>
      </div>}
      {pane === 'notes' && note ? (
        <NoteField editor={note} id="daily-note-field" label={`Note for ${title}`} />
      ) : <>
        <form className="add-form" onSubmit={addTask}>
          <input ref={addField} aria-label="New task" placeholder="Add a task…" value={draft}
            aria-invalid={addError || undefined} aria-describedby={addError ? errorId : undefined}
            onChange={event => { setDraft(event.target.value); setAddError(false) }} />
          <button className="primary" type="submit"><span aria-hidden="true">+</span> Add</button>
        </form>
        {addError && <p id={errorId} className="field-error" role="alert">Enter a task first.</p>}
        {onClose ? <div className="daily-tasks">{taskContent}</div> : taskContent}
      </>}
      {footer}
      {!(pane === 'notes' && note?.failed) && notice}
    </section>
  )
}

function App({ sync, onSignOut }: { sync: Sync; onSignOut: () => void }) {
  const [local] = useState(() => sync.canImport ? loadTasks() : { lists: {}, error: '' })
  const [showLists, setShowLists] = useState(() => location.hash === '#lists')
  const [today, setToday] = useState(() => new Date())
  const [month, setMonth] = useState(() => monthStart(today))
  const lists = useMemo(() => toLists(sync.records, [
    { through: localDate(today.getFullYear(), today.getMonth(), today.getDate() + 6) },
    { from: month, through: localDate(month.getFullYear(), month.getMonth() + 1, 0) },
  ]), [sync.records, month, today])
  const [selected, setSelected] = useState<Date | null>(null)
  const [focusTaskId, setFocusTaskId] = useState<string>()
  const [preview, setPreview] = useState<Preview | null>(null)
  const [removal, setRemoval] = useState<Removal | null>(null)
  const [command, setCommand] = useState<TaskCommand | null>(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchTarget, setSearchTarget] = useState<SearchResult>()
  const [repeatTarget, setRepeatTarget] = useState<ListedTask>()
  const [addedDate, setAddedDate] = useState<Date | null>(null)
  const lastPosition = useRef(0)
  const phone = usePhoneLayout()
  const monthList = monthKey(month)
  const dayList = selected && dayKey(selected)
  const modalOpen = Boolean(command || searchOpen || repeatTarget)
  const visiblePreview = !selected && preview && lists[preview.day]?.length ? preview : null

  useEffect(() => {
    function navigate() {
      setShowLists(location.hash === '#lists')
      setSelected(null)
      setPreview(null)
      setSearchTarget(undefined)
      setSearchOpen(false)
      setCommand(null)
      setRepeatTarget(undefined)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])

  const closeDay = useCallback(() => {
    setSelected(null)
    setSearchTarget(undefined)
    if (dayList) {
      requestAnimationFrame(() => document.getElementById(dateButtonId(dayList))?.focus({ preventScroll: true }))
    }
  }, [dayList])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (modalOpen || event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return
      if (dayList) {
        event.preventDefault()
        closeDay()
      } else {
        setPreview(null)
      }
    }
    function onOutsideClick(event: MouseEvent) {
      if (modalOpen || !dayList || phone || !(event.target instanceof Element)) return
      if (!event.target.closest('#daily-popup, .date, .today-button, [data-open-checklist]')) closeDay()
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('click', onOutsideClick, true)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('click', onOutsideClick, true)
    }
  }, [modalOpen, dayList, phone, closeDay])

  useEffect(() => {
    if (!removal) return
    const timer = window.setTimeout(() => setRemoval(null), 8000)
    return () => window.clearTimeout(timer)
  }, [removal])

  useEffect(() => {
    let timer: number
    function refreshToday() {
      window.clearTimeout(timer)
      const now = new Date()
      setToday(previous => dayKey(previous) === dayKey(now) ? previous : now)
      const midnight = new Date(now)
      midnight.setHours(24, 0, 0, 0)
      timer = window.setTimeout(refreshToday, Math.min(60_000, midnight.getTime() - now.getTime()))
    }
    refreshToday()
    window.addEventListener('focus', refreshToday)
    document.addEventListener('visibilitychange', refreshToday)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('focus', refreshToday)
      document.removeEventListener('visibilitychange', refreshToday)
    }
  }, [])

  function undoDelete() {
    if (!removal) return
    sync.enqueue({
      kind: 'restore', opId: newId(), listKey: removal.listKey, taskId: removal.task.id,
      recordId: removal.task.recordId, occurrence: removal.task.occurrence, task: removal.task, deletion: removal.deletion,
    })
    setRemoval(null)
  }

  function applyAction(listKey: string, action: TaskAction) {
    const opId = newId()
    const base = { opId, listKey }
    let change: Change
    if (action.kind === 'delete') {
      setRemoval({ listKey, task: action.task, deletion: opId, skipped: action.skipped })
      change = { ...base, kind: 'delete', taskId: action.task.id, recordId: action.task.recordId, occurrence: action.task.occurrence }
    } else if (action.kind === 'add') {
      lastPosition.current = Math.max(Date.now(), lastPosition.current + 1)
      change = { ...base, ...action, taskId: action.task.id, position: lastPosition.current }
    } else {
      const { task, ...update } = action
      change = { ...base, ...update, taskId: task.id, recordId: task.recordId, occurrence: task.occurrence }
    }
    sync.enqueue(change)
  }

  function taskNoteFor(listKey: string, task: ListedTask): NoteEditor {
    const state = sync.taskNoteState(task)
    return {
      text: task.note ?? '', pending: state === 'pending', failed: state === 'failed',
      update: text => sync.editTaskNote(listKey, task, text), retry: sync.retry,
    }
  }

  function openDate(date: Date) {
    setSearchTarget(undefined)
    setPreview(null)
    setSelected(date)
    setFocusTaskId(undefined)
  }

  function openDayTask(date: Date, task: ListedTask) {
    if (monthKey(date) !== monthList) setMonth(monthStart(date))
    openDate(date)
    setFocusTaskId(checklistTaskId(true, task))
    if (!phone) requestAnimationFrame(() => {
      document.getElementById(dateButtonId(dayKey(date)))?.scrollIntoView({ block: 'nearest' })
    })
  }

  function openMonthlyTask(task: ListedTask) {
    setSearchTarget(undefined)
    setSelected(null)
    setPreview(null)
    document.getElementById(checklistTaskId(false, task))?.focus()
  }

  function goToToday() {
    const now = new Date()
    setToday(now)
    setMonth(monthStart(now))
    openDate(now)
  }

  function openMove(listKey: string, task: ListedTask) {
    setPreview(null)
    setCommand({ kind: 'move', listKey, task })
  }

  function openSearchResult(result: SearchResult) {
    const date = dateFromKey(result.listKey)
    const resultMonth = date ?? dateFromKey(`${result.listKey}-01`)
    if (!resultMonth) return
    if (monthKey(resultMonth) !== monthList) setMonth(monthStart(resultMonth))
    setSearchOpen(false)
    setPreview(null)
    setFocusTaskId(undefined)
    setSelected(date ?? null)
    setSearchTarget(result)
    if (date && !phone) requestAnimationFrame(() => {
      document.getElementById(dateButtonId(result.listKey))?.scrollIntoView({ block: 'nearest' })
    })
  }

  const undo = removal && (
    <div className={selected ? 'daily-undo' : 'toast'}>
      <span role="status">{removal.skipped ? 'Occurrence skipped' : 'Task deleted'}</span>
      <button type="button" onClick={undoDelete}>Undo</button>
    </div>
  )

  return (
    <>
      <header className="masthead" inert={Boolean(phone && selected)}>
        <div className="shell masthead-inner">
          <div className="brand"><img className="brand-icon" src="/daymark-icon.png" alt="" width="34" height="34" />Daymark</div>
          <div className="account-tools">
            <time className="current-date" dateTime={dayKey(today)}>{dayLabel(today)}</time>
            <div className="screen-actions">
              {!showLists && <>
                <button type="button" className="secondary" aria-haspopup="dialog" data-open-checklist
                  onClick={() => { setPreview(null); setSearchOpen(true) }}>Search</button>
                <button type="button" className="primary quick-add" aria-haspopup="dialog" data-open-checklist
                  onClick={() => { setPreview(null); setAddedDate(null); setCommand({ kind: 'quick-add' }) }}>Quick Add</button>
              </>}
              <button type="button" className={showLists ? 'primary' : 'secondary'}
                onClick={() => { location.hash = showLists ? 'calendar' : 'lists' }}>{showLists ? 'Calendar' : 'Lists'}</button>
            </div>
            <ThemeControl />
            <button type="button" className="secondary" onClick={onSignOut}>Sign out</button>
          </div>
        </div>
      </header>
      {showLists && firebase && sync.workspace ? (
        <main className="shell main"><ListsScreen db={firebase.db} scope={sync.workspace} /></main>
      ) : <main className="shell main" inert={Boolean(phone && selected)}>
        <h1>Calendar</h1>
        <SyncNotice sync={sync} />
        {addedDate && <p className="quick-add-status" role="status">Task added to {dayLabel(addedDate)}.</p>}
        {local.error && <p className="save-error" role="alert">{local.error}</p>}
        {Object.values(local.lists).some(tasks => tasks.length) && <div className="import-notice">
          <span role="status">
            {sync.importStatus === 'done' ? 'Import confirmed. Original tasks are kept on this browser.'
              : sync.importStatus === 'failed' ? 'Import couldn’t finish. Your original tasks are safe to retry.'
                : sync.importStatus === 'running' ? 'Importing tasks…' : 'Tasks from this browser are available to import.'}
          </span>
          <button className="secondary" type="button" disabled={sync.importStatus === 'running'}
            onClick={() => void sync.importTasks(local.lists)}>
            {sync.importStatus === 'done' ? 'Import again' : 'Import browser tasks'}
          </button>
        </div>}
        <div className="workspace">
          <Calendar month={month} today={today} selected={selected} lists={lists} notes={sync.noteText} preview={visiblePreview}
            onPreview={item => { if (!selected) setPreview(item) }}
            onDismissPreview={item => setPreview(active =>
              active?.day === item.day && active.source === item.source ? null : active)}
            onSelect={openDate}
            onMove={offset => { setMonth(monthStart(month, offset)); setSelected(null); setPreview(null); setSearchTarget(undefined) }}
            onToday={goToToday} />
          <div className="month-sidebar">
            <Checklist key={monthList} title="This Month’s To-Dos" context={monthLabel(month)}
              tasks={lists[monthList] ?? []}
              target={searchTarget?.listKey === monthList ? searchTarget : undefined}
              taskNote={task => taskNoteFor(monthList, task)}
              onMove={task => openMove(monthList, task)}
              onAction={action => applyAction(monthList, action)} />
            <ImportantTasks month={month} lists={lists} onOpenDay={openDayTask} onOpenMonthly={openMonthlyTask} />
          </div>
          <TaskOverview today={today} lists={lists}
            onOpenDay={openDayTask}
            onMove={openMove}
            onComplete={(key, task, completed) => applyAction(key, { kind: 'complete', task, completed })} />
        </div>
      </main>}
      {visiblePreview && <TaskPreview day={visiblePreview.day} tasks={lists[visiblePreview.day]} />}
      {selected && dayList ? (
        <DailyPopup day={dayList} phone={phone} onClose={closeDay} focusTaskId={focusTaskId}>
          <Checklist key={dayList} title={dayLabel(selected)} tasks={lists[dayList] ?? []}
            target={searchTarget?.listKey === dayList ? searchTarget : undefined}
            taskNote={task => taskNoteFor(dayList, task)}
            onMove={task => openMove(dayList, task)}
            onRepeat={setRepeatTarget}
            note={{
              text: sync.noteText[dayList] ?? '', pending: sync.notePending(dayList), failed: sync.noteFailed(dayList),
              update: text => sync.editNote(dayList, text), retry: sync.retry,
            }}
            onClose={closeDay} footer={undo} notice={phone && <SyncNotice sync={sync} compact />}
            onAction={action => applyAction(dayList, action)} />
        </DailyPopup>
      ) : (
        undo
      )}
      {searchOpen && <TaskSearch records={sync.records} notes={sync.noteText} today={today}
        onClose={() => setSearchOpen(false)} onOpen={openSearchResult} />}
      {repeatTarget && selected && dayList && <RepeatDialog
        task={{ ...repeatTarget, repeat: sync.records[repeatTarget.occurrence?.seriesId ?? repeatTarget.recordId]?.repeat }}
        date={selected} cutoff={today} onClose={() => setRepeatTarget(undefined)}
        onStart={frequency => {
          sync.enqueue({ kind: 'repeat', frequency, listKey: dayList, opId: newId(),
            recordId: repeatTarget.recordId, taskId: repeatTarget.id })
          setRepeatTarget(undefined)
        }}
        onSkip={() => {
          applyAction(dayList, { kind: 'delete', task: repeatTarget, skipped: true })
          setRepeatTarget(undefined)
        }}
        onStop={() => {
          sync.enqueue({ kind: 'stop-repeat', through: dayKey(today), listKey: dayList, opId: newId(),
            recordId: repeatTarget.occurrence?.seriesId ?? repeatTarget.recordId, taskId: repeatTarget.id })
          setRepeatTarget(undefined)
        }} />}
      {command && <DateTaskDialog command={command} today={today} onClose={() => setCommand(null)}
        onSubmit={(date, title) => {
          if (command.kind === 'quick-add') {
            applyAction(dayKey(date), { kind: 'add', task: { id: newId(), text: title, completed: false } })
            setAddedDate(date)
          } else {
            applyAction(command.listKey, { kind: 'move', task: command.task, destination: dayKey(date) })
          }
          setCommand(null)
        }} />}
    </>
  )
}

createRoot(document.getElementById('root')!).render(
  <ThemeProvider>
    <AccessGate>{(sync, onSignOut) => <App sync={sync} onSignOut={onSignOut} />}</AccessGate>
  </ThemeProvider>,
)
