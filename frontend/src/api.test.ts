import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, filterParams, messageFor, progressSchema, routineSchema, sessionSchema, summarySchema } from './api';
import fixtures from './test-fixtures.json';

afterEach(() => vi.unstubAllGlobals());
const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const filters = { start: '2026-11-01', end: '2026-12-01' };

describe('validated HTTP client', () => {
  it('passes half-open date filters and cancellation signal to all analytic requests', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(response(fixtures.sessions)).mockResolvedValueOnce(response(fixtures.summary)).mockResolvedValueOnce(response(fixtures.progress));
    vi.stubGlobal('fetch', fetch); const signal = new AbortController().signal;
    await api.sessions(filters, signal); await api.summary(filters, signal); await api.progress('squat', filters, signal);
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(['/api/sessions?start=2026-11-01&end=2026-12-01', '/api/summary?start=2026-11-01&end=2026-12-01', '/api/exercises/squat/progress?start=2026-11-01&end=2026-12-01']);
    expect(fetch.mock.calls[0][1].signal).toBe(signal);
    expect(filterParams({ start: '', end: '' }).toString()).toBe('');
  });
  it('sends the stored revision and mutation header when editing a routine', async () => {
    const fetch = vi.fn().mockResolvedValue(response(fixtures.routines[0])); vi.stubGlobal('fetch', fetch);
    const routine = routineSchema.parse(fixtures.routines[0]);
    await api.saveRoutine({ name: 'Updated', description: '', entries: [{ exercise_id: 'squat', planned_sets: 1, planned_reps: 5 }] }, routine);
    expect(fetch.mock.calls[0][0]).toBe('/api/routines/r1');
    expect(fetch.mock.calls[0][1].method).toBe('PUT');
    expect(fetch.mock.calls[0][1].headers['X-Requested-With']).toBe('Project100');
    expect(JSON.parse(fetch.mock.calls[0][1].body).expected_revision).toBe(1);
  });
  it('creates routines and sessions with POST and encoded detail IDs', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(response(fixtures.routines[0])).mockImplementation(async () => response(fixtures.session)); vi.stubGlobal('fetch', fetch);
    await api.saveRoutine({ name: 'New', description: '', entries: [] });
    await api.saveSession({ routine_id: 'r1', expected_routine_revision: 1, performed_on: '2026-11-30', notes: '', entries: [] });
    await api.session('a/b');
    expect(fetch.mock.calls.map(([url, options]) => [url, options.method])).toEqual([['/api/routines', 'POST'], ['/api/sessions', 'POST'], ['/api/sessions/a%2Fb', undefined]]);
  });
  it('loads runtime-validated catalogue and routines', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(response(fixtures.categories)).mockResolvedValueOnce(response(fixtures.exercises)).mockResolvedValueOnce(response(fixtures.routines)); vi.stubGlobal('fetch', fetch);
    expect(await api.categories()).toHaveLength(3); expect(await api.exercises()).toHaveLength(6); expect(await api.routines()).toHaveLength(2);
  });
  it('exposes revision conflicts and validation failures without swallowing errors', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(response({ detail: 'Routine changed. Reload before saving.' }, 409)).mockResolvedValueOnce(response({ detail: [{}] }, 422)).mockResolvedValueOnce(new Response('unavailable', { status: 503 })); vi.stubGlobal('fetch', fetch);
    await expect(api.routines()).rejects.toThrow('Routine changed');
    await expect(api.routines()).rejects.toThrow('Check the quantities');
    await expect(api.routines()).rejects.toThrow('(503)');
    expect(messageFor(new Error('offline'))).toBe('offline'); expect(messageFor(null)).toContain('Unable to reach');
  });
  it('rejects malformed success responses', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ ...fixtures.summary, set_count: '24' })));
    await expect(api.summary(filters)).rejects.toThrow('unexpected data');
  });
});

describe('workout response invariants', () => {
  it('accepts actual synthetic backend snapshots and totals', () => {
    expect(sessionSchema.parse(fixtures.session).total_reps).toBe(59);
    expect(summarySchema.parse(fixtures.summary).volume_gram_reps).toBe(5005500);
    expect(progressSchema.parse(fixtures.progress).points).toHaveLength(2);
  });
  it('rejects inconsistent set multiplication, bodyweight loads and entry/header totals', () => {
    const mutations = [
      (s: typeof fixtures.session) => { s.entries[0].sets[0].volume_gram_reps++; },
      (s: typeof fixtures.session) => { s.entries[2].sets[0].load_grams = 1; s.entries[2].sets[0].volume_gram_reps = 10; },
      (s: typeof fixtures.session) => { s.entries[0].total_reps++; },
      (s: typeof fixtures.session) => { s.set_count++; },
      (s: typeof fixtures.session) => { s.entries[0].sets[0].position = 2; },
      (s: typeof fixtures.session) => { s.entries[1].routine_entry_id = s.entries[0].routine_entry_id; },
      (s: typeof fixtures.session) => { s.entries[1].id = s.entries[0].id; },
    ];
    for (const mutate of mutations) { const invalid = structuredClone(fixtures.session); mutate(invalid); expect(sessionSchema.safeParse(invalid).success).toBe(false); }
  });
  it('rejects disordered routine positions but allows repeated exercise IDs', () => {
    const repeated = structuredClone(fixtures.routines[0]); repeated.entries[1].exercise_id = repeated.entries[0].exercise_id;
    expect(routineSchema.safeParse(repeated).success).toBe(true);
    repeated.entries[1].position = 0; expect(routineSchema.safeParse(repeated).success).toBe(false);
  });
  it('rejects summary total drift and nonzero bodyweight volume', () => {
    expect(summarySchema.safeParse({ ...fixtures.summary, bodyweight_reps: 61 }).success).toBe(false);
    expect(summarySchema.safeParse({ ...fixtures.summary, total_reps: 187 }).success).toBe(false);
    const invalid = structuredClone(fixtures.summary); invalid.exercises.find(e => e.load_type === 'bodyweight')!.volume_gram_reps = 1; invalid.volume_gram_reps++;
    expect(summarySchema.safeParse(invalid).success).toBe(false);
  });
  it('rejects progress count drift, out-of-order points and bodyweight maximum loads', () => {
    expect(progressSchema.safeParse({ ...fixtures.progress, session_count: 3 }).success).toBe(false);
    expect(progressSchema.safeParse({ ...fixtures.progress, points: [...fixtures.progress.points].reverse() }).success).toBe(false);
    expect(progressSchema.safeParse({ ...fixtures.progress, exercise: { ...fixtures.progress.exercise, load_type: 'bodyweight' } }).success).toBe(false);
  });
});
