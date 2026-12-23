// I passi con cui si scrivono gli scenari del banco (tests/banco/scenari.json): uno scenario nuovo li combina senza
// codice, un passo nuovo si aggiunge qui. Ogni passo finisce quando l'utente vedrebbe il suo effetto.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { electron } from '../helpers/electronAlTurno.mjs';
import { argomentiScala } from '../helpers/scala.mjs';
import { primaFinestra } from '../helpers/primaFinestra.mjs';
import { chiudiApp } from '../fixtures/electron.mjs';
import { paginaDellaScheda } from '../helpers/schede.mjs';
import { chiavi, sigillatore } from '../helpers/busteFinte.mjs';
import { modelloFinto } from '../helpers/chatFinta.mjs';
import { stratoAperto, menuAperto } from '../helpers/menuContestuale.mjs';
import { menuAperto as menuDellaBarra, pannelloFermo } from '../helpers/barra.mjs';
import { copiaDelModello } from './profilo.mjs';

const TETTO = 60_000;
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const quantile = (valori, q) => { const v = [...valori].sort((a, b) => a - b); return v.length ? Math.round(v[Math.min(v.length - 1, Math.floor(q * v.length))] * 10) / 10 : NaN; };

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

// Un clic vero nella scheda attiva, mandato dal processo principale: per Playwright una pagina il cui processo si è
// chiuso resta morta, anche dopo che la scheda ferma si è ricaricata.
async function clicNellaScheda(ctx, { bottone = 'left', selettore, x = 200, y = 200 }) {
  const nellaScheda = (fn, dati) => ctx.app.evaluate(async ({ BrowserWindow }, { corpo, d }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    const wc = tm.tabs.find((t) => t.id === tm.activeId).view.webContents;
    return new Function('wc', 'd', `return (${corpo})(wc, d)`)(wc, d);
  }, { corpo: String(fn), d: dati });
  await finche(() => nellaScheda((wc) => !wc.isCrashed() && !wc.isLoading()), 'la scheda attiva non ha finito di caricarsi');
  const punto = selettore ? await nellaScheda((wc, sel) => wc.executeJavaScript(`(() => {
    const a = document.querySelector(${JSON.stringify(sel)}); a.scrollIntoView({ block: 'nearest' });
    const r = a.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), meta: a.href };
  })()`), selettore) : { x, y };
  await nellaScheda((wc, d) => {
    wc.focus();
    for (const type of ['mouseMove', 'mouseDown', 'mouseUp']) wc.sendInputEvent({ type, x: d.x, y: d.y, button: d.bottone, clickCount: 1 });
  }, { ...punto, bottone });
  if (punto.meta) await finche(() => nellaScheda((wc, meta) => wc.getURL() === meta && !wc.isLoading(), punto.meta), `il clic non ha portato a ${punto.meta}`);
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
  async avvio(ctx, { stesso = false } = {}) {
    if (!stesso) ctx.userData = copiaDelModello(ctx.modello);
    ctx.app = await electron.launch({
      args: [...argomentiScala, '.'],
      cwd: ctx.radiceApp,
      env: {
        ...process.env, FILO_USER_DATA: ctx.userData, FILO_DOWNLOAD_DIR: join(ctx.userData, 'downloads'),
        NODE_ENV: 'test', FILO_BANCO: '1', ...(ctx.ambiente || {}),
      },
    });
    ctx.shell = await primaFinestra(ctx.app);
    const s = await schedePronte(ctx.app);
    ctx.pagina = await paginaDi(ctx, s.attiva, 'filo://newtab');
    await ctx.pagina.locator('#input').waitFor({ state: 'visible', timeout: TETTO });
    ctx.home = ctx.pagina;
    // Nel pacchetto che ha l'utente i preload sono già composti; da sorgente li compone il primo che li chiede, e quei
    // 60 ms cadevano nel primo tasto destro.
    await ctx.app.evaluate(({ app }) => {
      const P = process.getBuiltinModule('node:module').createRequire(`${app.getAppPath()}/`)('./src/main/preloadPacchetto.js');
      for (const ingresso of Object.keys(P.PACCHETTI || {})) P.percorsoDelPreload(ingresso);
    });
  },

  /** Filo chiuso e riaperto sullo stesso profilo, con quello che la Gestione ha scritto su disco. */
  async riavvio(ctx) {
    await finche(() => ['gestione-lista', 'gestione-chiaro'].every((n) => readdirSync(ctx.userData).some((f) => f.startsWith(n))), 'la copia della lista non è arrivata su disco');
    await ctx.app.evaluate(() => globalThis.__filoChiaroGestione.scritto());
    await chiudiApp(ctx.app);
    // Le schede del modello: con la Gestione fra quelle riaperte la lista si caricherebbe prima del gesto.
    const mio = join(ctx.userData, 'storage.json');
    const dati = JSON.parse(readFileSync(mio, 'utf8'));
    dati.sn_open_tabs = JSON.parse(readFileSync(join(ctx.modello, 'storage.json'), 'utf8')).sn_open_tabs;
    writeFileSync(mio, JSON.stringify(dati));
    await PASSI.avvio(ctx, { stesso: true });
  },

  /** Una scheda nuova su `indirizzo`, finché `pronta` (un selettore) si vede. */
  async apri(ctx, { indirizzo, pronta }) {
    // L'inizio si segna dove parte la richiesta: qui non c'è un clic.
    const aperta = await ctx.shell.evaluate((u) => { window.__bancoInizio ??= performance.timeOrigin + performance.now(); return window.filoShell.tabs.open(u); }, indirizzo);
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

  /** Il menu di un tasto della barra (`tasto`) o il tasto destro su un'icona della barra laterale (`icona`) aperto, col
   * puntatore fermo su `voce` per `sosta` ms: il tempo di chi mira e clicca. */
  async sopraVoce(ctx, { voce, tasto = 'nav-apps', icona, sosta = 300 }) {
    if (icona) {
      // Senza il puntatore dentro la barra può richiudersi prima del clic: si riapre.
      const clic = async () => {
        await PASSI.barraLaterale(ctx);
        await pannelloFermo(ctx.pagina);
        await ctx.pagina.locator(`#fisse .ico[data-comando="${icona}"]`).click({ button: 'right', timeout: 5000 });
      };
      await clic().catch(clic);
      ctx.pagina = ctx.home;
    } else await ctx.shell.evaluate((id) => document.getElementById(id).click(), tasto);
    await finche(async () => { ctx.menu = await menuDellaBarra(ctx.app); return ctx.menu; }, `il menu con «${voce}» non si è aperto`);
    ctx.voce = ctx.menu.locator('button.item', { hasText: voce });
    ctx.mira = async () => {
      const { x, y, width, height } = await ctx.voce.boundingBox();
      await ctx.menu.mouse.move(x + width / 2, y + height / 2, { steps: 3 });
      await pausa(sosta);
    };
  },

  /** Clic sulla voce del menu aperto, finché la sua pagina è davanti e piena. */
  async scegliVoce(ctx, { voce, indirizzo, pronta }) {
    await ctx.menu.evaluate(() => { window.addEventListener('pointerdown', (e) => { window.__bancoGiu = performance.timeOrigin + e.timeStamp; }, { capture: true }); });
    const { x, y, width, height } = await ctx.voce.boundingBox();
    await ctx.menu.mouse.move(x + width / 2, y + height / 2);
    await ctx.menu.mouse.down();
    await ctx.menu.mouse.up();
    ctx.inizioDelGesto = await ctx.menu.evaluate(() => window.__bancoGiu);
    const id = await finche(async () => { const s = await schedeNelMain(ctx.app); return s && await ctx.app.evaluate(({ BrowserWindow }, u) => { const T = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs; const t = T.tabs.find((q) => q.id === T.activeId); return t && t.url.startsWith(u) ? t.id : null; }, indirizzo); }, 'la voce non ha aperto la sua pagina');
    ctx.pagina = await paginaDi(ctx, id, indirizzo);
    await ctx.pagina.locator(pronta).first().waitFor({ state: 'visible', timeout: TETTO });
  },

  /** Il puntatore che si ferma sulla linguetta `indice` per `sosta` ms, subito prima del gesto. */
  async sopraScheda(ctx, { indice = 1, sosta = 300 }) {
    ctx.mira = async () => {
      const id = (await schedePronte(ctx.app)).ids[indice];
      await ctx.shell.locator(`.tab[data-id="${id}"]`).hover({ timeout: TETTO });
      await pausa(sosta);
    };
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
    const { selettore = '#input', testo, attendi, ritmo = 0 } = a;
    const p = dove(ctx, a);
    await p.locator(selettore).first().click({ timeout: TETTO });
    await p.keyboard.type(String(testo || ''), { delay: ritmo });
    if (attendi) await p.locator(attendi).first().waitFor({ state: 'visible', timeout: TETTO });
  },

  /** La barra laterale aperta col suo motivo, finché il suo pannello ha le icone. */
  async barraLaterale(ctx, { motivo = 'clic' } = {}) {
    ctx.inizioDelGesto = await ctx.app.evaluate(({ BrowserWindow }, m) => {
      const ora = Date.now();
      BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.barra.apri(m);
      return ora;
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
    // Dove va il tempo prima di chiamare il modello, in ms dall'invio: finisce nel registro della corsa.
    await ctx.app.evaluate(({ app }) => {
      const A = {};
      globalThis.__bancoAttese = A;
      const segna = (o, f, nome) => {
        const vero = o[f];
        o[f] = async (...a) => { A[`${nome}Da`] = Date.now(); const r = await vero.apply(o, a); A[`${nome}A`] = Date.now(); if (r && r.attese) Object.assign(A, r.attese); return r; };
      };
      segna(globalThis.SN_FILO_STATE, 'assemble', 'stato');
      segna(globalThis.SN_FX, 'get', 'cambi');
      segna(process.getBuiltinModule('node:module').createRequire(`${app.getAppPath()}/`)('./src/main/services/pavimentoIsolato.js'), 'oscuraTutto', 'filtro');
      segna(globalThis.SN_PROVIDERS, 'streamCompleteWithFallback', 'modello');
    });
    ctx.attese = async () => {
      const a = await ctx.app.evaluate(() => globalThis.__bancoAttese || {});
      return Object.fromEntries(Object.entries(a).map(([k, t]) => [k, /(Da|A)$/.test(k) ? t - ctx.inviato : t]));
    };
  },

  /** Invio in chat dalla home, finché la risposta è finita e l'interfaccia pronta. */
  async chat(ctx, { testo = 'Come sta andando?' } = {}) {
    const p = ctx.pagina;
    const prima = await p.locator('.dash-bubble-filo').count();
    // Vuoto: manda quello che c'è già scritto.
    if (testo) await p.locator('#input').fill(testo);
    ctx.inviato = Date.now();
    await p.locator('#sendBtn').click({ timeout: TETTO });
    await p.waitForFunction((n) => document.querySelectorAll('.dash-bubble-filo:not(.dash-bubble-streaming):not(.dash-bubble-pending)').length > n, prima, { timeout: TETTO, polling: 'raf' });
  },

  /** Scrive `testo` al ritmo di una persona e misura ogni tasto dentro la pagina: dall'evento al frame che lo mostra. */
  async scriviMisurato(ctx, a) {
    const { selettore = '#input', testo } = a;
    const p = dove(ctx, a);
    await p.locator(selettore).first().click({ timeout: TETTO });
    await p.evaluate(() => {
      const tempi = window.__bancoTasti = [];
      const segna = (e) => requestAnimationFrame(() => { const m = new MessageChannel(); m.port1.onmessage = () => tempi.push(performance.now() - e.timeStamp); m.port2.postMessage(0); });
      window.addEventListener('keydown', segna, { capture: true });
      window.__bancoTastiVia = () => window.removeEventListener('keydown', segna, { capture: true });
    });
    await p.keyboard.type(testo, { delay: 45 });
    await finche(() => p.evaluate((n) => window.__bancoTasti.length >= n, testo.length), 'un tasto non è arrivato alla pagina');
    const tempi = await p.evaluate(() => { window.__bancoTastiVia(); return window.__bancoTasti; });
    ctx.misure = { ...ctx.misure, tastoMs: quantile(tempi, 0.5), tastoLentoMs: quantile(tempi, 0.95) };
  },

  /** Scorre la pagina con la rotella, `scatti` da `pixel`, e misura dentro la pagina l'attesa fra due frame. */
  async scorriMisurato(ctx, { scatti = 60, pixel = 120, x = 300, y = 300 } = {}) {
    const p = ctx.pagina;
    await p.mouse.move(x, y);
    await p.evaluate(() => {
      const f = window.__bancoFrame = [];
      let prima = null;
      const giro = (t) => { if (prima != null) f.push(t - prima); prima = t; window.__bancoGiro = requestAnimationFrame(giro); };
      window.__bancoGiro = requestAnimationFrame(giro);
    });
    const da = await p.evaluate(() => window.scrollY);
    for (let i = 0; i < scatti; i += 1) { await p.mouse.wheel(0, pixel); await pausa(16); }
    const frame = await p.evaluate(() => { cancelAnimationFrame(window.__bancoGiro); return window.__bancoFrame; });
    if (!((await p.evaluate(() => window.scrollY)) > da + pixel)) throw new Error('banco: la pagina non è scorsa');
    ctx.misure = { ...ctx.misure, frameLentoMs: quantile(frame, 0.95) };
  },

  /** La scheda corrente su un'altra pagina del server del banco (`percorso`), caricata. */
  async vai(ctx, { percorso }) {
    const url = new URL(percorso, ctx.pagina.url()).href;
    await ctx.pagina.goto(url, { waitUntil: 'load', timeout: TETTO });
  },

  /** Clic su un collegamento della pagina, finché la pagina nuova è caricata. */
  async seguiCollegamento(ctx, { selettore = 'nav a' } = {}) {
    const p = ctx.pagina;
    const meta = await p.locator(selettore).first().evaluate((a) => a.href);
    await p.locator(selettore).first().click({ timeout: TETTO });
    await p.waitForURL(meta, { waitUntil: 'load', timeout: TETTO });
  },

  /** Ore d'uso in fretta: altre `schede` aperte, poi `giri` su tutte, col tasto destro e con pagine cambiate. */
  async usoLungo(ctx, { schede = 20, giri = 2 } = {}) {
    const n = (await schedePronte(ctx.app)).ids.length;
    await PASSI.cambiaScheda(ctx, { indice: 1 });
    const origine = new URL(ctx.pagina.url()).origin;
    for (let i = 0; i < schede; i += 1) await PASSI.apri(ctx, { indirizzo: `${origine}/pagina-${20 + i}`, pronta: 'h1' });
    for (let g = 0; g < giri; g += 1) {
      for (let i = 1; i < n + schede; i += 1) {
        await PASSI.cambiaScheda(ctx, { indice: i });
        if (i % 4 === 0) {
          await clicNellaScheda(ctx, { bottone: 'right' });
          ctx.strato = await finche(() => stratoAperto(ctx.app), 'il menu del tasto destro non si è aperto');
          await PASSI.chiudiMenuPagina(ctx);
        }
        if (i % 5 === 0) await clicNellaScheda(ctx, { selettore: 'nav a' });
      }
      for (const [indirizzo, pronta] of [['filo://downloads/downloads.html', '.dl-item'], ['filo://history/history.html', '.sn-history-item'], ['filo://preferences/preferences.html', '#sec-lettura']]) {
        await PASSI.apri(ctx, { indirizzo, pronta });
        await PASSI.chiudiScheda(ctx);
      }
    }
    await PASSI.cambiaScheda(ctx, { indice: 0 });
  },

  /** Le schede usate in fretta diventano usate nell'arco di una giornata: una ogni `minuti`, l'ultima adesso. */
  async passanoLeOre(ctx, { minuti = 10 } = {}) {
    await ctx.app.evaluate(({ BrowserWindow }, ogni) => {
      for (const w of BrowserWindow.getAllWindows()) {
        const tm = w._filoTabs;
        if (!tm) continue;
        const dietro = tm.tabs.filter((t) => t.id !== tm.activeId).sort((a, b) => (b.lastActiveAt || 0) - (a.lastActiveAt || 0));
        dietro.forEach((t, i) => {
          t.lastActiveAt = Date.now() - (i + 1) * ogni * 60_000;
          t.lastInteractionAt = t.lastActiveAt;
          if (t._lasciataAlle) t._lasciataAlle = t.lastActiveAt;
        });
      }
    }, minuti);
    // Il giro che guarda le schede ferme passa ogni mezzo minuto.
    await pausa(33_000);
  },

  /** Un foglio dell'editor con `paragrafi` paragrafi già scritti. */
  async foglioPieno(ctx, { paragrafi = 120 } = {}) {
    const doc = ctx.pagina.locator('#doc');
    await doc.click({ timeout: TETTO });
    await doc.evaluate((el, n) => {
      const testo = Array.from({ length: n }, (_, i) => `Paragrafo ${i + 1}: una frase di prova abbastanza lunga da occupare due righe del foglio, con qualche parola qualunque.`).join('\n');
      document.execCommand('insertText', false, testo);
      el.scrollTop = 0;
    }, paragrafi);
    await ctx.pagina.keyboard.press('ControlOrMeta+End');
  },

  /** Ferma per `ms`: un riposo voluto fra due passi. */
  async riposo(_ctx, { ms = 500 } = {}) { await pausa(ms); },
};

export const NOMI_DEI_PASSI = Object.freeze(Object.keys(PASSI));
