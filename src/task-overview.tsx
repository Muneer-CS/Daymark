import { calendarDays, dateFromKey, dayKey, dayLabel, localDate, monthKey } from './calendar'
import type { ListedTask } from './task-sync'

const summaryDate = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
const sourceDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' })

export function TaskOverview({ today, lists, onOpenDay, onComplete, onMove }: {
  today: Date
  lists: Record<string, ListedTask[]>
  onOpenDay: (date: Date, task: ListedTask) => void
  onComplete: (key: string, task: ListedTask, completed: boolean) => void
  onMove: (key: string, task: ListedTask) => void
}) {
  const upcoming = Array.from({ length: 7 }, (_, offset) =>
    localDate(today.getFullYear(), today.getMonth(), today.getDate() + offset))
  const missed = Object.entries(lists).flatMap(([key, tasks]) => {
    const date = dateFromKey(key)
    return date && date < upcoming[0]
      ? tasks.filter(task => !task.completed).map(task => ({ key, date, task }))
      : []
  }).sort((first, second) => second.date.getTime() - first.date.getTime())

  return (
    <aside className="overview">
      <section className="card overview-panel upcoming-panel" aria-labelledby="next-seven-title">
        <h2 id="next-seven-title">Next 7 Days</h2>
        <ol className="upcoming-days">
          {upcoming.map((date, index) => {
            const key = dayKey(date)
            const tasks = lists[key] ?? []
            return (
              <li key={key} className="upcoming-day">
                <h3><time dateTime={key} aria-label={dayLabel(date)}>{summaryDate.format(date)}</time>
                  {index === 0 && <span className="upcoming-today">Today</span>}
                </h3>
                {tasks.length ? (
                  <ul className="overview-list">
                    {tasks.map(task => (
                      <li key={task.recordId} className={task.completed ? 'overview-task completed' : 'overview-task'}>
                        <input type="checkbox" checked={task.completed} aria-label={task.text}
                          onChange={event => onComplete(key, task, event.target.checked)} />
                        <button type="button" className="overview-link" data-open-checklist
                          onClick={() => onOpenDay(date, task)}>{task.text}</button>
                      </li>
                    ))}
                  </ul>
                ) : <p className="overview-empty">No tasks</p>}
              </li>
            )
          })}
        </ol>
      </section>
      {missed.length > 0 && <details className="card overview-panel missed-panel">
        <summary>Missed Tasks <span className="missed-count">{missed.length}</span></summary>
        <ul className="overview-list missed-list">
          {missed.map(({ key, date, task }) => (
            <li key={task.recordId} className="overview-task missed-task">
              <input type="checkbox" checked={task.completed} aria-label={task.text}
                onChange={event => onComplete(key, task, event.target.checked)} />
              <div className="missed-label">
                <button type="button" className="overview-link" data-open-checklist
                  onClick={() => onOpenDay(date, task)}>{task.text}</button>
                <time className="task-source" dateTime={key}>{summaryDate.format(date)}, {date.getFullYear()}</time>
              </div>
              <button type="button" className="secondary missed-move" aria-label={`Move ${task.text}`}
                aria-haspopup="dialog" onClick={() => onMove(key, task)}>Move</button>
            </li>
          ))}
        </ul>
      </details>}
    </aside>
  )
}

export function ImportantTasks({ month, lists, onOpenDay, onOpenMonthly }: {
  month: Date
  lists: Record<string, ListedTask[]>
  onOpenDay: (date: Date, task: ListedTask) => void
  onOpenMonthly: (task: ListedTask) => void
}) {
  const important = [
    ...(lists[monthKey(month)] ?? []).map(task => ({ task, date: null, key: monthKey(month) })),
    ...calendarDays(month).flatMap(date => date
      ? (lists[dayKey(date)] ?? []).map(task => ({ task, date, key: dayKey(date) }))
      : []),
  ].filter(({ task }) => task.starred && !task.completed)
  return (
    <section className="card overview-panel important-panel" aria-labelledby="important-title">
      <h2 id="important-title">Important Tasks</h2>
      {important.length ? (
        <ul className="overview-list important-list">
          {important.map(({ task, date, key }) => (
            <li key={task.recordId} className="important-task">
              <button type="button" className="overview-link" data-open-checklist
                onClick={() => date ? onOpenDay(date, task) : onOpenMonthly(task)}>{task.text}</button>
              {date ? <time className="task-source" dateTime={key} aria-label={dayLabel(date)}>{sourceDate.format(date)}</time>
                : <span className="task-source">Monthly</span>}
            </li>
          ))}
        </ul>
      ) : <p className="overview-empty">No unfinished starred tasks this month.</p>}
    </section>
  )
}
