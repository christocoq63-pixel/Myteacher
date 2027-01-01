import {
  RoomAudioRenderer,
  RoomContext,
  StartAudio,
  VideoTrack,
  useLocalParticipant,
  useMediaDeviceSelect,
  useTextStream,
  useTrackVolume,
  useTranscriptions,
  useVoiceAssistant,
} from '@livekit/components-react';
import { AnimatedPortrait } from './AnimatedPortrait';
import { CATEGORY_LABELS } from './categories';
import { LocalAudioTrack, RemoteAudioTrack, Room, RoomEvent } from 'livekit-client';
import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type Choice, speedLabel } from './choices';
import { Icon } from './Icon';
import { SpeedSlider } from './SpeedSlider';
import { timezone } from './studyPlan';
import { authHeaders } from './auth';
import { teacherById } from './catalog';
import { TeacherAvatar3D } from './TeacherAvatar3D';
import { TeacherFace } from './TeacherFace';
import { scenarioById } from './scenarios';
import { VoiceGraph } from './VoiceGraph';
import { locale, rich, t } from './i18n';

/** Fin du cours : terminé (ou coupé), ou prof jamais arrivé. */
type Over = 'ended' | 'absent';
export type Reading = { title: string; text: string };

type Props = {
  choice: Choice;
  scenario?: string;
  reading?: Reading | null; // texte lu dans « Lecture » dont l'élève veut discuter
  measures?: boolean; // administrateur : latence, réseau et coût du cours
  onSpeed?: (speed: string) => void;
  onEnd: () => void;
};

export const STATE_LABEL: Record<string, string> = {
  disconnected: 'Déconnecté',
  connecting: 'Connexion…',
  initializing: 'Le prof arrive…',
  listening: 'Je t’écoute',
  thinking: 'Je réfléchis…',
  speaking: 'Je parle',
  idle: 'En attente',
  'pre-connect-buffering': 'Connexion…',
  failed: 'Erreur',
};

export function SessionScreen({ choice: current, scenario = '', reading = null, measures = false, onSpeed, onEnd }: Props) {
  // Réglages figés au début du cours : changer la vitesse ne doit pas relancer la connexion.
  const [choice] = useState(current);
  const room = useMemo(() => new Room({ adaptiveStream: true, dynacast: true }), []);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [over, setOver] = useState<Over | null>(null); // le cours s'est arrêté sans que l'élève le demande
  const stop = useCallback((why: Over) => setOver((o) => o ?? why), []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
          body: JSON.stringify({ ...choice, scenario, reading, timezone: timezone() }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(t(data.error || `HTTP ${res.status}`));
        if (cancelled) return;
        await room.connect(data.serverUrl, data.token);
        if (!cancelled) setConnected(true);
        try {
          await room.localParticipant.setMicrophoneEnabled(true);
        } catch (e) {
          // Micro refusé ou absent : le cours continue, le prof reste audible.
          if (!cancelled) setMicError(e instanceof Error ? e.message : String(e));
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    const onDisconnected = () => {
      setConnected(false);
      if (!cancelled) stop('ended');
    };
    room.on(RoomEvent.Disconnected, onDisconnected);
    return () => {
      cancelled = true;
      room.off(RoomEvent.Disconnected, onDisconnected);
      room.disconnect();
    };
  }, [room, choice, scenario, reading, stop]);
  // Le prof est parti : on libère aussi le micro.
  useEffect(() => {
    if (over) void room.disconnect();
  }, [over, room]);

  return (
    <RoomContext.Provider value={room}>
      <div className="session">
        {error ? (
          <div className="card error">
            <p>{t('Impossible de démarrer le cours : {erreur}', { erreur: error })}</p>
            <button onClick={onEnd}>{t('Retour')}</button>
          </div>
        ) : over ? (
          <div className="card session-over" role="status">
            <p>{over === 'ended' ? t('Le cours est terminé.') : t('{prof} n’est pas disponible pour le moment. Réessaie dans un instant.', { prof: teacherById(choice.teacher).name })}</p>
            <button className="start" onClick={onEnd}>{t('Retour')}</button>
          </div>
        ) : (
          <>
            {micError && (
              <div className="card warn">
                {t('Micro indisponible. Autorise-le dans la barre d’adresse du navigateur, puis touche le bouton du micro.')}
              </div>
            )}
            <Classroom choice={choice} speed={current.speed} onSpeed={onSpeed} scenario={scenario} reading={reading} connected={connected} measures={measures} onEnd={onEnd} onOver={stop} />
          </>
        )}
        <RoomAudioRenderer />
        <StartAudio label={t('Toucher pour activer le son')} className="start-audio" />
      </div>
    </RoomContext.Provider>
  );
}

function Classroom({
  choice,
  speed,
  onSpeed,
  scenario,
  reading,
  connected,
  measures,
  onEnd,
  onOver,
}: {
  choice: Choice;
  speed: string;
  onSpeed?: (speed: string) => void;
  scenario: string;
  reading: Reading | null;
  connected: boolean;
  measures: boolean;
  onEnd: () => void;
  onOver: (why: Over) => void;
}) {
  const sc = scenarioById(scenario);
  const { state, audioTrack, videoTrack, agent } = useVoiceAssistant();
  // Le prof n'arrive pas (25 s), ou il est parti : temps écoulé, cours ouvert ailleurs, panne.
  const here = Boolean(agent);
  const [met, setMet] = useState(false);
  if (here && !met) setMet(true);
  useEffect(() => {
    if (!connected || here) return;
    const timer = window.setTimeout(() => onOver(met ? 'ended' : 'absent'), met ? 4000 : 25_000);
    return () => window.clearTimeout(timer);
  }, [connected, here, met, onOver]);
  const volume = useTrackVolume(audioTrack);
  const { localParticipant, isMicrophoneEnabled } = useLocalParticipant();
  const [use3D, setUse3D] = useState(true);

  const [options, setOptions] = useState(false); // réglages : vitesse, micro, mélodie de la voix
  const [melody, setMelody] = useState(() => localStorage.getItem('pref:voiceGraph') === '1');
  const { microphoneTrack } = useLocalParticipant();
  const name = teacherById(choice.teacher).name;

  return (
    <>
      <header className="session-head">
        <button className="leave" onClick={onEnd}><Icon name="close" size={24} width={2} /><span>{t('Terminer')}</span></button>
        <b>{name}</b>
        <span role="status">{connected ? t(STATE_LABEL[state] ?? state) : t('Connexion…')}</span>
      </header>

      <div className="stage">
        {videoTrack ? (
          <VideoTrack trackRef={videoTrack} className="avatar-video" />
        ) : choice.avatar === 'portrait' ? (
          <AnimatedPortrait teacher={choice.teacher} name={name} state={state} track={audioTrack?.publication?.track?.mediaStreamTrack} />
        ) : use3D ? (
          <TeacherAvatar3D audioTrack={audioTrack} state={state} name={name} onFail={() => setUse3D(false)} />
        ) : (
          <TeacherFace volume={volume} state={state} name={name} />
        )}
      </div>

      <div className="sheet">
        {sc && (
          <p className="scenario-banner">
            {rich('**{titre}** : tu es {role}. Dis « stop » pour avoir le retour du prof.', { titre: t(sc.title), role: t(sc.user_role_fr) })}
          </p>
        )}
        {reading && <p className="scenario-banner" dir="auto">{t('On parle du texte')} <b>{reading.title}</b></p>}

        {/* Zone défilante : le prof reste en haut, la correction et les boutons restent en bas. */}
        <div className="session-scroll"><Transcript name={name} /></div>
        {melody && <VoiceGraph track={microphoneTrack?.track?.mediaStreamTrack} />}
        <CorrectionsPanel />

        <section className="session-options" hidden={!options} aria-label={t('Réglages du cours')}>
          <SpeedSlider
            value={speed}
            onChange={(v) => {
              onSpeed?.(v);
              // Le prof applique la nouvelle vitesse dès sa phrase suivante.
              void localParticipant.sendText(v, { topic: 'prof.speed' }).catch(() => undefined);
            }}
          />
          <MicSelect />
          <button
            className="link"
            aria-pressed={melody}
            onClick={() => {
              setMelody(!melody);
              localStorage.setItem('pref:voiceGraph', melody ? '0' : '1');
            }}
          >
            {melody ? t('Masquer la mélodie de ma voix') : t('Voir la mélodie de ma voix')}
          </button>
          {measures && <details>
            <summary>{t('Mesures techniques')}</summary>
            <MetricsPanel />
            <NetworkPanel track={audioTrack?.publication?.track} />
          </details>}
        </section>

        <footer className="controls">
          <button className="round big" aria-expanded={options} aria-label={t('Réglages, vitesse de la voix : {v}', { v: speedLabel(speed) })} onClick={() => setOptions(!options)}>
            {Number(speed).toLocaleString(locale())}×
          </button>
          <MicButton enabled={isMicrophoneEnabled} />
          <button className="round big end" aria-label={t('Terminer le cours')} onClick={onEnd}><Icon name="close" /></button>
        </footer>
      </div>
    </>
  );
}

/** Bouton du micro : un halo bouge avec la voix de l'élève (il voit que le micro capte). */
export function MicButton({ enabled }: { enabled: boolean }) {
  const { localParticipant, microphoneTrack } = useLocalParticipant();
  const track = microphoneTrack?.track instanceof LocalAudioTrack ? microphoneTrack.track : undefined;
  const volume = useTrackVolume(track);
  const level = enabled ? Math.min(1, volume * 2.5) : 0;
  return (
    <div className="mic-zone">
      <button
        className={enabled ? 'mic on' : 'mic off'}
        style={{ '--level': level } as CSSProperties}
        aria-label={enabled ? t('Couper le micro') : t('Ouvrir le micro')}
        onClick={() => void localParticipant.setMicrophoneEnabled(!enabled)}
      >
        <Icon name={enabled ? 'mic' : 'micOff'} size={30} width={2} />
        <span>{enabled ? t('Parle, je t’écoute') : t('Ouvrir le micro')}</span>
      </button>
      {!enabled && <small>{t('Micro coupé')}</small>}
    </div>
  );
}

type Correction = { original: string; correction: string; explanation: string; category: string };

// Corrections écrites envoyées par le prof (vérifiées en parallèle de la conversation).
function CorrectionsPanel() {
  const { textStreams } = useTextStream('prof.corrections');
  const items: Correction[] = [];
  for (const s of textStreams) {
    try {
      const data = JSON.parse(s.text) as { errors?: Correction[] };
      items.push(...(data.errors ?? []));
    } catch {
      // message incomplet : ignoré
    }
  }
  if (items.length === 0) return null;
  const [last, ...before] = items.reverse();
  return (
    <section className="corrections" aria-live="polite">
      <CorrectionLine c={last} />
      <p className="to-do"><Icon name="pen" size={16} width={2} />{t('Un exercice t’attend après le cours')}</p>
      {before.length > 0 && (
        <details>
          <summary>{t('Mes autres erreurs ({n})', { n: before.length })}</summary>
          {before.map((c, i) => <CorrectionLine key={before.length - i} c={c} />)}
        </details>
      )}
    </section>
  );
}

function CorrectionLine({ c }: { c: Correction }) {
  return (
    <div className="correction">
      <p><bdi className="wrong">{c.original}</bdi> <bdi className="right">{c.correction}</bdi></p>
      <small>{t(CATEGORY_LABELS[c.category] ?? c.category)}{c.explanation && ` : ${c.explanation}`}</small>
    </div>
  );
}

// Choix du micro (utile quand le navigateur prend le mauvais appareil).
export function MicSelect() {
  const { devices, activeDeviceId, setActiveMediaDevice } = useMediaDeviceSelect({ kind: 'audioinput' });
  if (devices.length < 2) return null;
  return (
    <select
      className="mic-select"
      aria-label={t('Choisir le micro')}
      value={activeDeviceId}
      onChange={(e) => void setActiveMediaDevice(e.target.value)}
    >
      {devices.map((d, i) => (
        <option key={d.deviceId} value={d.deviceId}>
          {d.label || t('Micro {n}', { n: i + 1 })}
        </option>
      ))}
    </select>
  );
}

function Transcript({ name }: { name: string }) {
  const transcriptions = useTranscriptions();
  const { localParticipant } = useLocalParticipant();
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [transcriptions]);

  const lastTeacher = transcriptions.findLastIndex((x) => x.participantInfo.identity !== localParticipant.identity);

  return (
    <div className="transcript">
      {transcriptions.map((line, i) => {
        const mine = line.participantInfo.identity === localParticipant.identity;
        return (
          <p key={line.streamInfo.id} data-who={mine ? t('Toi') : name} className={mine ? 'line me' : i === lastTeacher ? 'line prof now' : 'line prof'} dir="auto">
            {line.text}
          </p>
        );
      })}
      <div ref={endRef} />
    </div>
  );
}

type NetStats = { lossPct: number; jitterMs: number; concealedPct: number };

// Qualité réseau de la voix du prof, mesurée par le navigateur (toutes les 2 s) :
// paquets perdus, gigue, et part du son « reconstitué » faute de données
// (c'est ce qui s'entend comme du son haché).
function NetworkPanel({ track }: { track: unknown }) {
  const [stats, setStats] = useState<NetStats | null>(null);
  useEffect(() => {
    if (!(track instanceof RemoteAudioTrack)) return;
    let prev: { lost: number; recv: number; concealed: number; total: number } | null = null;
    const timer = window.setInterval(async () => {
      const r = await track.getReceiverStats();
      if (!r) return;
      const cur = {
        lost: r.packetsLost ?? 0,
        recv: r.packetsReceived ?? 0,
        // Les silences comblés (pauses du prof) ne s'entendent pas : on les exclut.
        concealed: (r.concealedSamples ?? 0) - (r.silentConcealedSamples ?? 0),
        total: (r.totalSamplesDuration ?? 0) * 48000,
      };
      if (prev) {
        const dLost = cur.lost - prev.lost;
        const dRecv = cur.recv - prev.recv;
        const dTotal = cur.total - prev.total;
        setStats({
          lossPct: dLost + dRecv > 0 ? (100 * dLost) / (dLost + dRecv) : 0,
          jitterMs: (r.jitter ?? 0) * 1000,
          concealedPct: dTotal > 0 ? Math.min(100, (100 * (cur.concealed - prev.concealed)) / dTotal) : 0,
        });
      }
      prev = cur;
    }, 2000);
    return () => window.clearInterval(timer);
  }, [track]);

  if (!stats) return null;
  const bad = stats.concealedPct > 3 || stats.lossPct > 2 || stats.jitterMs > 40;
  return (
    <aside className={bad ? 'metrics net-bad' : 'metrics'}>
      <b>Réseau (voix du prof)</b> perte {stats.lossPct.toFixed(1)} % · gigue {stats.jitterMs.toFixed(0)} ms · son
      reconstitué {stats.concealedPct.toFixed(1)} %{bad ? ' : connexion instable' : ''}
    </aside>
  );
}

type Metrics = {
  minutes: number;
  turns: number;
  last_latency_s: number | null;
  median_latency_s: number | null;
  cost_usd: Record<string, number>;
  total_usd: number;
  usd_per_min: number | null;
  projected_month_usd: number | null;
};

// Tableau de mesure du prototype : latence de réponse et coût estimé.
function MetricsPanel() {
  const { textStreams } = useTextStream('prof.metrics');
  const last = textStreams.at(-1);
  let m: Metrics | null = null;
  try {
    m = last ? (JSON.parse(last.text) as Metrics) : null;
  } catch {
    m = null;
  }
  if (!m) return <aside className="metrics">Mesures : en attente du premier échange…</aside>;

  const fmt = (v: number | null, unit: string, digits = 2) => (v == null ? '—' : `${v.toFixed(digits)} ${unit}`);
  return (
    <aside className="metrics">
      <div><b>Latence</b> dernière {fmt(m.last_latency_s, 's')} · médiane {fmt(m.median_latency_s, 's')}</div>
      <div><b>Coût</b> {fmt(m.total_usd, '$', 3)} en {m.minutes.toFixed(1)} min · {fmt(m.usd_per_min, '$/min', 3)}</div>
      <div><b>Projection 30 min/jour</b> {fmt(m.projected_month_usd, '$/mois')} (après 1 min de cours)</div>
      <div className="breakdown">
        {Object.entries(m.cost_usd).map(([k, v]) => (
          <span key={k}>{k} {v.toFixed(4)} $</span>
        ))}
      </div>
    </aside>
  );
}
