// Message à envoyer à l'élève (lien et mot de passe) : e-mail, WhatsApp ou copie.
import { useState } from 'react';
import { Icon } from './Icon';

export function AdminSend({ email, subject, message }: { email: string; subject: string; message: string }) {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const copy = () => navigator.clipboard.writeText(message).then(() => setCopied(true), () => setError('Copie impossible : sélectionne le texte à la main.'));
  return (
    <>
      <p className="card invite-text">{message}</p>
      <div className="invite-send">
        <a className="start" href={`mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`}>
          <Icon name="mail" />Envoyer par e-mail
        </a>
        <a className="secondary" href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer"><Icon name="chat" />Envoyer par WhatsApp</a>
        <button className="secondary" onClick={() => void copy()}>{copied ? 'Message copié' : 'Copier le message'}</button>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </>
  );
}
