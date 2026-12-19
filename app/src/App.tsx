import type { Session } from '@supabase/supabase-js';
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { authHeaders, fetchUsage, isRecovery, loadSettings, saveSettings, signOut, useSession, type Usage } from './auth';
import { AccountScreen } from './AccountScreen';
import { AdminScreen } from './AdminScreen';
import { TEACHERS, accentsFor, teacherById, validAccent } from './catalog';
import { loadDetails, type StudentDetails } from './studentDetails';
import { StudentDetailsForm } from './StudentDetailsForm';
import { DEFAULT_CHOICE, OPTIONS, type Choice } from './choices';
import { LoginScreen } from './LoginScreen';
import { ExercisesScreen } from './ExercisesScreen';
import { ReaderScreen } from './ReaderScreen';
import { ScenariosScreen } from './ScenariosScreen';
import { SessionScreen, type Reading } from './SessionScreen';
import { TeacherPicker, loadUsedTeachers, type UsedTeacher } from './TeacherPicker';
import { TranslatorScreen } from './TranslatorScreen';
import { VocabularyScreen } from './VocabularyScreen';

const STORAGE_KEY = 'prototype:choice';
const PICKED = 'teacherPicked'; // enregistré avec les réglages : l'élève a déjà choisi son prof

function locallyPicked(): boolean {
  try {
    return Boolean(JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')[PICKED]);
  } catch {
    return false;
  }
}

function normalize(raw: Partial<Choice> | null | undefined): Choice {
  const c: Choice = { ...DEFAULT_CHOICE };
  for (const key of Object.keys(DEFAULT_CHOICE) as (keyof Choice)[]) {
    if (typeof raw?.[key] === 'string') c[key] = raw[key] as string;
  }
  if (!TEACHERS.some((t) => t.id === c.teacher)) c.teacher = DEFAULT_CHOICE.teacher;
  return { ...c, accent: validAccent(c.lang, c.accent) };
}

function loadLocalChoice(): Choice {
  try {
    return normalize(JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'));
  } catch {
    return DEFAULT_CHOICE;
  }
}

export default function App() {
  const { session, loading } = useSession();
  const [recovering, setRecovering] = useState(isRecovery);
  if (loading) return <main className="setup"><p className="lead">Chargement…</p></main>;
  if (!session) return <LoginScreen />;
  if (recovering) return <AccountScreen recovery email={session.user.email ?? ''} onDone={() => setRecovering(false)} />;
  return <WithDetails key={session.user.id} session={session} />;
}

/** La fiche de l'élève est obligatoire : demandée une fois, avant d'entrer dans l'appli. */
function WithDetails({ session }: { session: Session }) {
  const { id, email = '', user_metadata: meta } = session.user;
  const [details, setDetails] = useState<StudentDetails | null | undefined>();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    void loadDetails(id).catch(() => undefined).then((d) => {
      setDetails(d);
      setReady(true);
    });
  }, [id]);

  if (!ready) return <main className="setup"><p className="lead">Chargement…</p></main>;
  if (details === null) {
    // Nom donné par Google, à vérifier par l'élève.
    const [first = '', ...rest] = String(meta?.full_name ?? '').split(' ');
    return (
      <main className="setup login">
        <header className="account">
          <span>{email}</span>
          <button className="ghost" onClick={() => void signOut()}>Se déconnecter</button>
        </header>
        <h1>Bienvenue !</h1>
        <p className="lead">Complète ta fiche pour commencer. Elle n’est visible que par toi et l’équipe MyTeacher.</p>
        <StudentDetailsForm userId={id} email={email} initial={{ first_name: first, last_name: rest.join(' ') }} submitLabel="Commencer" onSaved={setDetails} />
      </main>
    );
  }
  return <Home session={session} details={details ?? null} onDetails={setDetails} />;
}

function Home({ session, details, onDetails }: { session: Session; details: StudentDetails | null; onDetails: (d: StudentDetails) => void }) {
  const userId = session.user.id;
  const [choice, setChoice] = useState<Choice>(loadLocalChoice);
  const [inSession, setInSession] = useState(false);
  const [inExercises, setInExercises] = useState(false);
  const [inReader, setInReader] = useState(false);
  const [inAccount, setInAccount] = useState(false);
  const [inAdmin, setInAdmin] = useState(false);
  const [inVocabulary, setInVocabulary] = useState(false);
  const [inTranslator, setInTranslator] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [inScenarios, setInScenarios] = useState(false);
  const [scenario, setScenario] = useState(''); // '' = conversation libre
  const [reading, setReading] = useState<Reading | null>(null); // texte dont on discute
  const [usage, setUsage] = useState<Usage | null>(null);
  const [blocked, setBlocked] = useState<string | null>(null);
  const [usedTeachers, setUsedTeachers] = useState<UsedTeacher[]>([]);
  const [picked, setPicked] = useState<boolean | null>(() => locallyPicked() || null); // null = pas encore su
  const [choosing, setChoosing] = useState(false); // « Changer de prof » ouvert
  const saveTimer = useRef<number | undefined>(undefined);

  // Réglages mémorisés dans le compte (suivent l'élève d'un appareil à l'autre).
  useEffect(() => {
    void Promise.all([loadSettings(userId).catch(() => null), loadUsedTeachers().catch(() => [])]).then(([saved, used]) => {
      const has = saved && Object.keys(saved).length > 0;
      if (has) setChoice(normalize(saved));
      // Compte sans réglages : on repart du dernier prof utilisé.
      else if (used.length) setChoice((c) => normalize({ ...c, teacher: used[0].id }));
      setUsedTeachers(used);
      setPicked((p) => p || used.length > 0 || Boolean(has && PICKED in saved));
    });
  }, [userId]);

  const refreshUsage = useCallback(() => {
    fetchUsage()
      .then((r) => {
        setUsage(r.usage);
        setBlocked(r.blocked ?? null);
      })
      .catch((e) => setBlocked(e instanceof Error ? e.message : String(e)));
  }, []);
  useEffect(refreshUsage, [refreshUsage]);

  // Le bouton d'administration n'apparaît que pour les comptes administrateurs.
  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch('/api/admin/me', { headers: await authHeaders() });
        if (res.ok) setIsAdmin(Boolean((await res.json()).admin));
      } catch {
        // pas d'administration
      }
    })();
  }, [userId]);

  const update = (key: keyof Choice, value: string) => {
    const next = normalize({ ...choice, [key]: value }); // nouvelle langue → accent valide
    const stored = picked || key === 'teacher' ? { ...next, [PICKED]: '1' } : next;
    setChoice(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => void saveSettings(userId, stored), 800);
  };
  const pickTeacher = (id: string) => {
    update('teacher', id);
    setPicked(true);
    setChoosing(false);
  };

  if (inSession) {
    return (
      <SessionScreen
        choice={choice}
        scenario={scenario}
        reading={reading}
        onSpeed={(v) => update('speed', v)}
        onEnd={() => {
          setInSession(false);
          setScenario('');
          setReading(null); // retour à la lecture si on en venait
          setPicked(true); // commencer un cours, c'est aussi choisir ce prof
          window.setTimeout(() => {
            refreshUsage(); // le prof enregistre la séance en partant
            void loadUsedTeachers().then(setUsedTeachers);
          }, 1500);
        }}
      />
    );
  }

  const langLabel = OPTIONS.lang.options.find((o) => o.value === choice.lang)?.label ?? choice.lang;
  if (inScenarios) {
    return (
      <ScenariosScreen
        langLabel={langLabel}
        level={choice.level}
        disabled={Boolean(blocked)}
        onBack={() => setInScenarios(false)}
        onStart={(sc) => {
          setScenario(sc.id);
          setInScenarios(false);
          setInSession(true);
        }}
      />
    );
  }
  if (inReader) {
    return (
      <ReaderScreen
        lang={choice.lang}
        accent={choice.accent}
        langLabel={langLabel}
        level={choice.level}
        native={choice.native}
        teacherName={teacherById(choice.teacher).name}
        teacher={choice.teacher}
        tts={choice.tts}
        speed={choice.speed}
        canTalk={!blocked}
        onDiscuss={(r) => {
          setReading(r);
          setInSession(true);
        }}
        onBack={() => setInReader(false)}
      />
    );
  }
  const voice = { lang: choice.lang, accent: choice.accent, teacher: choice.teacher, tts: choice.tts, speed: choice.speed };
  if (inVocabulary) {
    return (
      <VocabularyScreen
        langLabel={langLabel}
        level={choice.level}
        levelLabel={OPTIONS.level.options.find((o) => o.value === choice.level)?.label ?? choice.level}
        native={choice.native}
        teacherName={teacherById(choice.teacher).name}
        voice={voice}
        canTalk={!blocked}
        onTalk={() => {
          setInVocabulary(false);
          setInSession(true);
        }}
        onBack={() => setInVocabulary(false)}
      />
    );
  }
  if (inTranslator) return <TranslatorScreen langLabel={langLabel} native={choice.native} voice={voice} onBack={() => setInTranslator(false)} />;
  if (inAccount) return <AccountScreen email={session.user.email ?? ''} profile={{ userId, details, onSaved: onDetails }} onDone={() => setInAccount(false)} />;
  if (inAdmin) return <AdminScreen onBack={() => { setInAdmin(false); refreshUsage(); }} />;
  if (inExercises) {
    return (
      <ExercisesScreen
        lang={choice.lang}
        accent={choice.accent}
        langLabel={langLabel}
        native={choice.native}
        onBack={() => setInExercises(false)}
      />
    );
  }

  return (
    <main className="setup">
      <header className="account">
        <span>{details ? `${details.first_name} ${details.last_name}` : session.user.email}</span>
        <button className="ghost" onClick={() => setInAccount(true)}>Mon compte</button>
      </header>
      <h1>MyTeacher <small>prototype</small></h1>
      <UsageBanner usage={usage} blocked={blocked} />
      {picked === false && <p className="lead">Choisis ton prof et ta langue, puis parle avec lui.</p>}

      {picked !== null && (
        <TeacherPicker selected={choice.teacher} used={usedTeachers} open={!picked || choosing} onOpen={() => setChoosing(true)} onPick={pickTeacher} />
      )}

      {(Object.keys(OPTIONS) as (keyof typeof OPTIONS)[]).map((key) => (
        <Fragment key={key}>
        <fieldset className="field">
          <legend>{OPTIONS[key].label}</legend>
          <div className="chips">
            {OPTIONS[key].options.map((o) => (
              <button
                key={o.value}
                type="button"
                className={choice[key] === o.value ? 'chip selected' : 'chip'}
                onClick={() => update(key, o.value)}
                aria-pressed={choice[key] === o.value}
              >
                {o.label}
                {o.hint && <small>{o.hint}</small>}
              </button>
            ))}
          </div>
        </fieldset>
        {key === 'lang' && accentsFor(choice.lang).length > 1 && (
          <fieldset className="field">
            <legend>Accent</legend>
            <div className="chips">
              {accentsFor(choice.lang).map((a) => (
                <button
                  key={a.id}
                  type="button"
                  className={choice.accent === a.id ? 'chip selected' : 'chip'}
                  onClick={() => update('accent', a.id)}
                  aria-pressed={choice.accent === a.id}
                >
                  {a.label}
                </button>
              ))}
            </div>
          </fieldset>
        )}
        </Fragment>
      ))}

      <button className="start" disabled={Boolean(blocked)} onClick={() => setInSession(true)}>
        Commencer le cours
      </button>
      <button className="secondary" disabled={Boolean(blocked)} onClick={() => setInScenarios(true)}>
        🎭 Mises en situation en {langLabel.toLowerCase()}
      </button>
      <button className="secondary" disabled={Boolean(blocked)} onClick={() => setInVocabulary(true)}>
        🧠 Vocabulaire et expressions en {langLabel.toLowerCase()}
      </button>
      {choice.lang !== 'mfe' && (
        <button className="secondary" disabled={Boolean(blocked)} onClick={() => setInExercises(true)}>
          📝 Exercices sur mes fautes en {langLabel.toLowerCase()}
        </button>
      )}
      {choice.lang !== 'mfe' && (
        <button className="secondary" disabled={Boolean(blocked)} onClick={() => setInReader(true)}>
          📖 Lire de vrais textes en {langLabel.toLowerCase()}
        </button>
      )}
      {choice.lang !== choice.native && (
        <button className="secondary" disabled={Boolean(blocked)} onClick={() => setInTranslator(true)}>
          🌍 Traducteur
        </button>
      )}
      {isAdmin && (
        <button className="secondary" onClick={() => setInAdmin(true)}>
          ⚙️ Administration
        </button>
      )}
    </main>
  );
}

function UsageBanner({ usage, blocked }: { usage: Usage | null; blocked: string | null }) {
  if (blocked) return <div className="card warn">{blocked}</div>;
  if (!usage) return null;
  const end = new Date(usage.period_end).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
  const label = usage.plan === 'trial' ? 'Essai gratuit' : 'Abonnement';
  const pct = usage.minutes_quota ? Math.min(100, (usage.minutes_used / usage.minutes_quota) * 100) : 100;
  return (
    <div className="usage">
      <div>
        <b>{label}</b> · {Math.floor(usage.minutes_left)} min restantes sur {usage.minutes_quota} · jusqu’au {end}
      </div>
      <div className="usage-bar" role="meter" aria-label="Minutes utilisées" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
        <div style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
