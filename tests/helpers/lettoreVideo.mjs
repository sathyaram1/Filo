// I comandi del lettore video stanno in un'ombra chiusa: qui si trovano dall'albero vero della pagina e si premono con clic
// veri, come fa chi guarda.

import { existsSync, readdirSync } from 'node:fs';
import { basename } from 'node:path';
import { expect } from '../fixtures/electron.mjs';

const dormi = (ms) => new Promise((r) => setTimeout(r, ms));

export async function pagina(app, fine) {
  let p = null;
  await expect.poll(() => Boolean(p = app.windows().find((w) => w.url().endsWith(fine))), { timeout: 15_000 }).toBe(true);
  return p;
}
export const video = (p) => p.evaluate(() => { const v = document.querySelector('video'); return { t: v.currentTime, durata: v.duration, fermo: v.paused, velocita: v.playbackRate, largo: v.videoWidth, alto: innerHeight }; });
export const chiudiScheda = (app) => app.evaluate(({ BrowserWindow }) => { const T = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; T.closeTab(T.activeId); });

// Come «Apri con» dal sistema; torna col video che va.
export async function apriCon(app, file) {
  await app.evaluate(({ app: a }, f) => { a.emit('second-instance', {}, ['electron', '.', f], process.cwd()); }, file);
  const p = await pagina(app, basename(file));
  await expect.poll(async () => (await video(p)).t, { timeout: 20_000 }).toBeGreaterThan(0.1);
  return p;
}

// I video che il lettore ha lasciato nei Download.
export async function usciti(app) {
  const dir = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
  return existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.mp4')).sort() : [];
}

const cdp = async (p) => p.__cdp || (p.__cdp = await p.context().newCDPSession(p));

async function nodi(p) {
  const { root } = await (await cdp(p)).send('DOM.getDocument', { depth: -1, pierce: true });
  const out = [];
  const testo = (x) => (x.nodeType === 3 ? x.nodeValue : (x.children || []).map(testo).join(''));
  const giro = (n) => {
    if (n.nodeType === 1) {
      const a = {};
      for (let i = 0; i < (n.attributes || []).length; i += 2) a[n.attributes[i]] = n.attributes[i + 1];
      out.push({ id: n.nodeId, nome: n.localName, a, classi: String(a.class || '').split(' '), testo: testo(n).trim() });
    }
    for (const x of [...(n.shadowRoots || []), ...(n.children || [])]) giro(x);
  };
  giro(root);
  return out;
}

// Dove sta a schermo il primo che va bene, null se non si vede.
export async function riquadro(p, scelta) {
  for (const n of (await nodi(p)).filter(scelta)) {
    try {
      const { model } = await (await cdp(p)).send('DOM.getBoxModel', { nodeId: n.id });
      const q = model.border;
      if (q[4] > q[0]) return { x: q[0], y: q[1], w: q[4] - q[0], h: q[5] - q[1], cx: (q[0] + q[4]) / 2, cy: (q[1] + q[5]) / 2 };
    } catch (_) {}
  }
  return null;
}
export const conClasse = (c) => (n) => n.classi.includes(c);
export const colNome = (nome) => (n) => n.nome === 'button' && n.testo === nome;
export const icona = (id) => (n) => n.nome === 'button' && n.a['data-strumento'] === id;

// I comandi spariscono da soli: un movimento del mouse li riporta.
export async function mostra(p) {
  await p.mouse.move(300 + Math.random() * 20, 200);
  await p.mouse.move(330 + Math.random() * 20, 210);
  await dormi(350);
}

async function premi(p, scelta) {
  await mostra(p);
  const c = await riquadro(p, scelta);
  if (!c) return false;
  await p.mouse.move(c.cx - 2, c.cy);
  await p.mouse.click(c.cx, c.cy);
  return true;
}

export async function apriPiu(p) {
  await premi(p, conClasse('lv-piu'));
  await dormi(350);
}

// Un'icona della colonna, aprendo il «+» se sta lì dietro.
export async function strumento(p, id) {
  if (await premi(p, icona(id))) return;
  await apriPiu(p);
  if (!(await premi(p, icona(id)))) throw new Error(`lo strumento «${id}» non c'è`);
}

// Un tasto col suo nome scritto sopra.
export async function tasto(p, nome) {
  if (!(await premi(p, colNome(nome)))) throw new Error(`il tasto «${nome}» non c'è`);
}

// Tutto ciò che si legge a schermo adesso, anche nell'ombra chiusa.
export async function scritte(p) {
  const { documents, strings } = await (await cdp(p)).send('DOMSnapshot.captureSnapshot', { computedStyles: [] });
  return documents.flatMap((d) => d.layout.text.filter((i) => i >= 0).map((i) => strings[i].trim())).filter(Boolean).join(' · ');
}
