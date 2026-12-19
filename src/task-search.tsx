import { useMemo, useState } from 'react'
import { dateFromKey, dayLabel, monthLabel } from './calendar'
import { Modal } from './modal'
import { toLists, type ListedTask, type Records } from './task-sync'

export type SearchResult = { listKey: string } & (
  | { kind: 'task' | 'task-note'; task: ListedTask; excerpt?: string }
  | { kind: 'daily-note'; excerpt: string }
)

const singleLine = (text: string) => text.replace(/\s+/g, ' ').trim()

function noteExcerpt(text: string, query: string) {
  const line = singleLine(text)
  const index = line.toLowerCase().indexOf(query)
  if (index === -1) return
  const start = Math.max(0, index - 34)
  const end = Math.min(line.length, Math.max(start + 100, index + Math.min(query.length, 100) + 18))
  return `${start ? '…' : ''}${line.slice(start, end)}${end < line.length ? '…' : ''}`
}

export function TaskSearch({ records, notes, today, onOpen, onClose }: {
  records: Records; notes: Record<string, string>; today: Date
  onOpen: (result: SearchResult) => void; onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const lists = useMemo(() => toLists(records, [], today), [records, today])
  const results = useMemo(() => {
    const match = singleLine(query).toLowerCase()
    if (!match) return []
    const found: SearchResult[] = []
    for (const [listKey, tasks] of Object.entries(lists)) {
      for (const task of tasks) {
        if (singleLine(task.text).toLowerCase().includes(match)) found.push({ listKey, kind: 'task', task })
        const excerpt = task.note && noteExcerpt(task.note, match)
        if (excerpt) found.push({ listKey, kind: 'task-note', task, excerpt })
      }
    }
    for (const [listKey, note] of Object.entries(notes)) {
      const excerpt = noteExcerpt(note, match)
      if (excerpt) found.push({ listKey, kind: 'daily-note', excerpt })
    }
    return found.sort((left, right) => right.listKey.localeCompare(left.listKey))
  }, [lists, notes, query])

  return (
    <Modal title="Search Daymark" onClose={onClose} className="search-dialog">
      <div className="search-field">
        <label>Search tasks and notes
          <input type="search" data-dialog-focus value={query} onChange={event => setQuery(event.target.value)}
            placeholder="Search all months…" />
        </label>
        <button type="button" className="secondary" onClick={onClose}>Close</button>
      </div>
      {query.trim() && <>
        <p className="command-date search-count" role="status">
          {results.length ? `${results.length} ${results.length === 1 ? 'result' : 'results'}` : 'No matching tasks or notes.'}
        </p>
        <ul className="search-results">
          {results.map(result => {
            const date = dateFromKey(result.listKey)
            const month = dateFromKey(`${result.listKey}-01`)
            const title = result.kind === 'daily-note' ? 'Daily note' : result.task.text
            const context = date ? dayLabel(date) : month ? monthLabel(month) : result.listKey
            return (
              <li key={`${result.listKey}/${result.kind}/${result.kind === 'daily-note' ? '' : result.task.recordId}`}>
                <button type="button" onClick={() => onOpen(result)}>
                  <span className="search-result-title">{title}</span>
                  <span className="search-result-context">{context}{result.kind === 'task-note' ? ' · Task note' : ''}</span>
                  {result.excerpt && <span className="search-result-excerpt">{result.excerpt}</span>}
                </button>
              </li>
            )
          })}
        </ul>
      </>}
    </Modal>
  )
}
