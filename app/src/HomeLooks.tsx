// L'accueil, dans chacun des trois looks. Les trois offrent les mêmes fonctions.
import { useEffect, useState } from 'react';
import type { Usage } from './auth';
import type { Teacher } from './catalog';
import { Icon, type IconName } from './Icon';
import { INTERVIEW_MINUTES } from './levels';
import { DAYS, type PlanView, rhythm, whenLabel } from './studyPlan';
import { TeacherPortrait } from './TeacherPortrait';
import type { LookId } from './theme';
import { type Week, dayKey, loadWeek, weekDays } from './week';

export type HomeTile = { id: string; icon: IconName; label: string; hint: string; off: boolean; onClick: () => void };

export type HomeProps = {
  firstName: string;
  teacher: Teacher | null; // null : pas encore connu
  teaches: string[]; // langue, accent
  lessons: number;
  plan: PlanView | null;
  usage: Usage | null;
  blocked: string | null;
  locked: boolean; // entretien de niveau pas encore fait : tout le menu y mène
  tiles: HomeTile[];
  onInstall?: () => void; // absent : l'appli est déjà installée
  onStart: () => void;
  onPlan: () => void;
  onAccount: () => void;
  onProfile: () => void;
  onSwitch: () => void;
};

export function HomeLook({ look, ...p }: HomeProps & { look: LookId }) {
  if (look === 'parcours') return <Parcours {...p} />;
  if (look === 'editorial') return <Editorial {...p} />;
  return <Face {...p} />;
}

const capital = (s: string) => s[0].toUpperCase() + s.slice(1);
const nextLabel = (plan: PlanView) => (plan.next ? capital(whenLabel(plan.next.local, plan.now_local)) : 'Pas encore de rendez-vous');
const rhythmLabel = (plan: PlanView) => (plan.plan ? capital(rhythm(plan.plan)) : '15 minutes tous les jours, c’est l’idéal');

/* ── 1. Face à face ── */
function Face(p: HomeProps) {
  return (
    <main className="home home-face">
      <section className={p.teacher ? 'hero' : 'hero no-teacher'}>
        <header>
          <InstallButton {...p} />
          <b className="brand-name">MyTeacher</b>
          <button className="round" aria-label="Mon compte" onClick={p.onAccount}><Icon name="user" size={20} /></button>
        </header>
        <h1>Bonjour{p.firstName && ` ${p.firstName}`},<br />on parle ?</h1>
        {p.teacher && <TeacherPortrait id={p.teacher.id} shape="bust" />}
        {p.teacher ? <div className="hero-teacher"><TeacherLines {...p} teacher={p.teacher} /></div> : <NoTeacher />}
      </section>
      <div className="home-body">
        {p.blocked && <div className="card warn">{p.blocked}</div>}
        <LockedNote {...p} />
        <StartButton {...p} />
        {p.plan && <NextLesson plan={p.plan} onPlan={p.onPlan} />}
        <Tiles tiles={p.tiles} />
        <UsageLine {...p} />
      </div>
    </main>
  );
}

/* ── 2. Parcours du jour ── */
function Parcours(p: HomeProps) {
  const [tab, setTab] = useState<'today' | 'teacher'>('today');
  const [week, setWeek] = useState<Week | null>(null);
  useEffect(() => {
    void loadWeek().then(setWeek).catch(() => undefined);
  }, []);
  const today = dayKey(new Date());
  const tile = (id: string) => p.tiles.find((t) => t.id === id);
  const translator = tile('translator');
  const admin = tile('admin'); // administrateurs seulement
  const steps = [
    { tile: tile('level'), title: 'Trouver mon niveau', done: false },
    { tile: tile('vocabulary'), title: 'Vocabulaire', done: week?.vocabularyToday },
    { tile: undefined, title: 'lesson', done: week?.lessonDays.includes(today) },
    { tile: tile('scenarios'), title: 'Mises en situation', done: false },
    { tile: tile('errors'), title: 'Mes erreurs', done: week?.exercisesToday },
    { tile: tile('reading'), title: 'Lecture', done: false },
    { tile: tile('plan'), title: 'Mon planning', done: false },
  ].filter((s) => s.title === 'lesson' || (s.tile && !(p.locked && s.tile.id === 'level')));
  if (p.locked) steps.sort((a, b) => Number(Boolean(a.tile)) - Number(Boolean(b.tile))); // l'entretien d'abord

  // Ce qui est déjà dans le parcours ou dans le menu du bas n'est pas répété dans « Mon prof ».
  const rest = p.tiles.filter((t) => t !== translator && t !== admin && !steps.some((s) => s.tile === t));

  return (
    <main className="home home-parcours">
      <header className="day-head">
        <InstallButton {...p} />
        <div>
          <h1>Salut{p.firstName && ` ${p.firstName}`}</h1>
          {p.usage && !p.blocked && <span>{Math.floor(p.usage.minutes_left)} min restantes</span>}
        </div>
        <ol className="week" aria-label="Tes cours cette semaine">
          {weekDays().map((d, i) => {
            const key = dayKey(d);
            const done = week?.lessonDays.includes(key);
            return (
              <li key={key} className={`${done ? 'done' : ''} ${key === today ? 'today' : ''}`} aria-label={`${DAYS[i]} ${d.getDate()}${done ? ', cours fait' : ''}`}>
                <span>{done ? <Icon name="check" size={18} width={2.6} /> : d.getDate()}</span>{DAYS[i][0]}
              </li>
            );
          })}
        </ol>
      </header>

      <div className="home-body">
        {p.blocked && <div className="card warn">{p.blocked}</div>}
        <LockedNote {...p} />
        {tab === 'today' ? (
          <>
            <h2>Ton parcours d’aujourd’hui</h2>
            <ol className="path">
              {steps.map((s) => {
                if (s.tile) {
                  return (
                    <li key={s.title} className={s.done ? 'done' : ''}>
                      <span className="dot">{s.done && <Icon name="check" size={18} width={2.6} />}</span>
                      <button className="step" disabled={s.tile.off} onClick={s.tile.onClick}>
                        <span><b>{s.title}</b><small>{s.done ? 'Fait aujourd’hui' : s.tile.hint}</small></span>
                        <Icon name="arrow" size={20} width={2} />
                      </button>
                    </li>
                  );
                }
                return (
                  <li key={s.title} className={s.done ? 'lesson done' : 'lesson'}>
                    <span className="dot">{s.done && <Icon name="check" size={18} width={2.6} />}</span>
                    <section className="lesson-card">
                      {p.teacher && <TeacherPortrait id={p.teacher.id} shape="bust" />}
                      <b>{p.locked ? 'Ton entretien' : `Parler avec ${p.teacher?.name ?? 'ton prof'}`}</b>
                      <p>{p.locked ? 'Tu choisiras ton prof juste après.' : p.teaches.join(', ')}</p>
                      {!p.locked && p.plan?.next && <p>{nextLabel(p.plan)}</p>}
                      <button className="pill" disabled={Boolean(p.blocked)} onClick={p.onStart}>{s.done ? 'Parler encore' : 'Commencer'}</button>
                    </section>
                  </li>
                );
              })}
            </ol>
          </>
        ) : (
          <>
            <h2>Mon prof</h2>
            {p.teacher && (
              <section className="teacher-row">
                <TeacherPortrait id={p.teacher.id} size={72} />
                <div><TeacherLines {...p} teacher={p.teacher} /></div>
              </section>
            )}
            {rest.length > 0 && <Tiles tiles={rest} />}
            <UsageLine {...p} />
          </>
        )}
      </div>

      <nav className="tabbar" aria-label="Menu">
        <button aria-current={tab === 'today' ? 'page' : undefined} onClick={() => setTab('today')}><Icon name="home" size={24} />Aujourd’hui</button>
        <button aria-current={tab === 'teacher' ? 'page' : undefined} onClick={() => p.locked ? p.onProfile() : setTab('teacher')}><Icon name="chat" size={24} />Mon prof</button>
        {translator && <button disabled={translator.off} onClick={translator.onClick}><Icon name="translate" size={24} />Traducteur</button>}
        {/* Cinq boutons au plus : pour un administrateur, le planning reste dans le parcours. */}
        {p.plan && !admin && <button onClick={p.onPlan}><Icon name="calendar" size={24} />Planning</button>}
        <button onClick={p.onAccount}><Icon name="user" size={24} />Compte</button>
        {admin && <button onClick={admin.onClick}><Icon name="gear" size={24} />Admin</button>}
      </nav>
    </main>
  );
}

/* ── 3. Éditorial ── */
function Editorial(p: HomeProps) {
  return (
    <main className="home home-editorial">
      <header>
        <InstallButton {...p} />
        <b className="brand-name">MyTeacher</b>
        <button className="plain" onClick={p.onAccount}>Mon compte</button>
      </header>
      <h1>{new Date().getHours() >= 18 ? 'Bonsoir' : 'Bonjour'}{p.firstName && ` ${p.firstName}`}</h1>
      <section className={p.teacher ? 'plate' : 'plate no-teacher'}>
        {p.teacher && <TeacherPortrait id={p.teacher.id} shape="bust" />}
        {p.teacher ? <div className="hero-teacher"><TeacherLines {...p} teacher={p.teacher} /></div> : <NoTeacher />}
        {p.plan && <button className="plate-next" onClick={p.onPlan}>Prochain cours<b>{nextLabel(p.plan)}</b></button>}
      </section>
      <StartButton {...p} />
      {p.blocked && <div className="card warn">{p.blocked}</div>}
        <LockedNote {...p} />
      <nav className="index" aria-label="S’entraîner">
        {p.tiles.map((t) => (
          <button key={t.id} disabled={t.off} onClick={t.onClick}><span>{t.label}</span><small>{t.hint}</small></button>
        ))}
      </nav>
      <UsageLine {...p} />
    </main>
  );
}

/* ── Morceaux communs ── */
function TeacherLines({ teacher, teaches, lessons, onProfile, onSwitch }: HomeProps & { teacher: Teacher }) {
  return (
    <>
      <b>{teacher.name}</b>
      {teaches.map((t) => <span key={t}>{t}</span>)}
      {lessons > 0 && <span>{lessons} cours ensemble</span>}
      <button onClick={onProfile}>Son profil</button>
      <button onClick={onSwitch}>Changer de prof</button>
    </>
  );
}

/** En haut à gauche de l'accueil, tant que l'appli n'est pas installée. */
function InstallButton({ onInstall }: HomeProps) {
  return onInstall ? <button className="install-top" onClick={onInstall}><Icon name="download" size={18} width={2} />Installer l’appli</button> : null;
}

/** Avant l'entretien, l'élève n'a pas encore de prof. */
function NoTeacher() {
  return <div className="hero-teacher"><b>Ton prof</b><span>Tu le choisiras juste après ton entretien.</span></div>;
}

function LockedNote({ locked, blocked }: HomeProps) {
  if (!locked || blocked) return null;
  return <p className="locked-note" role="note">Commence par ton entretien de {INTERVIEW_MINUTES} minutes. Le menu s’ouvrira ensuite.</p>;
}

function StartButton({ blocked, locked, onStart }: HomeProps) {
  return <button className="start go" disabled={Boolean(blocked)} onClick={onStart}>{locked ? 'Commencer l’entretien' : 'Commencer le cours'} <Icon name="arrow" width={2.2} /></button>;
}

function NextLesson({ plan, onPlan }: { plan: PlanView; onPlan: () => void }) {
  return (
    <section className="next-lesson">
      <div><span>Prochain cours</span><b>{nextLabel(plan)}</b><small>{rhythmLabel(plan)}</small></div>
      <button className="link" onClick={onPlan}>{plan.plan ? 'Modifier' : 'Choisir'}</button>
    </section>
  );
}

function Tiles({ tiles }: { tiles: HomeTile[] }) {
  return (
    <nav className="tiles" aria-label="S’entraîner">
      {tiles.map((t) => <button key={t.id} className="tile" disabled={t.off} onClick={t.onClick}><Icon name={t.icon} /><span>{t.label}</span></button>)}
    </nav>
  );
}

function UsageLine({ usage, blocked }: HomeProps) {
  if (!usage || blocked) return null;
  const end = new Date(usage.period_end).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
  const pct = usage.minutes_quota ? Math.min(100, (usage.minutes_used / usage.minutes_quota) * 100) : 100;
  return (
    <div className="usage">
      <div>{usage.plan === 'trial' ? 'Essai gratuit' : 'Abonnement'} : <b>{Math.floor(usage.minutes_left)} min restantes</b> sur {usage.minutes_quota}, jusqu’au {end}</div>
      <div className="usage-bar" role="meter" aria-label="Minutes utilisées" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
        <div style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
