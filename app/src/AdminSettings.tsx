// Réglages de l'école (administrateur) : le cerveau des profs, le même pour tous les élèves.
import { useEffect, useState } from 'react';
import { adminCall } from './adminApi';
import { Chips } from './Chips';
import { BRAINS } from './choices';

export function AdminSettings() {
  const [llm, setLlm] = useState<string | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    adminCall<{ llm: string }>('settings', { action: 'get' })
      .then((r) => setLlm(r.llm))
      .catch((e: Error) => setNote({ ok: false, text: e.message }));
  }, []);

  const save = async (value: string) => {
    setNote(null);
    try {
      setLlm((await adminCall<{ llm: string }>('settings', { action: 'set', llm: value })).llm);
      setNote({ ok: true, text: '✓ Enregistré, à partir du prochain cours de chaque élève' });
    } catch (e) {
      setNote({ ok: false, text: (e as Error).message });
    }
  };

  return (
    <>
      <p className="lead">Le cerveau choisi ici sert à tous les profs, pour tous les élèves. Les élèves ne voient pas ce réglage.</p>
      {llm && <Chips label="Cerveau du prof" options={BRAINS} value={llm} onChange={(v) => void save(v)} />}
      {!llm && !note && <p className="card">Chargement…</p>}
      {note && <p role="status" className={note.ok ? 'student-ok' : 'student-ended'}>{note.text}</p>}
    </>
  );
}
