// Entretien de niveau : 7 minutes de conversation, puis le niveau conseillé.
// Le texte du prof n'est pas affiché : on veut savoir ce que l'élève comprend à l'oreille.
import { RoomAudioRenderer, RoomContext, StartAudio, useLocalParticipant, useVoiceAssistant } from '@livekit/components-react';
import { Room, RoomEvent } from 'livekit-client';
import { useEffect, useRef, useState } from 'react';
import { AnimatedPortrait } from './AnimatedPortrait';
import { authHeaders } from './auth';
import { teacherById } from './catalog';
import { Icon } from './Icon';
import { type Choice, langInText, optionsFor } from './choices';
import { type PlanView, rhythm, timezone, whenLabel } from './studyPlan';
import { type Assessment, canInterview, INTERVIEW_MINUTES, LEVEL_LABELS } from './levels';
import { MicButton, MicSelect, STATE_LABEL } from './SessionScreen';
import { rich, t } from './i18n';

const SECONDS = INTERVIEW_MINUTES * 60;

type Props = {
  choice: Choice;
  /** Premier entretien : le menu s'ouvre une fois qu'il est fait. */
  first: boolean;
  /** L'élève a déjà choisi son prof. */
  hasTeacher: boolean;
  /** Langues déjà choisies ; vide tant que l'élève n'a pas de prof. */
  langs: string[];
  onChange: (changes: Partial<Choice>) => void;
  onResult: (a: Assessment) => void;
  /** Planning fixé avec le prof, après l'entretien. */
  onPlan: (v: PlanView) => void;
  onLesson: () => void;
  /** Langue sans entretien possible (créole) : l'élève choisit tout de suite son prof. */
  onNoInterview: () => void;
  onClose: () => void;
};

export function InterviewScreen({ choice, first, hasTeacher, langs, onChange, onResult, onPlan, onLesson, onNoInterview, onClose }: Props) {
  // Sans prof, donc sans langue : on demande d'abord ce que l'élève veut apprendre.
  const [step, setStep] = useState<'lang' | 'intro' | 'live'>(hasTeacher ? 'intro' : 'lang');
  const [result, setResult] = useState<Assessment | null>(null);
  const [plan, setPlan] = useState<PlanView | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const teacher = teacherById(choice.teacher).name;
  const langLabel = langInText(choice.lang);

  if (result) {
    return (
      <main className="setup interview">
        <h1>{t('Ton niveau en {langue}', { langue: langLabel })}</h1>
        <div className="card">
          <p className="level-name">{t(LEVEL_LABELS[result.level])}</p>
          <dl className="stats">
            <div><dt>{t('Tu comprends')}</dt><dd>{result.comprehension}</dd></div>
            <div><dt>{t('Tu parles')}</dt><dd>{result.speaking}</dd></div>
          </dl>
          <p>{result.summary}</p>
        </div>
        {plan?.next && plan.plan && (
          <div className="card next-lesson">
            <div>
              <span>{hasTeacher ? t('Prochain cours avec {prof}', { prof: teacher }) : t('Prochain cours')}</span>
              <b>{whenLabel(plan.next.local, plan.now_local)}</b>
              <small>{rhythm(plan.plan)}</small>
            </div>
          </div>
        )}
        {result.strengths.length > 0 && <div className="card"><p><b>{t('Tes points forts')}</b></p><ul>{result.strengths.map((s) => <li key={s}>{s}</li>)}</ul></div>}
        {result.to_work_on.length > 0 && <div className="card"><p><b>{t('Ce qu’on va travailler')}</b></p><ul>{result.to_work_on.map((s) => <li key={s}>{s}</li>)}</ul></div>}
        <p className="muted">{t('Tes cours sont réglés sur ce niveau. C’est une estimation après une courte conversation : tu peux le changer à tout moment dans « Mon compte ».')}</p>
        <button className="start" onClick={onLesson}>{hasTeacher ? t('Commencer un cours') : t('Choisir mon prof')}</button>
        <button className="secondary" onClick={onClose}>{t('Aller à l’accueil')}</button>
      </main>
    );
  }

  if (step === 'live') {
    return (
      <Live
        choice={choice}
        teacher={teacher}
        onQuit={() => setStep('intro')}
        onFail={(message) => {
          setProblem(message);
          setStep('intro');
        }}
        onResult={onResult}
        onPlan={(v) => {
          setPlan(v);
          onPlan(v);
        }}
        onEnd={setResult}
      />
    );
  }

  if (step === 'lang') {
    return (
      <main className="setup interview">
        <header className="account"><button className="ghost" onClick={onClose}>{t('← Retour')}</button></header>
        <h1>{t('Quelle langue veux-tu apprendre ?')}</h1>
        <p className="lead">{t('Ton entretien de {n} minutes se fera dans cette langue.', { n: INTERVIEW_MINUTES })}</p>
        <div className="lang-choice">
          {optionsFor('lang').filter((o) => o.value !== choice.native).map((o) => (
            <button key={o.value} type="button" onClick={() => {
              setProblem(null);
              onChange({ lang: o.value });
              if (canInterview(o.value)) setStep('intro');
              else onNoInterview();
            }}>
              <span>{o.label}{!canInterview(o.value) && <small>{t('sans entretien, tu choisis directement ton prof')}</small>}</span>
              <Icon name="arrow" size={20} />
            </button>
          ))}
        </div>
      </main>
    );
  }

  return (
    <main className="setup interview">
      <header className="account"><button className="ghost" onClick={hasTeacher ? onClose : () => setStep('lang')}>{t('← Retour')}</button></header>
      <h1>{first ? t('Faisons connaissance') : t('Mon entretien de niveau')}</h1>
      <p className="lead">{t('Parle {n} minutes avec {prof}. On saura ensuite à quel niveau commencer tes cours.', { n: INTERVIEW_MINUTES, prof: hasTeacher ? teacher : t('un prof') })}{first && ` ${t('Tout le menu s’ouvrira.')}`}{!hasTeacher && ` ${t('Tu choisiras ton prof juste après.')}`}</p>
      {problem && <p className="card warn" role="alert">{problem}</p>}
      {!hasTeacher ? (
        <p className="chosen-lang">{t('Tu veux apprendre :')} <b>{langLabel}</b> <button className="link" onClick={() => setStep('lang')}>{t('Changer')}</button></p>
      ) : <label className="field">
        <span>{t('Je veux apprendre')}</span>
        <select value={choice.lang} onChange={(e) => onChange({ lang: e.target.value })}>
          {optionsFor('lang').filter((o) => canInterview(o.value) && (!langs.length || langs.includes(o.value))).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          {!canInterview(choice.lang) && <option value={choice.lang} disabled>{langLabel}</option>}
        </select>
      </label>}
      <div className="card">
        <ul>
          <li>{t('C’est une discussion, pas un examen : {prof} ne te corrigera pas.', { prof: hasTeacher ? teacher : t('le prof') })}</li>
          <li>{t('Réponds avec des phrases si tu peux. Si tu ne comprends pas, dis-le.')}</li>
          <li>{t('Tu débutes complètement ? Essaie quand même, quelques mots suffisent.')}</li>
          <li>{t('Ensuite, vous choisirez ensemble les jours et l’heure de tes cours.')}</li>
          <li>{t('Installe-toi au calme et autorise le micro. Ce temps compte dans ton temps de cours.')}</li>
        </ul>
      </div>
      <button className="start" disabled={choice.lang === choice.native || !canInterview(choice.lang)} onClick={() => { setProblem(null); setStep('live'); }}>
        {t('Commencer l’entretien')}
      </button>
      {choice.lang === choice.native && <p className="form-error">{t('Choisis une langue différente de la tienne.')}</p>}
    </main>
  );
}

type LiveProps = { choice: Choice; teacher: string; onQuit: () => void; onFail: (message: string) => void; onResult: (a: Assessment) => void; onPlan: (v: PlanView) => void; onEnd: (a: Assessment) => void };

function Live({ choice: current, teacher, onQuit, onFail, onResult, onPlan, onEnd }: LiveProps) {
  const [choice] = useState(current);
  const [room] = useState(() => new Room({ adaptiveStream: true, dynacast: true }));
  const [connected, setConnected] = useState(false);
  const [micError, setMicError] = useState(false);
  const [placed, setPlaced] = useState<Assessment | null>(null); // niveau trouvé : on fixe le planning
  const [plan, setPlan] = useState<PlanView | null>(null);
  const done = useRef({ onFail, onResult, onPlan, onEnd });
  useEffect(() => {
    done.current = { onFail, onResult, onPlan, onEnd };
  });

  useEffect(() => {
    let over = false;
    let level: Assessment | null = null;
    const end = (act: () => void) => {
      if (over) return;
      over = true;
      act();
    };
    room.registerTextStreamHandler('prof.assessment', async (reader) => {
      const data = JSON.parse(await reader.readAll()) as Assessment & { status: string; planning?: boolean };
      if (data.status === 'ok') {
        level = { ...data, lang: choice.lang, created_at: new Date().toISOString() };
        done.current.onResult(level); // enregistré tout de suite, même si l'élève part pendant le planning
        if (data.planning) return setPlaced(level);
      }
      // Laisse le prof finir son au revoir, sans dépasser quelques secondes.
      window.setTimeout(() => end(() => {
        if (level) done.current.onEnd(level);
        else if (data.status === 'insufficient') done.current.onFail(t('Je ne t’ai pas assez entendu pour trouver ton niveau. Vérifie ton micro et réessaie.'));
        else done.current.onFail(t('Ton niveau n’a pas pu être calculé. Réessaie dans un instant.'));
      }), 2500);
    });
    room.registerTextStreamHandler('prof.plan', async (reader) => {
      const view = JSON.parse(await reader.readAll()) as PlanView;
      setPlan(view);
      done.current.onPlan(view);
    });
    const lost = () => window.setTimeout(() => end(() => level ? done.current.onEnd(level) : done.current.onFail(t('La connexion a été coupée avant la fin. Tu peux recommencer l’entretien.'))), 3000);
    room.on(RoomEvent.Disconnected, lost);
    void (async () => {
      try {
        const res = await fetch('/api/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
          body: JSON.stringify({ ...choice, interview: true, timezone: timezone() }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(t(data.error || `HTTP ${res.status}`));
        if (over) return;
        await room.connect(data.serverUrl, data.token);
        if (!over) setConnected(true);
        await room.localParticipant.setMicrophoneEnabled(true).catch(() => !over && setMicError(true));
      } catch (e) {
        end(() => done.current.onFail(t('Impossible de démarrer l’entretien : {erreur}', { erreur: e instanceof Error ? e.message : String(e) })));
      }
    })();
    return () => {
      over = true;
      room.off(RoomEvent.Disconnected, lost);
      room.unregisterTextStreamHandler('prof.assessment');
      room.unregisterTextStreamHandler('prof.plan');
      void room.disconnect();
    };
  }, [room, choice]);

  return (
    <RoomContext.Provider value={room}>
      <div className="session interview">
        {micError && <div className="card warn">{t('Micro indisponible. Autorise-le dans la barre d’adresse du navigateur, puis touche le bouton du micro.')}</div>}
        <Conversation teacherId={choice.teacher} teacher={teacher} connected={connected} placed={placed} plan={plan} onQuit={() => placed ? onEnd(placed) : onQuit()} onAbsent={onFail} />
        <RoomAudioRenderer />
        <StartAudio label={t('Toucher pour activer le son')} className="start-audio" />
      </div>
    </RoomContext.Provider>
  );
}

function Conversation({ teacherId, teacher, connected, placed, plan, onQuit, onAbsent }: { teacherId: string; teacher: string; connected: boolean; placed: Assessment | null; plan: PlanView | null; onQuit: () => void; onAbsent: (message: string) => void }) {
  const { state, audioTrack, agent } = useVoiceAssistant();
  const { localParticipant, isMicrophoneEnabled } = useLocalParticipant();
  const [elapsed, setElapsed] = useState(0);
  const [finishing, setFinishing] = useState(false);
  const started = connected && Boolean(agent);
  const ending = finishing || elapsed >= SECONDS;

  useEffect(() => {
    if (!started) return;
    const t0 = Date.now();
    const timer = window.setInterval(() => setElapsed((Date.now() - t0) / 1000), 1000);
    return () => window.clearInterval(timer);
  }, [started]);

  const absent = useRef(onAbsent);
  useEffect(() => {
    absent.current = onAbsent;
  });
  useEffect(() => {
    if (started || !connected) return;
    const timer = window.setTimeout(() => absent.current(t('{prof} n’est pas disponible pour le moment. Réessaie dans un instant.', { prof: teacher })), 25_000);
    return () => window.clearTimeout(timer);
  }, [started, connected, teacher]);

  // Planning fixé, le prof est parti : on montre le résultat.
  const quit = useRef(onQuit);
  useEffect(() => {
    quit.current = onQuit;
  });
  const gone = Boolean(placed) && !agent;
  useEffect(() => {
    if (!gone) return;
    const timer = window.setTimeout(() => quit.current(), 1500);
    return () => window.clearTimeout(timer);
  }, [gone]);

  const left = Math.max(0, Math.ceil(SECONDS - elapsed));
  return (
    <>
      <header className="session-head">
        <button className="ghost" onClick={onQuit}>{placed ? t('Passer') : t('← Arrêter')}</button>
        <span role="status">{connected ? t(STATE_LABEL[state] ?? state) : t('Connexion…')}</span>
      </header>
      <div className="stage">
        <AnimatedPortrait teacher={teacherId} name={teacher} state={state} track={audioTrack?.publication?.track?.mediaStreamTrack} />
      </div>
      <div className="sheet">
      <div className="session-scroll">
        {placed ? <PlanningNote teacher={teacher} placed={placed} plan={plan} /> : <>
        <div className="interview-time" role="progressbar" aria-label={t('Temps écoulé')} aria-valuemin={0} aria-valuemax={SECONDS} aria-valuenow={Math.min(SECONDS, Math.round(elapsed))}>
          <div style={{ width: `${Math.min(100, (elapsed / SECONDS) * 100)}%` }} />
        </div>
        <p className="interview-note" role="status">
          {ending ? t('Je calcule ton niveau…') : started ? t('Encore {temps}', { temps: `${Math.floor(left / 60)} min ${String(left % 60).padStart(2, '0')}` }) : t('{prof} arrive…', { prof: teacher })}
        </p>
        </>}
      </div>
        <MicSelect />
        <footer className="controls">
          <MicButton enabled={isMicrophoneEnabled} />
          <button
            className="pill"
            disabled={!placed && (!started || ending)}
            onClick={() => {
              if (placed) return onQuit();
              setFinishing(true);
              void localParticipant.sendText('1', { topic: 'prof.finish' }).catch(() => setFinishing(false));
            }}
          >
            {placed ? t('Terminer') : t('J’ai fini')}
          </button>
        </footer>
      </div>
    </>
  );
}

/** Pendant la discussion du planning : le niveau trouvé et ce que le prof a noté. */
function PlanningNote({ teacher, placed, plan }: { teacher: string; placed: Assessment; plan: PlanView | null }) {
  return (
    <>
      <p className="interview-note">{rich('Ton niveau : **{niveau}** (tu comprends {a}, tu parles {b})', { niveau: t(LEVEL_LABELS[placed.level]), a: placed.comprehension, b: placed.speaking })}</p>
      <div className="card next-lesson" role="status">
        {plan?.plan ? (
          <div>
            <span>{t('C’est noté')}</span>
            <b>{plan.next ? whenLabel(plan.next.local, plan.now_local) : t('Pas de rendez-vous')}</b>
            <small>{rhythm(plan.plan)}</small>
          </div>
        ) : (
          <div>
            <span>{t('Votre planning')}</span>
            <b>{t('Réponds à {prof}', { prof: teacher })}</b>
            <small>{t('Dis quels jours, à quelle heure et combien de temps te conviennent.')}</small>
          </div>
        )}
      </div>
    </>
  );
}
