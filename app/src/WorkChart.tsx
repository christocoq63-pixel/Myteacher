// Minutes de travail par jour, empilées par activité (30 derniers jours).
import { useState } from 'react';
import { duration } from './adminFormat';

export type DayWork = { date: Date; lessons: number; exercises: number; reading: number; vocabulary: number };
type Key = Exclude<keyof DayWork, 'date'>;

// Ordre et couleurs fixes, vérifiés pour les daltoniens ; le tableau complète les teintes claires.
const SERIES: { key: Key; label: string; color: string }[] = [
  { key: 'lessons', label: 'Cours', color: '#2a78d6' },
  { key: 'exercises', label: 'Exercices', color: '#eb6834' },
  { key: 'reading', label: 'Lecture', color: '#1baf7a' },
  { key: 'vocabulary', label: 'Vocabulaire', color: '#eda100' },
];
const W = 720;
const H = 200;
const LEFT = 44;
const BOTTOM = 24;
const TOP = 8;

const total = (d: DayWork) => SERIES.reduce((n, s) => n + d[s.key], 0);
const dayLabel = (d: Date) => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });

export function WorkChart({ days }: { days: DayWork[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const worked = days.filter((d) => total(d) > 0);
  if (worked.length === 0) return <p className="muted">Aucun travail ces 30 derniers jours.</p>;

  const maxMin = Math.max(...days.map(total)) / 60;
  const step = [1, 2, 5, 10, 15, 30, 60, 120, 240].find((s) => maxMin / s <= 4) ?? 480;
  const top = Math.max(step, Math.ceil(maxMin / step) * step);
  const plot = H - TOP - BOTTOM;
  const y = (min: number) => TOP + plot - (min / top) * plot;
  const band = (W - LEFT) / days.length;
  const bar = Math.min(24, band - 6);
  const picked = hover !== null ? days[hover] : null;

  return (
    <figure className="work-chart">
      <figcaption>Travail par jour, 30 derniers jours (minutes)</figcaption>
      <ul className="legend">
        {SERIES.map((s) => <li key={s.key}><span style={{ background: s.color }} />{s.label}</li>)}
      </ul>
      <div className="work-plot" onPointerLeave={() => setHover(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Travail par jour, ${worked.length} jours travaillés sur ${days.length}. Détail dans le tableau.`}>
          {Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step).map((t) => (
            <g key={t}>
              <line x1={LEFT} x2={W} y1={y(t)} y2={y(t)} stroke="#e6e1d6" />
              <text x={LEFT - 8} y={y(t) + 4} textAnchor="end">{t}</text>
            </g>
          ))}
          {days.map((d, i) => {
            const x = LEFT + i * band + (band - bar) / 2;
            const parts = SERIES.filter((s) => d[s.key] > 0);
            let base = y(0);
            return (
              <g key={i} onPointerEnter={() => setHover(i)} onClick={() => setHover(i)}>
                <rect x={LEFT + i * band} y={TOP} width={band} height={plot} fill={hover === i ? '#1e3a5f0d' : 'transparent'} />
                {parts.map((s, n) => {
                  const last = n === parts.length - 1;
                  const h = (d[s.key] / 60 / top) * plot;
                  base -= h;
                  const gap = last ? 0 : Math.min(2, h / 2); // 2 px de blanc entre deux activités
                  const hh = Math.max(1, h - gap);
                  const r = last ? Math.min(4, hh, bar / 2) : 0;
                  const yy = base + gap;
                  return <path key={s.key} fill={s.color} d={`M${x},${yy + hh}V${yy + r}q0,${-r} ${r},${-r}h${bar - 2 * r}q${r},0 ${r},${r}V${yy + hh}z`} />;
                })}
                {(days.length - 1 - i) % 7 === 0 && <text x={LEFT + i * band + band / 2} y={H - 6} textAnchor={i === days.length - 1 ? 'end' : 'middle'}>{dayLabel(d.date)}</text>}
              </g>
            );
          })}
        </svg>
        {picked && hover !== null && (
          <div className="work-tip" style={hover < days.length / 2 ? { left: `${((LEFT + (hover + 1) * band) / W) * 100}%` } : { right: `${100 - ((LEFT + hover * band) / W) * 100}%` }}>
            <b>{dayLabel(picked.date)} : {duration(total(picked))}</b>
            {SERIES.filter((s) => picked[s.key] > 0).map((s) => <div key={s.key}><span style={{ background: s.color }} />{s.label} : {duration(picked[s.key])}</div>)}
          </div>
        )}
      </div>
      <details>
        <summary>Voir le tableau</summary>
        <div className="table-scroll">
          <table className="students-table">
            <thead><tr><th>Jour</th>{SERIES.map((s) => <th key={s.key} className="num">{s.label}</th>)}<th className="num">Total</th></tr></thead>
            <tbody>
              {[...worked].reverse().map((d) => (
                <tr key={d.date.toISOString()}>
                  <td>{dayLabel(d.date)}</td>
                  {SERIES.map((s) => <td key={s.key} className="num">{d[s.key] ? duration(d[s.key]) : '–'}</td>)}
                  <td className="num">{duration(total(d))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
