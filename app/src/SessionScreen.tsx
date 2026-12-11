import {
  RoomAudioRenderer,
  RoomContext,
  StartAudio,
  VideoTrack,
  useLocalParticipant,
  useTextStream,
  useTrackVolume,
  useTranscriptions,
  useVoiceAssistant,
} from '@livekit/components-react';
import { Room, RoomEvent } from 'livekit-client';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Choice } from './choices';
import { TeacherFace } from './TeacherFace';

type Props = { choice: Choice; onEnd: () => void };

const STATE_LABEL: Record<string, string> = {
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

export function SessionScreen({ choice, onEnd }: Props) {
  const room = useMemo(() => new Room({ adaptiveStream: true, dynacast: true }), []);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(choice),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        if (cancelled) return;
        await room.connect(data.serverUrl, data.token);
        await room.localParticipant.setMicrophoneEnabled(true);
        if (!cancelled) setConnected(true);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    const onDisconnected = () => setConnected(false);
    room.on(RoomEvent.Disconnected, onDisconnected);
    return () => {
      cancelled = true;
      room.off(RoomEvent.Disconnected, onDisconnected);
      room.disconnect();
    };
  }, [room, choice]);

  return (
    <RoomContext.Provider value={room}>
      <div className="session">
        {error ? (
          <div className="card error">
            <p>Impossible de démarrer le cours : {error}</p>
            <button onClick={onEnd}>Retour</button>
          </div>
        ) : (
          <Classroom choice={choice} connected={connected} onEnd={onEnd} />
        )}
        <RoomAudioRenderer />
        <StartAudio label="Toucher pour activer le son" className="start-audio" />
      </div>
    </RoomContext.Provider>
  );
}

function Classroom({ choice, connected, onEnd }: { choice: Choice; connected: boolean; onEnd: () => void }) {
  const { state, audioTrack, videoTrack } = useVoiceAssistant();
  const volume = useTrackVolume(audioTrack);
  const { localParticipant, isMicrophoneEnabled } = useLocalParticipant();

  return (
    <>
      <header className="session-head">
        <button className="ghost" onClick={onEnd}>← Terminer</button>
        <span className={`status status--${state}`}>{connected ? STATE_LABEL[state] ?? state : 'Connexion…'}</span>
      </header>

      <div className="stage">
        {videoTrack ? (
          <VideoTrack trackRef={videoTrack} className="avatar-video" />
        ) : (
          <TeacherFace volume={volume} state={state} name={choice.teacher_name} />
        )}
      </div>

      <Transcript />

      <footer className="controls">
        <button
          className={isMicrophoneEnabled ? 'mic on' : 'mic off'}
          onClick={() => localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled)}
        >
          {isMicrophoneEnabled ? '🎙️ Micro ouvert' : '🔇 Micro coupé'}
        </button>
      </footer>

      <MetricsPanel />
    </>
  );
}

function Transcript() {
  const transcriptions = useTranscriptions();
  const { localParticipant } = useLocalParticipant();
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [transcriptions]);

  return (
    <div className="transcript">
      {transcriptions.map((t) => {
        const mine = t.participantInfo.identity === localParticipant.identity;
        return (
          <p key={t.streamInfo.id} className={mine ? 'line me' : 'line prof'}>
            {t.text}
          </p>
        );
      })}
      <div ref={endRef} />
    </div>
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
