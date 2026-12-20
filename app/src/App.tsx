import type { Session } from '@supabase/supabase-js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { authHeaders, fetchUsage, isRecovery, loadSettings, saveSettings, signOut, useSession, type Usage } from './auth';
import { AccountScreen } from './AccountScreen';
import { AdminScreen } from './AdminScreen';
import { accentsFor, teacherById } from './catalog';
import { loadDetails, type StudentDetails } from './studentDetails';
import { StudentDetailsForm } from './StudentDetailsForm';
import { langInText, langName, OPTIONS, optionsFor, type Choice } from './choices';
import { useInstalled } from './install';
import { InstallScreen } from './InstallScreen';
import { InterviewScreen } from './InterviewScreen';
import { type Assessment, canInterview, INTERVIEW_MINUTES, loadAssessments } from './levels';
import { MAX_COURSES, applyChanges, loadLocalPrefs, readCourses, readPrefs, storeLocalPrefs, toSettings, withCourses, type Course, type Prefs } from './prefs';
import { PlanScreen } from './PlanScreen';
import { type PlanView, loadPlan, savePlan } from './studyPlan';
import { HomeLook, type HomeTile } from './HomeLooks';
import { Icon } from './Icon';
import { applyTheme, readTheme } from './theme';
import { TeacherProfile } from './TeacherProfile';
import { LoginScreen } from './LoginScreen';
import { ExercisesScreen } from './ExercisesScreen';
import { ReaderScreen } from './ReaderScreen';
import { ScenariosScreen } from './ScenariosScreen';
import { SessionScreen, type Reading } from './SessionScreen';
import { TeacherPicker, loadUsedTeachers, type UsedTeacher } from './TeacherPicker';
import { TranslatorScreen } from './TranslatorScreen';
import { VocabularyScreen } from './VocabularyScreen';
import { forgetPickedUi, pickedUi, pickUi, setUi, t, uiKnown, useUi, type Ui } from './i18n';
import { type Billing, loadBilling, stripeReturn, syncBilling } from './billing';
import { LegalScreen } from './LegalScreen';
import { SubscribeScreen } from './SubscribeScreen';
import { LanguageScreen, UiSelect } from './UiLanguage';

export default function App() {
  useUi(); // toute l'appli se redessine quand la langue de l'interface change
  return /^\/conditions\/?$/.test(window.location.pathname) ? <LegalScreen /> : <Main />; // page publique, sans connexion
}

function Main() {
  const { session, loading } = useSession();
  const [greeted, setGreeted] = useState(uiKnown); // langue de l'interface déjà connue sur cet appareil
  const [recovering, setRecovering] = useState(isRecovery);
  if (loading) return <main className="setup"><p className="lead">{t('Chargement…')}</p></main>;
  if (!session && !greeted) return <LanguageScreen onPick={(ui) => { pickUi(ui); setGreeted(true); }} />;
  if (!session) return <LoginScreen />;
  if (recovering) return <AccountScreen recovery email={session.user.email ?? ''} onDone={() => setRecovering(false)} />;
  return <WithDetails key={session.user.id} session={session} />;
}

/** La fiche de l'élève est obligatoire : demandée une fois, avant d'entrer dans l'appli. */
function WithDetails({ session }: { session: Session }) {
  const { id, email = '', user_metadata: meta } = session.user;
  const [details, setDetails] = useState<StudentDetails | null | undefined>();
  const [ready, setReady] = useState(false);
  const [asked, setAsked] = useState(() => pickedUi() !== null); // langue de l'interface choisie pour ce compte
  useEffect(() => {
    void loadDetails(id).catch(() => undefined).then((d) => {
      setDetails(d);
      setReady(true);
    });
  }, [id]);

  if (!ready) return <main className="setup"><p className="lead">{t('Chargement…')}</p></main>;
  if (details === null && !asked) return <LanguageScreen onPick={(ui) => { pickUi(ui); setAsked(true); }} />;
  if (details === null) {
    // Nom donné par Google, à vérifier par l'élève.
    const [first = '', ...rest] = String(meta?.full_name ?? '').split(' ');
    // … ou nom saisi par l'administrateur à la création du compte.
    const given = { first_name: String(meta?.first_name ?? first), last_name: String(meta?.last_name ?? rest.join(' ')) };
    return (
      <main className="setup login">
        <header className="account">
          <UiSelect onPick={pickUi} />
          <button className="ghost" onClick={() => void signOut()}>{t('Se déconnecter')}</button>
        </header>
        <h1>{t('Bienvenue !')}</h1>
        <p className="lead">{t('Complète ta fiche pour commencer. Elle n’est visible que par toi et l’équipe MyTeacher.')}</p>
        <p className="muted">{email}</p>
        <StudentDetailsForm userId={id} email={email} initial={given} submitLabel={t('Commencer')} onSaved={setDetails} />
      </main>
    );
  }
  return <Home session={session} details={details ?? null} onDetails={setDetails} />;
}

/** Langue de l'interface et des explications ; la langue à apprendre, si elle n'est pas encore choisie, doit être différente. */
function withNative(p: Prefs, ui: Ui): Prefs {
  const lang = p.choice.lang === ui ? (ui === 'en' ? 'es' : 'en') : p.choice.lang;
  return applyChanges(p, { native: ui, ...(lang !== p.choice.lang && { lang }) }, () => undefined);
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
  const [loaded, setLoaded] = useState(false);
  const [second, setSecond] = useState<boolean | null>(null); // option « 2e prof », accordée par l'administrateur ; null = pas encore su
  const allCourses = readCourses(prefs, usedTeachers.length > 0); // 2 au plus : une langue, un prof
  const courses = second === false ? allCourses.slice(0, 1) : allCourses; // sans l'option, la 2e langue est en pause
  const picked = courses.length > 0 || (loaded ? false : null); // null = pas encore su
  const [draft, setDraft] = useState<Choice | null>(null); // nouveau cours pas encore validé
  const [levels, setLevels] = useState<Assessment[] | null>(null); // null = inconnu : on ne propose pas d'office
  const [levelsReady, setLevelsReady] = useState(false);
  const [plan, setPlan] = useState<PlanView | null>(null);
  const [inPlan, setInPlan] = useState(false);
  const [inInstall, setInInstall] = useState(false);
  const [billing, setBilling] = useState<Billing | null>(null); // null = vente pas ouverte, ou pas encore su
  const [inSubscribe, setInSubscribe] = useState(false);
  const [paid, setPaid] = useState<'wait' | 'ok' | 'late' | null>(stripeReturn === 'ok' ? 'wait' : null);
  const installed = useInstalled();
  const [inInterview, setInInterview] = useState(false);
  const [choosing, setChoosing] = useState<false | 'change' | 'add'>(false); // liste des profs ouverte
  const [askUi, setAskUi] = useState(false); // compte sans réglages : la langue de l'interface d'abord
  const [wish, setWish] = useState<string | null>(null); // langue repérée dans le traducteur, pour un 2e prof
  const saveTimer = useRef<number | undefined>(undefined);

  // Réglages mémorisés dans le compte (suivent l'élève d'un appareil à l'autre).
  useEffect(() => {
    void Promise.all([loadSettings(userId).catch(() => null), loadUsedTeachers().catch(() => [])]).then(([saved, used]) => {
      const has = saved && Object.keys(saved).length > 0;
      let next = prefs;
      if (has) next = readPrefs(saved);
      // Compte sans réglages : on repart du dernier prof utilisé.
      else if (used.length) next = applyChanges(prefs, { teacher: used[0].id }, () => undefined);
      // Nouveau compte : réglages par défaut, pas ceux d'un autre élève resté sur cet appareil.
      else if (saved) next = readPrefs(null);
      // Langue choisie avant la connexion : gardée dans le compte, sauf si c'est une langue que l'élève apprend.
      const ui = pickedUi();
      forgetPickedUi();
      if (ui && ui !== next.choice.native && !readCourses(next, used.length > 0).some((c) => c.lang === ui)) next = withNative(next, ui);
      if (saved && !has && !used.length && !ui) setAskUi(true);
      if (saved && ui) save(next);
      else setPrefs(next);
      setUi(next.choice.native);
      setUsedTeachers(used);
      setLoaded(true);
    });
  }, [userId]); // eslint-disable-line react-hooks/exhaustive-deps -- une seule fois par compte

  useEffect(() => {
    void loadAssessments().then((l) => {
      setLevels(l);
      setLevelsReady(true);
    });
    void loadPlan().then(setPlan);
  }, []);

  const refreshUsage = useCallback(() => {
    fetchUsage()
      .then((r) => {
        setUsage(r.usage);
        if (r.second_teacher !== undefined) setSecond(r.second_teacher);
        setBlocked(r.blocked ?? null);
      })
      .catch((e) => setBlocked(e instanceof Error ? e.message : String(e)));
  }, []);
  useEffect(refreshUsage, [refreshUsage]);

  // Abonnement ; au retour de Stripe, on le relit tout de suite sans attendre son message au serveur.
  useEffect(() => {
    void (async () => {
      const tries = stripeReturn === 'ok' ? 4 : stripeReturn === 'retour' ? 1 : 0;
      for (let i = 1; i <= tries; i++) {
        if (await syncBilling().then((r) => r.subscription !== null, () => false)) {
          setPaid((p) => p && 'ok');
          break;
        }
        if (i < tries) await new Promise((r) => setTimeout(r, 2000));
        else setPaid((p) => p && 'late');
      }
      if (tries) refreshUsage();
      if (tries) setBilling(await loadBilling().catch(() => null));
    })();
  }, [userId, refreshUsage]);
  // La vente dépend du pays de la fiche : on relit quand il change.
  const country = details?.country;
  useEffect(() => {
    void loadBilling().catch(() => null).then(setBilling);
  }, [userId, country]);
  const canSubscribe = Boolean(billing && (billing.offers.length || billing.subscription));

  // Le bouton d'administration n'apparaît que pour les comptes administrateurs.
  useEffect(() => {
    void (async () => {
      try {
        const ask = async () => fetch('/api/admin/me', { headers: await authHeaders() });
        let res = await ask().catch(() => null);
        if (!res?.ok) { // serveur en cours de mise à jour : on redemande une fois
          await new Promise((r) => setTimeout(r, 4000));
          res = await ask();
        }
        if (res.ok) setIsAdmin(Boolean((await res.json()).admin));
      } catch {
        // pas d'administration
      }
    })();
  }, [userId]);

  const { extras } = prefs;
  useEffect(() => applyTheme(extras), [extras]);

  const assessmentFor = (lang: string) => levels?.find((a) => a.lang === lang);
  const levelFor = (lang: string) => assessmentFor(lang)?.level;
  const updateAll = (changes: Partial<Choice>) => {
    save(applyChanges(prefs, changes, levelFor));
    if (changes.native) setUi(changes.native);
  };
  const save = (next: Prefs) => {
    setPrefs(next);
    storeLocalPrefs(next);
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => void saveSettings(userId, toSettings(next)), 800);
  };
  const pickTeacher = (id: string) => {
    setChoosing(false);
    setWish(null);
    if (choosing === 'add' || !courses.length) {
      // Nouveau cours : rien n'est enregistré avant que la langue soit validée.
      const taken = courses.map((c) => c.lang);
      const wanted = wish ?? applyChanges(prefs, { teacher: id }, levelFor).choice.lang;
      const lang = taken.includes(wanted) ? OPTIONS.lang.options.find((o) => !taken.includes(o.value) && o.value !== choice.native)!.value : wanted;
      setDraft(applyChanges(prefs, { teacher: id, lang }, levelFor).choice);
      return;
    }
    // Autre prof, même langue.
    const next = applyChanges(prefs, { teacher: id, lang: choice.lang }, levelFor);
    save(withCourses(next, allCourses.map((c) => (c.lang === choice.lang ? { ...c, teacher: id } : c))));
    if (id !== choice.teacher) setInProfile(true);
  };
  const confirmDraft = ({ lang, teacher, accent, tts, avatar, speed }: Choice) => {
    save(withCourses(applyChanges(prefs, { lang, teacher, accent, tts, avatar, speed }, levelFor), [...allCourses, { lang, teacher }]));
    setDraft(null);
    // Planning fixé pendant l'entretien : il passe au prof que l'élève vient de choisir.
    if (!allCourses.length && plan?.plan) {
      const { days, time, minutes, reminder } = plan.plan;
      void savePlan({ days, time, minutes, reminder, teacher, lang, native: choice.native }).then((v) => setPlan((p) => ({ ...v, reminders: v.reminders ?? p?.reminders })), () => undefined);
    }
  };
  const switchTo = ({ lang, teacher }: Course) => updateAll({ lang, teacher });
  // L'option vient d'être retirée alors que l'élève était dans sa 2e langue : retour à la première.
  useEffect(() => {
    if (loaded && second === false && courses.length && !courses.some((c) => c.lang === choice.lang)) switchTo(courses[0]);
  });

  // Nouvel élève : le menu est visible, mais tout mène à l'entretien tant qu'il n'est pas fait.
  // Ceux qui ont déjà suivi des cours ne sont pas bloqués.
  // Le créole n'a pas d'entretien : avoir choisi son prof suffit.
  const locked = loaded && levels?.length === 0 && usedTeachers.length === 0 && !courses.some((c) => !canInterview(c.lang));
  const openInterview = () => setInInterview(true);
  if (askUi) {
    return (
      <LanguageScreen onPick={(ui) => {
        setAskUi(false);
        setUi(ui);
        save(withNative(prefs, ui));
      }} />
    );
  }
  if (inInterview) {
    return (
      <InterviewScreen
        choice={choice}
        first={locked}
        hasTeacher={Boolean(picked)}
        langs={courses.map((c) => c.lang)}
        onChange={(changes) => {
          const course = courses.find((c) => c.lang === changes.lang);
          if (course) switchTo(course);
          else updateAll(changes);
        }}
        onResult={(a) => {
          setLevels((list) => [a, ...(list ?? [])]);
          updateAll({ level: a.level });
        }}
        onPlan={setPlan}
        onLesson={() => {
          setInInterview(false);
          if (picked) setInSession(true);
          else setChoosing('change'); // il reste à choisir son prof
        }}
        onNoInterview={() => {
          setInInterview(false);
          setChoosing('change');
        }}
        onClose={() => {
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
          window.setTimeout(() => {
            refreshUsage(); // le prof enregistre la séance en partant
            void loadPlan().then((p) => p && setPlan(p)); // le prochain rendez-vous a pu changer
            void loadUsedTeachers().then(setUsedTeachers);
          }, 1500);
        }}
      />
    );
  }

  const langLabel = langName(choice.lang);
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
        levelLabel={optionsFor('level').find((o) => o.value === choice.level)?.label ?? choice.level}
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
  if (inTranslator) return (
    <TranslatorScreen native={choice.native} voice={voice} learned={allCourses.map((c) => c.lang)} canSuggest={allCourses.length < MAX_COURSES}
      onLearn={second && courses.length ? (lang) => { setInTranslator(false); setWish(lang); setChoosing('add'); } : undefined}
      onBack={() => setInTranslator(false)} />
  );
  if (inSubscribe && billing && canSubscribe) return <SubscribeScreen billing={billing} usage={usage} onBack={() => setInSubscribe(false)} />;
  if (inAccount) return <AccountScreen email={session.user.email ?? ''} profile={{ userId, details, onSaved: onDetails }}
      learning={{ choice, taken: allCourses.map((c) => c.lang), assessment: assessmentFor(choice.lang), canStart: !blocked, onChange: updateAll, onInterview: () => { setInAccount(false); setInInterview(true); } }}
      looks={{ extras, onChange: (changes) => save({ ...prefs, extras: { ...extras, ...changes } }) }}
      subscription={canSubscribe ? { active: Boolean(billing?.subscription), onOpen: () => setInSubscribe(true) } : undefined}
      saleClosed={!canSubscribe && Boolean(billing?.closed)}
      onAdmin={isAdmin ? () => { setInAccount(false); setInAdmin(true); } : undefined}
      onDone={() => setInAccount(false)} />;
  const lessonsWith = usedTeachers.find((u) => u.id === choice.teacher)?.lessons ?? 0;
  if (inProfile) {
    return (
      <TeacherProfile choice={choice} lessons={lessonsWith} onChange={updateAll} onDone={() => setInProfile(false)}
        onSwitch={() => { setInProfile(false); setChoosing('change'); }} />
    );
  }
  if (draft) {
    return (
      <TeacherProfile choice={draft} lessons={usedTeachers.find((u) => u.id === draft.teacher)?.lessons ?? 0}
        onChange={(changes) => setDraft(applyChanges({ choice: draft, extras }, changes, levelFor).choice)}
        onDone={() => setDraft(null)}
        onSwitch={() => { setDraft(null); if (courses.length) setChoosing('add'); }}
        setup={{ taken: courses.map((c) => c.lang), onConfirm: () => confirmDraft(draft) }} />
    );
  }
  if (inPlan && plan) return <PlanScreen view={plan} choice={choice} teacher={teacherById(choice.teacher).name} onChange={(v) => setPlan((p) => ({ ...v, reminders: v.reminders ?? p?.reminders }))} onDone={() => setInPlan(false)} />;
  if (inInstall) return <InstallScreen onBack={() => setInInstall(false)} />;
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

  const account = <button className="round" aria-label={t('Mon compte')} onClick={() => setInAccount(true)}><Icon name="user" size={20} /></button>;
  const other = courses.find((c) => c.lang !== choice.lang); // son autre cours
  if (!courses.length && !(loaded && levelsReady)) return <main className="setup"><p className="lead">{t('Chargement…')}</p></main>;
  if ((picked === false && !locked) || choosing) {
    return (
      <main className="setup">
        <header className="account">
          {picked || locked ? <button className="ghost" onClick={() => { setChoosing(false); setWish(null); }}>{t('← Retour')}</button> : <b className="brand-name">MyTeacher</b>}
          {!picked && account}
        </header>
        <h1>{!picked ? t('Choisis ton prof') : choosing === 'add' ? t('Ajouter un 2e prof') : t('Changer de prof')}</h1>
        <p className="lead">
          {!picked ? t('Tous nos profs enseignent ta langue : {langue}.', { langue: langInText(choice.lang) })
            : choosing === 'add' ? t('Il t’enseignera une autre langue. Tu peux avoir 2 profs au maximum.')
              : t('Ton nouveau prof continue dans la même langue : {langue}.', { langue: langInText(choice.lang) })}
        </p>
        {blocked && <div className="card warn">{blocked}</div>}
        <TeacherPicker selected={picked && choosing !== 'add' ? choice.teacher : ''} used={usedTeachers}
          exclude={choosing === 'add' ? choice.teacher : allCourses.find((c) => c.lang !== choice.lang)?.teacher} onPick={pickTeacher} />
      </main>
    );
  }

  const accents = accentsFor(choice.lang);
  const teacher = teacherById(choice.teacher);
  const accentLabel = accents.length > 1 ? t(accents.find((a) => a.id === choice.accent)?.label ?? '') : undefined;
  const off = Boolean(blocked);
  const tiles: HomeTile[] = [];
  const tile = (id: string, icon: HomeTile['icon'], label: string, hint: string, onClick: () => void, always = false) => tiles.push({ id, icon, label, hint, onClick: locked && id !== 'admin' ? openInterview : onClick, off: off && !always });
  if (other) tile('course', 'user', t('{langue} avec {prof}', { langue: langName(other.lang), prof: teacherById(other.teacher).name }), t('Ton autre prof'), () => switchTo(other), true);
  if (canInterview(choice.lang) && levels && !assessmentFor(choice.lang)) tile('level', 'target', t('Trouver mon niveau'), t('{n} minutes', { n: INTERVIEW_MINUTES }), openInterview);
  tile('scenarios', 'mask', t('Mises en situation'), t('Jeux de rôle'), () => setInScenarios(true));
  tile('vocabulary', 'words', t('Vocabulaire'), t('Mots et expressions'), () => setInVocabulary(true));
  if (choice.lang !== 'mfe') tile('errors', 'pen', t('Mes erreurs'), t('Exercices de tes cours'), () => setInExercises(true));
  if (choice.lang !== 'mfe') tile('reading', 'book', t('Lecture'), t('Vrais articles'), () => setInReader(true));
  tile('translator', 'translate', t('Traducteur'), t('À l’oral ou à l’écrit'), () => setInTranslator(true));
  if (second && courses.length > 0 && courses.length < MAX_COURSES) tile('course', 'user', t('Ajouter un 2e prof'), t('Pour une autre langue'), () => setChoosing('add'), true);
  if (plan) tile('plan', 'calendar', t('Mon planning'), t('Jours et heure'), () => setInPlan(true), true);
  if (isAdmin) tile('admin', 'gear', t('Adminis\u00adtration'), t('Élèves et réglages'), () => setInAdmin(true), true);

  return (
    <HomeLook
      look={readTheme(extras).look.id}
      firstName={details?.first_name ?? ''}
      teacher={picked && !locked ? teacher : null}
      locked={locked}
      teaches={!picked || locked ? [] : accentLabel ? [langLabel, accentLabel] : [langLabel]}
      lessons={lessonsWith}
      plan={plan}
      usage={usage}
      blocked={blocked}
      paid={paid}
      onSubscribe={canSubscribe ? () => setInSubscribe(true) : undefined}
      saleClosed={!canSubscribe && Boolean(billing?.closed)}
      subscribed={Boolean(billing?.subscription)}
      tiles={tiles}
      onInstall={installed ? undefined : () => setInInstall(true)}
      onStart={locked ? openInterview : () => setInSession(true)}
      onPlan={locked ? openInterview : () => setInPlan(true)}
      onAccount={() => setInAccount(true)}
      onProfile={locked ? openInterview : () => setInProfile(true)}
      onSwitch={locked ? openInterview : () => setChoosing('change')}
    />
  );
}
