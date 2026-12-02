import { z } from 'zod';

const count = z.number().int().safe().nonnegative();
const positive = count.positive();
const timestamp = z.iso.datetime({ offset: true });
const loadType = z.enum(['external', 'bodyweight']);
const ordered = (rows: { id: string; position: number }[]) => rows.every((row, index) => row.position === index) && new Set(rows.map(row => row.id)).size === rows.length;
const sum = <T,>(rows: T[], value: (row: T) => number) => rows.reduce((total, row) => total + value(row), 0);
export const categorySchema = z.object({ id: z.string(), name: z.string() });
export const exerciseSchema = z.object({ id: z.string(), name: z.string(), category_id: z.string(), category_name: z.string(), load_type: loadType });
const routineEntrySchema = z.object({
  id: z.string(), position: count, exercise_id: z.string(), exercise_name: z.string(), category_id: z.string(),
  category_name: z.string(), load_type: loadType, planned_sets: positive.max(12), planned_reps: positive.max(100),
});
export const routineSchema = z.object({
  id: z.string(), name: z.string(), description: z.string(), revision: positive, created_at: timestamp, updated_at: timestamp,
  entries: z.array(routineEntrySchema).min(1).max(12),
}).refine(routine => ordered(routine.entries), 'Routine entries must have unique IDs and contiguous positions.');
const setSchema = z.object({ id: z.string(), position: count, reps: positive.max(1000), load_grams: count.max(1_000_000), volume_gram_reps: count }).refine(set => set.volume_gram_reps === set.reps * set.load_grams, 'Set volume must equal repetitions × load.');
export const sessionHeaderSchema = z.object({
  id: z.string(), routine_id: z.string(), routine_name: z.string(), routine_revision: positive,
  performed_on: z.iso.date(), notes: z.string(), created_at: timestamp, entry_count: positive,
  set_count: positive, total_reps: positive, volume_gram_reps: count,
});
export const sessionSchema = sessionHeaderSchema.extend({
  entries: z.array(routineEntrySchema.extend({
    routine_entry_id: z.string(), set_count: positive, total_reps: positive, volume_gram_reps: count, sets: z.array(setSchema).min(1).max(50),
  }).refine(entry => ordered(entry.sets) && entry.set_count === entry.sets.length && entry.total_reps === sum(entry.sets, set => set.reps) && entry.volume_gram_reps === sum(entry.sets, set => set.volume_gram_reps) && (entry.load_type !== 'bodyweight' || entry.sets.every(set => set.load_grams === 0)), 'Workout entry totals must match its ordered sets.')).min(1).max(12),
}).refine(session => ordered(session.entries) && new Set(session.entries.map(entry => entry.routine_entry_id)).size === session.entries.length && session.entry_count === session.entries.length && session.set_count === sum(session.entries, entry => entry.set_count) && session.total_reps === sum(session.entries, entry => entry.total_reps) && session.volume_gram_reps === sum(session.entries, entry => entry.volume_gram_reps), 'Workout totals must match its ordered entries.');
export const summarySchema = z.object({
  session_count: count, set_count: count, total_reps: count, bodyweight_reps: count, volume_gram_reps: count,
  exercises: z.array(z.object({ exercise_id: z.string(), exercise_name: z.string(), load_type: loadType, session_count: count, set_count: count, total_reps: count, volume_gram_reps: count })),
}).refine(summary => new Set(summary.exercises.map(exercise => exercise.exercise_id)).size === summary.exercises.length && summary.set_count === sum(summary.exercises, exercise => exercise.set_count) && summary.total_reps === sum(summary.exercises, exercise => exercise.total_reps) && summary.volume_gram_reps === sum(summary.exercises, exercise => exercise.volume_gram_reps) && summary.bodyweight_reps === sum(summary.exercises.filter(exercise => exercise.load_type === 'bodyweight'), exercise => exercise.total_reps) && summary.exercises.every(exercise => exercise.session_count <= summary.session_count && (exercise.load_type !== 'bodyweight' || exercise.volume_gram_reps === 0)), 'Summary totals must match its exercise rows.');
export const progressSchema = z.object({
  exercise: exerciseSchema, session_count: count, set_count: count, total_reps: count, volume_gram_reps: count,
  points: z.array(z.object({ session_id: z.string(), performed_on: z.iso.date(), set_count: positive, total_reps: positive, volume_gram_reps: count, max_load_grams: count.max(1_000_000) })),
}).refine(progress => new Set(progress.points.map(point => point.session_id)).size === progress.points.length && progress.session_count === progress.points.length && progress.set_count === sum(progress.points, point => point.set_count) && progress.total_reps === sum(progress.points, point => point.total_reps) && progress.volume_gram_reps === sum(progress.points, point => point.volume_gram_reps) && progress.points.every((point, index) => (!index || `${progress.points[index - 1].performed_on}/${progress.points[index - 1].session_id}` <= `${point.performed_on}/${point.session_id}`) && (progress.exercise.load_type !== 'bodyweight' || point.max_load_grams === 0 && point.volume_gram_reps === 0)), 'Progress totals and chronological points must agree.');
export type Category = z.infer<typeof categorySchema>;
export type Exercise = z.infer<typeof exerciseSchema>;
export type Routine = z.infer<typeof routineSchema>;
export type SessionHeader = z.infer<typeof sessionHeaderSchema>;
export type Session = z.infer<typeof sessionSchema>;
export type Summary = z.infer<typeof summarySchema>;
export type Progress = z.infer<typeof progressSchema>;
export type Filters = { start: string; end: string };
export type RoutineInput = { name: string; description: string; entries: { exercise_id: string; planned_sets: number; planned_reps: number }[] };
export type SessionInput = { routine_id: string; expected_routine_revision: number; performed_on: string; notes: string; entries: { routine_entry_id: string; sets: { reps: number; load_grams: number }[] }[] };

function detailMessage(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null || !('detail' in body)) return;
  if (typeof body.detail === 'string') return body.detail;
  if (Array.isArray(body.detail)) return 'Check the quantities and dates, then try again. Sets, repetitions, and loads must be within the supported ranges.';
}
async function request<T>(path: string, schema: z.ZodType<T>, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`/api${path}`, { ...options, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'Project100', ...options.headers } });
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    throw new Error(detailMessage(body) ?? `The server could not complete this request (${response.status}). Please retry.`);
  }
  const data: unknown = await response.json();
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw new Error('The server returned unexpected data. Please retry.');
  return parsed.data;
}
export function filterParams(filters: Filters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.start) params.set('start', filters.start);
  if (filters.end) params.set('end', filters.end);
  return params;
}
export const api = {
  categories: (signal?: AbortSignal) => request('/categories', z.array(categorySchema), { signal }),
  exercises: (signal?: AbortSignal) => request('/exercises', z.array(exerciseSchema), { signal }),
  routines: (signal?: AbortSignal) => request('/routines', z.array(routineSchema), { signal }),
  saveRoutine: (input: RoutineInput, routine?: Routine) => request(`/routines${routine ? `/${encodeURIComponent(routine.id)}` : ''}`, routineSchema, { method: routine ? 'PUT' : 'POST', body: JSON.stringify(routine ? { ...input, expected_revision: routine.revision } : input) }),
  sessions: (filters: Filters, signal?: AbortSignal) => request(`/sessions?${filterParams(filters)}`, z.array(sessionHeaderSchema), { signal }),
  session: (id: string, signal?: AbortSignal) => request(`/sessions/${encodeURIComponent(id)}`, sessionSchema, { signal }),
  saveSession: (input: SessionInput) => request('/sessions', sessionSchema, { method: 'POST', body: JSON.stringify(input) }),
  summary: (filters: Filters, signal?: AbortSignal) => request(`/summary?${filterParams(filters)}`, summarySchema, { signal }),
  progress: (id: string, filters: Filters, signal?: AbortSignal) => request(`/exercises/${encodeURIComponent(id)}/progress?${filterParams(filters)}`, progressSchema, { signal }),
};
export const messageFor = (error: unknown): string => error instanceof Error ? error.message : 'Unable to reach the server. Please retry.';
