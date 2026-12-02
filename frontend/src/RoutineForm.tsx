import { useState } from 'react';
import type { FormEvent } from 'react';
import { api, messageFor } from './api';
import type { Exercise, Routine } from './api';
import { integerValue } from './format';

type DraftEntry = { key: string; exercise_id: string; sets: string; reps: string };
export default function RoutineForm({ exercises, routine, onSaved, onCancel, onBusyChange }: {
  exercises: Exercise[]; routine?: Routine; onSaved: () => void; onCancel: () => void; onBusyChange: (busy: boolean) => void;
}) {
  const [name, setName] = useState(routine?.name ?? '');
  const [description, setDescription] = useState(routine?.description ?? '');
  const [selected, setSelected] = useState(exercises[0]?.id ?? '');
  const [entries, setEntries] = useState<DraftEntry[]>(routine?.entries.map(e => ({ key: e.id, exercise_id: e.exercise_id, sets: String(e.planned_sets), reps: String(e.planned_reps) })) ?? []);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  function update(index: number, field: 'sets' | 'reps', value: string) { setEntries(entries.map((entry, i) => i === index ? { ...entry, [field]: value } : entry)); }
  function move(index: number, offset: number) { const copy = [...entries]; [copy[index], copy[index + offset]] = [copy[index + offset], copy[index]]; setEntries(copy); }
  async function submit(event: FormEvent) {
    event.preventDefault(); setError('');
    if (!entries.length) { setError('Add at least one exercise to the routine.'); return; }
    setBusy(true); onBusyChange(true);
    try {
      await api.saveRoutine({ name: name.trim(), description: description.trim(), entries: entries.map(e => ({ exercise_id: e.exercise_id, planned_sets: integerValue(e.sets, 12, 'Planned sets'), planned_reps: integerValue(e.reps, 100, 'Planned reps') })) }, routine);
      onSaved();
    } catch (caught) { setError(messageFor(caught)); }
    finally { setBusy(false); onBusyChange(false); }
  }
  return <form className="entry-form routine-form" onSubmit={submit}>
    <p className="muted">Build an ordered template. Editing it keeps completed workouts unchanged.</p>
    <label>Routine name<input autoFocus required maxLength={120} value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Foundation C" /></label>
    <label>Routine description<textarea rows={2} maxLength={500} value={description} onChange={e => setDescription(e.target.value)} placeholder="A fictional practice template…" /></label>
    <div className="add-exercise"><label>Exercise to add<select aria-label="Exercise to add" value={selected} onChange={e => setSelected(e.target.value)}>{exercises.map(exercise => <option key={exercise.id} value={exercise.id}>{exercise.name}</option>)}</select></label><button type="button" className="secondary" disabled={entries.length >= 12 || busy} onClick={() => setEntries([...entries, { key: crypto.randomUUID(), exercise_id: selected, sets: '3', reps: '8' }])}>Add exercise</button></div>
    <p className="field-hint">Up to 12 ordered entries. The same exercise can appear in more than one block.</p>
    <ol className="routine-draft">{entries.map((entry, index) => {
      const exercise = exercises.find(e => e.id === entry.exercise_id)!;
      return <li key={entry.key}><div className="draft-heading"><strong>{index + 1}. {exercise.name}</strong><span>{exercise.load_type === 'bodyweight' ? 'Bodyweight' : 'External load'}</span></div><div className="form-grid"><label>Planned sets<input aria-label={`Planned sets for entry ${index + 1}`} type="number" min={1} max={12} step={1} required value={entry.sets} onChange={e => update(index, 'sets', e.target.value)} /></label><label>Planned reps<input aria-label={`Planned reps for entry ${index + 1}`} type="number" min={1} max={100} step={1} required value={entry.reps} onChange={e => update(index, 'reps', e.target.value)} /></label></div><div className="entry-actions"><button type="button" className="text-button" aria-label={`Move entry ${index + 1} up`} disabled={index === 0 || busy} onClick={() => move(index, -1)}>Move up</button><button type="button" className="text-button" aria-label={`Move entry ${index + 1} down`} disabled={index === entries.length - 1 || busy} onClick={() => move(index, 1)}>Move down</button><button type="button" className="text-button danger-text" aria-label={`Remove entry ${index + 1}`} disabled={busy} onClick={() => setEntries(entries.filter((_, i) => i !== index))}>Remove</button></div></li>;
    })}</ol>
    {error && <p role="alert" className="error">{error}</p>}
    <div className="form-actions"><button className="secondary" type="button" disabled={busy} onClick={onCancel}>Cancel</button><button disabled={busy}>{busy ? 'Saving…' : routine ? 'Save changes' : 'Save routine'}</button></div>
  </form>;
}
