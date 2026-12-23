import { addDays, format } from 'date-fns'
import type { Exercise, GymDay, GymSet } from './api'

export const MUSCLES: Record<string, { color: string; ex: string[] }> = {
  Chest: { color: '#ef4444', ex: ['Bench Press', 'Incline DB Press', 'Cable Fly', 'Chest Dips', 'Push-ups'] },
  Back: { color: '#3b82f6', ex: ['Deadlift', 'Pull-ups', 'Lat Pulldown', 'Barbell Row', 'Seated Cable Row'] },
  Shoulders: { color: '#f59e0b', ex: ['Overhead Press', 'Lateral Raise', 'Rear Delt Fly', 'Face Pull'] },
  Biceps: { color: '#8b5cf6', ex: ['Barbell Curl', 'Hammer Curl', 'Preacher Curl'] },
  Triceps: { color: '#ec4899', ex: ['Tricep Pushdown', 'Skull Crushers', 'Overhead Extension', 'Close-grip Bench'] },
  Legs: { color: '#22c55e', ex: ['Squat', 'Leg Press', 'Romanian Deadlift', 'Lunges', 'Leg Curl', 'Calf Raise'] },
  Abs: { color: '#06b6d4', ex: ['Plank', 'Crunches', 'Hanging Leg Raise', 'Russian Twist'] },
  Cardio: { color: '#f97316', ex: ['Treadmill', 'Cycling', 'Rowing', 'Jump Rope'] },
  'Warm-up': { color: '#a3e635', ex: ['Jumping Jacks', 'Arm Circles', 'Hip Openers', 'Light Jog', 'Band Pull-aparts'] },
  Rest: { color: '#64748b', ex: [] },
}
export const ALL_EX = Object.entries(MUSCLES).flatMap(([m, v]) => v.ex.map((n) => [n, m] as const))
export const colorOf = (m: string) => MUSCLES[m]?.color ?? '#64748b'
export const key = (d: Date) => format(d, 'yyyy-MM-dd')
export const parse = (k: string) => new Date(k + 'T00:00')
export const byOrder = (a: Exercise, b: Exercise) => a.order - b.order || a.id - b.id
export const newSet = (p?: GymSet): GymSet => ({ reps: p?.reps ?? 10, weight: p?.weight ?? 0, done: false })

// kcal estimate: MET × body kg × hours (+ steps). Time = duration, or ~2.5 min per done set.
export const MET: Record<string, number> = { Cardio: 8, Legs: 6, Back: 6, Chest: 5, Shoulders: 5, Biceps: 3.5, Triceps: 3.5, Abs: 3.5, 'Warm-up': 3.5 }
export const estimate = (day: GymDay, list: Exercise[], kg: number) => {
  const mets = (onlyDone: boolean) => list.flatMap((x) => x.sets.filter((s) => !onlyDone || s.done).map(() => MET[x.muscle] ?? 5))
  const done = mets(true), pool = done.length ? done : mets(false)
  const met = pool.length ? pool.reduce((a, b) => a + b, 0) / pool.length : 5
  const min = day.duration_min || done.length * 2.5
  return Math.round((met * kg * min) / 60 + day.steps * 0.0005 * kg)
}

export const volume = (list: Exercise[]) => Math.round(list.reduce((a, x) => a + x.sets.filter((s) => s.done).reduce((b, s) => b + s.reps * s.weight, 0), 0))
/** Workout flow: warm-ups first, then by order. */
export const chain = (list: Exercise[]) => [...list].sort((a, b) => +(b.muscle === 'Warm-up') - +(a.muscle === 'Warm-up') || byOrder(a, b))
export const addDaysKey = (k: string, n: number) => key(addDays(parse(k), n))
