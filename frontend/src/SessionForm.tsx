import { useState } from 'react';
import type { FormEvent } from 'react';
import { api, messageFor } from './api';
import type { Routine, Session } from './api';
import { integerValue, toGrams } from './format';

type DraftSet = { key: string; reps: string; load: string };
export default function SessionForm({ routine, onSaved, onCancel, onBusyChange }: { routine: Routine; onSaved: (session: Session) => void; onCancel: () => void; onBusyChange: (busy: boolean) => void }) {
  const [date, setDate] = useState('2026-11-30');
  const [notes, setNotes] = useState('');
  const [sets, setSets] = useState<DraftSet[][]>(() => routine.entries.map(entry => Array.from({ length: entry.planned_sets }, (_, i) => ({ key: `${entry.id}-${i}`, reps: String(entry.planned_reps), load: '0' }))));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  function update(entryIndex: number, setIndex: number, field: 'reps' | 'load', value: string) { setSets(sets.map((entry, i) => i === entryIndex ? entry.map((set, j) => j === setIndex ? { ...set, [field]: value } : set) : entry)); }
  function addSet(index: number) { setSets(sets.map((entry, i) => i === index ? [...entry, { key: crypto.randomUUID(), reps: String(routine.entries[index].planned_reps), load: '0' }] : entry)); }
  function removeSet(entryIndex: number, setIndex: number) { setSets(sets.map((entry, i) => i === entryIndex ? entry.filter((_, j) => j !== setIndex) : entry)); }
  async function submit(event: FormEvent) {
    event.preventDefault(); setError(''); setBusy(true); onBusyChange(true);
    try {
      const session = await api.saveSession({
        routine_id: routine.id, expected_routine_revision: routine.revision, performed_on: date, notes: notes.trim(),
        entries: routine.entries.map((entry, index) => ({ routine_entry_id: entry.id, sets: sets[index].map(set => ({ reps: integerValue(set.reps, 1000, 'Actual reps'), load_grams: entry.load_type === 'bodyweight' ? 0 : toGrams(set.load) })) })),
      });
      onSaved(session);
    } catch (caught) { setError(messageFor(caught)); }
    finally { setBusy(false); onBusyChange(false); }
  }
  return <form className="entry-form session-form" onSubmit={submit}>
    <div className="form-context"><strong>{routine.name}</strong><span>Routine version {routine.revision}</span><p>Confirm actual sets and repetitions. Planned reps are prefilled; external loads start at zero.</p></div>
    <label>Workout date<input autoFocus required type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
    {routine.entries.map((entry, index) => <fieldset key={entry.id} className="session-entry"><legend>{index + 1}. {entry.exercise_name}</legend><p className="field-hint">Planned {entry.planned_sets} × {entry.planned_reps}. {entry.load_type === 'bodyweight' ? 'Bodyweight repetitions are tracked separately; external load and volume are zero.' : 'Enter total external load in kg, including both dumbbells when applicable.'}</p>
      <div className="set-labels" aria-hidden="true"><span>Set</span><span>Actual reps</span><span>Load (kg)</span><span /></div>
      {sets[index].map((set, setIndex) => <div className="set-row" key={set.key}><span className="set-number">{setIndex + 1}</span><input aria-label={`Reps for entry ${index + 1} set ${setIndex + 1}`} required type="number" min={1} max={1000} step={1} value={set.reps} onChange={e => update(index, setIndex, 'reps', e.target.value)} /><input aria-label={`Load (kg) for entry ${index + 1} set ${setIndex + 1}`} required inputMode="decimal" disabled={entry.load_type === 'bodyweight'} value={entry.load_type === 'bodyweight' ? '0' : set.load} onChange={e => update(index, setIndex, 'load', e.target.value)} /><button type="button" className="text-button danger-text" aria-label={`Remove entry ${index + 1} set ${setIndex + 1}`} disabled={sets[index].length === 1 || busy} onClick={() => removeSet(index, setIndex)}>Remove</button></div>)}
      <button type="button" className="text-button add-set" aria-label={`Add set to entry ${index + 1}`} disabled={sets[index].length >= 50 || busy} onClick={() => addSet(index)}>Add set</button>
    </fieldset>)}
    <label>Workout notes<textarea maxLength={1000} rows={3} value={notes} onChange={e => setNotes(e.target.value)} placeholder="Fictional session notes…" /></label>
    <p className="field-hint">Saving creates an immutable workout record. Later routine changes do not change this session.</p>
    {error && <p role="alert" className="error">{error}</p>}
    <div className="form-actions"><button type="button" className="secondary" disabled={busy} onClick={onCancel}>Cancel</button><button disabled={busy}>{busy ? 'Saving…' : 'Save workout'}</button></div>
  </form>;
}
