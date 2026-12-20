// Administration (réservée aux comptes de la table app_admins) :
// les « skills », des consignes ajoutées au prompt des profs au début de chaque cours,
// et la supervision des élèves (temps de travail, mémoire des profs, skills, prolongation).
import { useCallback, useEffect, useState } from 'react';
import { adminCall } from './adminApi';
import { AdminSettings } from './AdminSettings';
import { AdminStudents } from './AdminStudents';
import { TEACHERS, teacherById } from './catalog';
import { OPTIONS } from './choices';

type Skill = { id: number; title: string; instructions: string; teacher: string | null; lang: string | null; active: boolean };
type Draft = { id?: number; title: string; instructions: string; teacher: string; lang: string; active: boolean };

const EMPTY: Draft = { title: '', instructions: '', teacher: '', lang: '', active: true };
const LANGS = OPTIONS.lang.options;

const call = <T,>(body: unknown) => adminCall<T>('skills', body);

export function AdminScreen({ onBack }: { onBack: () => void }) {
  const [tab, setTab] = useState<'students' | 'skills' | 'settings'>('students');
  return (
    <main className="setup admin">
      <header className="account">
        <button className="ghost" onClick={onBack}>← Retour</button>
      </header>
      <h1>Administration</h1>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'students'} className={tab === 'students' ? 'tab on' : 'tab'} onClick={() => setTab('students')}>Supervision des élèves</button>
        <button role="tab" aria-selected={tab === 'skills'} className={tab === 'skills' ? 'tab on' : 'tab'} onClick={() => setTab('skills')}>Skills des profs</button>
        <button role="tab" aria-selected={tab === 'settings'} className={tab === 'settings' ? 'tab on' : 'tab'} onClick={() => setTab('settings')}>Cerveau des profs</button>
      </div>
      {tab === 'students' && <AdminStudents onOpenSkills={() => setTab('skills')} />}
      {tab === 'skills' && <Skills />}
      {tab === 'settings' && <AdminSettings />}
    </main>
  );
}

function Skills() {
  const [skills, setSkills] = useState<Skill[] | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    try {
      setSkills((await call<{ skills: Skill[] }>({ action: 'list' })).skills);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    call<{ skills: Skill[] }>({ action: 'list' })
      .then((r) => setSkills(r.skills))
      .catch((e: Error) => setError(e.message));
  }, []);

  const run = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await call(body);
      setDraft(null);
      await reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const save = (d: Draft) =>
    run({ action: d.id ? 'update' : 'create', id: d.id, title: d.title, instructions: d.instructions, teacher: d.teacher || null, lang: d.lang || null, active: d.active });
  const toggle = (s: Skill) => run({ action: 'update', ...s, active: !s.active });
  const scope = (s: Skill) =>
    `${s.teacher ? teacherById(s.teacher).name : 'Tous les profs'} · ${s.lang ? (LANGS.find((l) => l.value === s.lang)?.label ?? s.lang) : 'toutes les langues'}`;

  return (
    <>
      <p className="lead">
        Une skill est une consigne que le prof suit pendant ses cours : une spécialité (entretien d’embauche, vocabulaire
        médical…), une façon d’enseigner, un rituel. Elle s’applique dès le cours suivant.
      </p>

      {error && <p className="card warn">{error}</p>}

      {draft ? (
        <form className="card skill-form" onSubmit={(e) => { e.preventDefault(); void save(draft); }}>
          <label>
            Titre
            <input value={draft.title} maxLength={120} required onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="Préparation aux entretiens d’embauche" />
          </label>
          <label>
            Consigne pour le prof (en anglais ou en français)
            <textarea value={draft.instructions} maxLength={4000} required rows={7} onChange={(e) => setDraft({ ...draft, instructions: e.target.value })}
              placeholder="Quand c’est utile, propose de courtes questions d’entretien et donne un retour sur les réponses de l’élève." />
          </label>
          <div className="skill-row">
            <label>
              Prof
              <select value={draft.teacher} onChange={(e) => setDraft({ ...draft, teacher: e.target.value })}>
                <option value="">Tous les profs</option>
                {TEACHERS.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
            <label>
              Langue
              <select value={draft.lang} onChange={(e) => setDraft({ ...draft, lang: e.target.value })}>
                <option value="">Toutes les langues</option>
                {LANGS.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
              </select>
            </label>
          </div>
          <label className="skill-active">
            <input type="checkbox" checked={draft.active} onChange={(e) => setDraft({ ...draft, active: e.target.checked })} />
            Active
          </label>
          <div className="skill-row">
            <button className="start" disabled={busy}>{draft.id ? 'Enregistrer' : 'Ajouter la skill'}</button>
            <button type="button" className="ghost" onClick={() => setDraft(null)}>Annuler</button>
          </div>
        </form>
      ) : (
        <button className="start" onClick={() => setDraft({ ...EMPTY })}>+ Nouvelle skill</button>
      )}

      {!skills && !error && <p className="card">Chargement…</p>}
      {skills && skills.length === 0 && !draft && <p className="card">Aucune skill pour l’instant.</p>}
      <ul className="skill-list">
        {skills?.map((s) => (
          <li key={s.id} className={s.active ? 'card skill' : 'card skill off'}>
            <div className="skill-head">
              <b>{s.title}</b>
              <small>{scope(s)}{s.active ? '' : ' · désactivée'}</small>
            </div>
            <p>{s.instructions}</p>
            <div className="skill-row">
              <button className="link" disabled={busy} onClick={() => setDraft({ id: s.id, title: s.title, instructions: s.instructions, teacher: s.teacher ?? '', lang: s.lang ?? '', active: s.active })}>Modifier</button>
              <button className="link" disabled={busy} onClick={() => void toggle(s)}>{s.active ? 'Désactiver' : 'Activer'}</button>
              <button className="link danger-link" disabled={busy} onClick={() => window.confirm(`Supprimer « ${s.title} » ?`) && void run({ action: 'delete', id: s.id })}>Supprimer</button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
