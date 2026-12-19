import type { Session } from '@supabase/supabase-js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { authHeaders, fetchUsage, isRecovery, loadSettings, saveSettings, signOut, useSession, type Usage } from './auth';
import { AccountScreen } from './AccountScreen';
import { AdminScreen } from './AdminScreen';
import { accentsFor, teacherById } from './catalog';
import { loadDetails, type StudentDetails } from './studentDetails';
import { StudentDetailsForm } from './StudentDetailsForm';
import { OPTIONS, type Choice } from './choices';
import { InterviewScreen } from './InterviewScreen';
import { type Assessment, canInterview, loadAssessments } from './levels';
import { PICKED, applyChanges, loadLocalPrefs, readPrefs, storeLocalPrefs, toSettings, type Prefs } from './prefs';
import { PlanScreen } from './PlanScreen';
import { type PlanView, loadPlan, rhythm, whenLabel } from './studyPlan';
import { SpeedSlider } from './SpeedSlider';
import { TeacherProfile } from './TeacherProfile';
import { LoginScreen } from './LoginScreen';
import { ExercisesScreen } from './ExercisesScreen';
import { ReaderScreen } from './ReaderScreen';
import { ScenariosScreen } from './ScenariosScreen';
import { SessionScreen, type Reading } from './SessionScreen';
import { TeacherPicker, loadUsedTeachers, type UsedTeacher } from './TeacherPicker';
import { TranslatorScreen } from './TranslatorScreen';
import { VocabularyScreen } from './VocabularyScreen';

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
  const [prefs, setPrefs] = useState<Prefs>(loadLocalPrefs);
  const { choice } = prefs;
  const [inProfile, setInProfile] = useState(false); // profil du prof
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
  const [picked, setPicked] = useState<boolean | null>(() => PICKED in loadLocalPrefs().extras || null); // null = pas encore su
  const [levels, setLevels] = useState<Assessment[] | null>(null); // null = inconnu : on ne propose pas d'office
  const [plan, setPlan] = useState<PlanView | null>(null);
  const [inPlan, setInPlan] = useState(false);
  const [inInterview, setInInterview] = useState(false);
  const [interviewSkipped, setInterviewSkipped] = useState(() => localStorage.getItem(`interview:skipped:${userId}`) === '1');
  const [choosing, setChoosing] = useState(false); // « Changer de prof » ouvert
  const saveTimer = useRef<number | undefined>(undefined);

  // Réglages mémorisés dans le compte (suivent l'élève d'un appareil à l'autre).
  useEffect(() => {
    void Promise.all([loadSettings(userId).catch(() => null), loadUsedTeachers().catch(() => [])]).then(([saved, used]) => {
      const has = saved && Object.keys(saved).length > 0;
      if (has) setPrefs(readPrefs(saved));
      // Compte sans réglages : on repart du dernier prof utilisé.
      else if (used.length) setPrefs((p) => applyChanges(p, { teacher: used[0].id }, () => undefined));
      setUsedTeachers(used);
      setPicked((p) => p || used.length > 0 || Boolean(has && PICKED in saved));
    });
  }, [userId]);

  useEffect(() => {
    void loadAssessments().then(setLevels);
    void loadPlan().then(setPlan);
  }, []);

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

  const assessmentFor = (lang: string) => levels?.find((a) => a.lang === lang);
  const updateAll = (changes: Partial<Choice>) => {
    const next = applyChanges(prefs, changes, (lang) => assessmentFor(lang)?.level);
    setPrefs(next);
    storeLocalPrefs(next);
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => void saveSettings(userId, toSettings(next)), 800);
  };
  const pickTeacher = (id: string) => {
    updateAll({ teacher: id });
    setPicked(true);
    setChoosing(false);
    if (id !== choice.teacher || !picked) setInProfile(true); // nouveau prof : on règle ce qu'il enseigne
  };

  // Première connexion : l'entretien de niveau est proposé avant l'accueil.
  if (inInterview || (levels?.length === 0 && picked !== null && usage && !blocked && !interviewSkipped && !inSession)) {
    return (
      <InterviewScreen
        choice={choice}
        first={!inInterview}
        hasTeacher={Boolean(picked)}
        onChange={updateAll}
        onResult={(a) => {
          setInInterview(true); // reste sur le résultat
          setLevels((list) => [a, ...(list ?? [])]);
          updateAll({ level: a.level });
        }}
        onPlan={setPlan}
        onLesson={() => {
          setInInterview(false);
          if (picked) setInSession(true);
          else setChoosing(true); // il reste à choisir son prof
        }}
        onClose={() => {
          localStorage.setItem(`interview:skipped:${userId}`, '1');
          setInterviewSkipped(true);
          setInInterview(false);
          window.setTimeout(refreshUsage, 1500);
        }}
      />
    );
  }

  if (inSession) {
    return (
      <SessionScreen
        choice={choice}
        scenario={scenario}
        reading={reading}
        onSpeed={(speed) => updateAll({ speed })}
        onEnd={() => {
          setInSession(false);
          setScenario('');
          setReading(null); // retour à la lecture si on en venait
          setPicked(true); // commencer un cours, c'est aussi choisir ce prof
          window.setTimeout(() => {
            refreshUsage(); // le prof enregistre la séance en partant
            void loadPlan().then((p) => p && setPlan(p)); // le prochain rendez-vous a pu changer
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
  if (inAccount) return <AccountScreen email={session.user.email ?? ''} profile={{ userId, details, onSaved: onDetails }}
      learning={{ choice, assessment: assessmentFor(choice.lang), canStart: !blocked, onChange: updateAll, onInterview: () => { setInAccount(false); setInInterview(true); } }}
      onDone={() => setInAccount(false)} />;
  const lessonsWith = usedTeachers.find((u) => u.id === choice.teacher)?.lessons ?? 0;
  if (inProfile) {
    return (
      <TeacherProfile choice={choice} lessons={lessonsWith} onChange={updateAll} onDone={() => setInProfile(false)}
        onSwitch={() => { setInProfile(false); setChoosing(true); }} />
    );
  }
  if (inPlan && plan) return <PlanScreen view={plan} choice={choice} teacher={teacherById(choice.teacher).name} onChange={(v) => setPlan((p) => ({ ...v, reminders: v.reminders ?? p?.reminders }))} onDone={() => setInPlan(false)} />;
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

  const accents = accentsFor(choice.lang);
  const subtitle = accents.length > 1 ? `${langLabel} · ${accents.find((a) => a.id === choice.accent)?.label}` : langLabel;
  return (
    <main className="setup">
      <header className="account">
        <span>{details ? `${details.first_name} ${details.last_name}` : session.user.email}</span>
        <button className="ghost" onClick={() => setInAccount(true)}>Mon compte</button>
      </header>
      <h1>MyTeacher <small>prototype</small></h1>
      <UsageBanner usage={usage} blocked={blocked} />
      {picked === false && <p className="lead">Choisis ton prof : tu régleras ensuite la langue qu’il t’enseigne et sa voix.</p>}

      {picked !== null && (
        <TeacherPicker selected={choice.teacher} used={usedTeachers} open={!picked || choosing} subtitle={subtitle} onProfile={() => setInProfile(true)} onOpen={() => setChoosing(true)} onPick={pickTeacher} />
      )}

      {picked && plan && (
        <section className="card next-lesson">
          <div>
            <span>Prochain cours</span>
            <b>{plan.next ? whenLabel(plan.next.local, plan.now_local) : 'Pas encore de rendez-vous'}</b>
            <small>{plan.plan ? rhythm(plan.plan) : '15 minutes tous les jours, c’est l’idéal'}</small>
          </div>
          <button className="secondary" onClick={() => setInPlan(true)}>{plan.plan ? 'Modifier' : 'Choisir'}</button>
        </section>
      )}

      {picked && !choosing && <SpeedSlider value={choice.speed} onChange={(speed) => updateAll({ speed })} />}

      <button className="start" disabled={Boolean(blocked)} onClick={() => setInSession(true)}>
        Commencer le cours
      </button>
      {canInterview(choice.lang) && levels && !assessmentFor(choice.lang) && (
        <button className="secondary" disabled={Boolean(blocked)} onClick={() => setInInterview(true)}>
          🎯 Trouver mon niveau en {langLabel.toLowerCase()} en 3 minutes
        </button>
      )}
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
