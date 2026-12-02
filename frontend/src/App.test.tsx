import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { api, categorySchema, exerciseSchema, progressSchema, routineSchema, sessionHeaderSchema, summarySchema } from './api';
import fixtures from './test-fixtures.json';

beforeEach(() => {
  vi.spyOn(api, 'categories').mockResolvedValue(fixtures.categories.map(c => categorySchema.parse(c)));
  vi.spyOn(api, 'exercises').mockResolvedValue(fixtures.exercises.map(e => exerciseSchema.parse(e)));
  vi.spyOn(api, 'routines').mockResolvedValue(fixtures.routines.map(r => routineSchema.parse(r)));
  vi.spyOn(api, 'sessions').mockResolvedValue(fixtures.sessions.map(s => sessionHeaderSchema.parse(s)));
  vi.spyOn(api, 'summary').mockResolvedValue(summarySchema.parse(fixtures.summary));
  vi.spyOn(api, 'progress').mockResolvedValue(progressSchema.parse(fixtures.progress));
  vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true }));
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const ready = () => screen.findByRole('heading', { name: 'Exercise progress' });

describe('training workspace', () => {
  it('shows exact saved totals, interactive progress and table alternatives', async () => {
    const user = userEvent.setup(); render(<App />); await ready();
    expect(screen.getByRole('region', { name: 'Training overview' })).toHaveTextContent('5,005.5 kg·reps');
    expect(screen.getByRole('table', { name: 'Workout history for selected filters' })).toHaveTextContent('Foundation A');
    await user.click(screen.getByRole('button', { name: 'Nov 20: 900 kg·reps' }));
    expect(screen.getByText('Nov 20, 2026 · 15 reps · 60 kg maximum load · 900 kg·reps')).toBeInTheDocument();
    await user.click(screen.getByText('View exercise progress table'));
    expect(screen.getByRole('table', { name: 'Exercise progress for selected filters' })).toHaveTextContent('937.5 kg·reps');
  });
  it('applies the same half-open filters to summary, history and progress', async () => {
    render(<App />); await ready();
    fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2026-11-24' } });
    fireEvent.change(screen.getByLabelText('End date (exclusive)'), { target: { value: '2026-11-28' } });
    const filters = { start: '2026-11-24', end: '2026-11-28' };
    await waitFor(() => expect(api.summary).toHaveBeenLastCalledWith(filters, expect.any(AbortSignal)));
    expect(api.sessions).toHaveBeenLastCalledWith(filters, expect.any(AbortSignal));
    expect(api.progress).toHaveBeenLastCalledWith('squat', filters, expect.any(AbortSignal));
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(api.summary).toHaveBeenLastCalledWith({ start: '2026-11-01', end: '2026-12-01' }, expect.any(AbortSignal)));
  });
  it('rejects inverted ranges and hides stale analytics', async () => {
    render(<App />); await ready(); const count = vi.mocked(api.summary).mock.calls.length;
    fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2026-12-01' } });
    expect(screen.getByRole('alert')).toHaveTextContent('End date must be after');
    expect(screen.queryByRole('heading', { name: 'Exercise progress' })).not.toBeInTheDocument();
    expect(api.summary).toHaveBeenCalledTimes(count);
  });
  it('filters catalog by search and category with a useful empty state', async () => {
    const user = userEvent.setup(); render(<App />); await ready();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Exercise category' }), 'upper');
    await user.type(screen.getByLabelText('Search exercises'), 'press');
    const catalog = screen.getByRole('region', { name: 'Exercise catalog' });
    expect(within(catalog).getAllByRole('article')).toHaveLength(1);
    expect(within(catalog).getByRole('heading', { name: 'Dumbbell Press' })).toBeInTheDocument();
    await user.type(screen.getByLabelText('Search exercises'), 'missing');
    expect(catalog).toHaveTextContent('No exercises match');
  });
  it('moves focus to the selected exercise progress after catalogue navigation', async () => {
    const user = userEvent.setup(); const hinge = exerciseSchema.parse(fixtures.exercises.find(e => e.id === 'hinge'));
    vi.mocked(api.progress).mockImplementation(async id => progressSchema.parse({ exercise: id === 'hinge' ? hinge : fixtures.progress.exercise, session_count: 0, set_count: 0, total_reps: 0, volume_gram_reps: 0, points: [] }));
    render(<App />); await ready(); await user.click(screen.getByRole('button', { name: 'View progress for Romanian Deadlift' }));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Exercise progress' })).toHaveFocus());
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ behavior: 'instant', block: 'start' });
    expect(screen.getByRole('combobox', { name: 'Progress exercise' })).toHaveValue('hinge');
  });
  it('recovers from request failure and renders empty exercise/session states', async () => {
    const user = userEvent.setup(); vi.mocked(api.summary).mockRejectedValueOnce(new Error('Offline'));
    vi.mocked(api.sessions).mockResolvedValue([]); vi.mocked(api.routines).mockResolvedValue([]);
    vi.mocked(api.progress).mockResolvedValue(progressSchema.parse({ exercise: fixtures.progress.exercise, session_count: 0, set_count: 0, total_reps: 0, volume_gram_reps: 0, points: [] }));
    render(<App />); expect(await screen.findByRole('alert')).toHaveTextContent('Offline');
    await user.click(screen.getByRole('button', { name: 'Retry loading' })); await ready();
    expect(screen.getByText('No sessions for this exercise')).toBeInTheDocument(); expect(screen.getByText('No workouts in this date range')).toBeInTheDocument();
    expect(screen.getByText(/No routines yet/)).toBeInTheDocument();
  });
  it('renders bodyweight progress as repetitions while keeping external volume zero', async () => {
    const exercise = fixtures.exercises.find(e => e.id === 'pushup')!;
    vi.mocked(api.progress).mockResolvedValue(progressSchema.parse({ exercise, session_count: 1, set_count: 2, total_reps: 20, volume_gram_reps: 0, points: [{ session_id: 's1', performed_on: '2026-11-20', set_count: 2, total_reps: 20, volume_gram_reps: 0, max_load_grams: 0 }] }));
    render(<App />); await ready(); expect(screen.getByRole('button', { name: 'Nov 20: 20 repetitions' })).toBeInTheDocument();
    expect(screen.getByText('20 reps')).toBeInTheDocument();
  });
  it('opens ordered editor, logging and immutable detail dialogs from real controls', async () => {
    const user = userEvent.setup(); vi.spyOn(api, 'session').mockRejectedValue(new Error('Detail unavailable'));
    render(<App />); await ready();
    await user.click(screen.getByRole('button', { name: 'Create routine' })); expect(screen.getByRole('dialog', { name: 'Create routine' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close dialog' }));
    await user.click(screen.getByRole('button', { name: 'Edit routine Foundation A' })); expect(screen.getByLabelText('Routine name')).toHaveValue('Foundation A');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: 'Log workout from Foundation A' })); expect(screen.getByRole('dialog', { name: 'Log workout' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: 'View workout s1' })); expect(screen.getByRole('dialog', { name: 'Workout details' })).toBeInTheDocument();
    expect(await screen.findByRole('alert')).toHaveTextContent('Detail unavailable');
  });
});
