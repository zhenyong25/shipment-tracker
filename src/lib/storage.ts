import type { Job } from './job'

/**
 * Jobs are kept in this browser only. To share them between people,
 * replace these two functions with calls to an API.
 */
const KEY = 'shipment-tracker:jobs:v1'

export function loadJobs(): Job[] {
  const raw = localStorage.getItem(KEY)
  if (!raw) return []
  try {
    const data = JSON.parse(raw)
    if (Array.isArray(data)) return data
  } catch {
    // Handled below.
  }
  // Keep unreadable data aside, so that the next save doesn't destroy it.
  localStorage.setItem(`${KEY}:unreadable`, raw)
  return []
}

export function saveJobs(jobs: Job[]): void {
  localStorage.setItem(KEY, JSON.stringify(jobs))
}
