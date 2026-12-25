import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react'
import type { Firestore } from 'firebase/firestore'
import { checklistStore, type ChecklistItem, type SavedChecklist } from './checklist-store'
import { Modal } from './modal'
import type { Workspace } from './workspace'

type Store = ReturnType<typeof checklistStore>

function useListWrite() {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(false)
  async function save(write: () => Promise<unknown>) {
    setSaving(true)
    setError(false)
    try {
      await write()
      return true
    } catch {
      setError(true)
      return false
    } finally {
      setSaving(false)
    }
  }
  const feedback = error ? <p className="field-error" role="alert">Couldn’t save the change. Please try again.</p>
    : saving ? <p className="list-saving" role="status">Saving…</p> : null
  return { save, saving, feedback }
}

function TextForm({ label, action, initial = '', maxLength, onSubmit, onCancel }: {
  label: string
  action: string
  initial?: string
  maxLength: number
  onSubmit: (text: string) => Promise<unknown>
  onCancel?: () => void
}) {
  const [text, setText] = useState(initial)
  const [blank, setBlank] = useState(false)
  const field = useRef<HTMLInputElement>(null)
  const errorId = useId()
  const { save, saving, feedback } = useListWrite()

  async function submit(event: FormEvent) {
    event.preventDefault()
    const value = text.trim()
    if (!value) {
      setBlank(true)
      field.current?.focus()
      return
    }
    if (!(await save(() => onSubmit(value)))) return
    if (!onCancel) {
      setText('')
      requestAnimationFrame(() => field.current?.focus())
    }
  }

  return (
    <form className="list-form" onSubmit={submit}>
      <div className="list-form-line">
        <input ref={field} aria-label={label} placeholder={label} maxLength={maxLength}
          autoFocus={Boolean(onCancel)} value={text} readOnly={saving} aria-invalid={blank || undefined}
          aria-describedby={blank ? errorId : undefined} onChange={event => { setText(event.target.value); setBlank(false) }} />
        <button type="submit" className="primary" disabled={saving}>{action}</button>
        {onCancel && <button type="button" className="secondary" disabled={saving} onClick={onCancel}>Cancel</button>}
      </div>
      {blank && <p className="field-error" id={errorId} role="alert">Enter some text first.</p>}
      {feedback}
    </form>
  )
}

function ItemRow({ item, itemId, listId, store }: {
  item: ChecklistItem; itemId: string; listId: string; store: Store
}) {
  const [editing, setEditing] = useState(false)
  const editButton = useRef<HTMLButtonElement>(null)
  const { save, saving, feedback } = useListWrite()

  function closeEditor() {
    setEditing(false)
    requestAnimationFrame(() => editButton.current?.focus())
  }

  return (
    <li className="reusable-item">
      {editing ? <TextForm label="Edit item" action="Save" initial={item.text} maxLength={500} onCancel={closeEditor}
        onSubmit={async text => {
          await store.changeItem(listId, itemId, { kind: 'edit', text })
          closeEditor()
        }} /> : <>
        <div className="reusable-item-line">
          <label className={item.checked ? 'reusable-item-label checked' : 'reusable-item-label'}>
            <input type="checkbox" checked={item.checked} disabled={saving}
              onChange={event => {
                const checked = event.target.checked
                void save(() => store.changeItem(listId, itemId, { kind: 'check', checked }))
              }} />
            <span>{item.text}</span>
          </label>
          <div className="reusable-actions">
            <button type="button" className="secondary" ref={editButton} aria-label={`Edit ${item.text}`}
              disabled={saving} onClick={() => setEditing(true)}>Edit</button>
            <button type="button" className="secondary" aria-label={`Remove ${item.text}`} disabled={saving}
              onClick={() => void save(() => store.changeItem(listId, itemId, { kind: 'remove' }))}>Remove</button>
          </div>
        </div>
        {feedback}
      </>}
    </li>
  )
}

function ListCard({ list, store, onDelete }: { list: SavedChecklist; store: Store; onDelete: () => void }) {
  const headingId = useId()
  const renameButton = useRef<HTMLButtonElement>(null)
  const [renaming, setRenaming] = useState(false)
  const items = Object.entries(list.items).sort(([firstId, first], [secondId, second]) =>
    first.created - second.created || firstId.localeCompare(secondId))

  function closeRename() {
    setRenaming(false)
    requestAnimationFrame(() => renameButton.current?.focus())
  }

  return (
    <section className="card reusable-list" aria-labelledby={headingId}>
      <header className="reusable-list-header">
        <h2 id={headingId}>{list.title}</h2>
        {!renaming && <div className="reusable-actions">
          <button type="button" className="secondary" ref={renameButton} onClick={() => setRenaming(true)}>Rename</button>
          <button type="button" className="secondary" onClick={onDelete}>Delete list</button>
        </div>}
      </header>
      {renaming && <TextForm label="Rename list" action="Save" initial={list.title} maxLength={120}
        onCancel={closeRename} onSubmit={async title => { await store.rename(list.id, title); closeRename() }} />}
      {items.length > 0 && <ul className="reusable-items" aria-label={`Items in ${list.title}`}>
        {items.map(([id, item]) => <ItemRow key={id} item={item} itemId={id} listId={list.id} store={store} />)}
      </ul>}
      <TextForm label="New item" action="Add" maxLength={500} onSubmit={text => store.addItem(list.id, text)} />
    </section>
  )
}

function DeleteListDialog({ list, store, onClose }: { list: SavedChecklist; store: Store; onClose: () => void }) {
  const { save, saving, feedback } = useListWrite()
  return (
    <Modal title="Delete list?" onClose={() => { if (!saving) onClose() }}>
      <p className="move-task-title">Delete “{list.title}” and all its items?</p>
      {feedback}
      <div className="command-actions delete-list-actions">
        <button type="button" className="secondary" disabled={saving} data-dialog-focus onClick={onClose}>Cancel</button>
        <button type="button" className="primary" disabled={saving} onClick={async () => {
          if (await save(() => store.remove(list.id))) onClose()
        }}>Delete list</button>
      </div>
    </Modal>
  )
}

export function ListsScreen({ db, scope }: { db: Firestore; scope: Workspace }) {
  const store = useMemo(() => checklistStore(db, scope), [db, scope])
  const [lists, setLists] = useState<SavedChecklist[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [attempt, setAttempt] = useState(0)
  const [deleting, setDeleting] = useState<SavedChecklist>()

  useEffect(() => store.watch(
    received => { setLists(received); setStatus('ready') },
    () => { setLists([]); setStatus('error') },
  ), [store, attempt])

  return (
    <>
      <h1>Lists</h1>
      {status === 'loading' && <p role="status">Loading lists…</p>}
      {status === 'error' && <div className="lists-error">
        <p className="field-error" role="alert">Daymark couldn’t load your lists.</p>
        <button type="button" className="secondary" onClick={() => { setStatus('loading'); setAttempt(attempt + 1) }}>
          Try again
        </button>
      </div>}
      {status === 'ready' && <>
        <div className="create-list">
          <TextForm label="List title" action="Create list" maxLength={120} onSubmit={store.create} />
        </div>
        {lists.length === 0 && <p className="lists-empty">No lists yet.</p>}
        <div className="reusable-lists">
          {lists.map(list => <ListCard key={list.id} list={list} store={store} onDelete={() => setDeleting(list)} />)}
        </div>
      </>}
      {deleting && <DeleteListDialog list={deleting} store={store} onClose={() => setDeleting(undefined)} />}
    </>
  )
}
