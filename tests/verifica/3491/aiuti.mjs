// Aiuti delle prove del giro 1 su #3491: aprire un video come da «Apri con», leggere l'ombra chiusa del lettore.
import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { menuDi } from '../../helpers/menuContestuale.mjs';

export const dormi = (ms) => new Promise((r) => setTimeout(r, ms));

export async function aspetta(f, ms = 15000) {
  const T = Date.now();
  for (;;) {
    const r = await Promise.resolve().then(f).catch(() => null);
    if (r) return r;
    if (Date.now() - T > ms) return null;
    await dormi(100);
  }
}

export const pagina = (app, fine) => aspetta(() => app.windows().find((w) => decodeURIComponent(w.url()).split('#')[0].endsWith(fine)));

export async function apriCon(app, file) {
  await app.evaluate(({ app: a }, f) => { a.emit('second-instance', {}, ['electron', '.', f], process.cwd()); }, file);
  const p = await pagina(app, file.split(/[\\/]/).pop());
  if (!p) throw new Error(`il video non si è aperto: ${file}`);
  await aspetta(() => p.evaluate(() => document.querySelector('video').readyState >= 1));
  return p;
}

export const video = (p) => p.evaluate(() => { const v = document.querySelector('video'); return { t: v.currentTime, fermo: v.paused }; });

const cdp = async (p) => p.__cdp || (p.__cdp = await p.context().newCDPSession(p));

export async function nodi(p) {
  const { root } = await (await cdp(p)).send('DOM.getDocument', { depth: -1, pierce: true });
  const out = [];
  const testo = (n) => (n.nodeType === 3 ? n.nodeValue : (n.children || []).filter((x) => !['style', 'script'].includes(x.localName)).map(testo).join(' ')).replace(/\s+/g, ' ').trim();
  const giro = (n, dentro) => {
    const a = {};
    for (let i = 0; i < (n.attributes || []).length; i += 2) a[n.attributes[i]] = n.attributes[i + 1];
    if (n.nodeType === 1 && dentro) out.push({ id: n.nodeId, tag: n.localName, a, testo: testo(n) });
    for (const x of n.shadowRoots || []) giro(x, true);
    for (const x of n.children || []) if (!['style', 'script'].includes(x.localName)) giro(x, dentro);
  };
  giro(root, false);
  return out;
}

export async function box(p, n) {
  try {
    const { model } = await (await cdp(p)).send('DOM.getBoxModel', { nodeId: n.id });
    const q = model.border;
    return q[4] > q[0] ? { x: q[0], y: q[1], w: q[4] - q[0], h: q[5] - q[1], cx: (q[0] + q[4]) / 2, cy: (q[1] + q[5]) / 2, n } : null;
  } catch (_) { return null; }
}

export async function mostra(p) {
  await p.mouse.move(300 + Math.random() * 20, 200);
  await p.mouse.move(330 + Math.random() * 20, 210);
  await dormi(350);
}

export async function trova(p, f) {
  for (let i = 0; i < 2; i += 1) {
    for (const n of await nodi(p)) if (f(n)) { const b = await box(p, n); if (b) return b; }
    await mostra(p);
  }
  return null;
}

export const classe = (c) => (n) => String(n.a.class || '').split(' ').includes(c);

export async function strumento(p, id) {
  const f = (n) => n.tag === 'button' && n.a['data-strumento'] === id;
  let b = await trova(p, f);
  if (!b) {
    const piu = await trova(p, classe('lv-piu'));
    await p.mouse.click(piu.cx, piu.cy);
    await dormi(350);
    b = await trova(p, f);
  }
  return b;
}

export async function usa(p, id, o) {
  const b = await strumento(p, id);
  await p.mouse.move(b.cx - 2, b.cy);
  await p.mouse.click(b.cx, b.cy, o);
}

// Tutto ciò che il lettore ha scritto a schermo adesso.
export async function scritte(p) {
  const { documents, strings } = await (await cdp(p)).send('DOMSnapshot.captureSnapshot', { computedStyles: [] });
  return documents.flatMap((d) => d.layout.text.filter((i) => i >= 0).map((i) => strings[i].trim())).filter(Boolean);
}

export const voci = (p) => menuDi(p).valuta(() => Array.from(document.querySelectorAll('.sn-menu .sn-menu-item, .sn-menu .sn-menu-row-btn')).map((b) => (b.innerText || b.getAttribute('aria-label') || b.dataset.tip || b.title || '').trim()));

export function ff(ffmpeg, ...argomenti) {
  execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...argomenti], { stdio: 'ignore', timeout: 180000 });
}

// Un sito: `risposta(q, r)` torna true se ha risposto lui, se no si serve il file di `file(nome)`.
export async function sito({ file, risposta = () => false }) {
  const s = createServer((q, r) => {
    if (risposta(q, r)) return;
    const f = file(decodeURIComponent(q.url.split('?')[0].slice(1)));
    if (!f) { r.writeHead(404); r.end('no'); return; }
    const z = statSync(f).size;
    const m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '');
    const da = m ? Number(m[1]) : 0;
    const a = m && m[2] ? Number(m[2]) : z - 1;
    r.writeHead(m ? 206 : 200, { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-length': a - da + 1, ...(m ? { 'content-range': `bytes ${da}-${a}/${z}` } : {}) });
    createReadStream(f, { start: da, end: a }).on('error', () => {}).pipe(r);
  });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  return { base: `http://127.0.0.1:${s.address().port}`, chiudi: () => { s.closeAllConnections?.(); s.close(); } };
}

// La home d'avvio nasce dopo la finestra e diventa la scheda attiva: una scheda aperta prima le finisce dietro.
export async function apriIndirizzo(app, url) {
  await aspetta(async () => { const h = app.windows().find((w) => w.url().startsWith('filo://newtab')); return h && await h.locator('#input').isVisible(); });
  await app.evaluate(({ BrowserWindow }, u) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(u, {}); }, url);
  const p = await aspetta(() => app.windows().find((w) => w.url().split('#')[0] === url));
  if (!p) throw new Error(`non si apre ${url}`);
  return p;
}
