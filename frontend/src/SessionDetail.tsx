import { useEffect, useState } from 'react';
import { api, messageFor } from './api';
import type { Session } from './api';
import { dateLabel, loadLabel, volumeLabel } from './format';

export default function SessionDetail({ id }: { id: string }) {
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const controller = new AbortController(); setSession(null); setError('');
    api.session(id, controller.signal).then(result => { if (!controller.signal.aborted) setSession(result); }).catch(caught => { if (!controller.signal.aborted) setError(messageFor(caught)); });
    return () => controller.abort();
  }, [id, version]);
  if (error) return <div role="alert" className="error"><p>{error}</p><button className="secondary" onClick={() => setVersion(v => v + 1)}>Retry workout</button></div>;
  if (!session) return <p role="status" className="muted">Loading workout details…</p>;
  return <div className="session-detail"><div className="form-context"><p className="eyebrow">COMPLETED WORKOUT</p><h3>{session.routine_name}</h3><span>{dateLabel(session.performed_on)} · Routine version {session.routine_revision}</span><p>This saved snapshot keeps its exercise order, targets, and actual sets.</p></div>
    <dl className="snapshot-totals"><div><dt>Sets</dt><dd>{session.set_count}</dd></div><div><dt>Repetitions</dt><dd>{session.total_reps}</dd></div><div><dt>External volume</dt><dd>{volumeLabel(session.volume_gram_reps)}</dd></div></dl>
    {session.entries.map((entry, index) => <section className="snapshot-entry" key={entry.id}><h3>{index + 1}. {entry.exercise_name}</h3><p className="field-hint">Planned {entry.planned_sets} × {entry.planned_reps} · {entry.load_type === 'bodyweight' ? 'Bodyweight, zero external load' : 'Total external load'}</p><div className="table-scroll" tabIndex={0} role="region" aria-label={`Logged sets for entry ${index + 1}`}><table className="compact-table"><caption className="sr-only">{`Logged sets for entry ${index + 1}: ${entry.exercise_name}`}</caption><thead><tr><th scope="col">Set</th><th scope="col">Reps</th><th scope="col">Load</th><th scope="col">Volume</th></tr></thead><tbody>{entry.sets.map(set => <tr key={set.id}><th scope="row">{set.position + 1}</th><td>{set.reps}</td><td>{loadLabel(set.load_grams)}</td><td>{volumeLabel(set.volume_gram_reps)}</td></tr>)}</tbody></table></div></section>)}
    <section className="snapshot-notes"><h3>Notes</h3><p>{session.notes || 'No notes recorded.'}</p></section>
  </div>;
}
