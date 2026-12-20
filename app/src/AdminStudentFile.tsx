// Dossier d'un élève (administrateur) : temps de travail, mémoire des profs, skills, travaux, prolongation.
import { useCallback, useEffect, useState } from 'react';
import { adminCall } from './adminApi';
import { duration, endedReason, langLabel, newPassword, shortDay, type StudentRow } from './adminFormat';
import { AdminSend } from './AdminSend';
import { MIN_PASSWORD, type Usage } from './auth';
import { teacherById } from './catalog';
import { CATEGORY_LABELS } from './categories';
import { type Assessment, LEVEL_LABELS } from './levels';
import { rhythm } from './studyPlan';
import { countryName, type StudentDetails } from './studentDetails';
import { type DayWork, WorkChart } from './WorkChart';

type Notebook = { teacher: string; summary: string; facts: string[]; last_topics: string; follow_up: string; lessons_count: number; last_lesson_at: string | null; journal?: { at: string; topics: string; notes?: { time: string; text: string }[] }[] };
type Detail = {
  courses: { lang: string; teacher: string }[];
  second_teacher: boolean;
  details: StudentDetails | null;
  lessons: { started_at: string; seconds: number; cost_usd: number | null; teacher: string | null; lang: string | null; interview?: boolean }[];
  plan: { days: number[]; at_time: string; minutes: number; timezone: string; reminder: string; teacher: string } | null;
  appointments: { starts_at: string; status: 'planned' | 'done' | 'missed'; reminder: string | null }[];
  levels: (Assessment & { about: string[] })[];
  study: { ended_at: string; seconds: number; activity: 'exercises' | 'reading' | 'vocabulary' }[];
  notebooks: Notebook[];
  skills: { id: number; title: string; instructions: string; teacher: string | null; lang: string | null }[];
  exercises: { lang: string; score: number; total: number; created_at: string }[];
  readings: { lang: string; title: string; read_at: string }[];
  vocabulary: { title: string; score: number; total: number; created_at: string }[];
  words: { learned: number; used: number };
  errors: { category: string; count: number }[];
};

const DAYS = 30;

/** Temps par jour sur les 30 derniers jours, dans le fuseau de l'administrateur. */
function byDay(d: Detail): DayWork[] {
  const key = (t: Date) => `${t.getFullYear()}-${t.getMonth()}-${t.getDate()}`;
  const today = new Date();
  const days = Array.from({ length: DAYS }, (_, i): DayWork => ({
    date: new Date(today.getFullYear(), today.getMonth(), today.getDate() - (DAYS - 1 - i)),
    lessons: 0, exercises: 0, reading: 0, vocabulary: 0,
  }));
  const index = new Map(days.map((x) => [key(x.date), x]));
  for (const l of d.lessons) {
    const day = index.get(key(new Date(l.started_at)));
    if (day) day.lessons += l.seconds;
  }
  for (const s of d.study) {
    const day = index.get(key(new Date(s.ended_at)));
    if (day) day[s.activity] += s.seconds;
  }
  return days;
}

export function AdminStudentFile({ student, onBack, onOpenSkills, onChange, onDeleted }: {
  onDeleted: () => void;
  student: StudentRow;
  onBack: () => void;
  onOpenSkills: () => void;
  onChange: (changes: Partial<StudentRow>) => void;
}) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const userId = student.user_id;

  const load = useCallback(() => {
    adminCall<Detail>('students', { action: 'detail', user_id: userId })
      .then(setDetail)
      .catch((e: Error) => setError(e.message));
  }, [userId]);
  useEffect(load, [load]);

  const forget = async (teacher: string) => {
    if (!window.confirm(`Effacer pour toujours ce que ${teacherById(teacher).name} sait de ${student.email} ?`)) return;
    try {
      await adminCall('memory', { action: 'delete', user_id: userId, teacher });
      setDetail((d) => d && { ...d, notebooks: d.notebooks.filter((n) => n.teacher !== teacher) });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const release = async (lang: string) => {
    if (!window.confirm(`Retirer la langue « ${langLabel(lang)} » à ${student.name ?? student.email} ? Une autre langue pourra être choisie. L’historique est gardé.`)) return;
    try {
      const { courses } = await adminCall<Pick<Detail, 'courses'>>('students', { action: 'release', user_id: userId, lang });
      setDetail((d) => d && { ...d, courses });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const setAdmin = async (on: boolean) => {
    if (on === Boolean(student.admin)) return;
    const who = student.name ?? student.email;
    if (!window.confirm(on ? `Donner à ${who} l’accès à l’administration et aux données de tous les élèves ?` : `Retirer l’administration à ${who} ?`)) return;
    setError(null);
    try {
      onChange(await adminCall<{ admin: boolean }>('students', { action: 'admin', user_id: userId, on }));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const allowSecond = async (on: boolean) => {
    setError(null);
    try {
      const r = await adminCall<Pick<Detail, 'second_teacher'>>('students', { action: 'second_teacher', user_id: userId, on });
      setDetail((d) => d && { ...d, ...r });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const total = detail ? detail.lessons.reduce((n, l) => n + l.seconds, 0) + detail.study.reduce((n, s) => n + s.seconds, 0) : 0;
  const cost = detail?.lessons.reduce((n, l) => n + (Number(l.cost_usd) || 0), 0) ?? 0;

  return (
    <div className="student-file">
      <button className="ghost" onClick={onBack}>← Tous les élèves</button>
      <h2 className="student-name">{student.name ?? student.email}</h2>
      {error && <p className="card warn">{error}</p>}
      <section className="card memory-card">
        <h2>Statut du compte</h2>
        <div className="second-teacher">
          <span id="is-admin">Administrateur</span>
          <div className="chips" role="group" aria-labelledby="is-admin">
            {[true, false].map((on) => (
              <button key={String(on)} className={Boolean(student.admin) === on ? 'chip selected' : 'chip'} aria-pressed={Boolean(student.admin) === on}
                disabled={student.me && !on} onClick={() => void setAdmin(on)}>{on ? 'Oui' : 'Non'}</button>
            ))}
          </div>
        </div>
        <p className="muted">{student.me ? 'C’est ton compte : tu ne peux pas te retirer ce statut.' : 'Un administrateur voit le menu Administration, tous les élèves et leurs données.'}</p>
      </section>
      <Entitlement student={student} onUsage={(usage) => onChange({ usage })} />
      {!detail && !error && <p className="card">Chargement…</p>}
      {detail && (
        <>
            <section className="card memory-card">
              <h2>Langues et profs</h2>
              <div className="second-teacher">
                <span id="second-teacher">Option 2e prof (une 2e langue)</span>
                <div className="chips" role="group" aria-labelledby="second-teacher">
                  {[true, false].map((on) => (
                    <button key={String(on)} className={detail.second_teacher === on ? 'chip selected' : 'chip'} aria-pressed={detail.second_teacher === on}
                      onClick={() => void allowSecond(on)}>{on ? 'Oui' : 'Non'}</button>
                  ))}
                </div>
              </div>
              {detail.courses.length === 0 && <p className="muted">Pas encore de langue choisie.</p>}
              <ul className="course-list">
                {detail.courses.map((c, i) => (
                  <li key={c.lang}>
                    <span><b>{langLabel(c.lang)}</b> avec {teacherById(c.teacher).name}{i > 0 && !detail.second_teacher && <span className="muted"> · en pause</span>}</span>
                    <button className="link danger-link" onClick={() => void release(c.lang)}>Retirer cette langue</button>
                  </li>
                ))}
              </ul>
            </section>
          <section className="card memory-card">
            <h2>Fiche</h2>
            <p><a href={`mailto:${student.email}`}>{student.email}</a></p>
            {detail.details ? (
              <>
                {detail.details.company && <p><b>{detail.details.company}</b>{detail.details.vat_number && <><br />TVA {detail.details.vat_number}</>}</p>}
                <p><a href={`tel:${detail.details.phone.replace(/[^+\d]/g, '')}`}>{detail.details.phone}</a></p>
                <p>{detail.details.address}<br />{detail.details.postal_code} {detail.details.city}<br />{countryName(detail.details.country)}</p>
              </>
            ) : (
              <p className="muted">Fiche pas encore remplie : elle sera demandée à sa prochaine connexion.</p>
            )}
          </section>
          <section className="card memory-card">
            <h2>Niveau</h2>
            {detail.levels.length === 0 && <p className="muted">Entretien de niveau pas encore passé.</p>}
            {detail.levels.map((a, i) => (
              <details key={a.created_at} open={i === 0}>
                <summary><b>{langLabel(a.lang)} : {LEVEL_LABELS[a.level]}</b> · comprend {a.comprehension}, parle {a.speaking} · {shortDay(a.created_at)}</summary>
                <p>{a.summary}</p>
                {a.strengths.length > 0 && <p className="muted"><b>Points forts :</b> {a.strengths.join(', ')}</p>}
                {a.to_work_on.length > 0 && <p className="muted"><b>À travailler :</b> {a.to_work_on.join(', ')}</p>}
                {a.about.length > 0 && <p className="muted"><b>Sur l’élève :</b> {a.about.join(' ')}</p>}
              </details>
            ))}
          </section>
          <section className="card memory-card">
            <h2>Planning</h2>
            {detail.plan ? (
              <p>{rhythm({ ...detail.plan, time: detail.plan.at_time.slice(0, 5), reminder: 'none', lang: '' })} ({detail.plan.timezone})</p>
            ) : (
              <p className="muted">Pas encore de planning.</p>
            )}
            {detail.appointments.length > 0 && (
              <p>
                Rendez-vous tenus : <b>{detail.appointments.filter((a) => a.status === 'done').length}</b> · manqués :{' '}
                <b>{detail.appointments.filter((a) => a.status === 'missed').length}</b>
              </p>
            )}
            <ul>
              {detail.appointments.slice(0, 8).map((a) => (
                <li key={a.starts_at}>
                  {new Date(a.starts_at).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: detail.plan?.timezone })} :{' '}
                  {{ planned: 'prévu', done: 'tenu', missed: 'manqué' }[a.status]}
                  {a.reminder && <span className="muted"> · rappel : {a.reminder}</span>}
                </li>
              ))}
            </ul>
          </section>
          <section className="card memory-card">
            <h2>Temps de travail</h2>
            <dl className="stats">
              <div><dt>Au total</dt><dd>{duration(total)}</dd></div>
              <div><dt>Cours avec un prof</dt><dd>{detail.lessons.length}</dd></div>
              <div><dt>Durée moyenne d’un cours</dt><dd>{detail.lessons.length ? duration(detail.lessons.reduce((n, l) => n + l.seconds, 0) / detail.lessons.length) : '–'}</dd></div>
              <div><dt>Coût des cours</dt><dd>{cost.toLocaleString('fr-FR', { style: 'currency', currency: 'USD' })}</dd></div>
            </dl>
            <WorkChart days={byDay(detail)} />
            {detail.lessons.length > 0 && (
              <details>
                <summary>Les derniers cours</summary>
                <ul>
                  {detail.lessons.slice(0, 15).map((l) => (
                    <li key={l.started_at}>
                      {shortDay(l.started_at)} : {duration(l.seconds)}{l.teacher ? ` avec ${teacherById(l.teacher).name}` : ''}{l.lang ? `, ${langLabel(l.lang).toLowerCase()}` : ''}{l.interview ? ', entretien de niveau' : ''}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </section>

          <section className="card memory-card">
            <h2>Ce que les profs savent</h2>
            {detail.notebooks.length === 0 && <p className="muted">Aucun carnet : il se remplit à la fin du premier cours.</p>}
            {detail.notebooks.map((n, i) => (
              <details key={n.teacher} open={i === 0}>
                <summary>
                  <b>{teacherById(n.teacher).name}</b> · {n.lessons_count} cours{n.last_lesson_at ? ` · dernier le ${shortDay(n.last_lesson_at)}` : ''}
                </summary>
                {n.summary && <p>{n.summary}</p>}
                {n.facts?.length > 0 && <ul>{n.facts.map((f, j) => <li key={j}>{f}</li>)}</ul>}
                {n.last_topics && <p className="muted"><b>Derniers sujets :</b> {n.last_topics}</p>}
                {n.follow_up && <p className="muted"><b>À reprendre :</b> {n.follow_up}</p>}
                {n.journal && n.journal.length > 0 && (
                  <details>
                    <summary>Historique daté des conversations</summary>
                    {n.journal.map((e) => (
                      <div key={e.at}>
                        <p><b>{new Date(e.at).toLocaleString('fr-FR', { dateStyle: 'full', timeStyle: 'short' })}</b><br />{e.topics}</p>
                        {e.notes && e.notes.length > 0 && <ul>{e.notes.map((x, j) => <li key={j}>{x.time && `${x.time} : `}{x.text}</li>)}</ul>}
                      </div>
                    ))}
                  </details>
                )}
                <button className="link danger-link" onClick={() => void forget(n.teacher)}>Effacer ce carnet</button>
              </details>
            ))}
          </section>

          <section className="card memory-card">
            <h2>Skills actives dans ses cours</h2>
            {detail.skills.length === 0 && <p className="muted">Aucune skill active pour les profs et les langues de cet élève.</p>}
            {detail.skills.map((s) => (
              <details key={s.id}>
                <summary><b>{s.title}</b> · {s.teacher ? teacherById(s.teacher).name : 'tous les profs'} · {s.lang ? langLabel(s.lang) : 'toutes les langues'}</summary>
                <p>{s.instructions}</p>
              </details>
            ))}
            <button className="link" onClick={onOpenSkills}>Gérer les skills</button>
          </section>

          <section className="card memory-card">
            <h2>Travail et difficultés</h2>
            <p><b>Vocabulaire :</b> {detail.words.learned} mots travaillés, {detail.words.used} déjà employés en cours.</p>
            {detail.vocabulary.length > 0 && <p className="muted">{detail.vocabulary.slice(0, 8).map((v) => `${v.title} ${v.score}/${v.total} (${shortDay(v.created_at)})`).join(', ')}</p>}
            <p><b>Exercices :</b> {detail.exercises.length ? detail.exercises.slice(0, 8).map((e) => `${e.score}/${e.total} en ${langLabel(e.lang).toLowerCase()} (${shortDay(e.created_at)})`).join(', ') : 'aucun'}</p>
            <p><b>Textes lus :</b> {detail.readings.length ? detail.readings.slice(0, 8).map((r) => `${r.title} (${shortDay(r.read_at)})`).join(', ') : 'aucun'}</p>
            <p><b>Fautes les plus fréquentes :</b> {detail.errors.length ? detail.errors.slice(0, 5).map((e) => `${CATEGORY_LABELS[e.category] ?? e.category} (${e.count})`).join(', ') : 'aucune relevée'}</p>
          </section>
        </>
      )}
      {!student.me && <LoginEmail student={student} onChange={onChange} />}
      {!student.me && <ForcePassword student={student} />}
      <ResetAccount student={student} onReset={(usage) => {
        if (student.me) return window.location.reload(); // l'appli ouverte a encore les anciens réglages
        onChange({ usage, week_seconds: 0, month_seconds: 0, last_active: null });
        setDetail(null);
        load();
      }} />
      {!student.me && <DeleteAccount student={student} onDeleted={onDeleted} />}
    </div>
  );
}

/** Adresse de connexion : à corriger quand elle a été mal tapée à la création. */
function LoginEmail({ student, onChange }: { student: StudentRow; onChange: (changes: Partial<StudentRow>) => void }) {
  const [email, setEmail] = useState<string | null>(null); // null = formulaire fermé
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const change = async () => {
    setBusy(true);
    setNote(null);
    try {
      const r = await adminCall<{ email: string }>('students', { action: 'email', user_id: student.user_id, email });
      onChange(r);
      setEmail(null);
      setNote({ ok: true, text: '✓ Adresse changée. Le mot de passe reste le même.' });
    } catch (e) {
      setNote({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card memory-card">
      <h2>Adresse de connexion</h2>
      <p><b className="login-email">{student.email}</b></p>
      {email === null ? (
        <button className="secondary" onClick={() => { setNote(null); setEmail(student.email); }}>Changer l’adresse</button>
      ) : (
        <form className="reset-form" onSubmit={(e) => { e.preventDefault(); void change(); }}>
          <label>Nouvelle adresse e-mail
            <input type="email" name="student-email" required maxLength={200} autoComplete="off" autoCapitalize="off" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <p className="muted">L’élève se connectera avec cette adresse. Ses cours et son mot de passe sont gardés.</p>
          <div className="reset-actions">
            <button type="button" className="chip" disabled={busy} onClick={() => { setEmail(null); setNote(null); }}>Annuler</button>
            <button className="start" disabled={busy || email.trim().toLowerCase() === student.email.toLowerCase()}>{busy ? 'Un instant…' : 'Enregistrer l’adresse'}</button>
          </div>
        </form>
      )}
      {note && <p role="status" className={note.ok ? 'student-ok' : 'student-ended'}>{note.text}</p>}
    </section>
  );
}

/** Suppression du compte : définitive, confirmée en tapant un mot. */
function DeleteAccount({ student, onDeleted }: { student: StudentRow; onDeleted: () => void }) {
  const [word, setWord] = useState<string | null>(null); // null = formulaire fermé
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await adminCall('students', { action: 'delete', user_id: student.user_id });
      onDeleted();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <section className="card memory-card">
      <h2>Supprimer le compte</h2>
      {word === null ? (
        <>
          <p className="muted">Le compte disparaît avec tout ce qu’il contient. Pour seulement repartir du début, remets-le plutôt à zéro.</p>
          <button className="danger" onClick={() => setWord('')}>Supprimer définitivement…</button>
        </>
      ) : (
        <form className="reset-form" onSubmit={(e) => { e.preventDefault(); void remove(); }}>
          <p>Le compte <b className="login-email">{student.email}</b>{student.name ? ` (${student.name})` : ''} sera <b>supprimé pour toujours</b> : connexion, fiche, abonnement ou essai, cours, mémoire des profs, planning et exercices. Impossible de revenir en arrière.</p>
          <label>Tape SUPPRIMER pour confirmer
            <input name="delete-word" value={word} onChange={(e) => setWord(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} autoFocus />
          </label>
          {error && <p role="alert" className="student-ended">{error}</p>}
          <div className="reset-actions">
            <button type="button" className="chip" disabled={busy} onClick={() => { setWord(null); setError(null); }}>Annuler</button>
            <button className="danger" disabled={busy || word.trim().toUpperCase() !== 'SUPPRIMER'}>{busy ? 'Un instant…' : 'Supprimer le compte'}</button>
          </div>
        </form>
      )}
    </section>
  );
}

/** Nouveau mot de passe choisi par l'administrateur, pour un élève qui n'arrive plus à se connecter. */
function ForcePassword({ student }: { student: StudentRow }) {
  const [password, setPassword] = useState<string | null>(null); // null = formulaire fermé
  const [done, setDone] = useState<{ email?: string; checked?: boolean } | null>(null);
  const [changedAt, setChangedAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const who = student.name ?? student.email;
  const close = () => { setPassword(null); setDone(null); setError(null); };

  const force = async () => {
    setBusy(true);
    setError(null);
    try {
      setDone(await adminCall<{ email?: string; checked?: boolean }>('students', { action: 'password', user_id: student.user_id, password }));
      setChangedAt(new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card memory-card">
      <h2>Mot de passe</h2>
      {password === null ? (
        <>
          <p className="muted">Si {who} n’arrive plus à se connecter, choisis un nouveau mot de passe à sa place.</p>
          {changedAt && <p className="student-ok">✓ Changé à {changedAt}. Le mot de passe envoyé à ce moment-là est le bon.</p>}
          <button className="secondary" onClick={() => setPassword(newPassword())}>Forcer un mot de passe</button>
        </>
      ) : done ? (
        <>
          <p role="status" className="student-ok">✓ Mot de passe changé{done.checked ? ' et connexion vérifiée' : ''}. Envoie-le maintenant : il ne sera plus affiché ensuite.</p>
          <AdminSend email={student.email} subject="Ton nouveau mot de passe MyTeacher"
            message={`Bonjour,\n\nVoici ton nouveau mot de passe MyTeacher.\n${window.location.origin}\n\nE-mail : ${done.email ?? student.email}\nMot de passe : ${password}\n\nTu pourras le changer dans « Mon compte ».`} />
          <button className="link" onClick={close}>Fermer</button>
        </>
      ) : (
        <form className="reset-form" onSubmit={(e) => { e.preventDefault(); void force(); }}>
          <p><b>Ce mot de passe n’est pas encore actif.</b> Touche « Activer ce mot de passe » pour qu’il remplace l’ancien mot de passe de {who}.</p>
          <label>Mot de passe proposé
            <input name="forced-password" required minLength={MIN_PASSWORD} maxLength={72} autoComplete="off" autoCapitalize="off" spellCheck={false}
              value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <button type="button" className="link" onClick={() => setPassword(newPassword())}>Proposer un autre mot de passe</button>
          {error && <p role="alert" className="student-ended">{error}</p>}
          <div className="reset-actions">
            <button type="button" className="chip" disabled={busy} onClick={close}>Annuler</button>
            <button className="start" disabled={busy}>{busy ? 'Un instant…' : 'Activer ce mot de passe'}</button>
          </div>
        </form>
      )}
    </section>
  );
}

/** Remise à zéro du compte : définitive, donc confirmée en tapant un mot. */
function ResetAccount({ student, onReset }: { student: StudentRow; onReset: (usage: Usage | null) => void }) {
  const [open, setOpen] = useState(false);
  const [word, setWord] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const who = student.name ?? student.email;
  const close = () => { setOpen(false); setWord(''); };

  const reset = async () => {
    setBusy(true);
    setNote(null);
    try {
      const { usage } = await adminCall<{ usage: Usage | null }>('students', { action: 'reset', user_id: student.user_id });
      close();
      setNote({ ok: true, text: '✓ Compte remis à zéro' });
      onReset(usage);
    } catch (e) {
      setNote({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card memory-card">
      <h2>Remettre le compte à zéro</h2>
      {!open ? (
        <>
          <p className="muted">{student.me ? 'Tu repartiras' : `${who} repartira`} comme au premier jour, avec l’entretien de niveau à faire.</p>
          <button className="danger" onClick={() => { setNote(null); setOpen(true); }}>Remettre à zéro…</button>
        </>
      ) : (
        <form className="reset-form" onSubmit={(e) => { e.preventDefault(); void reset(); }}>
          <p><b>Effacé pour toujours :</b> niveau, prof et langues choisis, réglages, cours et leurs coûts, mémoire des profs, planning, exercices, lectures, vocabulaire et lexique.</p>
          <p><b>Gardé :</b> l’adresse e-mail, le mot de passe, la fiche, le statut administrateur et l’option 2e prof.</p>
          <p><b>Temps de cours :</b> {student.usage?.plan === 'monthly' ? 'l’abonnement garde ses dates, et les minutes déjà utilisées sont rendues.' : 'un nouvel essai gratuit de 225 minutes sur 15 jours commence.'}</p>
          <label>Tape EFFACER pour confirmer
            <input value={word} onChange={(e) => setWord(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} autoFocus />
          </label>
          <div className="reset-actions">
            <button type="button" className="chip" disabled={busy} onClick={close}>Annuler</button>
            <button className="danger" disabled={busy || word.trim().toUpperCase() !== 'EFFACER'}>{busy ? 'Un instant…' : 'Tout effacer'}</button>
          </div>
        </form>
      )}
      {note && <p role="status" className={note.ok ? 'student-ok' : 'student-ended'}>{note.text}</p>}
    </section>
  );
}

function Entitlement({ student, onUsage }: { student: StudentRow; onUsage: (usage: Usage) => void }) {
  const [days, setDays] = useState('7');
  const [minutes, setMinutes] = useState('60');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const u = student.usage;
  const ended = endedReason(u);

  const extend = async () => {
    setBusy(true);
    setNote(null);
    try {
      const r = await adminCall<{ usage: Usage }>('students', { action: 'extend', user_id: student.user_id, days: Number(days), minutes: Number(minutes) });
      onUsage(r.usage);
      setNote({ ok: true, text: '✓ Temps prolongé, à partir du prochain cours' });
    } catch (e) {
      setNote({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card memory-card">
      <h2>Temps de cours restant</h2>
      {u && (
        <p>
          {u.plan === 'trial' ? 'Essai gratuit' : 'Abonnement'} · {Math.floor(u.minutes_left)} min restantes sur {u.minutes_quota} · jusqu’au{' '}
          {new Date(u.period_end).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}
        </p>
      )}
      {ended && <p className="student-ended">Bloqué : {ended}</p>}
      {u && (
        <form className="extend" onSubmit={(e) => { e.preventDefault(); void extend(); }}>
          <label>Jours à ajouter<input type="number" min={0} max={366} required value={days} onChange={(e) => setDays(e.target.value)} /></label>
          <label>Minutes à ajouter<input type="number" min={0} max={6000} required value={minutes} onChange={(e) => setMinutes(e.target.value)} /></label>
          <button className="start" disabled={busy || Number(days) + Number(minutes) <= 0}>{busy ? 'Un instant…' : 'Prolonger'}</button>
        </form>
      )}
      {note && <p role="status" className={note.ok ? 'student-ok' : 'student-ended'}>{note.text}</p>}
    </section>
  );
}
