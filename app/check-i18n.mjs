// Vérifie que chaque texte de l'élève est traduit dans les quatre langues : npm run check:i18n
import { readdirSync, readFileSync } from 'node:fs';

const dict = JSON.parse(readFileSync('src/i18n/dict.json', 'utf8'));
const used = new Set();
const unescape = (s) => s.replace(/\\u([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
const add = (s) => /\p{L}{2}/u.test(s) && !/[A-Z]_[A-Z]|^JSON|^Administration i/.test(s) && used.add(unescape(s));
const all = (text, re) => { for (const m of text.matchAll(re)) add(m[1]); };

for (const f of readdirSync('src').filter((f) => /\.tsx?$/.test(f) && !/^(Admin|admin|WorkChart)/.test(f))) {
  const text = readFileSync(`src/${f}`, 'utf8');
  all(text, /\b(?:t|rich)\('([^']+)'/g);
  // Tables de libellés, traduites au moment de l'affichage.
  if (f === 'choices.ts') all(text.split('export const BRAINS')[0].replace(/native: \{[\s\S]*?\n {2}\},/, ''), /\b(?:label|hint): '([^']+)'/g);
  if (/^(theme|ReaderScreen|PlanScreen)\./.test(f)) all(text, /\b(?:label|hint): '([^']+)'/g);
  if (f === 'install.ts') all(text.slice(text.indexOf('installSteps')), /'([^']{4,})'/g);
  for (const m of text.matchAll(/const (\w*(?:LABELS?|ERRORS|TITLES|BUTTONS|NAMES))\b[^=]*= \{([\s\S]*?)\};/g)) all(m[2], /: '([^']+)'/g);
  all(text, /linkError = .*\? '([^']+)'/g);
}
for (const s of JSON.parse(readFileSync('../shared/scenarios.json', 'utf8')).scenarios) [s.title, s.description, s.user_role_fr].forEach(add);
for (const list of Object.values(JSON.parse(readFileSync('../shared/teachers.json', 'utf8')).accents)) list.forEach((a) => add(a.label));
// Erreurs du serveur que l'élève peut voir.
for (const f of ['access', 'billing', 'company', 'exercises', 'plan', 'reader', 'speak', 'translate', 'api']) all(readFileSync(`server/${f}.ts`, 'utf8').replace(/Method not allowed|bad signature|[A-Z_]+ manquante?s?\.?/g, ''), /error: '([^']+)'/g);
all(readFileSync('server/limits.ts', 'utf8'), /LIMIT_\w+ = '([^']+)'/g);
['Ton essai gratuit est terminé.', 'Ton abonnement n’est plus actif.'].forEach(add);
// Titres des séries de vocabulaire.
for (const f of readdirSync('../supabase/migrations')) all(readFileSync(`../supabase/migrations/${f}`, 'utf8'), /^ {2}\('en-[ac]\d-[we]\d\d', 'en', '[A-C]\d', '\w+', \d+, '((?:[^']|'')+)'/gm);

const params = (s) => (s.match(/\{\w+\}/g) ?? []).sort().join();
const missing = [...used].filter((k) => !dict[k]);
const wrong = Object.entries(dict).filter(([k, v]) => v.length !== 4 || v.some((x) => !x.trim() || params(x) !== params(k) || x.split('**').length !== k.split('**').length));
const extra = Object.keys(dict).filter((k) => !used.has(k));
if (missing.length) console.log(`Sans traduction (${missing.length}) :\n${missing.join('\n')}`);
if (wrong.length) console.log(`Traduction incomplète (${wrong.length}) :\n${wrong.map(([k]) => k).join('\n')}`);
if (extra.length) console.log(`Plus utilisées (${extra.length}) :\n${extra.join('\n')}`);
console.log(`${used.size} textes, ${Object.keys(dict).length} traduits.`);
process.exitCode = missing.length || wrong.length ? 1 : 0;
