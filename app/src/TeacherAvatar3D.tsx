import type { TrackReference } from '@livekit/components-react';
import { TalkingHead } from '@met4citizen/talkinghead';
import { HeadAudio } from '@met4citizen/headaudio/modules/headaudio.mjs';
import workletUrl from '@met4citizen/headaudio/dist/headworklet.min.mjs?url';
import modelUrl from '@met4citizen/headaudio/dist/model-en-mixed.bin?url';
import { useEffect, useRef, useState } from 'react';
import { t } from './i18n';

// Avatar 3D calculé sur l'appareil (coût 0 €/min).
// - TalkingHead affiche le visage (modèle CC0 « mpfb »), clignements,
//   mouvements de tête et regard.
// - HeadAudio écoute la voix du prof reçue de LiveKit et en déduit en
//   temps réel la forme de la bouche (visèmes), sans texte ni horodatage.
// Le son lui-même reste joué par RoomAudioRenderer : ici on ne fait
// qu'analyser une copie du flux.

const AVATAR_URL = '/avatars/mpfb.glb';

type Props = {
  audioTrack: TrackReference | undefined;
  state: string;
  name: string;
  onFail: () => void;
};

export function TeacherAvatar3D({ audioTrack, state, name, onFail }: Props) {
  const nodeRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<TalkingHead | null>(null);
  const lipsRef = useRef<HeadAudio | null>(null);
  const [ready, setReady] = useState(false);
  const [progress, setProgress] = useState(0);
  const onFailRef = useRef(onFail);
  useEffect(() => {
    onFailRef.current = onFail;
  }, [onFail]);

  // Création de la scène et chargement de l'avatar (une seule fois).
  useEffect(() => {
    const node = nodeRef.current;
    if (!node) return;
    let disposed = false;
    let head: TalkingHead | null = null;

    (async () => {
      try {
        head = new TalkingHead(node, {
          lipsyncModules: [], // la bouche est pilotée par l'audio, pas par le texte
          cameraView: 'head',
          cameraRotateEnable: false,
          cameraPanEnable: false,
          cameraZoomEnable: false,
          avatarMood: 'happy',
          modelFPS: 30,
        });
        await head.showAvatar(
          { url: AVATAR_URL, body: 'F', avatarMood: 'happy', lipsyncLang: 'en' },
          (ev) => {
            if (ev.lengthComputable) setProgress(Math.round((ev.loaded / ev.total) * 100));
          },
        );
        if (disposed) return;

        await head.audioCtx.audioWorklet.addModule(workletUrl);
        const lips = new HeadAudio(head.audioCtx, {
          visemeMinMs: 90,
          parameterData: { vadGateActiveDb: -45, vadGateInactiveDb: -60, silMode: 0 },
        });
        await lips.loadModel(modelUrl);
        if (disposed) return;

        const mt = head.mtAvatar;
        lips.onvalue = (key, value) => {
          if (mt[key]) Object.assign(mt[key], { newvalue: value, needsUpdate: true });
        };
        let lastEnd = 0;
        lips.onended = () => {
          lastEnd = Date.now();
        };
        lips.onstarted = () => {
          // Nouvelle phrase : regarde l'élève, parfois avec un geste.
          if (Date.now() - lastEnd > 250) {
            head?.lookAtCamera(600);
            head?.speakWithHands();
          }
        };
        head.opt.update = lips.update.bind(lips);

        headRef.current = head;
        if (import.meta.env.DEV) Object.assign(window, { __prof3d: { head, lips } });
        lipsRef.current = lips;
        setReady(true);
      } catch (e) {
        console.error(t('Avatar 3D indisponible, retour au visage 2D'), e);
        if (!disposed) onFailRef.current();
      }
    })();

    return () => {
      disposed = true;
      lipsRef.current?.disconnect();
      lipsRef.current = null;
      headRef.current = null;
      try {
        head?.dispose();
      } catch {
        /* déjà libéré */
      }
    };
  }, []);

  // Branche la voix du prof sur l'analyse des lèvres.
  const mediaTrack = audioTrack?.publication?.track?.mediaStreamTrack;
  useEffect(() => {
    const head = headRef.current;
    const lips = lipsRef.current;
    if (!ready || !head || !lips || !mediaTrack) return;
    void head.audioCtx.resume();
    const source = head.audioCtx.createMediaStreamSource(new MediaStream([mediaTrack]));
    source.connect(lips);
    return () => source.disconnect();
  }, [ready, mediaTrack]);

  // Expression selon l'état de la conversation.
  useEffect(() => {
    const head = headRef.current;
    if (!ready || !head) return;
    if (state === 'thinking') head.lookAhead(1500);
    else if (state === 'listening') head.makeEyeContact(2000);
  }, [ready, state]);

  return (
    <div className="avatar3d" role="img" aria-label={`${name}, ${state}`}>
      <div ref={nodeRef} className="avatar3d-canvas" />
      {!ready && <div className="avatar3d-loading">{t('Chargement de {prof}…', { prof: name })} {progress > 0 ? `${progress} %` : ''}</div>}
    </div>
  );
}
