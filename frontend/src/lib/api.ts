export type Status = 'pending' | 'in_progress' | 'done'
export interface Tag { id: number; name: string; color: string }
export interface Task { id: number; title: string; description: string; status: Status; tags: string[]; created_at: string }
export interface TimeLog { id: number; task_id: number; start: string; end: string; note: string }
export interface Meeting { id: number; title: string; start: string; end: string | null; status: string; transcript: string; original_transcript: string; minutes: string; minutes_at: string; tags: string[] }
export interface Bookmark { id: number; url: string; title: string; description: string; image: string; color: string; x: number; y: number }
export interface GymSet { reps: number; weight: number; done: boolean }
export interface GymDay { date: string; focus: string[]; calories_burned: number; calories_in: number; duration_min: number; steps: number; note: string }
export interface Exercise { id: number; date: string; name: string; muscle: string; sets: GymSet[]; order: number; note: string; x: number; y: number }
export interface Stats { total: number; by_tag: Record<string, number>; by_task: Record<string, number>; by_day: Record<string, number> }

async function req<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const r = await fetch(`/api${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!r.ok) throw new Error((await r.json().catch(() => null))?.detail ?? r.statusText)
  return r.json()
}

const q = (start: string, end: string) => `?start=${start}&end=${end}`

export const api = {
  tags: () => req<Tag[]>('/tags'),
  createTag: (t: Partial<Tag>) => req<Tag>('/tags', 'POST', t),
  tasks: () => req<Task[]>('/tasks'),
  createTask: (t: Partial<Task>) => req<Task>('/tasks', 'POST', t),
  updateTask: (id: number, t: Partial<Task>) => req<Task>(`/tasks/${id}`, 'PATCH', t),
  deleteTask: (id: number) => req(`/tasks/${id}`, 'DELETE'),
  logs: (s: string, e: string) => req<TimeLog[]>(`/timelogs${q(s, e)}`),
  createLog: (l: Partial<TimeLog>) => req<TimeLog>('/timelogs', 'POST', l),
  updateLog: (id: number, l: Partial<TimeLog>) => req<TimeLog>(`/timelogs/${id}`, 'PATCH', l),
  deleteLog: (id: number) => req(`/timelogs/${id}`, 'DELETE'),
  meetings: (s: string, e: string) => req<Meeting[]>(`/meetings${q(s, e)}`),
  allMeetings: () => req<Meeting[]>('/meetings'),
  updateTag: (id: number, t: Partial<Tag>) => req<Tag>(`/tags/${id}`, 'PATCH', t),
  deleteTag: (id: number) => req(`/tags/${id}`, 'DELETE'),
  aiStatus: () => req<{ configured: boolean; model: string }>('/ai/status'),
  settings: () => req<Record<string, unknown>>('/settings'),
  saveSettings: (s: Record<string, unknown>) => req<Record<string, unknown>>('/settings', 'PUT', s),
  updateMeeting: (id: number, m: Partial<Meeting>) => req<Meeting>(`/meetings/${id}`, 'PATCH', m),
  generateMinutes: (id: number) => req<Meeting>(`/meetings/${id}/minutes`, 'POST'),
  deleteMeeting: (id: number) => req(`/meetings/${id}`, 'DELETE'),
  bookmarks: () => req<Bookmark[]>('/bookmarks'),
  createBookmark: (b: Partial<Bookmark>) => req<Bookmark>('/bookmarks', 'POST', b),
  updateBookmark: (id: number, b: Partial<Bookmark>) => req<Bookmark>(`/bookmarks/${id}`, 'PATCH', b),
  deleteBookmark: (id: number) => req(`/bookmarks/${id}`, 'DELETE'),
  gym: (s: string, e: string) => req<{ days: GymDay[]; exercises: Exercise[] }>(`/gym${q(s, e)}`),
  saveGymDay: (date: string, d: Partial<GymDay>) => req<GymDay>(`/gym/days/${date}`, 'PUT', d),
  copyGymDay: (date: string, to: string, move = false) => req(`/gym/days/${date}/copy?to=${to}&move=${move}`, 'POST'),
  createExercise: (x: Partial<Exercise>) => req<Exercise>('/gym/exercises', 'POST', x),
  updateExercise: (id: number, x: Partial<Exercise>) => req<Exercise>(`/gym/exercises/${id}`, 'PATCH', x),
  deleteExercise: (id: number) => req(`/gym/exercises/${id}`, 'DELETE'),
  stats: (s: string, e: string) => req<Stats>(`/stats${q(s, e)}`),
}
