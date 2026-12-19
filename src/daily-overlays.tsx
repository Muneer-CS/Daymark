import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { ListedTask } from './task-sync'

const phoneQuery = '(max-width: 760px) and (pointer: coarse) and (hover: none)'
const edge = 12
const gap = 8

export const dateButtonId = (key: string) => `date-${key}`

export function usePhoneLayout() {
  const [phone, setPhone] = useState(() => matchMedia(phoneQuery).matches)
  useLayoutEffect(() => {
    const query = matchMedia(phoneQuery)
    const update = () => setPhone(query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  return phone
}

function useOverlayPosition(key: string, phone = false) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const panel = ref.current
    const anchor = document.getElementById(dateButtonId(key))
    const calendar = anchor?.closest('.calendar')
    if (!panel || !anchor || !calendar) return

    const viewport = window.visualViewport
    function place() {
      if (!panel || !anchor || !calendar) return
      const x = viewport?.offsetLeft ?? 0
      const y = viewport?.offsetTop ?? 0
      const width = viewport?.width ?? document.documentElement.clientWidth
      const height = viewport?.height ?? window.innerHeight
      const bounds = anchor.getBoundingClientRect()

      panel.style.setProperty('--visible-height', `${height}px`)
      panel.style.setProperty('--viewport-bottom', `${Math.max(0, window.innerHeight - y - height)}px`)
      if (phone) {
        panel.style.removeProperty('left')
        panel.style.removeProperty('top')
        panel.style.removeProperty('max-width')
        panel.style.removeProperty('--anchor-height')
        return
      }

      const left = x + edge
      const top = y + edge
      const right = x + width - edge
      const bottom = y + height - edge
      const spaceRight = right - bounds.right - gap
      const spaceLeft = bounds.left - gap - left
      const spaceBelow = bottom - bounds.bottom - gap
      const spaceAbove = bounds.top - gap - top
      const growDown = spaceBelow >= spaceAbove
      panel.style.maxWidth = `${Math.max(0, right - left)}px`
      const panelWidth = panel.offsetWidth
      const fitsBeside = Math.max(spaceRight, spaceLeft) >= panelWidth
      const availableHeight = fitsBeside
        ? (growDown ? bottom - bounds.top : bounds.bottom - top)
        : Math.max(spaceBelow, spaceAbove)
      panel.style.setProperty('--anchor-height', `${Math.min(bottom - top, Math.max(150, availableHeight))}px`)

      const panelHeight = panel.offsetHeight
      const calendarRight = calendar.getBoundingClientRect().right
      const useRight = spaceRight >= panelWidth
        && (bounds.right + gap + panelWidth <= calendarRight || spaceLeft < panelWidth)
      const side = useRight ? bounds.right + gap : bounds.left - gap - panelWidth
      const horizontal = fitsBeside ? side : bounds.left
      const vertical = fitsBeside
        ? (growDown ? bounds.top : bounds.bottom - panelHeight)
        : (growDown ? bounds.bottom + gap : bounds.top - gap - panelHeight)
      panel.style.left = `${Math.max(left, Math.min(horizontal, right - panelWidth))}px`
      panel.style.top = `${Math.max(top, Math.min(vertical, bottom - panelHeight))}px`
    }

    place()
    const observer = new ResizeObserver(place)
    observer.observe(panel)
    observer.observe(anchor)
    function resize() {
      place()
      if (!phone || !panel) return
      const field = panel.querySelector<HTMLTextAreaElement>('.task-note-editor textarea:focus')
      const list = field?.closest<HTMLElement>('.daily-tasks')
      if (!field || !list) return
      const fieldBounds = field.getBoundingClientRect()
      const listBounds = list.getBoundingClientRect()
      if (fieldBounds.height >= listBounds.height || fieldBounds.top < listBounds.top) {
        list.scrollTop += fieldBounds.top - listBounds.top - 3
      } else if (fieldBounds.bottom > listBounds.bottom) {
        list.scrollTop += fieldBounds.bottom - listBounds.bottom + 3
      }
    }
    window.addEventListener('resize', resize)
    window.addEventListener('scroll', place, { passive: true })
    viewport?.addEventListener('resize', resize)
    viewport?.addEventListener('scroll', place)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', resize)
      window.removeEventListener('scroll', place)
      viewport?.removeEventListener('resize', resize)
      viewport?.removeEventListener('scroll', place)
    }
  }, [key, phone])
  return ref
}

export function TaskPreview({ day, tasks }: { day: string; tasks: ListedTask[] }) {
  const ref = useOverlayPosition(day)
  return (
    <div ref={ref} id="date-task-preview" className="task-preview card" role="tooltip" aria-label={
      [...tasks.slice(0, 3).map(task => `${task.completed ? 'Completed' : 'Open'}: ${task.text}`),
        ...(tasks.length > 3 ? [`+${tasks.length - 3} more`] : [])].join('. ')
    }>
      <ul aria-hidden="true">
        {tasks.slice(0, 3).map(task => (
          <li key={task.recordId} className={task.completed ? 'preview-completed' : undefined}>
            <span className="preview-check">{task.completed ? '✓' : '○'}</span>
            <span className="preview-title">{task.text}</span>
          </li>
        ))}
      </ul>
      {tasks.length > 3 && <div className="preview-more" aria-hidden="true">+{tasks.length - 3} more</div>}
    </div>
  )
}

export function DailyPopup({ day, phone, onClose, children, focusTaskId }: {
  day: string
  phone: boolean
  onClose: () => void
  children: ReactNode
  focusTaskId?: string
}) {
  const ref = useOverlayPosition(day, phone)
  useLayoutEffect(() => {
    const panel = ref.current
    const task = focusTaskId ? document.getElementById(focusTaskId) : null
    if (task && panel?.contains(task)) task.focus()
    else panel?.querySelector<HTMLElement>(phone ? '.close-day' : '.add-form input')?.focus({ preventScroll: true })
  }, [day, phone, ref, focusTaskId])

  return (
    <>
      {phone && <div className="daily-scrim" aria-hidden="true" onClick={onClose} />}
      <div
        ref={ref}
        id="daily-popup"
        className={phone ? 'daily-popup daily-sheet card' : 'daily-popup card'}
        role="dialog"
        aria-modal={phone || undefined}
        aria-labelledby="daily-title"
        onKeyDown={event => {
          if (!phone || event.key !== 'Tab') return
          const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), textarea:not([disabled])',
          )).filter(control => !control.closest('[hidden]'))
          const boundary = event.shiftKey ? controls.at(0) : controls.at(-1)
          if (document.activeElement === boundary) {
            event.preventDefault()
            const next = event.shiftKey ? controls.at(-1) : controls.at(0)
            next?.focus()
          }
        }}
      >
        {children}
      </div>
    </>
  )
}
