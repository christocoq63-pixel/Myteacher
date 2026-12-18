// « Ce que mes profs savent de moi » : le carnet que chaque prof tient sur l'élève
// (mis à jour à la fin de chaque cours). L'élève peut tout lire et tout effacer.
import { useEffect, useState } from 'react';
import { supabase } from './auth';
import { teacherById } from './catalog';
import { TeacherPortrait } from './TeacherPortrait';

type Memory = {
  teacher: string;
  summary: string;
  facts: string[];
  last_topics: string;
  follow_up: string;
  lessons_count: number;
  last_lesson_at: string | null;
};

export function MemoryScreen({ onBack }: { onBack: () => void }) {
  const [rows, setRows] = useState<Memory[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase) return;
    supabase
      .from('teacher_memory')
      .select('teacher, summary, facts, last_topics, follow_up, lessons_count, last_lesson_at')
      .order('last_lesson_at', { ascending: false })
      .then(({ data, error: e }) => {
        if (e) setError('Impossible de lire la mémoire de tes profs pour le moment.');
        else setRows((data ?? []) as Memory[]);
      });
  }, []);

  const forget = async (teacher: string) => {
    if (!supabase) return;
    const { error: e } = await supabase.from('teacher_memory').delete().eq('teacher', teacher);
    if (e) {
      setError('Effacement impossible pour le moment, réessaie.');
      return;
    }
    setRows((r) => (r ?? []).filter((m) => m.teacher !== teacher));
    setConfirm(null);
  };

  return (
    <main className="setup memory">
      <header className="account">
        <button className="ghost" onClick={onBack}>← Retour</button>
      </header>
      <h1>Ce que mes profs savent de moi</h1>
      <p className="lead">
        Après chaque cours, ton prof note ce qu’il a appris sur toi pour reprendre la conversation la fois suivante.
        Chaque prof a son propre carnet. Tu peux l’effacer à tout moment.
      </p>

      {error && <p className="card warn">{error}</p>}
      {!rows && !error && <p className="card">Chargement…</p>}
      {rows && rows.length === 0 && <p className="card">Aucun prof ne te connaît encore : fais ton premier cours !</p>}

      {rows?.map((m) => {
        const t = teacherById(m.teacher);
        const last = m.last_lesson_at ? new Date(m.last_lesson_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) : null;
        return (
          <section key={m.teacher} className="card memory-card">
            <div className="memory-head">
              <TeacherPortrait id={m.teacher} size={48} />
              <div>
                <h2>{t.name}</h2>
                <small>
                  {m.lessons_count} cours ensemble{last ? ` · dernier le ${last}` : ''}
                </small>
              </div>
            </div>
            {m.summary && <p>{m.summary}</p>}
            {m.facts?.length > 0 && (
              <ul>
                {m.facts.map((f, i) => (
                  <li key={i}>{f}</li>
                ))}
              </ul>
            )}
            {m.follow_up && (
              <p className="muted">
                <b>La prochaine fois :</b> {m.follow_up}
              </p>
            )}
            {confirm === m.teacher ? (
              <div className="memory-confirm">
                <span>Le carnet de {t.name} sera effacé pour toujours. Sûr ?</span>
                <button className="danger" onClick={() => void forget(m.teacher)}>Oui, effacer</button>
                <button className="ghost" onClick={() => setConfirm(null)}>Annuler</button>
              </div>
            ) : (
              <button className="link" onClick={() => setConfirm(m.teacher)}>Effacer ce que {t.name} sait de moi</button>
            )}
          </section>
        );
      })}
    </main>
  );
}
