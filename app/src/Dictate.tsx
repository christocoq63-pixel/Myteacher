// Champ de réponse qu'on peut écrire ou dicter. Le texte dicté reste modifiable avant de vérifier.
import { type InputHTMLAttributes, useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';
import { t } from './i18n';
import { transcribe, useMic } from './mic';
import { gapFrom } from './vocabulary';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  value: string;
  onValue: (value: string) => void;
  lang: string;
  /** Phrase à trou (« ___ ») : l'élève peut dire la phrase entière, on ne garde que le mot manquant. */
  sentence?: string;
  /** Vrai pendant l'écoute et l'écriture : on ne vérifie pas encore. */
  onBusy: (busy: boolean) => void;
};

export function DictateInput({ value, onValue, lang, sentence, onBusy, disabled, ...input }: Props) {
  const gap = sentence?.includes('___') ? sentence : null;
  const mic = useMic();
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const gone = useRef(false);
  const running = useRef(false); // l'autorisation du micro peut prendre du temps : pas deux enregistrements
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);

  const dictate = async () => {
    if (mic.on) return mic.stop();
    if (running.current) return;
    running.current = true;
    setError(null);
    onBusy(true);
    try {
      const audio = await mic.record();
      if (!audio) return;
      setWriting(true);
      const heard = await transcribe(audio, lang);
      if (gone.current) return;
      onValue(gap ? gapFrom(gap, heard) : heard);
    } catch (e) {
      if (!gone.current) setError((e as Error).message);
    } finally {
      running.current = false;
      if (!gone.current) {
        setWriting(false);
        onBusy(false);
        // Au clavier, Entrée vérifie la réponse ; sur un téléphone, le clavier cacherait le texte.
        if (window.matchMedia('(pointer: fine)').matches) field.current?.focus();
      }
    }
  };

  return (
    <>
      <div className="dictate">
        <input {...input} ref={field} value={value} lang={lang} disabled={disabled} readOnly={mic.on || writing} onChange={(e) => onValue(e.target.value)}
          placeholder={mic.on ? t('J’écoute…') : writing ? t('J’écris ce que tu as dit…') : input.placeholder} />
        <button type="button" className={mic.on ? 'mic-button on' : 'mic-button'} disabled={disabled || writing} onClick={() => void dictate()}
          aria-label={mic.on ? t('Arrêter') : t('Dicter ma réponse')} title={mic.on ? t('Arrêter') : t('Dicter ma réponse')}
          style={mic.on ? { boxShadow: `0 0 0 ${3 + mic.level * 12}px rgb(176 72 58 / 0.25)` } : undefined}>
          <Icon name={mic.on ? 'stop' : 'mic'} />
        </button>
      </div>
      {gap && !disabled && <p className="muted">{t('Au micro, dis la phrase entière : un mot seul est mal compris.')}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </>
  );
}
