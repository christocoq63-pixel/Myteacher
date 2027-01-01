// L'accueil, dans chacun des trois looks. Les trois offrent les mêmes fonctions.
import { useEffect, useState } from 'react';
import type { Usage } from './auth';
import type { Teacher } from './catalog';
import { Icon, type IconName } from './Icon';
import { INTERVIEW_MINUTES } from './levels';
import { dayNames, type PlanView, rhythm, whenLabel } from './studyPlan';
import { TeacherPortrait } from './TeacherPortrait';
import type { LookId } from './theme';
import { type Week, dayKey, loadWeek, weekDays } from './week';
import { locale, rich, t } from './i18n';

export type HomeTile = { id: string; icon: IconName; label: string; hint: string; off: boolean; onClick: () => void };

export type HomeProps = {
  firstName: string;
  teacher: Teacher | null; // null : pas encore connu
  teaches: string[]; // langue, accent
  lessons: number;
  plan: PlanView | null;
  usage: Usage | null;
  blocked: string | null; // plus de cours possible
  practiceOpen: boolean; // exercices, vocabulaire, lecture et traducteur restent ouverts
  late: boolean; // le serveur ne répond pas, on réessaie
  paid: 'wait' | 'ok' | 'late' | null; // retour de la page de paiement
  onSubscribe?: () => void; // absent : la vente n'est pas ouverte
  saleClosed?: boolean; // la vente n'est pas ouverte dans le pays de l'élève
  subscribed: boolean;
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
const nextLabel = (plan: PlanView) => (plan.next ? capital(whenLabel(plan.next.local, plan.now_local)) : t('Pas encore de rendez-vous'));
const rhythmLabel = (plan: PlanView) => (plan.plan ? capital(rhythm(plan.plan)) : t('15 minutes tous les jours, c’est l’idéal'));

/* ── 1. Face à face ── */
function Face(p: HomeProps) {
  return (
    <main className="home home-face">
      <section className={p.teacher ? 'hero' : 'hero no-teacher'}>
        <header>
          <InstallButton {...p} />
          <b className="brand-name">MyTeacher</b>
          <button className="round" aria-label={t('Mon compte')} onClick={p.onAccount}><Icon name="user" size={20} /></button>
        </header>
        <h1>{t('Bonjour')}{p.firstName && ` ${p.firstName}`},<br />{t('on parle ?')}</h1>
        {p.teacher && <TeacherPortrait id={p.teacher.id} shape="bust" />}
        {p.teacher ? <div className="hero-teacher"><TeacherLines {...p} teacher={p.teacher} /></div> : <NoTeacher />}
      </section>
      <div className="home-body">
        <AccessNote {...p} />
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
  const tile = (id: string) => p.tiles.find((x) => x.id === id);
  const translator = tile('translator');
  const admin = tile('admin'); // administrateurs seulement
  const days = dayNames();
  const steps = [
    { tile: tile('level'), title: t('Trouver mon niveau'), done: false },
    { tile: tile('vocabulary'), title: t('Vocabulaire'), done: week?.vocabularyToday },
    { tile: undefined, title: 'lesson', done: week?.lessonDays.includes(today) },
    { tile: tile('scenarios'), title: t('Mises en situation'), done: false },
    { tile: tile('errors'), title: t('Mes erreurs'), done: week?.exercisesToday },
    { tile: tile('reading'), title: t('Lecture'), done: false },
    { tile: tile('plan'), title: t('Mon planning'), done: false },
  ].filter((s) => s.title === 'lesson' || (s.tile && !(p.locked && s.tile.id === 'level')));
  if (p.locked) steps.sort((a, b) => Number(Boolean(a.tile)) - Number(Boolean(b.tile))); // l'entretien d'abord

  // Ce qui est déjà dans le parcours ou dans le menu du bas n'est pas répété dans « Mon prof ».
  const rest = p.tiles.filter((x) => x !== translator && x !== admin && !steps.some((s) => s.tile === x));

  return (
    <main className="home home-parcours">
      <header className="day-head">
        <InstallButton {...p} />
        <div>
          <h1>{t('Salut')}{p.firstName && ` ${p.firstName}`}</h1>
          {p.usage && !p.blocked && <span>{t('{n} min restantes', { n: Math.floor(p.usage.minutes_left) })}</span>}
        </div>
        <ol className="week" aria-label={t('Tes cours cette semaine')}>
          {weekDays().map((d, i) => {
            const key = dayKey(d);
            const done = week?.lessonDays.includes(key);
            return (
              <li key={key} className={`${done ? 'done' : ''} ${key === today ? 'today' : ''}`} aria-label={`${days[i]} ${d.getDate()}${done ? `, ${t('cours fait')}` : ''}`}>
                <span>{done ? <Icon name="check" size={18} width={2.6} /> : d.getDate()}</span>{days[i][0]}
              </li>
            );
          })}
        </ol>
      </header>

      <div className="home-body">
        <AccessNote {...p} />
        <LockedNote {...p} />
        {tab === 'today' ? (
          <>
            <h2>{t('Ton parcours d’aujourd’hui')}</h2>
            <ol className="path">
              {steps.map((s) => {
                if (s.tile) {
                  return (
                    <li key={s.title} className={s.done ? 'done' : ''}>
                      <span className="dot">{s.done && <Icon name="check" size={18} width={2.6} />}</span>
                      <button className="step" disabled={s.tile.off} onClick={s.tile.onClick}>
                        <span><b>{s.title}</b><small>{s.done ? t('Fait aujourd’hui') : s.tile.hint}</small></span>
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
                      <b>{p.locked ? t('Ton entretien') : t('Parler avec {prof}', { prof: p.teacher?.name ?? t('ton prof') })}</b>
                      <p>{p.locked ? t('Tu choisiras ton prof juste après.') : p.teaches.join(', ')}</p>
                      {!p.locked && p.plan?.next && <p>{nextLabel(p.plan)}</p>}
                      <button className="pill" disabled={Boolean(p.blocked)} onClick={p.onStart}>{s.done ? t('Parler encore') : t('Commencer')}</button>
                    </section>
                  </li>
                );
              })}
            </ol>
          </>
        ) : (
          <>
            <h2>{t('Mon prof')}</h2>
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

      <nav className="tabbar" aria-label={t('Menu')}>
        <button aria-current={tab === 'today' ? 'page' : undefined} onClick={() => setTab('today')}><Icon name="home" size={24} />{t('Aujourd’hui')}</button>
        <button aria-current={tab === 'teacher' ? 'page' : undefined} onClick={() => p.locked ? p.onProfile() : setTab('teacher')}><Icon name="chat" size={24} />{t('Mon prof')}</button>
        {translator && <button disabled={translator.off} onClick={translator.onClick}><Icon name="translate" size={24} />{t('Traducteur')}</button>}
        {/* Cinq boutons au plus : pour un administrateur, le planning reste dans le parcours. */}
        {p.plan && !admin && <button onClick={p.onPlan}><Icon name="calendar" size={24} />{t('Planning')}</button>}
        <button onClick={p.onAccount}><Icon name="user" size={24} />{t('Compte')}</button>
        {admin && <button onClick={admin.onClick}><Icon name="gear" size={24} />{t('Admin')}</button>}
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
        <button className="plain" onClick={p.onAccount}>{t('Mon compte')}</button>
      </header>
      <h1>{new Date().getHours() >= 18 ? t('Bonsoir') : t('Bonjour')}{p.firstName && ` ${p.firstName}`}</h1>
      <section className={p.teacher ? 'plate' : 'plate no-teacher'}>
        {p.teacher && <TeacherPortrait id={p.teacher.id} shape="bust" />}
        {p.teacher ? <div className="hero-teacher"><TeacherLines {...p} teacher={p.teacher} /></div> : <NoTeacher />}
        {p.plan && <button className="plate-next" onClick={p.onPlan}>{t('Prochain cours')}<b>{nextLabel(p.plan)}</b></button>}
      </section>
      <StartButton {...p} />
      <AccessNote {...p} />
      <LockedNote {...p} />
      <nav className="index" aria-label={t('S’entraîner')}>
        {p.tiles.map((x) => (
          <button key={x.id} disabled={x.off} onClick={x.onClick}><span>{x.label}</span><small>{x.hint}</small></button>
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
      {teaches.map((x) => <span key={x}>{x}</span>)}
      {lessons > 0 && <span>{t('{n} cours ensemble', { n: lessons })}</span>}
      <button onClick={onProfile}>{t('Son profil')}</button>
      <button onClick={onSwitch}>{t('Changer de prof')}</button>
    </>
  );
}

/** En haut à gauche de l'accueil, tant que l'appli n'est pas installée. */
function InstallButton({ onInstall }: HomeProps) {
  return onInstall ? <button className="install-top" onClick={onInstall}><Icon name="download" size={18} width={2} />{t('Installer l’appli')}</button> : null;
}

/** Avant l'entretien, l'élève n'a pas encore de prof. */
function NoTeacher() {
  return <div className="hero-teacher"><b>{t('Ton prof')}</b><span>{t('Tu le choisiras juste après ton entretien.')}</span></div>;
}

/** Paiement reçu, accès terminé, ou essai bientôt fini. */
function AccessNote({ blocked, practiceOpen, late, usage, paid, onSubscribe, saleClosed, subscribed }: HomeProps) {
  if (paid === 'wait') return <div className="card" role="status">{t('Paiement reçu, on ouvre ton abonnement…')}</div>;
  if (paid === 'ok' && !blocked) return <div className="card paid" role="status">{t('✓ Merci ! Ton abonnement est actif.')}</div>;
  if (paid === 'late') return <div className="card warn" role="status">{t('Ton abonnement n’apparaît pas encore. Recharge la page dans une minute ; inutile de payer une deuxième fois.')}</div>;
  if (late && !blocked) return <div className="card warn" role="status">{t('La connexion est difficile. On réessaie tout seul…')}</div>;
  const button = onSubscribe && <button className="start" onClick={onSubscribe}>{subscribed ? t('Gérer mon abonnement') : t('Voir les abonnements')}</button>;
  if (blocked) {
    return (
      <div className="card warn access-note">
        <p>{t(blocked)}{practiceOpen && <> {t('Les exercices, le vocabulaire, la lecture et le traducteur restent ouverts.')}</>}{usage && onSubscribe && !subscribed && <> {t('Abonne-toi pour continuer : ton prof et tes progrès sont gardés.')}</>}{usage && saleClosed && <> {t('Les abonnements ne sont pas encore ouverts dans ton pays.')}</>}</p>
        {usage && button}
      </div>
    );
  }
  if (!usage || usage.plan !== 'trial' || (!onSubscribe && !saleClosed)) return null;
  const days = Math.ceil((Date.parse(usage.period_end) - Date.now()) / 86_400_000);
  if (days > 3 && usage.minutes_left > 20) return null;
  return (
    <div className="card access-note">
      <p>
        {days > 3 ? t('Il te reste {n} minutes d’essai gratuit.', { n: Math.floor(usage.minutes_left) })
          : days > 1 ? t('Ton essai gratuit se termine dans {n} jours.', { n: days }) : t('Ton essai gratuit se termine aujourd’hui ou demain.')}
        {saleClosed && <> {t('Les abonnements ne sont pas encore ouverts dans ton pays.')}</>}
      </p>
      {button}
    </div>
  );
}

function LockedNote({ locked, blocked }: HomeProps) {
  if (!locked || blocked) return null;
  return <p className="locked-note" role="note">{t('Commence par ton entretien de {n} minutes. Le menu s’ouvrira ensuite.', { n: INTERVIEW_MINUTES })}</p>;
}

function StartButton({ blocked, locked, onStart }: HomeProps) {
  return <button className="start go" disabled={Boolean(blocked)} onClick={onStart}>{locked ? t('Commencer l’entretien') : t('Commencer le cours')} <Icon name="arrow" width={2.2} /></button>;
}

function NextLesson({ plan, onPlan }: { plan: PlanView; onPlan: () => void }) {
  return (
    <section className="next-lesson">
      <div><span>{t('Prochain cours')}</span><b>{nextLabel(plan)}</b><small>{rhythmLabel(plan)}</small></div>
      <button className="link" onClick={onPlan}>{plan.plan ? t('Modifier') : t('Choisir')}</button>
    </section>
  );
}

function Tiles({ tiles }: { tiles: HomeTile[] }) {
  return (
    <nav className="tiles" aria-label={t('S’entraîner')}>
      {tiles.map((x) => <button key={x.id} className="tile" disabled={x.off} onClick={x.onClick}><Icon name={x.icon} /><span>{x.label}</span></button>)}
    </nav>
  );
}

function UsageLine({ usage, blocked }: HomeProps) {
  if (!usage || blocked) return null;
  const end = new Date(usage.minutes_until ?? usage.period_end).toLocaleDateString(locale(), { day: 'numeric', month: 'long' });
  const pct = usage.minutes_quota ? Math.min(100, (usage.minutes_used / usage.minutes_quota) * 100) : 100;
  return (
    <div className="usage">
      <div>{usage.plan === 'trial' ? t('Essai gratuit') : t('Abonnement')}{locale().startsWith('fr') ? ' : ' : ': '}{rich('**{n} min restantes** sur {total}, jusqu’au {date}', { n: Math.floor(usage.minutes_left), total: usage.minutes_quota, date: end })}</div>
      <div className="usage-bar" role="meter" aria-label={t('Minutes utilisées')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
        <div style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
