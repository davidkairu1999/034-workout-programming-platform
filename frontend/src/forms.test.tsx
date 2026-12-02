import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, exerciseSchema, routineSchema, sessionSchema } from './api';
import RoutineForm from './RoutineForm';
import SessionForm from './SessionForm';
import SessionDetail from './SessionDetail';
import Dialog from './Dialog';
import fixtures from './test-fixtures.json';

const exercises = fixtures.exercises.map(e => exerciseSchema.parse(e));
const routine = routineSchema.parse(fixtures.routines[0]);
const session = sessionSchema.parse(fixtures.session);
const callbacks = () => ({ onSaved: vi.fn(), onCancel: vi.fn(), onBusyChange: vi.fn() });
afterEach(() => vi.restoreAllMocks());

describe('ordered routine editor', () => {
  it('requires an exercise and preserves the routine name', async () => {
    const user = userEvent.setup(); const save = vi.spyOn(api, 'saveRoutine');
    render(<RoutineForm exercises={exercises} {...callbacks()} />);
    await user.type(screen.getByLabelText('Routine name'), 'Practice C');
    await user.click(screen.getByRole('button', { name: 'Save routine' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Add at least one'); expect(save).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Routine name')).toHaveValue('Practice C');
  });
  it('keeps repeated exercises distinct and saves reordered targets', async () => {
    const user = userEvent.setup(); const save = vi.spyOn(api, 'saveRoutine').mockResolvedValue(routine); const cb = callbacks();
    render(<RoutineForm exercises={exercises} {...cb} />);
    await user.type(screen.getByLabelText('Routine name'), ' Ordered blocks ');
    for (const id of ['press', 'squat', 'squat']) { await user.selectOptions(screen.getByRole('combobox', { name: 'Exercise to add' }), id); await user.click(screen.getByRole('button', { name: 'Add exercise' })); }
    await user.click(screen.getByRole('button', { name: 'Move entry 2 up' }));
    await user.clear(screen.getByLabelText('Planned reps for entry 1')); await user.type(screen.getByLabelText('Planned reps for entry 1'), '5');
    await user.click(screen.getByRole('button', { name: 'Save routine' }));
    await waitFor(() => expect(cb.onSaved).toHaveBeenCalled());
    expect(save.mock.calls[0][0]).toEqual({ name: 'Ordered blocks', description: '', entries: [{ exercise_id: 'squat', planned_sets: 3, planned_reps: 5 }, { exercise_id: 'press', planned_sets: 3, planned_reps: 8 }, { exercise_id: 'squat', planned_sets: 3, planned_reps: 8 }] });
    expect(cb.onBusyChange.mock.calls).toEqual([[true], [false]]);
  });
  it('removes an entry and moves remaining entries down without changing their targets', async () => {
    const user = userEvent.setup(); const save = vi.spyOn(api, 'saveRoutine').mockResolvedValue(routine);
    render(<RoutineForm exercises={exercises} routine={routine} {...callbacks()} />);
    await user.click(screen.getByRole('button', { name: 'Remove entry 2' }));
    await user.click(screen.getByRole('button', { name: 'Move entry 1 down' }));
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0][0].entries).toEqual([{ exercise_id: 'pushup', planned_sets: 2, planned_reps: 10 }, { exercise_id: 'squat', planned_sets: 3, planned_reps: 5 }]);
    expect(save.mock.calls[0][1]).toBe(routine);
  });
  it('retains a changed draft after a revision conflict', async () => {
    const user = userEvent.setup(); vi.spyOn(api, 'saveRoutine').mockRejectedValue(new Error('Routine changed. Reload before saving.')); const cb = callbacks();
    render(<RoutineForm exercises={exercises} routine={routine} {...cb} />);
    await user.clear(screen.getByLabelText('Routine name')); await user.type(screen.getByLabelText('Routine name'), 'Retained draft');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Routine changed');
    expect(screen.getByLabelText('Routine name')).toHaveValue('Retained draft'); expect(cb.onSaved).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Cancel' })); expect(cb.onCancel).toHaveBeenCalled();
  });
});

describe('actual workout logging', () => {
  const shortRoutine = { ...routine, entries: routine.entries.map(entry => ({ ...entry, planned_sets: 1 })) };
  it('submits exact grams by stable entry IDs, forcing bodyweight loads to zero', async () => {
    const user = userEvent.setup(); const save = vi.spyOn(api, 'saveSession').mockResolvedValue(session); const cb = callbacks();
    render(<SessionForm routine={shortRoutine} {...cb} />);
    const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
    fill('Load (kg) for entry 1 set 1', '60.125'); fill('Load (kg) for entry 2 set 1', '20.2');
    expect(screen.getByLabelText('Load (kg) for entry 3 set 1')).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Add set to entry 1' })); fill('Reps for entry 1 set 2', '3');
    await user.type(screen.getByRole('textbox', { name: 'Workout notes' }), '<b>Plain text</b>');
    await user.click(screen.getByRole('button', { name: 'Save workout' }));
    await waitFor(() => expect(cb.onSaved).toHaveBeenCalledWith(session));
    expect(save.mock.calls[0][0]).toEqual({ routine_id: 'r1', expected_routine_revision: 1, performed_on: '2026-11-30', notes: '<b>Plain text</b>', entries: [{ routine_entry_id: 'r1e1', sets: [{ reps: 5, load_grams: 60125 }, { reps: 3, load_grams: 0 }] }, { routine_entry_id: 'r1e2', sets: [{ reps: 8, load_grams: 20200 }] }, { routine_entry_id: 'r1e3', sets: [{ reps: 10, load_grams: 0 }] }] });
  });
  it('rejects over-precise kg input without losing actual reps or notes', async () => {
    const user = userEvent.setup(); const save = vi.spyOn(api, 'saveSession');
    render(<SessionForm routine={shortRoutine} {...callbacks()} />);
    fireEvent.change(screen.getByLabelText('Load (kg) for entry 1 set 1'), { target: { value: '60.1255' } });
    await user.type(screen.getByRole('textbox', { name: 'Workout notes' }), 'Keep my draft');
    await user.click(screen.getByRole('button', { name: 'Save workout' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('three decimal places'); expect(save).not.toHaveBeenCalled();
    expect(screen.getByRole('textbox', { name: 'Workout notes' })).toHaveValue('Keep my draft');
  });
  it('retains a failed revision draft and removes added sets safely', async () => {
    const user = userEvent.setup(); vi.spyOn(api, 'saveSession').mockRejectedValue(new Error('Routine revision is stale.')); const cb = callbacks();
    render(<SessionForm routine={shortRoutine} {...cb} />);
    await user.click(screen.getByRole('button', { name: 'Add set to entry 1' }));
    await user.click(screen.getByRole('button', { name: 'Remove entry 1 set 1' }));
    expect(screen.getByRole('button', { name: 'Remove entry 1 set 1' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Load (kg) for entry 1 set 1'), { target: { value: '1000' } });
    await user.click(screen.getByRole('button', { name: 'Save workout' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('revision is stale');
    expect(screen.getByLabelText('Load (kg) for entry 1 set 1')).toHaveValue('1000');
    await user.click(screen.getByRole('button', { name: 'Cancel' })); expect(cb.onCancel).toHaveBeenCalled();
  });
});

describe('immutable snapshot detail and modal behavior', () => {
  it('renders saved targets and sets as read-only tables with plain-text notes', async () => {
    vi.spyOn(api, 'session').mockResolvedValue({ ...session, notes: '<img src=x>fictional' });
    render(<SessionDetail id="s1" />);
    expect(await screen.findByRole('heading', { name: '1. Back Squat' })).toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Logged sets for entry 1: Back Squat' });
    expect(within(table).getAllByRole('row')).toHaveLength(4);
    expect(screen.getByText('<img src=x>fictional')).toBeInTheDocument(); expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });
  it('retries a failed detail request and shows the immutable snapshot', async () => {
    const user = userEvent.setup(); const load = vi.spyOn(api, 'session').mockRejectedValueOnce(new Error('Offline')).mockResolvedValue(session);
    render(<SessionDetail id="s1" />); expect(await screen.findByRole('alert')).toHaveTextContent('Offline');
    await user.click(screen.getByRole('button', { name: 'Retry workout' }));
    expect(await screen.findByRole('heading', { name: 'Foundation A' })).toBeInTheDocument(); expect(load).toHaveBeenCalledTimes(2);
  });
  it('focuses the first input after opening and blocks cancellation while saving', async () => {
    const close = vi.fn(); const { rerender } = render(<Dialog title="Editor" busy onClose={close}><input aria-label="First field" /></Dialog>);
    expect(screen.getByLabelText('First field')).toHaveFocus();
    const dialog = screen.getByRole('dialog'); const event = new Event('cancel', { cancelable: true }); fireEvent(dialog, event);
    expect(event.defaultPrevented).toBe(true); expect(close).not.toHaveBeenCalled();
    rerender(<Dialog title="Editor" onClose={close}><input aria-label="First field" /></Dialog>);
    fireEvent(dialog, new Event('cancel', { cancelable: true })); expect(close).toHaveBeenCalled();
  });
});
