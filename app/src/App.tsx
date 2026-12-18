import type { Session } from '@supabase/supabase-js';
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { authHeaders, fetchUsage, loadSettings, saveSettings, signOut, useSession, type Usage } from './auth';
import { AdminScreen } from './AdminScreen';
import { MemoryScreen } from './MemoryScreen';
import { TEACHERS, accentsFor, teacherById, validAccent } from './catalog';
import { DEFAULT_CHOICE, OPTIONS, type Choice } from './choices';
import { LoginScreen } from './LoginScreen';
import { ExercisesScreen } from './ExercisesScreen';
import { ReaderScreen } from './ReaderScreen';
import { ScenariosScreen } from './ScenariosScreen';
import { SessionScreen, type Reading } from './SessionScreen';
import { TeacherPortrait } from './TeacherPortrait';

const STORAGE_KEY = 'prototype:choice';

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
  if (loading) return <main className="setup"><p className="lead">Chargement…</p></main>;
  if (!session) return <LoginScreen />;
  return <Home session={session} />;
}

function Home({ session }: { session: Session }) {
  const userId = session.user.id;
  const [choice, setChoice] = useState<Choice>(loadLocalChoice);
  const [inSession, setInSession] = useState(false);
  const [inExercises, setInExercises] = useState(false);
  const [inReader, setInReader] = useState(false);
  const [inMemory, setInMemory] = useState(false);
  const [inAdmin, setInAdmin] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [inScenarios, setInScenarios] = useState(false);
  const [scenario, setScenario] = useState(''); // '' = conversation libre
  const [reading, setReading] = useState<Reading | null>(null); // texte dont on discute
  const [usage, setUsage] = useState<Usage | null>(null);
  const [blocked, setBlocked] = useState<string | null>(null);
  const saveTimer = useRef<number | undefined>(undefined);

  // Réglages mémorisés dans le compte (suivent l'élève d'un appareil à l'autre).
  useEffect(() => {
    loadSettings(userId).then((saved) => {
      if (saved && Object.keys(saved).length) setChoice(normalize(saved));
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
    setChoice(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => void saveSettings(userId, next), 800);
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
          window.setTimeout(refreshUsage, 1500); // le prof enregistre la séance en partant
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
  if (inMemory) return <MemoryScreen onBack={() => setInMemory(false)} />;
  if (inAdmin) return <AdminScreen onBack={() => setInAdmin(false)} />;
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
        <span>{session.user.email}</span>
        <button className="ghost" onClick={() => void signOut()}>Se déconnecter</button>
      </header>
      <h1>MyTeacher <small>prototype</small></h1>
      <UsageBanner usage={usage} blocked={blocked} />
      <p className="lead">Choisis ton prof et ta langue, puis parle avec lui.</p>

      <fieldset className="field">
        <legend>Ton prof</legend>
        <div className="teachers">
          {TEACHERS.map((t) => (
            <button
              key={t.id}
              type="button"
              className={choice.teacher === t.id ? `teacher-card ${t.gender} selected` : `teacher-card ${t.gender}`}
              onClick={() => update('teacher', t.id)}
              aria-pressed={choice.teacher === t.id}
            >
              <TeacherPortrait id={t.id} size={60} />
              <span className="teacher-name">{t.name}</span>
              <small>{t.gender === 'female' ? 'voix féminine' : 'voix masculine'}</small>
            </button>
          ))}
        </div>
      </fieldset>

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
      <button className="secondary" onClick={() => setInMemory(true)}>
        🧠 Ce que mes profs savent de moi
      </button>
      {isAdmin && (
        <button className="secondary" onClick={() => setInAdmin(true)}>
          ⚙️ Administration : skills des profs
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
