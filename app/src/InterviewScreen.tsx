// Entretien de niveau : 7 minutes de conversation, puis le niveau conseillé.
// Le texte du prof n'est pas affiché : on veut savoir ce que l'élève comprend à l'oreille.
import { RoomAudioRenderer, RoomContext, StartAudio, useLocalParticipant, useVoiceAssistant } from '@livekit/components-react';
import { Room, RoomEvent } from 'livekit-client';
import { useEffect, useRef, useState } from 'react';
import { AnimatedPortrait } from './AnimatedPortrait';
import { authHeaders } from './auth';
import { teacherById } from './catalog';
import { Icon } from './Icon';
import { OPTIONS, type Choice } from './choices';
import { type PlanView, rhythm, timezone, whenLabel } from './studyPlan';
import { type Assessment, canInterview, INTERVIEW_MINUTES, LEVEL_LABELS } from './levels';
import { MicButton, MicSelect, STATE_LABEL } from './SessionScreen';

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
  const langLabel = OPTIONS.lang.options.find((o) => o.value === choice.lang)?.label.toLowerCase() ?? choice.lang;

  if (result) {
    return (
      <main className="setup interview">
        <h1>Ton niveau en {langLabel}</h1>
        <div className="card">
          <p className="level-name">{LEVEL_LABELS[result.level]}</p>
          <dl className="stats">
            <div><dt>Tu comprends</dt><dd>{result.comprehension}</dd></div>
            <div><dt>Tu parles</dt><dd>{result.speaking}</dd></div>
          </dl>
          <p>{result.summary}</p>
        </div>
        {plan?.next && plan.plan && (
          <div className="card next-lesson">
            <div>
              <span>Prochain cours{hasTeacher && ` avec ${teacher}`}</span>
              <b>{whenLabel(plan.next.local, plan.now_local)}</b>
              <small>{rhythm(plan.plan)}</small>
            </div>
          </div>
        )}
        {result.strengths.length > 0 && <div className="card"><p><b>Tes points forts</b></p><ul>{result.strengths.map((s) => <li key={s}>{s}</li>)}</ul></div>}
        {result.to_work_on.length > 0 && <div className="card"><p><b>Ce qu’on va travailler</b></p><ul>{result.to_work_on.map((s) => <li key={s}>{s}</li>)}</ul></div>}
        <p className="muted">Tes cours sont réglés sur ce niveau. C’est une estimation après une courte conversation : tu peux le changer à tout moment dans « Mon compte ».</p>
        <button className="start" onClick={onLesson}>{hasTeacher ? 'Commencer un cours' : 'Choisir mon prof'}</button>
        <button className="secondary" onClick={onClose}>Aller à l’accueil</button>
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
        <header className="account"><button className="ghost" onClick={onClose}>← Retour</button></header>
        <h1>Quelle langue veux-tu apprendre ?</h1>
        <p className="lead">Ton entretien de {INTERVIEW_MINUTES} minutes se fera dans cette langue.</p>
        <div className="lang-choice">
          {OPTIONS.lang.options.map((o) => (
            <button key={o.value} type="button" onClick={() => {
              setProblem(null);
              onChange({ lang: o.value });
              if (canInterview(o.value)) setStep('intro');
              else onNoInterview();
            }}>
              <span>{o.label}{!canInterview(o.value) && <small>sans entretien, tu choisis directement ton prof</small>}</span>
              <Icon name="arrow" size={20} />
            </button>
          ))}
        </div>
      </main>
    );
  }

  return (
    <main className="setup interview">
      <header className="account"><button className="ghost" onClick={hasTeacher ? onClose : () => setStep('lang')}>← Retour</button></header>
      <h1>{first ? 'Faisons connaissance' : 'Mon entretien de niveau'}</h1>
      <p className="lead">Parle {INTERVIEW_MINUTES} minutes avec {hasTeacher ? teacher : 'un prof'}. On saura ensuite à quel niveau commencer tes cours{first && ', et tout le menu s’ouvrira'}.{!hasTeacher && ' Tu choisiras ton prof juste après.'}</p>
      {problem && <p className="card warn" role="alert">{problem}</p>}
      {!hasTeacher ? (
        <p className="chosen-lang">Tu veux apprendre : <b>{langLabel}</b> <button className="link" onClick={() => setStep('lang')}>Changer</button></p>
      ) : <label className="field">
        <span>Je veux apprendre</span>
        <select value={choice.lang} onChange={(e) => onChange({ lang: e.target.value })}>
          {OPTIONS.lang.options.filter((o) => canInterview(o.value) && (!langs.length || langs.includes(o.value))).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          {!canInterview(choice.lang) && <option value={choice.lang} disabled>{langLabel}</option>}
        </select>
      </label>}
      <label className="field">
        <span>Ma langue</span>
        <select value={choice.native} onChange={(e) => onChange({ native: e.target.value })}>
          {OPTIONS.native.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </label>
      <div className="card">
        <ul>
          <li>C’est une discussion, pas un examen : {hasTeacher ? teacher : 'le prof'} ne te corrigera pas.</li>
          <li>Réponds avec des phrases si tu peux. Si tu ne comprends pas, dis-le.</li>
          <li>Tu débutes complètement ? Essaie quand même, quelques mots suffisent.</li>
          <li>Ensuite, vous choisirez ensemble les jours et l’heure de tes cours.</li>
          <li>Installe-toi au calme et autorise le micro. Ce temps compte dans ton temps de cours.</li>
        </ul>
      </div>
      <button className="start" disabled={choice.lang === choice.native || !canInterview(choice.lang)} onClick={() => { setProblem(null); setStep('live'); }}>
        Commencer l’entretien
      </button>
      {choice.lang === choice.native && <p className="form-error">Choisis une langue différente de la tienne.</p>}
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
        else if (data.status === 'insufficient') done.current.onFail('Je ne t’ai pas assez entendu pour trouver ton niveau. Vérifie ton micro et réessaie.');
        else done.current.onFail('Ton niveau n’a pas pu être calculé. Réessaie dans un instant.');
      }), 2500);
    });
    room.registerTextStreamHandler('prof.plan', async (reader) => {
      const view = JSON.parse(await reader.readAll()) as PlanView;
      setPlan(view);
      done.current.onPlan(view);
    });
    const lost = () => window.setTimeout(() => end(() => level ? done.current.onEnd(level) : done.current.onFail('La connexion a été coupée avant la fin. Tu peux recommencer l’entretien.')), 3000);
    room.on(RoomEvent.Disconnected, lost);
    void (async () => {
      try {
        const res = await fetch('/api/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
          body: JSON.stringify({ ...choice, interview: true, timezone: timezone() }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        if (over) return;
        await room.connect(data.serverUrl, data.token);
        if (!over) setConnected(true);
        await room.localParticipant.setMicrophoneEnabled(true).catch(() => !over && setMicError(true));
      } catch (e) {
        end(() => done.current.onFail(`Impossible de démarrer l’entretien : ${e instanceof Error ? e.message : e}`));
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
        {micError && <div className="card warn">Micro indisponible. Autorise-le dans la barre d’adresse du navigateur, puis touche le bouton du micro.</div>}
        <Conversation teacherId={choice.teacher} teacher={teacher} connected={connected} placed={placed} plan={plan} onQuit={() => placed ? onEnd(placed) : onQuit()} onAbsent={onFail} />
        <RoomAudioRenderer />
        <StartAudio label="Toucher pour activer le son" className="start-audio" />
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
    const timer = window.setTimeout(() => absent.current(`${teacher} n’est pas disponible pour le moment. Réessaie dans un instant.`), 25_000);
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
        <button className="ghost" onClick={onQuit}>{placed ? 'Passer' : '← Arrêter'}</button>
        <span role="status">{connected ? STATE_LABEL[state] ?? state : 'Connexion…'}</span>
      </header>
      <div className="stage">
        <AnimatedPortrait teacher={teacherId} name={teacher} state={state} track={audioTrack?.publication?.track?.mediaStreamTrack} />
      </div>
      <div className="sheet">
      <div className="session-scroll">
        {placed ? <PlanningNote teacher={teacher} placed={placed} plan={plan} /> : <>
        <div className="interview-time" role="progressbar" aria-label="Temps écoulé" aria-valuemin={0} aria-valuemax={SECONDS} aria-valuenow={Math.min(SECONDS, Math.round(elapsed))}>
          <div style={{ width: `${Math.min(100, (elapsed / SECONDS) * 100)}%` }} />
        </div>
        <p className="interview-note" role="status">
          {ending ? 'Je calcule ton niveau…' : started ? `Encore ${Math.floor(left / 60)} min ${String(left % 60).padStart(2, '0')}` : `${teacher} arrive…`}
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
            {placed ? 'Terminer' : 'J’ai fini'}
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
      <p className="interview-note">Ton niveau : <b>{LEVEL_LABELS[placed.level]}</b> (tu comprends {placed.comprehension}, tu parles {placed.speaking})</p>
      <div className="card next-lesson" role="status">
        {plan?.plan ? (
          <div>
            <span>C’est noté</span>
            <b>{plan.next ? whenLabel(plan.next.local, plan.now_local) : 'Pas de rendez-vous'}</b>
            <small>{rhythm(plan.plan)}</small>
          </div>
        ) : (
          <div>
            <span>Votre planning</span>
            <b>Réponds à {teacher}</b>
            <small>Dis quels jours, à quelle heure et combien de temps te conviennent.</small>
          </div>
        )}
      </div>
    </>
  );
}
