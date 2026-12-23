// Una Gestione grande quanto quella vera (#3413): 6.000 feedback cifrati davvero, testi e pipeline delle dimensioni
// reali, fusioni e attese, su un Firestore finto nel main. I documenti passano da un file: via CDP costerebbero minuti.
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { electron } from './electronAlTurno.mjs';
import { primaFinestra } from './primaFinestra.mjs';
import { aspettaFinestraDelleSchede, argomentiScala } from '../fixtures/electron.mjs';
import { chiavi, sigillatore } from './busteFinte.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

export const NATO = Date.UTC(2026, 5, 1);
const iso = (ms) => new Date(ms).toISOString();
const PAROLE = 'la pagina si apre piano quando torno dalla scheda di prima e il menu del tasto destro resta vuoto finché non clicco altrove poi riparte ma perde quello che avevo scritto nella casella'.split(' ');

function testoLungo(i, quante) {
  const out = [`Segnalazione numero ${i}:`];
  for (let k = 0; k < quante; k += 1) out.push(PAROLE[(i * 7 + k * 3) % PAROLE.length] + (k % 13 === 12 ? '.\n' : ''));
  return out.join(' ');
}

// In fondo a ogni testo una parola che c'è solo lì: la ricerca deve trovarla anche oltre l'estratto.
export const parolaInFondo = (i) => `zaffiro${i}fine`;

export function statoDi(i, n) {
  const dalFondo = n - 1 - i;   // i più recenti sono quelli aperti
  if (dalFondo < 60) return 'unlabeled';
  if (dalFondo < 120) return 'aligned';
  if (dalFondo < 150) return 'design';
  if (dalFondo < 300) return 'todo';
  if (dalFondo < 312) return 'working';
  return i % 4 === 0 ? 'archived' : 'done';
}

/** I documenti come li dà Firestore, cifrati. `id` = `f<i>`, numero 1 + i, dal più vecchio al più nuovo. */
export function documenti(n, cifra) {
  return Array.from({ length: n }, (_, i) => {
    const stato = statoDi(i, n);
    const quando = iso(NATO + i * 1_800_000);
    const classe = i % 40 === 7 ? 'design' : 'aligned';
    const pipeline = {
      action: 'human_review', stage: 'l2', l2Class: 'aligned', expectedJudges: 4, l1Category: 'ok',
      filoSummary: testoLungo(i, 60),
      verdicts: ['uno', 'due', 'tre', 'quattro'].map((g) => ({ judge: g, model: `famiglia/modello-${g}`, class: classe, reasoning: testoLungo(i + g.length, 45) })),
    };
    return {
      _id: `f${i}`, _updateTime: quando, updatedAt: quando, createdAt: quando, seq: 1 + i, subSeq: 0,
      statusPublic: stato === 'done' || stato === 'archived' ? 'closed' : 'open', ...(stato === 'unlabeled' || stato === 'aligned' ? {} : { branch: `worker/f${i}` }),
      name: cifra(`Feedback ${i}: ${PAROLE.slice(i % 12, (i % 12) + 6).join(' ')}`),
      text: cifra(`${testoLungo(i, 80 + ((i * 37) % 600))} ${parolaInFondo(i)}`),
      status: cifra(stato.padEnd(22)), clientId: cifra(`utente${i % 90}@example.com`),
      pipeline: cifra(JSON.stringify(pipeline)),
      ...(stato === 'design' ? { statusReason: i % 2 ? 'l5' : 'clarify' } : {}),
      ...(stato === 'done' ? { resolvedInVersion: '0.1.1', fusioneSha: 'a'.repeat(40) } : {}),
      ...(stato === 'todo' && i % 5 === 0 ? { waitsFor: [{ id: `f${i - 200}`, num: String(i - 199) }] } : {}),
      ...(i % 3 === 0 ? { fiducia: { at: 1, by: 'owner' } } : {}),
    };
  });
}

export function fusioni(n) {
  const voce = (k, i, extra) => ({
    id: `r${k}${i}`.padEnd(24, '0'), feedbackId: `f${i}`, num: `#${1 + i}`, branch: `worker/f${i}`, title: `Fusione ${i}`,
    reasons: [{ gate: 'size', detail: 'Il lavoro è grande.' }], createdAtMs: NATO + i * 1000, expiresAtMs: Date.now() + 5 * 864e5, ...extra,
  });
  const tanti = (k, da, quanti, extra) => Array.from({ length: quanti }, (_, j) => voce(k, da - j * 3, extra));
  return {
    pending: tanti('p', n - 125, 8, { used: false }),
    failed: tanti('f', n - 170, 5, { used: true, outcome: 'conflict' }),
    recent: tanti('q', n - 700, 100, { used: true, outcome: 'merged', decidedAtMs: NATO }),
    preapproved: tanti('s', n - 1400, 100, { used: true, outcome: 'merged', trusted: true }),
  };
}

/** { file, priv, cifra, docs, fusioni }: `file` è il JSON che `fingiGrande` fa leggere al main. */
export function gestioneGrande(n, file) {
  const { pub, priv } = chiavi();
  const cifra = sigillatore(pub);
  const docs = documenti(n, cifra);
  const f = fusioni(n);
  // Le schede della bacheca nascono dal chiaro: con la bacheca vuota la sincronizzazione ne pubblicherebbe migliaia.
  const chiari = documenti(n, (x) => x).map((d) => ({ ...d, status: d.status.trim(), pipeline: JSON.parse(d.pipeline) }));
  writeFileSync(file, JSON.stringify({ docs, fusioni: f, chiari }));
  return { file, priv, cifra, docs, fusioni: f };
}

/** Mette Firestore, accesso e fusioni finti nel main, e l'orologio che misura quanto il main resta fermo. */
export async function fingiGrande(app, { file, priv, pollMs = 60_000 }) {
  await app.evaluate(async ({ ipcMain }, { file, priv, pollMs }) => {
    const fs = process.getBuiltinModule('node:fs');
    const dati = JSON.parse(fs.readFileSync(file, 'utf8'));
    globalThis.__docs = dati.docs;
    globalThis.__fusioni = dati.fusioni;
    process.env.FILO_FEEDBACK_PRIVKEY = priv;
    const auth = globalThis.__filoAuth;
    auth.isAdmin = () => true;
    auth.getIdToken = async () => 'token-finto';
    auth.getTokenClaims = () => ({ email: 'owner@example.com' });
    const FB = globalThis.SN_FEEDBACK;
    const copia = (d) => ({ ...d });
    const ora = () => new Date().toISOString();
    FB.listAllPaged = async () => ({ rows: globalThis.__docs.map(copia), complete: true, readTime: ora() });
    FB.listChangedSince = async ({ since }) => ({ rows: globalThis.__docs.filter((d) => d.updatedAt > since).map(copia), complete: true, readTime: ora() });
    FB.countAll = async () => globalThis.__docs.length;
    FB.controlloLeggero = async () => ({ count: globalThis.__docs.length, ultimo: null });
    FB.versionsOf = async (ids) => globalThis.__docs.filter((d) => ids.includes(d._id)).map((d) => ({ _id: d._id, _updateTime: d._updateTime }));
    FB.getMany = async (ids) => { const s = new Set(ids); return globalThis.__docs.filter((d) => s.has(d._id)).map(copia); };
    FB.submissionCount = async () => 1000;
    FB.getManyPublic = async () => [];
    const pubblicate = globalThis.SN_FEEDBACK_PUBLIC_VIEW.planSync([], dati.chiari, { complete: true }).upsert
      .map(({ id, card }) => ({ ...card, _id: id, publishedAt: '2026-06-01T00:00:00.000Z' }));
    delete dati.chiari;
    FB.listAllPublic = async () => pubblicate.map(copia);
    FB.listPublicChangedSince = async () => ({ rows: [], complete: true });
    FB.listResolved = async () => [];
    FB.publishPublicCard = async () => {};
    FB.unpublishPublicCard = async () => {};
    FB.maxSeq = async () => null;
    FB.ensureSeqCounter = async () => {};
    globalThis.__filoDefaults.getWorkerLog = async () => [];
    globalThis.SN_FEEDBACK_LIVE.POLL_MS = pollMs;

    const orig = ipcMain._invokeHandlers.get('filo:message');
    ipcMain.removeHandler('filo:message');
    ipcMain.handle('filo:message', async (event, msg) => {
      const t = msg && msg.type;
      if (t === 'merge_approvals_get') return { ok: true, ...JSON.parse(JSON.stringify(globalThis.__fusioni)), ttlMs: 7 * 864e5 };
      if (t === 'domande_elenco') return { ok: true, domande: [], riferimenti: {}, adesso: Date.now(), altre: false };
      return orig(event, msg);
    });

    // Il battito del main: il buco più lungo fra due colpi è quanto è rimasto fermo.
    const b = globalThis.__battito = { max: 0, ultimo: performance.now() };
    setInterval(() => { const t = performance.now(); b.max = Math.max(b.max, t - b.ultimo - 4); b.ultimo = t; }, 4);
  }, { file, priv, pollMs });
}

export async function avviaGrande(userData, dati) {
  const app = await electron.launch({
    args: [...argomentiScala, '.'], cwd: ROOT,
    env: { ...process.env, FILO_USER_DATA: userData, FILO_TEST_ACCOLTO: '1', NODE_ENV: 'test' },
  });
  await aspettaFinestraDelleSchede(app);
  await fingiGrande(app, dati);
  return app;
}

const gestioneAperta = (app) => app.windows().find((w) => w.url().startsWith('filo://manage')) || null;
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Apre la Gestione sui Ricevuti: { page, lista, main, chiudi }. `lista` sono i ms dal comando alla prima riga disegnata,
 * `main` il buco più lungo del main in quel tempo. `chiudi` toglie la scheda: rimasta aperta, la ripristinerebbe
 * l'avvio dopo, e la misura di quell'apertura partirebbe a lavoro già fatto.
 */
export async function apriGestione(app) {
  const shell = await primaFinestra(app);
  await azzeraBattito(app);
  const t0 = Date.now();
  const { id } = await shell.evaluate(() => window.filoShell.tabs.open('filo://manage/manage.html'));
  let page = null;
  while (!page) {
    if (Date.now() - t0 > 30_000) throw new Error('la scheda della Gestione non si è aperta');
    page = gestioneAperta(app);
    // eslint-disable-next-line no-await-in-loop
    if (!page) await pausa(20);
  }
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady);
  await page.evaluate(() => { window.__mgTest.setAdmin(true); window.__mgTest.setTab('inbox'); });
  await page.waitForSelector('#mgList .mg-item', { timeout: 120_000 });
  const lista = Date.now() - t0;
  const main = await fermoMax(app);
  await page.evaluate(() => window.__mgTest.whenReady());
  const chiudi = async () => {
    await shell.evaluate((i) => window.filoShell.tabs.close(i), id);
    while (gestioneAperta(app)) await pausa(50);   // eslint-disable-line no-await-in-loop
    await pausa(1000);   // la sessione salvata deve restare senza
  };
  return { page, lista, main, chiudi };
}

export const azzeraBattito =(app) => app.evaluate(() => { globalThis.__battito.max = 0; globalThis.__battito.ultimo = performance.now(); });
export const fermoMax = (app) => app.evaluate(() => Math.round(Math.max(globalThis.__battito.max, performance.now() - globalThis.__battito.ultimo - 4)));
