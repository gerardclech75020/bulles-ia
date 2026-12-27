// Convertit tools/catalogue.txt en data/platforms.json et contrôle les erreurs.
//   node tools/build.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const cats = new Set(JSON.parse(readFileSync(new URL('data/categories.json', root), 'utf8')).map(c => c.id));
const FREE = { F: 'free', P: 'freemium', T: 'trial', X: 'paid' };
const MCP = { y: 'yes', p: 'partial', n: 'no', '?': 'unknown', '': null };
const errors = [];
const items = [];

readFileSync(new URL('tools/catalogue.txt', root), 'utf8').split(/\r?\n/).forEach((line, i) => {
  if (!line.trim() || line.startsWith('#')) return;
  const f = line.split('|').map(s => s.trim());
  const fail = m => errors.push(`ligne ${i + 1} (${f[0]}) : ${m}`);
  if (f.length !== 12) return fail(`${f.length} champs au lieu de 12`);
  const [id, name, url, company, country, c, free, mcp, fr, en, comp, rate] = f;
  const list = c.split(',');
  list.forEach(x => cats.has(x) || fail(`catégorie inconnue « ${x} »`));
  if (!url.startsWith('https://')) fail('URL invalide');
  if (!FREE[free]) fail(`accès inconnu « ${free} »`);
  if (!(mcp in MCP)) fail(`mcp inconnu « ${mcp} »`);
  if (!fr || !en) fail('description manquante');
  if (list.includes('chat') && !mcp && list[0] === 'chat') fail('MCP à renseigner pour un assistant généraliste');
  let rating = null;
  if (rate) {
    const [score, count, source, link] = rate.split(';');
    rating = { score: +score, count: count ? +count : null, source, url: link };
    if (!(rating.score >= 1 && rating.score <= 5) || !source || !link?.startsWith('https://')) fail('note invalide');
  }
  items.push({ id, name, url, company, country: country || null, cats: list, free: FREE[free], mcp: MCP[mcp], fr, en, competitors: comp.split(',').filter(Boolean), rating });
});

const ids = new Set();
for (const p of items) { if (ids.has(p.id)) errors.push(`identifiant en double : ${p.id}`); ids.add(p.id); }
for (const p of items) for (const c of p.competitors) if (!ids.has(c) || c === p.id) errors.push(`${p.id} : concurrent inconnu « ${c} »`);
// Date de contrôle de l'accès et page de tarifs officielle (tools/acces.txt).
const byId = Object.fromEntries(items.map(p => [p.id, p]));
readFileSync(new URL('tools/acces.txt', root), 'utf8').split(/\r?\n/).forEach((line, i) => {
  if (!line.trim() || line.startsWith('#')) return;
  const [id, day, link] = line.split('|').map(s => s.trim());
  if (!byId[id] || byId[id].checked || !/^\d{4}-\d\d-\d\d$/.test(day) || isNaN(new Date(day)) || !link?.startsWith('https://')) return errors.push(`acces.txt ligne ${i + 1} : « ${line} »`);
  Object.assign(byId[id], { checked: day, pricing: link });
});
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }

const updated = new Date().toISOString().slice(0, 10);
writeFileSync(new URL('data/platforms.json', root), `{"updated":"${updated}","platforms":[\n${items.map(p => JSON.stringify(p)).join(',\n')}\n]}\n`);
const used = new Set(items.flatMap(p => p.cats));
console.log(`${items.length} plateformes, ${items.filter(p => p.rating).length} notées, ${items.filter(p => p.checked).length} accès vérifiés, ${used.size}/${cats.size} catégories utilisées.`);
