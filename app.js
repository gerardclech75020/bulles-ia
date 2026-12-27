import { T } from './i18n.js';

const $ = s => document.querySelector(s);
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('bulles.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('bulles.' + k, JSON.stringify(v)); } catch { /* stockage indisponible */ } },
};
const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);

let cats = [], catById = {}, items = [], byId = {}, updated = '', health = { checked: null, items: {} };
let shown = [];
const fresh = () => ({ q: '', cats: new Set(), mode: 'any', free: 'all', rating: 0, mcp: false, fav: false, country: '' });
let f = fresh();
let lang = store.get('lang', (navigator.language || 'fr').startsWith('fr') ? 'fr' : 'en');
let view = store.get('view', 'bubbles');
let sort = 'name';
const favs = new Set(store.get('favs', []));
const t = (k, ...a) => { const v = T[lang][k]; return typeof v === 'function' ? v(...a) : v; };

// Petit constructeur DOM : les textes passent toujours par des nœuds texte.
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'color') el.style.setProperty('--c', v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter(x => x != null && x !== false));
  return el;
}
const norm = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const host = u => new URL(u).hostname.replace(/^www\./, '');
const date = d => d ? new Date(d).toLocaleDateString(lang, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : t('never');
const country = c => c ? new Intl.DisplayNames([lang], { type: 'region' }).of(c) : t('unknownCountry');
const isFree = p => p.free === 'free' || p.free === 'freemium';
const canMcp = p => p.mcp === 'yes' || p.mcp === 'partial';

/* ---------- Données ---------- */
async function load(freshCopy = false) {
  const q = freshCopy ? `?fresh=${Date.now()}` : '';
  const get = async (u, optional) => {
    const r = await fetch(u + q, { cache: freshCopy ? 'no-store' : 'no-cache' });
    if (!r.ok) { if (optional) return null; throw new Error(`${u}: ${r.status}`); }
    return r.json();
  };
  const [c, p, s] = await Promise.all([get('data/categories.json'), get('data/platforms.json'), get('data/health.json', true)]);
  cats = c; catById = Object.fromEntries(c.map(x => [x.id, x]));
  items = p.platforms; updated = p.updated;
  byId = Object.fromEntries(items.map(x => [x.id, x]));
  if (s) health = s;
  for (const x of items) {
    x.hay = norm([x.name, x.company, x.fr, x.en, host(x.url), ...x.cats.flatMap(k => [catById[k].fr, catById[k].en])].join(' '));
  }
}
const snapshot = () => Object.fromEntries(items.map(p => [p.id, { name: p.name, sig: JSON.stringify([p.name, p.url, p.company, p.cats, p.free, p.mcp, p.fr, p.rating]) }]));
function diff() {
  const old = store.get('seen', null), now = snapshot();
  if (!old) { store.set('seen', now); return { added: [], removed: [], changed: [] }; }
  return {
    added: items.filter(p => !old[p.id]),
    removed: Object.entries(old).filter(([id]) => !now[id]).map(([, v]) => ({ name: v.name })),
    changed: items.filter(p => old[p.id] && old[p.id].sig !== now[p.id].sig),
  };
}
const diffSize = d => d.added.length + d.removed.length + d.changed.length;

/* ---------- Filtres ---------- */
function matches(p) {
  if (f.q && !norm(f.q).split(/\s+/).every(w => p.hay.includes(w))) return false;
  if (f.cats.size) {
    const list = [...f.cats];
    if (!(f.mode === 'all' ? list.every(c => p.cats.includes(c)) : list.some(c => p.cats.includes(c)))) return false;
  }
  if (f.free === 'yes' && !isFree(p)) return false;
  if (f.free === 'fully' && p.free !== 'free') return false;
  if (f.free === 'no' && isFree(p)) return false;
  if (f.rating && !(p.rating && p.rating.score >= f.rating)) return false;
  if (f.mcp && !canMcp(p)) return false;
  if (f.fav && !favs.has(p.id)) return false;
  if (f.country && p.country !== f.country) return false;
  return true;
}
const activeCount = () => f.cats.size + (f.free !== 'all') + (f.rating > 0) + f.mcp + f.fav + (f.country !== '');

function render() {
  const cmp = (a, b) => a.name.localeCompare(b.name, lang, { sensitivity: 'base' });
  shown = items.filter(matches).sort(sort === 'rating'
    ? (a, b) => (b.rating?.score ?? 0) - (a.rating?.score ?? 0) || (b.rating?.count ?? 0) - (a.rating?.count ?? 0) || cmp(a, b)
    : cmp);
  $('#count').textContent = t('count', shown.length);
  const n = activeCount();
  $('#filterCount').hidden = !n; $('#filterCount').textContent = n;
  $('#reset').hidden = !n && !f.q;
  $('#fApply').textContent = t('apply', shown.length);
  document.querySelectorAll('#chips button').forEach(b => b.setAttribute('aria-pressed', f.cats.has(b.dataset.cat)));
  document.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', b.dataset.view === view));
  const out = $('#results');
  if (!shown.length) out.replaceChildren(h('div', { class: 'empty' }, h('h2', {}, t('empty')), h('p', {}, t('emptyHelp')), h('div', { class: 'row' }, h('button', { class: 'btn strong', type: 'button', onclick: resetAll }, t('reset')), h('button', { class: 'btn', type: 'button', onclick: () => openSuggest('', $('#q').value) }, t('suggest')))));
  else out.replaceChildren(view === 'cards' ? h('ul', { class: 'cards' }, shown.map(card)) : bubbles());
}

/* ---------- Vues ---------- */
// Une bulle est toujours assez grande pour son nom entier, puis grossit avec le nombre d'avis.
const pen = document.createElement('canvas').getContext('2d');
const FS = 13, LINE = 15.5, fits = new Map();
function fit(name, rated) {
  const key = name + rated;
  if (fits.has(key)) return fits.get(key);
  pen.font = `700 ${FS}px ${getComputedStyle(document.body).fontFamily}`;
  const words = name.split(' '), H = rated ? 15 : 0;
  let best;
  for (let mask = 0; mask < 1 << (words.length - 1); mask++) {
    const lines = [words[0]];
    for (let i = 1; i < words.length; i++) mask >> (i - 1) & 1 ? lines.push(words[i]) : lines[lines.length - 1] += ' ' + words[i];
    const total = lines.length * LINE + H;
    let r = rated ? Math.hypot(19, total / 2) : 0;
    lines.forEach((l, i) => { const top = i * LINE - total / 2; r = Math.max(r, Math.hypot(pen.measureText(l).width / 2, Math.max(Math.abs(top), Math.abs(top + LINE)))); });
    if (!best || r < best.r) best = { r, lines };
  }
  const out = { lines: best.lines, d: Math.ceil(best.r * 2 + 13) };
  fits.set(key, out);
  return out;
}
function bubble(p, i, small, color = catById[p.cats[0]].color) {
  const name = p.name.replace(/ \(.*/, ''), size = fit(name, !!p.rating);
  const n = p.rating ? p.rating.count ?? 40 : 0;
  const d = Math.max(size.d, Math.round((n ? 56 + 18 * Math.log10(n) : 62) * (small ? .85 : 1)));
  const btn = h('button', { type: 'button', class: 'bubble', color, 'aria-label': p.name, title: p.name, onclick: () => bounce(btn, () => open(p.id)) },
    size.lines.map(l => h('span', {}, l)), p.rating && h('small', {}, '★ ' + p.rating.score.toLocaleString(lang, { minimumFractionDigits: 1 })));
  btn.style.cssText += `width:${d}px;height:${d}px;font-size:${Math.min(FS * 1.45, FS * d / size.d).toFixed(1)}px`;
  const li = h('li', {}, btn);
  li.d = d;
  li.style.cssText = `--i:${i};--y:${(i * 7) % 9 - 4}px`;
  return li;
}
const plusBubble = cat => h('li', {}, h('button', { type: 'button', class: 'bubble plus', title: t('suggest'), 'aria-label': t('suggest'), onclick: () => openSuggest(cat) }, '+'));
function bubbles() {
  const W = $('#results').clientWidth, small = W < 600;
  if (view === 'az') {
    let letter = '';
    const list = shown.flatMap((p, i) => {
      const l = norm(p.name)[0].toUpperCase().replace(/\d/, '#'), b = bubble(p, i, small);
      if (sort !== 'name' || l === letter) return [b];
      letter = l;
      return [h('li', { class: 'letter', 'aria-hidden': 'true' }, l), b];
    });
    return h('ul', { class: 'swarm' }, list, plusBubble(''));
  }
  const groups = new Map();
  // Chaque plateforme apparaît une fois : sous la catégorie cochée si elle en a une, sinon sous sa principale.
  for (const p of shown) {
    const c = p.cats.find(x => f.cats.has(x)) ?? p.cats[0];
    groups.set(c, [...(groups.get(c) ?? []), p]);
  }
  return h('div', { class: 'field' }, cats.filter(c => groups.has(c.id)).map(c => {
    const list = groups.get(c.id).map((p, i) => bubble(p, i, small, c.color));
    const area = list.reduce((s, li) => s + (li.d + 10) ** 2, 4000);
    const sec = h('section', { color: c.color }, h('h2', {}, h('i', { class: 'dot' }), c[lang], h('small', {}, list.length)), h('ul', { class: 'swarm' }, list, plusBubble(c.id)));
    sec.style.width = Math.min(W, Math.max(260, Math.sqrt(area * 1.6) + 40)) + 'px';
    return sec;
  }));
}
// La bulle choisie rebondit et pousse ses voisines avant l'ouverture de la fiche.
let bouncing = false;
function bounce(btn, then) {
  if (bouncing) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return then();
  bouncing = true;
  const mid = e => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  const [x, y] = mid(btn), opt = { duration: 620, easing: 'ease-out' }, reach = 260;
  const near = [...document.querySelectorAll('#results .bubble')].filter(b => b !== btn).map(b => { const [a, c] = mid(b); return [b, a - x, c - y, Math.hypot(a - x, c - y)]; }).filter(v => v[3] < reach);
  for (const [b, dx, dy, dist] of near) {
    const k = (1 - dist / reach) * 34 / dist, at = m => `translate(${dx * k * m}px, ${dy * k * m}px)`;
    b.animate([{ transform: at(0) }, { transform: at(1), offset: .3 }, { transform: at(-.35), offset: .58 }, { transform: at(.12), offset: .8 }, { transform: at(0) }], { ...opt, delay: dist * .25 });
  }
  btn.parentElement.style.zIndex = 2;
  btn.animate([{ transform: 'scale(1)' }, { transform: 'scale(.8)', offset: .15 }, { transform: 'scale(1.32)', offset: .42 }, { transform: 'scale(1.06)', offset: .66 }, { transform: 'scale(1.18)', offset: .82 }, { transform: 'scale(1)' }], opt);
  setTimeout(() => { bouncing = false; btn.parentElement.style.zIndex = ''; then(); }, 480);
}
const tag = id => h('span', { class: 'tag', color: catById[id].color }, h('i', { class: 'dot' }), catById[id][lang]);
function stars(score) {
  const s = h('span', { class: 'stars', role: 'img', 'aria-label': t('outOf', score) }, '★★★★★');
  s.style.setProperty('--p', score / 5 * 100 + '%');
  return s;
}
function card(p) {
  return h('li', { class: 'card', color: catById[p.cats[0]].color },
    h('h3', {}, h('button', { type: 'button', onclick: () => open(p.id) }, p.name)),
    h('p', { class: 'by' }, `${p.company}, ${country(p.country)}`),
    h('p', {}, p[lang]),
    h('div', { class: 'tags' }, p.cats.map(tag)),
    h('p', { class: 'meta' }, p.rating ? [stars(p.rating.score), t('outOf', p.rating.score)] : t('noRating')),
    h('p', { class: 'meta' }, t(p.free), canMcp(p) && ' · MCP'));
}

/* ---------- Fiche détaillée ---------- */
let pushed = false;
function open(id, { history: hist = 'push' } = {}) {
  const p = byId[id]; if (!p) return;
  const dlg = $('#detail'), c = catById[p.cats[0]];
  const st = health.items[id], list = shown.includes(p) ? shown : items, i = list.indexOf(p);
  const go = n => open(list[(i + n + list.length) % list.length].id, { history: 'replace' });
  const row = (k, ...v) => h('div', {}, h('dt', {}, k), h('dd', {}, ...v));
  const fav = h('button', { type: 'button', class: 'btn', 'aria-pressed': favs.has(id), onclick() {
    favs.has(id) ? favs.delete(id) : favs.add(id);
    store.set('favs', [...favs]); setFav(); render();
  } });
  const setFav = () => { fav.textContent = favs.has(id) ? '♥ ' + t('delFav') : '♡ ' + t('addFav'); fav.setAttribute('aria-pressed', favs.has(id)); };
  setFav();
  const share = h('button', { type: 'button', class: 'btn', async onclick() {
    try { await navigator.clipboard.writeText(location.href); share.textContent = t('copied'); } catch { prompt(t('share'), location.href); }
  } }, t('share'));
  const r = p.rating;
  dlg.style.setProperty('--c', c.color);
  dlg.replaceChildren(
    h('div', { class: 'dhead tint' }, h('span', { class: 'orb', 'aria-hidden': 'true' }, c.icon), h('h2', { id: 'dName' }, p.name), h('button', { type: 'button', class: 'x', 'aria-label': t('close'), onclick: () => dlg.close() }, '✕')),
    h('div', { class: 'dbody' },
      st && st.state !== 'ok' && st.state !== 'unsure' && h('p', { class: 'warn' }, st.state === 'down' ? t('down') : st.state === 'moved' ? t('moved', st.to) : t('retitled')),
      h('div', { class: 'tags' }, p.cats.map(tag)),
      h('h3', {}, t('purpose')), h('p', { class: 'lead' }, p[lang]),
      h('h3', {}, t('rating')),
      r ? h('p', { class: 'score' }, stars(r.score), h('b', {}, t('outOf', r.score)), r.count && h('span', {}, t('reviews', r.count)), h('a', { href: r.url, target: '_blank', rel: 'noopener' }, `${t('source')} : ${r.source}`), r.count && r.count < 50 && h('em', {}, t('few')))
        : h('p', { class: 'score' }, t('noRating') + ' ', h('a', { href: 'https://www.trustpilot.com/search?query=' + encodeURIComponent(host(p.url)), target: '_blank', rel: 'noopener' }, t('seeReviews'))),
      h('dl', {},
        row(t('address'), h('a', { href: p.url, target: '_blank', rel: 'noopener' }, host(p.url))),
        row(t('developer'), `${p.company}, ${country(p.country)}`),
        row(t('access'), t(p.free),
          h('p', { class: 'by' }, p.checked ? t('accessChecked', date(p.checked)) : t('accessUnchecked')),
          h('p', { class: 'links' }, p.pricing && h('a', { href: p.pricing, target: '_blank', rel: 'noopener' }, t('seePricing')),
            h('button', { type: 'button', class: 'link', onclick: () => openReport(p) }, t('report')))),
        p.mcp && row(t('mcp'), t(p.mcp))),
      h('h3', {}, t('competitors')),
      h('div', { class: 'rivals' }, p.competitors.map(x => h('button', { type: 'button', class: 'rival', color: catById[byId[x].cats[0]].color, onclick: () => open(x, { history: 'replace' }) }, h('i', { class: 'dot' }), byId[x].name))),
      h('div', { class: 'row' }, fav, share)),
    h('div', { class: 'dfoot' },
      h('button', { type: 'button', class: 'btn', 'aria-label': t('prev'), onclick: () => go(-1) }, '←'),
      h('a', { class: 'btn strong', href: p.url, target: '_blank', rel: 'noopener' }, t('visit')),
      h('button', { type: 'button', class: 'btn', 'aria-label': t('next'), onclick: () => go(1) }, '→')));
  dlg.dataset.id = id;
  const url = '#/' + id;
  if (hist === 'push' && !dlg.open) { history.pushState(null, '', url); pushed = true; } else if (hist) history.replaceState(null, '', url);
  if (!dlg.open) dlg.showModal();
  dlg.querySelector('.dbody').scrollTop = 0;
}
$('#detail').addEventListener('close', () => {
  if (!location.hash.startsWith('#/')) return;
  if (pushed) { pushed = false; history.back(); } else history.replaceState(null, '', location.pathname + location.search);
});
$('#detail').addEventListener('keydown', e => {
  if (e.key === 'ArrowLeft') $('#detail .dfoot button:first-child').click();
  if (e.key === 'ArrowRight') $('#detail .dfoot button:last-child').click();
});
function route() {
  const id = location.hash.slice(2), dlg = $('#detail');
  if (location.hash.startsWith('#/') && byId[id]) { if (dlg.dataset.id !== id || !dlg.open) open(id, { history: null }); }
  else if (dlg.open) { pushed = false; dlg.close(); }
}
addEventListener('popstate', route);

/* ---------- Analyse et mise à jour ---------- */
const sleep = ms => new Promise(r => setTimeout(r, ms));
function openUpdate() {
  const dlg = $('#update');
  const body = h('div', { class: 'dbody', 'aria-live': 'polite' });
  const run = h('button', { type: 'button', class: 'btn strong', onclick: analyse }, t('run'));
  const list = (title, arr, extra) => arr.length > 0 && [h('h3', {}, `${title} (${arr.length})`), h('ul', { class: 'log' }, arr.map(p => h('li', {},
    p.id ? h('button', { type: 'button', class: 'link', onclick: () => { dlg.close(); open(p.id); } }, p.name) : p.name, extra && extra(p))))];
  const stamps = () => h('p', { class: 'by' }, `${t('catalogDate', date(updated))}. ${t('checkDate', date(health.checked))}.`);
  function report(note) {
    const d = diff(), hs = state => items.filter(p => health.items[p.id]?.state === state);
    const down = hs('down'), moved = hs('moved'), ret = hs('retitled');
    body.replaceChildren(...[note && h('p', { class: 'warn' }, note), stamps(), !diffSize(d) && h('p', {}, t('upToDate')),
      list(t('added'), d.added), list(t('changed'), d.changed), list(t('removed'), d.removed),
      list(t('healthDown'), down), list(t('healthMoved'), moved, p => ` → ${health.items[p.id].to}`), list(t('healthTitle'), ret, p => ` : ${health.items[p.id].title}`),
      health.checked && h('p', {}, t('healthOk', hs('ok').length) + ' ' + t('healthUnsure', hs('unsure').length))].flat(3).filter(Boolean));
    store.set('seen', snapshot());
    $('#updateDot').hidden = true;
  }
  async function analyse() {
    run.disabled = true;
    const msg = h('p', {}, t('running')), bar = h('progress', {});
    body.replaceChildren(msg, bar);
    let note = '';
    try {
      if (LOCAL) note = await liveCheck((a, b) => { msg.textContent = t('progress', a, b); bar.max = b; bar.value = a; });
      msg.textContent = t('running');
      await load(true);
      refreshAll();
      report(note);
    } catch { body.replaceChildren(h('p', { class: 'warn' }, t('offline'))); }
    run.disabled = false;
  }
  body.append(h('p', {}, t('updateIntro')), LOCAL ? h('p', {}, t('updateLocal')) : '', stamps());
  dlg.replaceChildren(h('div', { class: 'dhead' }, h('h2', { id: 'uTitle' }, t('updateTitle')), h('button', { type: 'button', class: 'x', 'aria-label': t('close'), onclick: () => dlg.close() }, '✕')), body, h('div', { class: 'dfoot' }, run));
  dlg.showModal();
}
// Disponible seulement avec le serveur local (tools/serve.mjs) : un navigateur seul ne peut pas lire les autres sites.
async function liveCheck(progress) {
  const start = await fetch('api/analyse', { method: 'POST', headers: { 'x-bulles': '1' } }).catch(() => null);
  if (!start || [404, 405, 501].includes(start.status)) return '';
  if (!start.ok) return t('healthFail');
  for (;;) {
    await sleep(700);
    const s = await (await fetch('api/analyse', { cache: 'no-store' })).json();
    if (s.total) progress(s.done, s.total);
    if (s.error) return t('healthFail');
    if (!s.running) return '';
  }
}

/* ---------- Informations et don ---------- */
function openInfo(title, content, action) {
  const dlg = $('#info');
  dlg.replaceChildren(h('div', { class: 'dhead' }, h('h2', { id: 'iTitle' }, title), h('button', { type: 'button', class: 'x', 'aria-label': t('close'), onclick: () => dlg.close() }, '✕')),
    h('div', { class: 'dbody' }, content.map(x => h('p', {}, x))), ...(action ? [h('div', { class: 'dfoot' }, ...action)] : []));
  dlg.showModal();
}

/* ---------- Proposer une plateforme ---------- */
function openSuggest(cat = '', name = '') {
  const dlg = $('#suggest'), cfg = window.APP_CONFIG ?? {};
  const inName = h('input', { required: true, maxlength: 80, value: name, autocomplete: 'off' });
  const inUrl = h('input', { required: true, type: 'text', inputmode: 'url', maxlength: 200, placeholder: 'https://', autocomplete: 'off' });
  const inCat = h('select', {}, h('option', { value: '' }, t('sCatNone')), cats.map(c => h('option', { value: c.id, selected: c.id === cat }, c[lang])));
  const inWhy = h('textarea', { rows: 3, maxlength: 600 });
  const msg = h('div', { 'aria-live': 'polite' });
  const field = (label, el) => h('label', { class: 'field-row' }, h('span', {}, label), el);
  const address = () => { try { const u = new URL(/^https?:\/\//i.test(inUrl.value.trim()) ? inUrl.value.trim() : 'https://' + inUrl.value.trim()); return u.hostname.includes('.') ? u.href : null; } catch { return null; } };
  const text = () => [`${t('sName')} : ${inName.value.trim()}`, `${t('address')} : ${address()}`, `${t('sCat')} : ${catById[inCat.value]?.[lang] ?? '-'}`, `${t('sWhy')} : ${inWhy.value.trim() || '-'}`].join('\n');
  // Vérifie la saisie et signale une plateforme déjà présente.
  function ready() {
    const url = address();
    if (!inName.value.trim() || !url) { msg.replaceChildren(h('p', { class: 'warn' }, t('sMissing'))); return false; }
    const dup = items.find(p => host(p.url) === host(url) || norm(p.name) === norm(inName.value.trim()));
    if (dup) { msg.replaceChildren(h('p', { class: 'warn' }, t('sDup') + ' ', h('button', { type: 'button', class: 'link', onclick: () => { dlg.close(); open(dup.id); } }, dup.name))); return false; }
    return true;
  }
  const byMail = cfg.formulaire && h('button', { type: 'button', class: 'btn strong', async onclick() {
    if (!ready()) return;
    byMail.disabled = true;
    msg.replaceChildren(h('p', {}, t('sSending')));
    const r = await fetch(cfg.formulaire, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ _subject: `${t('title')} : ${inName.value.trim()}`, message: text() }),
    }).catch(() => null);
    msg.replaceChildren(h('p', r?.ok ? {} : { class: 'warn' }, t(r?.ok ? 'sSent' : 'sFail')));
    if (r?.ok) inName.value = inUrl.value = inWhy.value = '';
    byMail.disabled = false;
  } }, t('sMail'));
  const send = byMail || cfg.githubRepo && h('button', { type: 'button', class: 'btn strong', onclick() {
    if (!ready()) return;
    window.open(`https://github.com/${cfg.githubRepo}/issues/new?` + new URLSearchParams({ title: `${t('sIssue')} : ${inName.value.trim()}`, body: text() }), '_blank', 'noopener');
    msg.replaceChildren(h('p', {}, t('sOpened')));
  } }, t('sSend'));
  const copy = h('button', { type: 'button', class: 'btn' + (send ? '' : ' strong'), async onclick() {
    if (!ready()) return;
    try { await navigator.clipboard.writeText(text()); msg.replaceChildren(h('p', {}, t('sCopied'))); } catch { msg.replaceChildren(h('pre', {}, text())); }
  } }, t('sCopy'));
  dlg.replaceChildren(h('div', { class: 'dhead' }, h('h2', { id: 'sTitle' }, t('suggest')), h('button', { type: 'button', class: 'x', 'aria-label': t('close'), onclick: () => dlg.close() }, '✕')),
    h('div', { class: 'dbody' }, h('p', {}, t('sIntro')), field(t('sName'), inName), field(t('address'), inUrl), field(t('sCat'), inCat), field(t('sWhy'), inWhy), send && h('p', { class: 'by' }, t(byMail ? 'sMailNote' : 'sGithub')), msg),
    h('div', { class: 'dfoot' }, copy, send || ''));
  dlg.showModal();
}

/* ---------- Signaler un changement ---------- */
function openReport(p) {
  const dlg = $('#suggest'), cfg = window.APP_CONFIG ?? {};
  const what = h('textarea', { rows: 4, maxlength: 600, required: true });
  const msg = h('div', { 'aria-live': 'polite' });
  const text = () => [`${t('sName')} : ${p.name} (${p.id})`, `${t('access')} : ${t(p.free)}`, `${t('rWhat')} : ${what.value.trim()}`].join('\n');
  const ready = () => { if (what.value.trim()) return true; msg.replaceChildren(h('p', { class: 'warn' }, t('rMissing'))); return false; };
  const send = cfg.formulaire && h('button', { type: 'button', class: 'btn strong', async onclick() {
    if (!ready()) return;
    send.disabled = true;
    msg.replaceChildren(h('p', {}, t('sSending')));
    const r = await fetch(cfg.formulaire, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ _subject: `${t('title')} : ${t('rTitle')}, ${p.name}`, message: text() }),
    }).catch(() => null);
    msg.replaceChildren(h('p', r?.ok ? {} : { class: 'warn' }, t(r?.ok ? 'rSent' : 'rFail')));
    if (r?.ok) what.value = '';
    send.disabled = false;
  } }, t('sMail'));
  const copy = h('button', { type: 'button', class: 'btn' + (send ? '' : ' strong'), async onclick() {
    if (!ready()) return;
    try { await navigator.clipboard.writeText(text()); msg.replaceChildren(h('p', {}, t('rCopied'))); } catch { msg.replaceChildren(h('pre', {}, text())); }
  } }, t('rCopy'));
  dlg.replaceChildren(h('div', { class: 'dhead' }, h('h2', { id: 'sTitle' }, `${t('rTitle')} : ${p.name}`), h('button', { type: 'button', class: 'x', 'aria-label': t('close'), onclick: () => dlg.close() }, '✕')),
    h('div', { class: 'dbody' }, h('p', {}, t('rIntro')), h('label', { class: 'field-row' }, h('span', {}, t('rWhat')), what), send && h('p', { class: 'by' }, t('rNote')), msg),
    h('div', { class: 'dfoot' }, copy, send || ''));
  dlg.showModal();
}

/* ---------- Interface ---------- */
function radios(root, name, options, value, set) {
  $(root).replaceChildren(...options.map(([v, label]) => h('label', { class: 'opt' }, h('input', { type: 'radio', name, value: v, checked: v === value, onchange: () => { set(v); render(); } }), h('span', {}, label))));
}
function syncFilters() {
  radios('#fFree', 'free', [['all', t('fAll')], ['yes', t('fYes')], ['fully', t('fFully')], ['no', t('fNo')]], f.free, v => f.free = v);
  radios('#fRating', 'rating', [[0, t('rAll')], ...[2, 3, 4, 4.5].map(n => [n, t('stars', n.toLocaleString(lang))])], f.rating, v => f.rating = v);
  radios('#fMode', 'mode', [['any', t('any')], ['all', t('all')]], f.mode, v => f.mode = v);
  $('#fMcp').checked = f.mcp; $('#fFav').checked = f.fav;
  const codes = [...new Set(items.map(p => p.country).filter(Boolean))].sort((a, b) => country(a).localeCompare(country(b), lang));
  $('#fCountry').replaceChildren(h('option', { value: '' }, t('allCountries')), ...codes.map(c => h('option', { value: c, selected: c === f.country }, `${country(c)} (${items.filter(p => p.country === c).length})`)));
  $('#fCats').replaceChildren(...cats.map(c => h('label', { class: 'opt', color: c.color }, h('input', { type: 'checkbox', checked: f.cats.has(c.id), onchange: () => toggleCat(c.id) }), h('i', { class: 'dot' }), h('span', {}, c[lang]), h('small', {}, items.filter(p => p.cats.includes(c.id)).length))));
}
function toggleCat(id) { f.cats.has(id) ? f.cats.delete(id) : f.cats.add(id); render(); }
function resetAll() { f = fresh(); $('#q').value = ''; syncFilters(); render(); }
function refreshAll() {
  document.documentElement.lang = lang;
  document.title = t('title');
  document.querySelectorAll('[data-i18n]').forEach(e => e.textContent = t(e.dataset.i18n));
  document.querySelectorAll('[data-i18n-label]').forEach(e => e.setAttribute('aria-label', t(e.dataset.i18nLabel)));
  document.querySelectorAll('[data-i18n-placeholder]').forEach(e => e.placeholder = t(e.dataset.i18nPlaceholder));
  document.querySelectorAll('[data-lang]').forEach(b => b.setAttribute('aria-pressed', b.dataset.lang === lang));
  $('#chips').replaceChildren(...cats.map(c => h('button', { type: 'button', 'data-cat': c.id, color: c.color, onclick: () => toggleCat(c.id) }, h('i', { class: 'dot' }), c[lang])));
  $('#stamp').textContent = `${t('catalogDate', date(updated))}. ${t('checkDate', date(health.checked))}.`;
  syncFilters(); render();
}

$('#q').addEventListener('input', e => { f.q = e.target.value.trim(); render(); });
$('#sort').addEventListener('change', e => { sort = e.target.value; render(); });
$('#reset').addEventListener('click', resetAll);
$('#fReset').addEventListener('click', resetAll);
$('#fMcp').addEventListener('change', e => { f.mcp = e.target.checked; render(); });
$('#fFav').addEventListener('change', e => { f.fav = e.target.checked; render(); });
$('#fCountry').addEventListener('change', e => { f.country = e.target.value; render(); });
$('#openFilters').addEventListener('click', () => { syncFilters(); $('#filters').showModal(); });
$('#openUpdate').addEventListener('click', openUpdate);
$('#surprise').addEventListener('click', () => { const l = shown.length ? shown : items; open(l[Math.floor(Math.random() * l.length)].id); });
$('#openSuggest').addEventListener('click', () => openSuggest([...f.cats][0]));
$('#openAbout').addEventListener('click', () => openInfo(t('about'), t('aboutText')));
$('#openDonate').addEventListener('click', () => {
  const { paypal, cagnotte } = window.APP_CONFIG?.don ?? {};
  const link = (href, label) => href && h('a', { class: 'btn strong', href, target: '_blank', rel: 'noopener' }, label);
  const links = [link(paypal, t('donatePaypal')), link(cagnotte, t('donatePot'))].filter(Boolean);
  openInfo(t('donate'), [t('donateText'), !links.length && t('donateSoon')].filter(Boolean), links.length > 0 && links);
});
document.querySelectorAll('[data-lang]').forEach(b => b.addEventListener('click', () => { lang = b.dataset.lang; store.set('lang', lang); refreshAll(); }));
document.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => { view = b.dataset.view; store.set('view', view); render(); }));
document.querySelectorAll('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close(); }));
let lastW = innerWidth, timer;
addEventListener('resize', () => { if (innerWidth === lastW) return; lastW = innerWidth; clearTimeout(timer); timer = setTimeout(render, 120); });

let installer;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installer = e; $('#install').hidden = false; });
$('#install').addEventListener('click', async () => { await installer?.prompt(); $('#install').hidden = true; });

try {
  await load();
  refreshAll();
  $('#updateDot').hidden = !diffSize(diff());
  route();
} catch {
  $('#results').replaceChildren(h('p', { class: 'warn' }, t('offline')));
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
