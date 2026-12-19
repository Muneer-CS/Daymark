import { useState, type FormEvent } from 'react'
import { dateFromKey, dayKey, dayLabel, localDate } from './calendar'
import { Modal } from './modal'
import type { ListedTask } from './task-sync'

export type TaskCommand = { kind: 'quick-add' } | { kind: 'move'; listKey: string; task: ListedTask }
type DateChoice = 'today' | 'tomorrow' | 'pick'

export function DateTaskDialog({ command, today, onClose, onSubmit }: {
  command: TaskCommand
  today: Date
  onClose: () => void
  onSubmit: (date: Date, title: string) => void
}) {
  const moving = command.kind === 'move'
  const [choice, setChoice] = useState<DateChoice>('today')
  const [title, setTitle] = useState('')
  const [picked, setPicked] = useState(dayKey(today))
  const date = choice === 'pick' ? dateFromKey(picked)
    : localDate(today.getFullYear(), today.getMonth(), today.getDate() + (choice === 'tomorrow' ? 1 : 0))
  const sameDate = moving && date && dayKey(date) === command.listKey

  function submit(event: FormEvent) {
    event.preventDefault()
    const text = title.trim()
    if (date && !sameDate && (moving || text)) onSubmit(date, text)
  }

  return (
    <Modal title={moving ? 'Move task' : 'Quick Add'} onClose={onClose}>
      {moving && <p className="move-task-title">{command.task.text}</p>}
      <form onSubmit={submit}>
        {!moving && <label>Task
          <input data-dialog-focus placeholder="Add a task…" value={title} required
            onChange={event => setTitle(event.target.value)} />
        </label>}
        <label>Destination
          <select data-dialog-focus={moving || undefined} value={choice} onChange={event => setChoice(event.target.value as DateChoice)}>
            <option value="today">Today</option>
            <option value="tomorrow">Tomorrow</option>
            <option value="pick">Pick a date</option>
          </select>
        </label>
        {choice === 'pick' && <label>Date
          <input type="date" min="1000-01-01" max="9999-12-31" value={picked} required
            onChange={event => setPicked(event.target.value)} />
        </label>}
        {date && <p className="command-date">{dayLabel(date)}{sameDate ? ' (current date)' : ''}</p>}
        <div className="command-actions">
          <button type="button" className="secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="primary" disabled={!date || Boolean(sameDate) || (!moving && !title.trim())}>
            {moving ? 'Move' : 'Add'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
