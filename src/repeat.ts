import { dateFromKey, dayKey, localDate } from './calendar'

export type Frequency = 'daily' | 'weekly' | 'monthly'
export type RepeatSchedule = {
  frequency: Frequency
  start: string
  through?: string
  text: string
  note?: string
  starred?: boolean
}
export type Occurrence = { seriesId: string; day: string }
export type DateWindow = { from?: Date; through: Date }

const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'long' })
const calendarDay = (date: Date) => localDate(date.getFullYear(), date.getMonth(), date.getDate())
const dayNumber = (date: Date) => {
  const utc = new Date(0)
  utc.setUTCFullYear(date.getFullYear(), date.getMonth(), date.getDate())
  return utc.getTime() / 86_400_000
}
const monthNumber = (date: Date) => date.getFullYear() * 12 + date.getMonth()

export const occurrenceId = ({ seriesId, day }: Occurrence) => `repeat:${day}:${seriesId}`

export function repeatLabel(frequency: Frequency, date: Date) {
  if (frequency === 'daily') return 'Every day'
  if (frequency === 'weekly') return `Every ${weekday.format(date)}`
  return `Monthly on day ${date.getDate()}`
}

export function* repeatDates(schedule: RepeatSchedule, from?: Date, through?: Date) {
  const start = dateFromKey(schedule.start)
  if (!start) return
  const stopped = schedule.through ? dateFromKey(schedule.through) : undefined
  let end = through && calendarDay(through)
  if (stopped && (!end || stopped < end)) end = stopped
  const first = from ? calendarDay(from) : start
  const monthly = schedule.frequency === 'monthly'
  const interval = schedule.frequency === 'weekly' ? 7 : 1
  const initial = monthly ? monthNumber(first) - monthNumber(start)
    : Math.ceil((dayNumber(first) - dayNumber(start)) / interval)

  // The first date is the original task. Subsequent dates share its schedule.
  for (let index = Math.max(1, initial); ; index++) {
    let date: Date
    if (monthly) {
      const month = start.getMonth() + index
      const lastDay = localDate(start.getFullYear(), month + 1, 0).getDate()
      date = localDate(start.getFullYear(), month, Math.min(start.getDate(), lastDay))
    } else {
      date = localDate(start.getFullYear(), start.getMonth(), start.getDate() + index * interval)
    }
    if (!Number.isFinite(date.getTime()) || (end && date > end)) return
    if (date >= first) yield dayKey(date)
  }
}
