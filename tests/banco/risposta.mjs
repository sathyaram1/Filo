// La risposta di un gesto misurata DENTRO Filo: dall'evento del mouse o del tasto, com'è arrivato alla pagina, al frame
// che ne mostra l'effetto. Il tempo intero del passo comprende Playwright che si prepara a cliccare e poi interroga
// l'app: sul cambio di scheda erano 330 ms su 390, e un miglioramento di Filo non si vedeva.

import { MENU_NELLO_STRATO } from '../helpers/menuContestuale.mjs';

// Dopo quale passo si guarda cosa. `attiva`: la scheda che `activate` porta davanti. `in`: una pagina che c'è già, per
// indirizzo ('' è la scheda corrente). `nuova`: il documento che nasce dal gesto, per indirizzo.
const EFFETTI = {
  apri: (a) => ({ nuova: a.indirizzo.split('/').slice(0, 3).join('/'), selettore: a.pronta }),
  schedaNuova: () => ({ attiva: true, nuova: 'filo://newtab', selettore: '#input' }),
  scegliVoce: (a) => ({ attiva: true, nuova: a.indirizzo.split('/').slice(0, 3).join('/'), selettore: a.pronta }),
  cambiaScheda: () => ({ attiva: true }),
  chiudiScheda: () => ({ attiva: true }),
  menuPagina: () => MENU_NELLO_STRATO,
  // Il primo indirizzo è quello delle versioni di confronto più vecchie.
  menuScheda: () => ({ in: ['data:text/html', 'filo://shell/menu.html'], selettore: '.menu' }),
  barraLaterale: () => ({ in: 'filo://shell/barra.html', selettore: '#nav .ico' }),
  chat: () => ({ in: '', selettore: '.dash-bubble-filo:not(.dash-bubble-streaming):not(.dash-bubble-pending)' }),
  scrivi: (a) => ({ in: '', selettore: a.attendi }),
  clic: () => ({ in: '' }),
  seguiCollegamento: () => ({ nuova: 'http://127.0.0.1', selettore: 'h1' }),
};

// Gira nella pagina: il primo frame in cui `selettore` si vede. L'ora è quella dell'orologio, uguale in ogni processo.
function guardia({ inizia = '', selettore }) {
  if (inizia && !location.href.startsWith(inizia)) return;
  window.__bancoFine = null;
  const siVede = () => {
    if (!innerWidth || !innerHeight) return false;
    for (const el of document.querySelectorAll(selettore)) if (el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden') return true;
    return false;
  };
  const giro = () => {
    if (window.__bancoFine != null) return;
    if (!siVede()) { requestAnimationFrame(giro); return; }
    const m = new MessageChannel();
    m.port1.onmessage = () => { window.__bancoFine = performance.timeOrigin + performance.now(); };
    m.port2.postMessage(0);
  };
  requestAnimationFrame(giro);
}

function segnaInizio() {
  window.__bancoInizio = null;
  // Un gesto che cambia pagina si porta via `window`: l'ora resta nella memoria della scheda.
  const tieni = (v) => { try { if (v == null) sessionStorage.removeItem('__bancoInizio'); else sessionStorage.setItem('__bancoInizio', v); } catch (_) {} };
  tieni(null);
  const segna = (e) => { if (e.isTrusted && window.__bancoInizio == null) tieni(window.__bancoInizio = performance.timeOrigin + e.timeStamp); };
  for (const t of ['pointerdown', 'keydown']) window.addEventListener(t, segna, { capture: true });
}

/** Prima del gesto: chi segna l'inizio e chi guarda l'effetto. `effetto`: il selettore dello scenario, se il passo non lo sa. */
export async function armaRisposta(ctx, scenario) {
  const primo = scenario.gesto[0];
  const e = EFFETTI[primo.passo]?.(primo);
  if (!e || !ctx.app) return null;
  if (scenario.effetto) e.selettore = scenario.effetto;
  if (!e.attiva && !e.selettore) return null;
  for (const p of new Set([ctx.shell, ctx.pagina])) await p.evaluate(segnaInizio);
  if (e.nuova) {
    const che = { inizia: e.nuova, selettore: e.selettore };
    // Sul contesto vale per le pagine che nasceranno; una scheda a riposo lo fa fallire prima di averle passate tutte,
    // e la vista già nata che diventerà la pagina del gesto resterebbe senza.
    const aRiposo = (err) => { if (!/crashed|closed/i.test(String(err?.message))) throw err; };
    // Una scheda che si spegne mentre le si parla non risponde mai, nemmeno con un errore: si passa oltre.
    const oppure = (p) => { let t; return Promise.race([p.catch(aRiposo), new Promise((r) => { t = setTimeout(r, 3000); })]).finally(() => clearTimeout(t)); };
    await oppure(ctx.app.context().addInitScript(guardia, che));
    await Promise.all(ctx.app.windows().map((w) => oppure(w.addInitScript(guardia, che))));
  }
  const dove = e.in === '' ? ctx.pagina : e.in ? ctx.app.windows().filter((w) => [e.in].flat().some((i) => w.url().startsWith(i))) : null;
  // Una pagina preparata nasce prima del gesto. Ancora a metà la guarda il suo documento; già disegnata, dietro, darebbe un
  // effetto prima del gesto (la riserva della scheda nuova segnava -58 ms): lì conta il primo frame dopo che va davanti.
  const nateDietro = e.nuova && e.attiva ? ctx.app.windows().filter((w) => w !== ctx.pagina && w.url().startsWith(e.nuova)) : [];
  const pronte = [];
  for (const p of nateDietro) if (!await p.evaluate((s) => document.readyState === 'complete' && !!document.querySelector(s), e.selettore)) pronte.push(p);
  const guardate = [...[dove || []].flat(), ...pronte];
  for (const p of guardate) await p.evaluate(guardia, { selettore: e.selettore });
  if (e.attiva) {
    await ctx.app.evaluate(({ BrowserWindow }, { nuova }) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
      const vera = tm.activate;
      // Chiesto alla cornice e non alla pagina: `webContents.executeJavaScript` aspetta la fine del caricamento, cioè dopo
      // che il contenuto si vede. Un documento ancora vuoto o a metà risponde null.
      const frame = (wc) => wc.mainFrame.executeJavaScript('document.readyState === "loading" || location.href === "about:blank" ? null : new Promise((r) => requestAnimationFrame(() => { const m = new MessageChannel(); m.port1.onmessage = () => r(performance.timeOrigin + performance.now()); m.port2.postMessage(0); }))').catch(() => null);
      // Una scheda che si ricarica (era a riposo) risponde quando il suo contenuto è tornato, e può esserlo già al clic:
      // si chiede subito e a ogni documento pronto. Un processo spento non risponde mai, quindi c'è un tetto.
      const primoFrame = (wc) => new Promise((ok) => {
        const prova = () => frame(wc).then((t) => { if (t) ok(t); });
        wc.on('dom-ready', prova);
        prova();
        setTimeout(ok, 30_000, null);
      });
      globalThis.__bancoAttivata = null;
      tm.activate = function attiva(id, ...resto) {
        const r = vera.call(this, id, ...resto);
        const wc = this.tabs.find((t) => t.id === id)?.view.webContents;
        if (!wc || globalThis.__bancoAttivata != null) return r;
        // Una pagina che sta ancora nascendo la guarda chi si è messo nel suo documento.
        if (!nuova || !wc.isLoading()) globalThis.__bancoAttivata = primoFrame(wc);
        return r;
      };
      // Una pagina già disegnata dietro non passa da `activate`: va davanti quando la sua vista si mostra.
      const segui = (vista) => {
        const mostra = vista.setVisible.bind(vista);
        vista.setVisible = (v) => { mostra(v); if (v && globalThis.__bancoAttivata == null) globalThis.__bancoAttivata = primoFrame(vista.webContents); };
        return vista;
      };
      if (nuova) {
        for (const vista of [tm.riserva?.vista, tm.preparata?.vista, tm.processoPronto?.vista]) if (vista) segui(vista);
        const crea = tm._makeView.bind(tm);
        tm._makeView = (...a) => segui(crea(...a));
      }
    }, { nuova: !!e.nuova });
  }
  return { e, sorgenti: [ctx.shell, ctx.pagina], dove: guardate };
}

// Dove va il tempo di una pagina nuova, in ms dal gesto. Solo stampato: non entra nei numeri confrontati.
async function stampaTappe(pagina, inizio, fine) {
  const t = await pagina.evaluate(() => {
    const n = performance.getEntriesByType('navigation')[0];
    const o = performance.timeOrigin;
    const segni = Object.fromEntries(performance.getEntriesByType('mark').filter((m) => m.name.startsWith('filo:')).map((m) => [m.name.slice(5), o + m.startTime]));
    return { parte: o, risposta: o + n.responseStart, html: o + n.responseEnd, letta: o + n.domInteractive, script: o + n.domContentLoadedEventEnd, disegno: o + (performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? NaN), ...segni };
  }).catch(() => null);
  if (t) console.log(`[banco] tappe della pagina, ms dal gesto: ${JSON.stringify({ ...Object.fromEntries(Object.entries(t).map(([k, v]) => [k, Math.round(v - inizio)])), effetto: Math.round(fine - inizio) })}`);
}

/** Dopo il gesto: i millisecondi fra l'inizio e l'effetto. Un effetto atteso e non visto è un errore, non un numero che manca. */
export async function leggiRisposta(ctx, arma) {
  if (!arma) return {};
  const numeri = async (pagine, chiave) => (await Promise.all(pagine.map((p) => p.evaluate((k) => { try { return window[k] ?? (Number(sessionStorage.getItem(k)) || null); } catch (_) { return window[k] ?? null; } }, chiave).catch(() => null)))).filter(Number.isFinite);
  const inizi = [...await numeri(arma.sorgenti, '__bancoInizio'), ...(Number.isFinite(ctx.inizioDelGesto) ? [ctx.inizioDelGesto] : [])];
  // Disegnata dietro prima del gesto, una pagina preparata non ne è l'effetto: conta quando va davanti.
  const fini = (await numeri([...arma.dove, ctx.pagina], '__bancoFine')).filter((t) => !arma.e.attiva || !inizi.length || t >= Math.min(...inizi));
  if (!fini.length && arma.e.attiva) { const t = await ctx.app.evaluate(() => globalThis.__bancoAttivata); if (Number.isFinite(t)) fini.push(t); }
  if (!inizi.length || !fini.length) throw new Error(`banco: la risposta del gesto non si misura (inizi ${inizi.length}, effetti ${fini.length})`);
  if (arma.e.nuova && inizi.length && fini.length) await stampaTappe(ctx.pagina, Math.min(...inizi), Math.min(...fini));
  return { rispostaMs: Math.round((Math.min(...fini) - Math.min(...inizi)) * 10) / 10 };
}

/** L'avvio: dalla nascita del processo a quando la home è disegnata e la finestra può comparire, cioè a barra caricata. */
export async function rispostaDellAvvio(ctx) {
  const nato = await ctx.app.evaluate(() => process.getCreationTime());
  const vista = await ctx.home.evaluate(() => new Promise((ok) => {
    const o = new PerformanceObserver((l) => { const e = l.getEntriesByName('first-contentful-paint')[0]; if (e) ok(performance.timeOrigin + e.startTime); });
    o.observe({ type: 'paint', buffered: true });
    setTimeout(() => ok(null), 5000);
  }));
  const barra = await ctx.shell.evaluate(() => { const n = performance.getEntriesByType('navigation')[0]; return n && n.loadEventEnd ? performance.timeOrigin + n.loadEventEnd : null; });
  if (!nato || !vista || !barra) throw new Error('banco: la risposta dell\'avvio non si misura');
  const dallaNascita = (t) => (t ? Math.round(t - nato) : null);
  const nav = (p) => p.evaluate(() => { const n = performance.getEntriesByType('navigation')[0]; const o = performance.timeOrigin; return { parte: o, html: o + n.responseEnd, script: o + n.domContentLoadedEventStart, carica: o + n.loadEventEnd }; });
  const [main, h, b] = [await ctx.app.evaluate(() => ({ ...globalThis.__filoAvvio })), await nav(ctx.home), await nav(ctx.shell)];
  const tappe = { finestra: dallaNascita(main.finestra), msModuli: main.msModuli, pronti: dallaNascita(main.pronti) };
  for (const [nome, v] of [['home', h], ['barra', b]]) for (const [k, t] of Object.entries(v)) tappe[`${nome}_${k}`] = dallaNascita(t);
  tappe.home_disegnata = dallaNascita(vista);
  console.log(`[banco] tappe dell'avvio, ms dalla nascita: ${JSON.stringify(tappe)}`);
  return { rispostaMs: Math.round((Math.max(vista, barra) - nato) * 10) / 10 };
}
