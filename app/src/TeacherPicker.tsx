// Choix du prof : demandé une seule fois, puis une simple carte avec « Changer de prof ».
// Dans la liste, les profs avec qui l'élève a déjà parlé sont en haut.
import { supabase } from './auth';
import { TEACHERS, type Teacher, teacherById } from './catalog';
import { TeacherPortrait } from './TeacherPortrait';

export type UsedTeacher = { id: string; lessons: number };

/** Profs déjà utilisés par l'élève, du plus récent au plus ancien. */
export async function loadUsedTeachers(): Promise<UsedTeacher[]> {
  if (!supabase) return [];
  // Les cours d'un autre élève sont exclus par les règles d'accès de la table.
  const { data } = await supabase.from('lesson_sessions').select('teacher:config->>teacher').order('started_at', { ascending: false }).limit(1000);
  const used = new Map<string, number>();
  for (const { teacher } of (data ?? []) as { teacher: string | null }[]) {
    if (teacher && TEACHERS.some((t) => t.id === teacher)) used.set(teacher, (used.get(teacher) ?? 0) + 1);
  }
  return [...used].map(([id, lessons]) => ({ id, lessons }));
}

type Props = {
  selected: string;
  used: UsedTeacher[];
  open: boolean;
  subtitle: string; // ce que le prof enseigne
  onOpen: () => void;
  onProfile: () => void;
  onPick: (id: string) => void;
};

export function TeacherPicker({ selected, used, open, subtitle, onOpen, onProfile, onPick }: Props) {
  const voiceLabel = (t: Teacher) => (t.gender === 'female' ? 'voix féminine' : 'voix masculine');
  const lessonsWith = (id: string) => used.find((u) => u.id === id)?.lessons ?? 0;

  if (!open) {
    const t = teacherById(selected);
    const n = lessonsWith(t.id);
    return (
      <section className="my-teacher" aria-label="Ton prof">
        <TeacherPortrait id={t.id} size={64} />
        <div>
          <b>{t.name}</b>
          <small>{subtitle}{n > 0 && ` · ${n} cours ensemble`}</small>
        </div>
        <div className="my-teacher-actions">
          <button type="button" className="secondary" onClick={onProfile}>Son profil</button>
          <button type="button" className="secondary" onClick={onOpen}>Changer de prof</button>
        </div>
      </section>
    );
  }

  const group = (title: string, list: Teacher[]) => (
    <fieldset className="field">
      <legend>{title}</legend>
      <div className="teachers">
        {list.map((t) => (
          <button key={t.id} type="button" aria-pressed={selected === t.id} onClick={() => onPick(t.id)}
            className={selected === t.id ? `teacher-card ${t.gender} selected` : `teacher-card ${t.gender}`}>
            <TeacherPortrait id={t.id} size={60} />
            <span className="teacher-name">{t.name}</span>
            <small>{lessonsWith(t.id) > 0 ? `${lessonsWith(t.id)} cours` : voiceLabel(t)}</small>
          </button>
        ))}
      </div>
    </fieldset>
  );
  const known = used.map((u) => teacherById(u.id));
  const others = TEACHERS.filter((t) => lessonsWith(t.id) === 0);
  return (
    <>
      {known.length > 0 && group('Les profs que tu connais', known)}
      {others.length > 0 && group(known.length > 0 ? 'Les autres profs' : 'Choisis ton prof', others)}
    </>
  );
}
