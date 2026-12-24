// Contrôle chaque site du catalogue et écrit data/health.json.
//   node tools/analyse.mjs
// États : ok, down (page ou domaine disparu), moved (redirigé vers un autre domaine),
//         retitled (titre différent de l'analyse précédente), unsure (site protégé ou lent, sans conclusion).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const data = new URL('../data/', import.meta.url);
const base = u => new URL(u).hostname.split('.').slice(-2).join('.');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';
const words = s => new Set(s.toLowerCase().match(/[\p{L}\d]{4,}/gu) ?? []);
const decode = s => s.replace(/&amp;/g, '&').replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim().slice(0, 140);

async function check(p, old) {
  const keep = { title: old?.title ?? '' };
  try {
    const r = await fetch(p.url, { headers: { 'user-agent': UA, accept: 'text/html', 'accept-language': 'en' }, signal: AbortSignal.timeout(20000) });
    if (r.status === 404 || r.status === 410) return { state: 'down', ...keep };
    if (base(r.url) !== base(p.url)) return { state: 'moved', to: new URL(r.url).hostname.replace(/^www\./, ''), ...keep };
    if (!r.ok || r.status === 202) return { state: 'unsure', ...keep };
    const title = decode((await r.text()).match(/<title[^>]*>([^<]*)/i)?.[1] ?? '');
    if (!title) return { state: 'ok', ...keep };
    // Un slogan retouché ne compte pas : on signale seulement un titre sans aucun mot commun avec le précédent.
    const before = words(keep.title), now = words(title);
    const changed = before.size && now.size && ![...now].some(w => before.has(w));
    return { state: changed ? 'retitled' : 'ok', title };
  } catch (e) {
    return { state: e.cause?.code === 'ENOTFOUND' ? 'down' : 'unsure', ...keep };
  }
}

export async function analyse(progress = () => {}) {
  const { platforms } = JSON.parse(readFileSync(new URL('platforms.json', data), 'utf8'));
  const file = new URL('health.json', data);
  const old = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).items : {};
  const res = {};
  let i = 0, done = 0;
  progress(0, platforms.length);
  await Promise.all(Array.from({ length: 16 }, async () => {
    while (i < platforms.length) {
      const p = platforms[i++];
      res[p.id] = await check(p, old[p.id]);
      progress(++done, platforms.length);
    }
  }));
  // Tout en échec de résolution : c'est la connexion locale qui manque, on garde l'ancien rapport.
  if (Object.values(res).filter(r => r.state === 'down').length > platforms.length / 2) throw new Error('Connexion Internet indisponible');
  const items = Object.fromEntries(platforms.map(p => [p.id, res[p.id]]));
  writeFileSync(file, JSON.stringify({ checked: new Date().toISOString().slice(0, 10), items }, null, 1) + '\n');
  return items;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const items = await analyse();
  const by = s => Object.entries(items).filter(([, v]) => v.state === s);
  console.log(`ok : ${by('ok').length}, sans conclusion : ${by('unsure').length}`);
  for (const [id] of by('down')) console.log(`NE RÉPOND PLUS  ${id}`);
  for (const [id, v] of by('moved')) console.log(`REDIRIGÉ        ${id} -> ${v.to}`);
  for (const [id, v] of by('retitled')) console.log(`TITRE CHANGÉ    ${id} : ${v.title}`);
}
