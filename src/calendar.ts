const dateFormat = new Intl.DateTimeFormat('en-US', {
  weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
})
const monthFormat = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' })

export function localDate(year: number, month: number, day: number) {
  const date = new Date(2000, 0, 1, 12)
  date.setFullYear(year, month, day)
  return date
}

export function monthStart(date: Date, offset = 0) {
  return localDate(date.getFullYear(), date.getMonth() + offset, 1)
}

export function monthKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

export function dayKey(date: Date) {
  return `${monthKey(date)}-${String(date.getDate()).padStart(2, '0')}`
}

export function dateFromKey(key: string) {
  const parts = /^(\d{4,6})-(\d{2})-(\d{2})$/.exec(key)
  if (!parts) return
  const date = localDate(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]))
  if (dayKey(date) === key) return date
}

export const monthLabel = (date: Date) => monthFormat.format(date)
export const dayLabel = (date: Date) => dateFormat.format(date)

export function calendarDays(month: Date) {
  const first = monthStart(month)
  const daysInMonth = localDate(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  return Array.from({ length: first.getDay() + daysInMonth }, (_, index) => {
    const day = index - first.getDay() + 1
    return day > 0 ? localDate(first.getFullYear(), first.getMonth(), day) : null
  })
}
