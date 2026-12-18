export type Task = { id: string; text: string; completed: boolean }
export type TaskLists = Record<string, Task[]>

const storageKey = 'daymark.tasks.v1'

function isTask(task: unknown): task is Task {
  if (typeof task !== 'object' || task === null) return false
  return 'id' in task && typeof task.id === 'string'
    && 'text' in task && typeof task.text === 'string'
    && 'completed' in task && typeof task.completed === 'boolean'
}

export const taskStorage = {
  load() {
    const raw = localStorage.getItem(storageKey)
    if (raw === null) return {}
    const lists: unknown = JSON.parse(raw)
    if (typeof lists !== 'object' || lists === null || Array.isArray(lists)
      || !Object.values(lists).every(list => Array.isArray(list) && list.every(isTask))) {
      throw new Error('Invalid saved task data')
    }
    return lists as TaskLists
  },
}
