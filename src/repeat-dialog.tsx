import { useState } from 'react'
import { dateFromKey, dayLabel } from './calendar'
import { Modal } from './modal'
import { repeatLabel, type Frequency } from './repeat'
import type { ListedTask } from './task-sync'

export function RepeatDialog({ task, date, cutoff, onClose, onStart, onSkip, onStop }: {
  task: ListedTask; date: Date; cutoff: Date; onClose: () => void
  onStart: (frequency: Frequency) => void; onSkip: () => void; onStop: () => void
}) {
  const [frequency, setFrequency] = useState<Frequency>('weekly')
  const schedule = task.repeat
  const anchor = schedule ? dateFromKey(schedule.start) ?? date : date
  const end = schedule?.through && dateFromKey(schedule.through)
  return (
    <Modal title="Repeat task" onClose={onClose}>
      <p className="move-task-title">{task.text}</p>
      {schedule ? <>
        <p className="repeat-summary">{repeatLabel(schedule.frequency, anchor)}{end && `, through ${dayLabel(end)}`}</p>
        {!end && <p className="command-date">Stopping keeps occurrences through {dayLabel(cutoff)}.</p>}
        <div className="repeat-actions">
          <button type="button" className="secondary" onClick={onSkip}>Skip this occurrence</button>
          {!end && <button type="button" className="secondary" onClick={onStop}>Stop future repeats</button>}
          <button type="button" className="secondary" onClick={onClose}>Close</button>
        </div>
      </> : <form onSubmit={event => { event.preventDefault(); onStart(frequency) }}>
        <label>Schedule
          <select data-dialog-focus value={frequency} onChange={event => setFrequency(event.target.value as Frequency)}>
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
          </select>
        </label>
        <p className="command-date">{repeatLabel(frequency, anchor)} starting {dayLabel(anchor)}.</p>
        {frequency === 'monthly' && anchor.getDate() > 28 &&
          <p className="command-date">Shorter months use their last day.</p>}
        <div className="command-actions">
          <button type="button" className="secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="primary">Start repeating</button>
        </div>
      </form>}
    </Modal>
  )
}
