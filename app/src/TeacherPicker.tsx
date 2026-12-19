// Choix du prof : demandé une seule fois, puis avec « Changer de prof » depuis l'accueil.
// les profs avec qui l'élève a déjà parlé sont en haut.
import { supabase } from './auth';
import { TEACHERS, type Teacher, teacherById } from './catalog';
import { TeacherPortrait } from './TeacherPortrait';
import { t } from './i18n';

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
  /** Prof déjà pris pour l'autre langue. */
  exclude?: string;
  onPick: (id: string) => void;
};

export function TeacherPicker({ selected, used, exclude, onPick }: Props) {
  const voiceLabel = (x: Teacher) => (x.gender === 'female' ? t('voix féminine') : t('voix masculine'));
  const lessonsWith = (id: string) => used.find((u) => u.id === id)?.lessons ?? 0;

  const group = (title: string, list: Teacher[]) => (
    <fieldset className="field">
      <legend>{title}</legend>
      <div className="teachers">
        {list.map((x) => (
          <button key={x.id} type="button" aria-pressed={selected === x.id} onClick={() => onPick(x.id)}
            className={selected === x.id ? `teacher-card ${x.gender} selected` : `teacher-card ${x.gender}`}>
            <TeacherPortrait id={x.id} size={84} />
            <span className="teacher-name">{x.name}</span>
            <small>{lessonsWith(x.id) > 0 ? t('{n} cours', { n: lessonsWith(x.id) }) : voiceLabel(x)}</small>
          </button>
        ))}
      </div>
    </fieldset>
  );
  const known = used.filter((u) => u.id !== exclude).map((u) => teacherById(u.id));
  const others = TEACHERS.filter((t) => lessonsWith(t.id) === 0 && t.id !== exclude);
  return (
    <>
      {known.length > 0 && group(t('Les profs que tu connais'), known)}
      {others.length > 0 && group(known.length > 0 ? t('Les autres profs') : t('Tous les profs'), others)}
    </>
  );
}
