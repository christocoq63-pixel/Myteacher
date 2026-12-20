// Choix de l'apparence : trois looks, puis une couleur du look choisi. Appliqué tout de suite.
import type { CSSProperties } from 'react';
import { LOOK, LOOKS, colorKey, readTheme } from './theme';
import { t } from './i18n';

type Props = { extras: Record<string, string>; onChange: (changes: Record<string, string>) => void };

export function LookPicker({ extras, onChange }: Props) {
  const { look, color } = readTheme(extras);
  return (
    <>
      <fieldset className="field">
        <legend>{t('Look de l’appli')}</legend>
        <div className="looks">
          {LOOKS.map((l) => {
            const c = readTheme({ ...extras, [LOOK]: l.id }).color;
            return (
              <button key={l.id} type="button" aria-pressed={l.id === look.id} onClick={() => onChange({ [LOOK]: l.id })}>
                <LookPreview id={l.id} style={{ '--b': c.brand, '--s': c.soft } as CSSProperties} />
                <span><b>{t(l.label)}</b><small>{t(l.hint)}</small></span>
              </button>
            );
          })}
        </div>
      </fieldset>
      <fieldset className="field">
        <legend>{t('Couleur')}</legend>
        <div className="swatches">
          {look.colors.map((c) => (
            <button key={c.id} type="button" aria-pressed={c.id === color.id} onClick={() => onChange({ [colorKey(look.id)]: c.id })}>
              <span style={{ background: `linear-gradient(135deg, ${c.brand} 50%, ${look.id === 'face' ? c.brand : c.soft} 50%)` }} />{t(c.label)}
            </button>
          ))}
        </div>
      </fieldset>
    </>
  );
}

/** Miniature de l'accueil dans chaque look. */
function LookPreview({ id, style }: { id: string; style: CSSProperties }) {
  const person = (fill: string) => <path d="M0 40c1-11 8-14 14-15-5-3-7-8-7-13C7 4 11 0 17 0s10 4 10 12c0 5-2 10-7 13 6 1 13 4 14 15z" fill={fill} />;
  return (
    <svg viewBox="0 0 90 120" style={style} aria-hidden="true">
      <rect width="90" height="120" fill="#fff" />
      {id === 'face' && (
        <>
          <path d="M0 0h90v52q0 10-10 10H10Q0 62 0 52z" fill="var(--b)" />
          <path d="M9 14h38M9 22h26" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
          <g transform="translate(46 22)">{person('#fff')}</g>
          <rect x="8" y="69" width="74" height="13" rx="5" fill="#10131f" />
          {[8, 34, 60].map((x) => <rect key={x} x={x} y="89" width="22" height="22" rx="5" fill="#e8eaf1" />)}
        </>
      )}
      {id === 'parcours' && (
        <>
          <path d="M0 0h90v34H0z" fill="var(--b)" />
          {[12, 25, 38, 51, 64, 77].map((x, i) => <circle key={x} cx={x} cy="23" r="4.500" fill={i < 3 ? 'var(--s)' : '#ffffff40'} />)}
          <path d="M12 46v62" stroke="#d5dfdd" strokeWidth="1.500" />
          <circle cx="12" cy="46" r="4" fill="var(--b)" /><circle cx="12" cy="64" r="4" fill="var(--s)" /><circle cx="12" cy="108" r="4" fill="#b9c8c5" />
          <path d="M23 46h34M23 108h42" stroke="#9aa9a7" strokeWidth="3" strokeLinecap="round" />
          <rect x="22" y="55" width="60" height="43" rx="8" fill="var(--s)" />
          <g transform="translate(47 58)">{person('#fff')}</g>
          <rect x="27" y="83" width="24" height="9" rx="4.500" fill="var(--b)" />
        </>
      )}
      {id === 'editorial' && (
        <>
          <path d="M8 14h44" stroke="var(--b)" strokeWidth="5" />
          <path d="M0 26h90v40H0z" fill="var(--s)" />
          <g transform="translate(48 26)">{person('var(--b)')}</g>
          <path d="M0 66h90v13H0z" fill="var(--b)" />
          <path d="M8 90h34M8 101h26M8 112h40" stroke="#241a1e" strokeWidth="2.500" />
          <path d="M8 95.500h74M8 106.500h74" stroke="#e6dce0" />
        </>
      )}
    </svg>
  );
}
