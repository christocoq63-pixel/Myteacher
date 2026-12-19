// Mon planning : le rythme habituel, et le déplacement du prochain cours.
import { useState } from 'react';
import { Chips } from './Chips';
import type { Choice } from './choices';
import { DAYS, type PlanView, bookNext, savePlan, whenLabel } from './studyPlan';

type Props = { view: PlanView; choice: Choice; teacher: string; onChange: (v: PlanView) => void; onDone: () => void };

const LENGTHS = ['10', '15', '20', '30', '45', '60'];
const REMINDERS = [{ value: 'sms', label: 'SMS' }, { value: 'email', label: 'E-mail' }, { value: 'none', label: 'Aucun' }];

export function PlanScreen({ view, choice, teacher, onChange, onDone }: Props) {
  const plan = view.plan;
  const [days, setDays] = useState(plan?.days ?? [1, 2, 3, 4, 5, 6, 7]);
  const [time, setTime] = useState(plan?.time ?? '18:00');
  const [minutes, setMinutes] = useState(String(plan?.minutes ?? 15));
  const [reminder, setReminder] = useState<string>(plan?.reminder ?? 'sms');
  const [date, setDate] = useState(view.next?.local.slice(0, 10) ?? view.now_local.slice(0, 10));
  const [hour, setHour] = useState(view.next?.local.slice(11) ?? '18:00');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const lengths = LENGTHS.includes(minutes) ? LENGTHS : [...LENGTHS, minutes].sort((a, b) => Number(a) - Number(b));

  const run = async (action: Promise<PlanView>) => {
    setBusy(true);
    setNote(null);
    try {
      const next = await action;
      onChange(next);
      if (next.next) {
        setDate(next.next.local.slice(0, 10));
        setHour(next.next.local.slice(11));
      }
      setNote({ ok: true, text: next.next ? `✓ C’est noté : prochain cours ${whenLabel(next.next.local, next.now_local)}.` : '✓ C’est noté.' });
    } catch (e) {
      setNote({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="setup">
      <header className="account"><button className="ghost" onClick={onDone}>← Retour</button></header>
      <h1>Mon planning</h1>
      <p className="lead">{teacher} te conseille 15 minutes tous les jours : court et régulier, c’est ce qui marche le mieux.</p>
      <fieldset className="field">
        <legend>Mes jours</legend>
        <div className="chips days">
          {DAYS.map((name, i) => {
            const on = days.includes(i + 1);
            return (
              <button key={name} type="button" className={on ? 'chip selected' : 'chip'} aria-pressed={on} aria-label={name}
                onClick={() => setDays(on ? days.filter((d) => d !== i + 1) : [...days, i + 1].sort())}>
                {name.slice(0, 3)}
              </button>
            );
          })}
        </div>
      </fieldset>
      <label className="field"><span>Heure</span><input type="time" required value={time} onChange={(e) => setTime(e.target.value)} /></label>
      <Chips label="Durée (minutes)" options={lengths.map((value) => ({ value, label: value }))} value={minutes} onChange={setMinutes} />
      <Chips label="Rappel 15 minutes avant" options={REMINDERS} value={reminder} onChange={setReminder} />
      {view.reminders === false && reminder !== 'none' && <p className="muted">L’envoi des rappels n’est pas encore en service. Ton choix est gardé.</p>}
      {note && <p role="status" className={note.ok ? 'student-ok' : 'form-error'}>{note.text}</p>}
      <button className="start" disabled={busy || !days.length || !time}
        onClick={() => void run(savePlan({ days, time, minutes: Number(minutes), reminder, teacher: choice.teacher, lang: choice.lang, native: choice.native }))}>
        {busy ? 'Un instant…' : 'Enregistrer mon planning'}
      </button>
      {plan && (
        <section className="card move-next">
          <h2>Déplacer seulement le prochain cours</h2>
          <div className="two">
            <label className="field"><span>Jour</span><input type="date" min={view.now_local.slice(0, 10)} value={date} onChange={(e) => setDate(e.target.value)} /></label>
            <label className="field"><span>Heure</span><input type="time" value={hour} onChange={(e) => setHour(e.target.value)} /></label>
          </div>
          <button className="secondary" disabled={busy || !date || !hour} onClick={() => void run(bookNext(date, hour))}>Déplacer ce cours</button>
        </section>
      )}
    </main>
  );
}
