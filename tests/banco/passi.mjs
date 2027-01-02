// I passi con cui si scrivono gli scenari del banco (tests/banco/scenari.json): uno scenario nuovo li combina senza
// codice, un passo nuovo si aggiunge qui. Ogni passo finisce quando l'utente vedrebbe il suo effetto.
import { join } from 'node:path';
import { electron } from '../helpers/electronAlTurno.mjs';
import { argomentiScala } from '../helpers/scala.mjs';
import { primaFinestra } from '../helpers/primaFinestra.mjs';
import { paginaDellaScheda } from '../helpers/schede.mjs';
import { chiavi, sigillatore } from '../helpers/busteFinte.mjs';
import { modelloFinto } from '../helpers/chatFinta.mjs';
import { stratoAperto, menuAperto } from '../helpers/menuContestuale.mjs';
import { copiaDelModello } from './profilo.mjs';
import { occupaICore, scriviMisurando, riassuntoLettere } from './lettere.mjs';

const TETTO = 60_000;
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

async function finche(cosa, perche, tetto = TETTO) {
  const fine = Date.now() + tetto;
  for (;;) {
    const v = await cosa();
    if (v) return v;
    if (Date.now() > fine) throw new Error(`banco: ${perche}`);
    await pausa(15);
  }
}

const schedeNelMain = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const tm = w && w._filoTabs;
  return tm ? { ids: tm.tabs.map((t) => t.id), attiva: tm.activeId } : null;
});

// Alla nascita della finestra, e per un attimo mentre una scheda si chiude, il gestore c'è ma la scheda attiva no:
// chi cerca la pagina della scheda attiva aspetta che ci sia, o cerca quella di «nessuna» per un minuto.
const schedePronte = (app) => finche(async () => {
  const s = await schedeNelMain(app);
  return s && s.attiva != null ? s : null;
}, 'la finestra non ha una scheda attiva');

async function paginaDi(ctx, id, prefisso) {
  return finche(() => paginaDellaScheda(ctx.app, id, (p) => !prefisso || p.url().startsWith(prefisso)), `la scheda ${id} non ha una pagina${prefisso ? ` su ${prefisso}` : ''}`);
}

const dove = (ctx, a) => (a && a.pagina === 'shell' ? ctx.shell : ctx.pagina);

// Le buste dei feedback finti si cifrano una volta per corsa: migliaia, uguali in ogni ripetizione.
const busteFatte = new Map();
function buste(n) {
  if (!busteFatte.has(n)) {
    const k = chiavi();
    const cifra = sigillatore(k.pub);
    // Tutti nei Ricevuti, la sezione che la Gestione apre: la lista intera si vede e si conta.
    const docs = Array.from({ length: n }, (_, i) => ({
      _id: `f${i}`, _updateTime: 't1', updatedAt: '2026-11-01T10:00:00.000Z', seq: 100 + i, subSeq: 0,
      createdAt: new Date(Date.UTC(2026, 8, 1) + i * 60_000).toISOString(),
      name: cifra(`Segnalazione ${i}: qualcosa da sistemare`), text: cifra(`Testo della segnalazione ${i}, di qualche riga.`),
      status: cifra('pending'), clientId: cifra(`tester${i % 40}@example.com`),
    }));
    busteFatte.set(n, { docs, priv: k.priv });
  }
  return busteFatte.get(n);
}

export const PASSI = {
  /** Un Filo nuovo sul profilo finto, fino alla home visibile. */
  async avvio(ctx) {
    ctx.userData = copiaDelModello(ctx.modello);
    ctx.app = await electron.launch({
      args: [...argomentiScala, '.'],
      cwd: ctx.radiceApp,
      env: {
        ...process.env, FILO_USER_DATA: ctx.userData, FILO_DOWNLOAD_DIR: join(ctx.userData, 'downloads'),
        NODE_ENV: 'test', FILO_BANCO: '1',
      },
    });
    ctx.shell = await primaFinestra(ctx.app);
    const s = await schedePronte(ctx.app);
    ctx.pagina = await paginaDi(ctx, s.attiva, 'filo://newtab');
    await ctx.pagina.locator('#input').waitFor({ state: 'visible', timeout: TETTO });
    ctx.home = ctx.pagina;
  },

  /** Una scheda nuova su `indirizzo`, finché `pronta` (un selettore) si vede. */
  async apri(ctx, { indirizzo: chiesto, pronta }) {
    // Una barra davanti: una pagina del server del banco, che cambia porta a ogni corsa.
    const indirizzo = chiesto.startsWith('/') ? `${ctx.origine}${chiesto}` : chiesto;
    const aperta = await ctx.shell.evaluate((u) => window.filoShell.tabs.open(u), indirizzo);
    if (!aperta?.id) throw new Error(`banco: Filo non ha aperto ${indirizzo}`);
    ctx.pagina = await paginaDi(ctx, aperta.id, indirizzo.split('/').slice(0, 3).join('/'));
    if (pronta) await ctx.pagina.locator(pronta).first().waitFor({ state: 'visible', timeout: TETTO });
  },

  /** La Gestione con `feedback` feedback finti, cifrati davvero: il main finto risponde come Firestore. */
  async gestioneFinta(ctx, { feedback = 3000 } = {}) {
    const { docs, priv } = buste(feedback);
    await ctx.app.evaluate(async (_e, { docs, priv }) => {
      process.env.FILO_FEEDBACK_PRIVKEY = priv;
      const auth = globalThis.__filoAuth;
      auth.isAdmin = () => true;
      auth.getIdToken = async () => 'token-finto';
      auth.getTokenClaims = () => ({ email: 'owner@example.com' });
      globalThis.__docs = docs;
      const FB = globalThis.SN_FEEDBACK;
      const copia = (d) => JSON.parse(JSON.stringify(d));
      const ora = '2026-11-02T10:00:00.000Z';
      FB.listAllPaged = async () => ({ rows: globalThis.__docs.map(copia), complete: true, readTime: ora });
      FB.listChangedSince = async ({ since }) => ({ rows: globalThis.__docs.filter((d) => d.updatedAt > since).map(copia), complete: true, readTime: ora });
      FB.countAll = async () => globalThis.__docs.length;
      FB.controlloLeggero = async () => ({ count: globalThis.__docs.length, ultimo: null });
      FB.versionsOf = async (ids) => globalThis.__docs.filter((d) => ids.includes(d._id)).map((d) => ({ _id: d._id, _updateTime: d._updateTime }));
      FB.getMany = async (ids) => globalThis.__docs.filter((d) => ids.includes(d._id)).map(copia);
      FB.submissionCount = async () => 1000;
      FB.getManyPublic = async () => [];
      FB.listAllPublic = async () => [];
      FB.listPublicChangedSince = async () => ({ rows: [], complete: true });
      FB.listResolved = async () => [];
      FB.maxSeq = async () => null;
      FB.ensureSeqCounter = async () => {};
      globalThis.__filoDefaults.getWorkerLog = async () => [];
    }, { docs, priv });
    ctx.feedbackFinti = feedback;
  },

  /** La lista della Gestione intera, decifrata e disegnata. */
  async listaGestione(ctx) {
    const n = ctx.feedbackFinti;
    await ctx.pagina.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady, null, { timeout: TETTO });
    await ctx.pagina.evaluate(() => window.__mgTest.whenReady());
    await ctx.pagina.waitForFunction((n) => window.__mgTest.currentOrder().length === n && document.querySelector('.mg-item-title'), n, { timeout: TETTO, polling: 'raf' });
  },

  /** `quanti` feedback cambiano sul server finto, e la Gestione li rilegge adesso: l'aggiornamento arriva sotto il gesto. */
  async aggiornaGestione(ctx, { quanti = 50 } = {}) {
    ctx.giroAggiornamenti = (ctx.giroAggiornamenti || 0) + 1;
    await ctx.app.evaluate((_e, { quanti, giro }) => {
      const ora = `2026-11-0${2 + giro}T10:00:00.000Z`;
      for (const d of globalThis.__docs.slice(0, quanti)) Object.assign(d, { _updateTime: `t${giro + 1}`, updatedAt: ora });
    }, { quanti, giro: ctx.giroAggiornamenti });
    await ctx.pagina.evaluate(() => { window.__bancoAggiornamento = window.__mgTest.pollNow(); });
  },

  /** L'aggiornamento chiesto da aggiornaGestione arrivato e disegnato. */
  async fineAggiornamento(ctx) {
    await ctx.pagina.evaluate(() => window.__bancoAggiornamento);
  },

  /** Clic vero del mouse su `selettore`, nella scheda corrente o nella shell (`pagina: "shell"`). */
  async clic(ctx, a) {
    await dove(ctx, a).locator(a.selettore).first().click({ timeout: TETTO });
  },

  /** Clic in un punto vuoto (in alto a sinistra del contenuto, o `x`/`y`). */
  async clicFuori(ctx, a = {}) {
    await dove(ctx, a).mouse.click(a.x ?? 4, a.y ?? 4);
  },

  /** Aspetta che `selettore` sia `stato` (visible, hidden, attached, detached). */
  async aspetta(ctx, a) {
    await dove(ctx, a).locator(a.selettore).first().waitFor({ state: a.stato || 'visible', timeout: TETTO });
  },

  /** Tasto destro vero su `selettore` della scheda, finché il menu di Filo si vede nel suo strato. */
  async menuPagina(ctx, { selettore = 'body', x = 200, y = 200 } = {}) {
    await ctx.pagina.locator(selettore).first().click({ button: 'right', position: { x, y }, timeout: TETTO });
    ctx.strato = await finche(() => stratoAperto(ctx.app), 'il menu del tasto destro non si è aperto');
  },

  /** Esc nel menu aperto, finché sparisce. */
  async chiudiMenuPagina(ctx) {
    await ctx.strato.keyboard.press('Escape');
    await finche(async () => !(await menuAperto(ctx.strato).catch(() => false)), 'il menu del tasto destro non si è chiuso');
  },

  /** Tasto destro vero sulla linguetta `indice`, finché il menu delle schede si vede. */
  async menuScheda(ctx, { indice = 1 } = {}) {
    await ctx.shell.locator('.tab[data-id]').nth(indice).click({ button: 'right', timeout: TETTO });
    await finche(() => ctx.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
      .some((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('data:text/html'))), 'il menu della scheda non si è aperto');
  },

  /** Esc nel menu delle schede, finché sparisce. */
  async chiudiMenuScheda(ctx) {
    await ctx.app.evaluate(({ BrowserWindow }) => {
      const m = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('data:text/html'));
      m?.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
    });
    await finche(async () => !(await ctx.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
      .some((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('data:text/html')))), 'il menu della scheda non si è chiuso');
  },

  /** Il «+» delle schede, finché la home nuova è pronta. */
  async schedaNuova(ctx) {
    const prima = (await schedePronte(ctx.app)).ids;
    await ctx.shell.locator('#tab-new').click({ timeout: TETTO });
    const id = await finche(async () => { const s = await schedeNelMain(ctx.app); return s?.ids.find((x) => !prima.includes(x)) ?? null; }, 'nessuna scheda nuova');
    ctx.pagina = await paginaDi(ctx, id, 'filo://newtab');
    await ctx.pagina.locator('#input').waitFor({ state: 'visible', timeout: TETTO });
  },

  /** Clic sulla linguetta `indice`, finché la sua pagina è caricata. */
  async cambiaScheda(ctx, { indice = 1 } = {}) {
    const s = await schedePronte(ctx.app);
    const id = s.ids[indice];
    await ctx.shell.locator(`.tab[data-id="${id}"]`).click({ timeout: TETTO });
    await finche(async () => (await schedeNelMain(ctx.app))?.attiva === id, 'la scheda non è diventata attiva');
    ctx.pagina = await paginaDi(ctx, id);
    await ctx.pagina.waitForLoadState('load', { timeout: TETTO });
  },

  /** La croce della linguetta `indice` (di serie l'attiva), finché la scheda non c'è più. */
  async chiudiScheda(ctx, { indice } = {}) {
    const s = await schedePronte(ctx.app);
    const id = indice === undefined ? s.attiva : s.ids[indice];
    const linguetta = ctx.shell.locator(`.tab[data-id="${id}"]`);
    await linguetta.hover();
    await linguetta.locator('.close').click({ timeout: TETTO });
    await finche(async () => { const x = await schedeNelMain(ctx.app); return x && !x.ids.includes(id); }, 'la scheda non si è chiusa');
    const dopo = await schedePronte(ctx.app);
    ctx.pagina = await paginaDi(ctx, dopo.attiva);
  },

  /** Scrive `testo` tasto per tasto in `selettore`, finché `attendi` si vede. */
  async scrivi(ctx, a) {
    const { selettore = '#input', testo, attendi } = a;
    const p = dove(ctx, a);
    await p.locator(selettore).first().click({ timeout: TETTO });
    await p.keyboard.type(String(testo || ''));
    if (attendi) await p.locator(attendi).first().waitFor({ state: 'visible', timeout: TETTO });
  },

  /** Una frase a velocità umana in `selettore`, a PC scarico e poi con tutti i core occupati: l'attesa di ogni lettera. */
  async lettere(ctx, a) {
    const testo = a.testo || 'domani mattina porto la macchina dal meccanico e poi ti chiamo ';
    const p = dove(ctx, a);
    const scarico = riassuntoLettere(await scriviMisurando(p, a.selettore, testo));
    const libera = await occupaICore();
    let carico;
    try { carico = riassuntoLettere(await scriviMisurando(p, a.selettore, testo)); } finally { libera(); }
    console.log('[provvisorio] priorità', await ctx.app.evaluate(({ app, webContents, BrowserWindow }) => {
      const os = process.getBuiltinModule('node:os');
      const di = new Map(webContents.getAllWebContents().map((w) => [w.getOSProcessId(), w.getURL().slice(0, 40)]));
      return JSON.stringify({ fuoco: !!BrowserWindow.getFocusedWindow(), p: app.getAppMetrics().map((m) => { let v; try { v = os.getPriority(m.pid); } catch (e) { v = e.code; } return `${m.type}:${di.get(m.pid) || ''}=${v}`; }) });
    }));
    ctx.lettere = {
      letteraMs: scarico.mediana, letteraPeggioreMs: scarico.peggiore,
      letteraCaricoMs: carico.mediana, letteraCaricoPeggioreMs: carico.peggiore,
      pezzi: { scarico: scarico.pezzi, carico: carico.pezzi },
    };
    console.log(`[banco] lettera: scarico ${scarico.mediana} ms (peggiore ${scarico.peggiore}), carico ${carico.mediana} ms (peggiore ${carico.peggiore}); pezzi [mediana, peggiore] ${JSON.stringify(ctx.lettere.pezzi)}`);
  },

  /** PROVVISORIO: profilo del main mentre si scrive, e un altro programma con una scheda che occupa il suo thread. */
  async provvisorio(ctx, a) {
    await ctx.app.evaluate(async () => {
      const { Session } = process.getBuiltinModule('node:inspector/promises');
      const s = new Session(); s.connect(); globalThis.__prof = s;
      await s.post('Profiler.enable'); await s.post('Profiler.setSamplingInterval', { interval: 500 }); await s.post('Profiler.start');
    });
    const r = riassuntoLettere(await scriviMisurando(ctx.pagina, a.selettore, 'domani mattina porto la macchina dal meccanico e poi ti chiamo '));
    const pesi = await ctx.app.evaluate(async () => {
      const { profile } = await globalThis.__prof.post('Profiler.stop');
      const nodi = new Map(profile.nodes.map((n) => [n.id, { ...n, self: 0 }]));
      profile.samples.forEach((id, i) => { nodi.get(id).self += profile.timeDeltas[i]; });
      const tot = (n) => n.self + (n.children || []).reduce((x, c) => x + tot(nodi.get(c)), 0);
      const somma = new Map();
      const giu = (n, sopra) => {
        const k = `${n.callFrame.functionName || '(anonima)'} ${n.callFrame.url.split(/[\\/]/).slice(-2).join('/')}:${n.callFrame.lineNumber + 1}`;
        if (!sopra.has(k)) somma.set(k, (somma.get(k) || 0) + tot(n));
        for (const c of n.children || []) giu(nodi.get(c), new Set(sopra).add(k));
      };
      giu(nodi.get(profile.nodes[0].id), new Set());
      return [...somma].sort((x, y) => y[1] - x[1]).slice(0, 45).map(([k, v]) => `${(v / 1000).toFixed(1)} ms ${k}`);
    });
    console.log(`[provvisorio] profilo main ${a.selettore} ${JSON.stringify(r)}\n${pesi.map((p) => `[provvisorio] ${p}`).join('\n')}`);
    const altro = async (nome) => {
      const { spawn } = await import('../../scripts/lib/lanci-nascosti.cjs');
      const cod = 'let m=0,s=0,n=0,t=performance.now();const fine=t+6000;(function g(){const o=performance.now();const d=o-t;if(n++){m=Math.max(m,d);s+=d;}t=o;if(o>fine){console.log(JSON.stringify({giri:n,medio:s/n,peggiore:m}));return;}setTimeout(g,5);})()';
      const out = await new Promise((ok) => { let o = ''; const p = spawn(process.execPath, ['-e', cod]); p.stdout.on('data', (d) => { o += d; }); p.on('exit', () => ok(o.trim())); });
      console.log(`[provvisorio] un altro programma, ${nome}: ${out}`);
    };
    await altro('Filo fermo');
    await ctx.pagina.evaluate(() => { setTimeout(() => { const f = Date.now() + 9000; while (Date.now() < f) { /* occupa */ } }, 300); });
    await altro('scheda davanti che occupa il suo thread');
    await pausa(4000);
  },

  /** La barra laterale aperta col suo motivo, finché il suo pannello ha le icone. */
  async barraLaterale(ctx, { motivo = 'clic' } = {}) {
    await ctx.app.evaluate(({ BrowserWindow }, m) => {
      BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.barra.apri(m);
    }, motivo);
    await finche(() => ctx.app.evaluate(({ BrowserWindow }) => {
      const b = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.barra;
      return Boolean(b.aperta && b.vista && !b.vista.webContents.isDestroyed() && !b.vista.webContents.isLoading());
    }), 'la barra laterale non si è aperta');
    const barra = await finche(() => ctx.app.windows().find((w) => w.url().startsWith('filo://shell/barra.html')), 'la vista della barra non c\'è');
    await barra.waitForFunction(() => document.querySelectorAll('#nav .ico').length > 0, null, { timeout: TETTO });
    ctx.pagina = barra;
  },

  /** Il modello della chat finto, che risponde `testo` subito: si misura Filo, non la rete. */
  async modelloFinto(ctx, { testo = 'Ecco la risposta, con **un grassetto** e un elenco:\n\n- uno\n- due' } = {}) {
    await modelloFinto(ctx.app, [{ text: testo }]);
  },

  /** Invio in chat dalla home, finché la risposta è finita e l'interfaccia pronta. */
  async chat(ctx, { testo = 'Come sta andando?' } = {}) {
    const p = ctx.pagina;
    const prima = await p.locator('.dash-bubble-filo').count();
    await p.locator('#input').fill(testo);
    await p.locator('#sendBtn').click({ timeout: TETTO });
    await p.waitForFunction((n) => document.querySelectorAll('.dash-bubble-filo:not(.dash-bubble-streaming):not(.dash-bubble-pending)').length > n, prima, { timeout: TETTO, polling: 'raf' });
  },

  /** Ferma per `ms`: un riposo voluto fra due passi. */
  async riposo(_ctx, { ms = 500 } = {}) { await pausa(ms); },
};

export const NOMI_DEI_PASSI = Object.freeze(Object.keys(PASSI));
