// Administration → « Supervision » : tous les élèves d'un coup d'œil, puis le dossier de chacun.
import { useEffect, useState } from 'react';
import { adminCall } from './adminApi';
import { AdminNewStudent } from './AdminNewStudent';
import { AdminStudentFile } from './AdminStudentFile';
import { duration, endedReason, shortDay, type StudentRow } from './adminFormat';
import { Icon } from './Icon';

export function AdminStudents({ onOpenSkills }: { onOpenSkills: () => void }) {
  const [students, setStudents] = useState<StudentRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    adminCall<{ students: StudentRow[] }>('students', { action: 'list' })
      .then((r) => setStudents([...r.students].sort((a, b) => (b.last_active ?? '').localeCompare(a.last_active ?? ''))))
      .catch((e: Error) => setError(e.message));
  }, []);

  const open = students?.find((s) => s.user_id === openId);
  if (open) {
    return (
      <AdminStudentFile
        student={open}
        onBack={() => setOpenId(null)}
        onOpenSkills={onOpenSkills}
        onDeleted={() => {
          setStudents((list) => list?.filter((x) => x.user_id !== open.user_id) ?? null);
          setOpenId(null);
        }}
        onChange={(changes) => setStudents((list) => list?.map((x) => (x.user_id === open.user_id ? { ...x, ...changes } : x)) ?? null)}
      />
    );
  }

  if (adding) return <AdminNewStudent onBack={() => setAdding(false)} onCreated={(s) => setStudents((list) => [s, ...(list ?? [])])} />;

  const shown = students?.filter((s) => `${s.name ?? ''} ${s.email}`.toLowerCase().includes(filter.trim().toLowerCase())) ?? [];
  const blocked = students?.filter((s) => endedReason(s.usage)).length ?? 0;
  return (
    <>
      <p className="lead">Choisis un élève pour voir son temps de travail, ce que les profs savent de lui et les skills de ses cours.</p>
      {error && <p className="card warn">{error}</p>}
      {!students && !error && <p className="card">Chargement…</p>}
      {students && (
        <>
          <button className="start" onClick={() => setAdding(true)}><Icon name="user" />Ajouter un élève</button>
          <dl className="stats">
            <div><dt>Élèves</dt><dd>{students.length}</dd></div>
            <div><dt>Actifs ces 7 jours</dt><dd>{students.filter((s) => s.week_seconds > 0).length}</dd></div>
            <div><dt>Travail ces 7 jours</dt><dd>{duration(students.reduce((n, s) => n + s.week_seconds, 0))}</dd></div>
            <div><dt>Bloqués</dt><dd>{blocked}</dd></div>
          </dl>
          {students.length > 3 && (
            <input className="memory-filter" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Chercher un élève" placeholder="Chercher un élève par nom ou e-mail" />
          )}
          <div className="card table-scroll">
            <table className="students-table">
              <thead>
                <tr><th>Élève</th><th className="num">7 jours</th><th className="num">30 jours</th><th>Dernière activité</th><th>Temps de cours restant</th></tr>
              </thead>
              <tbody>
                {shown.map((s) => {
                  const ended = endedReason(s.usage);
                  return (
                    <tr key={s.user_id}>
                      <td><button className="link" onClick={() => setOpenId(s.user_id)}>{s.name ?? s.email}</button>{s.name && <small className="row-email">{s.email}</small>}{s.admin && <small className="row-email"><b>Administrateur</b></small>}</td>
                      <td className="num">{duration(s.week_seconds)}</td>
                      <td className="num">{duration(s.month_seconds)}</td>
                      <td>{s.last_active ? shortDay(s.last_active) : 'aucune depuis 30 jours'}</td>
                      <td>{ended ? <span className="student-ended">Bloqué : {ended}</span> : `${Math.floor(s.usage!.minutes_left)} min, jusqu’au ${shortDay(s.usage!.period_end)}`}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {shown.length === 0 && <p>Aucun élève ne correspond.</p>}
        </>
      )}
    </>
  );
}
