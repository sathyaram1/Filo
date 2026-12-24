// La corsa del banco delle prestazioni (#3182): ogni scenario di scenari.json su un albero (due passate) o su due
// alternati, ogni ripetizione su un Filo nuovo col profilo finto. La lancia scripts/banco.mjs con l'ambiente BANCO_*;
// i numeri e le regole stanno in scripts/lib/banco.mjs.
import { test } from '@playwright/test';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chiudiApp } from '../fixtures/electron.mjs';
import { apriEChiudi, quiete, schedeCaricate, usatoDa } from './comuni.mjs';
import { erroriScenari, scegliScenari, parteDegliScenari, bastano, riassumiScenario, dividiMessaggi, RIPETIZIONI } from '../../scripts/lib/banco.mjs';
import { PASSI, NOMI_DEI_PASSI } from './passi.mjs';
import { armaRisposta, leggiRisposta, rispostaDellAvvio } from './risposta.mjs';
import { serverDellePagine, preparaModello, copiaDelModello, PROFILO } from './profilo.mjs';

const RADICE_APP = process.env.BANCO_APP || fileURLToPath(new URL('../..', import.meta.url));
const FILE_SCENARI = fileURLToPath(new URL('./scenari.json', import.meta.url));
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
let delTempo = [];
// Nessuna ripetizione sana ci arriva vicino: oltre, Filo o una sua pagina non risponde più, e senza tetto la corsa intera
// restava ferma fino a quello della macchina (due ore).
const TETTO_RIPETIZIONE_MS = 3 * 60_000;

// A riposo anche il DOM: un menu che si chiude con un'animazione toglie i suoi elementi qualche frame dopo.
async function domFermo(app) {
  const fine = Date.now() + 5000;
  let prima = await leggi(app);
  for (;;) {
    await pausa(250);
    const ora = await leggi(app);
    const conta = (s) => s.pagine.reduce((a, p) => a + p.nodi, 0);
    if (conta(ora) === conta(prima) || Date.now() > fine) return ora;
    prima = ora;
  }
}

// I processi a riposo: Chromium chiude il processo di una pagina lasciata, o ne prepara uno di scorta, qualche istante
// dopo la quiete dei messaggi; letti al primo colpo erano 30 o 31 nello stesso scenario.
async function processiFermi(app) {
  const leggiProcessi = () => app.evaluate(({ app: a }) => a.getAppMetrics().map((m) => ({ kb: m.memory.workingSetSize, soloSuaKB: m.memory.privateBytes, tipo: m.type })));
  const fine = Date.now() + 8000;
  let ora = await leggiProcessi();
  let fermoDa = Date.now();
  while (Date.now() < fine && Date.now() - fermoDa < 1500) {
    await pausa(250);
    const dopo = await leggiProcessi();
    if (dopo.length !== ora.length) fermoDa = Date.now();
    ora = dopo;
  }
  return ora;
}

function ripetizioni() {
  const [min, max] = String(process.env.BANCO_RIPETIZIONI || '').split(',').map(Number);
  return { ...RIPETIZIONI, ...(min > 0 ? { min } : {}), ...(max >= (min || 1) ? { max } : min > 0 ? { max: Math.max(min, RIPETIZIONI.max) } : {}) };
}

const leggi = (app) => app.evaluate(() => globalThis.__filoMisure.leggi());

// I contatori di una pagina ripartono quando lei cambia documento: un valore sceso è tutto del gesto.
function deltaPagine(prima, dopo, chiave) {
  const vecchie = new Map((prima?.pagine || []).map((p) => [p.id, p]));
  let somma = 0;
  for (const p of dopo.pagine) {
    const v = vecchie.get(p.id);
    const d = v && p[chiave] >= v[chiave] ? p[chiave] - v[chiave] : p[chiave];
    somma += d;
  }
  return somma;
}

const somma = (s, k) => s.pagine.reduce((a, p) => a + p[k], 0);

// La chiusura forzata libera quasi ogni attesa; una nascita di Filo che non finisce no, e la corsa passa oltre lo stesso.
function ripetizione(...a) {
  let scaduto;
  const oltre = new Promise((_, no) => { scaduto = setTimeout(() => no(new Error(`appesa oltre ${TETTO_RIPETIZIONE_MS / 60_000} minuti, e chiudere Filo non l'ha liberata`)), TETTO_RIPETIZIONE_MS + 60_000); });
  return Promise.race([unaRipetizione(...a), oltre]).finally(() => clearTimeout(scaduto));
}

async function unaRipetizione(scenario, modello, radiceApp) {
  const ctx = { modello, radiceApp, ambiente: scenario.ambiente };
  let appesa = false;
  let fase = 'nascita';
  const tetto = setTimeout(async () => {
    const vivo = ctx.app && await Promise.race([ctx.app.evaluate(() => true).catch(() => false), pausa(5000).then(() => false)]);
    appesa = `appesa oltre ${TETTO_RIPETIZIONE_MS / 60_000} minuti in «${fase}», il processo principale ${vivo ? 'risponde' : 'non risponde'}`;
    const schede = vivo && await Promise.race([ctx.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoTabs).flatMap((w) => w._filoTabs.tabs.map((t) => {
      const wc = t.view?.webContents;
      return `${t.id === w._filoTabs.activeId ? '*' : ''}${t._riposa ? 'dorme' : 'sveglia'}${wc?.isLoading?.() ? ' carica' : ''} ${wc?.getOSProcessId?.() || 0} ${t.url}`;
    }))).catch(String), pausa(5000).then(() => 'non detto')]);
    // Si scrive subito: se nemmeno la chiusura libera l'attesa, il messaggio qui sotto non arriva.
    console.log(`[banco] ${scenario.nome}: ${appesa}; schede: ${JSON.stringify(schede)}`);
    if (ctx.app) chiudiApp(ctx.app);
  }, TETTO_RIPETIZIONE_MS);
  try {
    if (process.env.CI) console.log(`[banco] nasce ${scenario.nome}`);
    let s0 = null;
    for (const p of scenario.prima || []) { fase = p.passo; await PASSI[p.passo](ctx, p); }
    fase = 'quiete prima';
    let ferma = true;
    if (ctx.app) { if (!scenario.subito) { await schedeCaricate(ctx.app); ferma = await quiete(ctx.app); } s0 = await leggi(ctx.app); }
    fase = 'preparazione della risposta';
    const arma = await armaRisposta(ctx, scenario);
    // La mira (puntatore fermo prima del clic) va qui: con le attese di sopra in mezzo Filo avrebbe tempo che l'utente non gli dà.
    if (ctx.mira) await ctx.mira().catch(async (e) => { throw new Error(`${String(e.message).split('\n')[0]} DIARIO ${JSON.stringify(await ctx.app.evaluate(() => globalThis.__diarioMenu))}`); });
    const t0 = performance.now();
    for (const p of scenario.gesto) { fase = p.passo; await PASSI[p.passo](ctx, p); }
    // Il gesto è finito quando il suo effetto è disegnato: due frame dopo l'ultima condizione.
    await ctx.pagina.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))).catch(() => {});
    const tempoMs = performance.now() - t0;
    fase = 'lettura della risposta';
    Object.assign(ctx.misure ??= {}, arma ? await leggiRisposta(ctx, arma) : scenario.gesto[0].passo === 'avvio' ? await rispostaDellAvvio(ctx) : {});
    if (ctx.attese) console.log(`[banco] attese del turno: ${JSON.stringify(await ctx.attese())}`);
    fase = 'quiete dopo';
    await schedeCaricate(ctx.app);
    ferma = (await quiete(ctx.app)) && ferma;
    const s1 = await leggi(ctx.app);
    // Quella che ha chi usa Filo: la raccolta qui sotto libera anche ciò che da solo resterebbe occupato.
    fase = 'memoria viva';
    const vivi = await processiFermi(ctx.app);
    fase = 'raccolta della memoria';
    await ctx.app.evaluate(() => globalThis.__filoMisure.raccogli());
    fase = 'pagine ferme';
    const s2 = await domFermo(ctx.app);
    fase = 'processi fermi';
    const processi = await processiFermi(ctx.app);
    const z = s0 || { richieste: 0, byteScript: 0, byteCss: 0, mainCpuMs: 0, canali: {} };
    const canali = Object.fromEntries(Object.entries(s1.canali).map(([k, v]) => [k, v - (z.canali[k] || 0)]).filter(([, v]) => v));
    return {
      richieste: s1.richieste - z.richieste,
      byteScript: s1.byteScript - z.byteScript,
      byteCss: s1.byteCss - z.byteCss,
      ...dividiMessaggi(canali, delTempo),
      nodi: somma(s2, 'nodi'),
      layout: deltaPagine(s0, s1, 'layout'),
      stili: deltaPagine(s0, s1, 'stili'),
      lunghe: deltaPagine(s0, s1, 'lunghe'),
      tempoMs: Math.round(tempoMs * 10) / 10,
      ...ctx.misure,
      scriptMs: Math.round(deltaPagine(s0, s1, 'scriptMs') * 10) / 10,
      mainCpuMs: Math.round(s1.mainCpuMs - z.mainCpuMs),
      heapPagineKB: Math.round(somma(s2, 'heap') / 1024),
      heapMainKB: Math.round(s2.mainHeap / 1024),
      memoriaKB: processi.reduce((a, p) => a + p.kb, 0),
      // La somma sopra conta le pagine condivise una volta per processo; questa no. La dà solo Windows.
      ...(processi.every((p) => p.soloSuaKB > 0) ? { memoriaPrivataKB: processi.reduce((a, p) => a + p.soloSuaKB, 0) } : {}),
      memoriaVivaKB: vivi.reduce((a, p) => a + p.kb, 0),
      mainVivoKB: vivi.find((p) => p.tipo === 'Browser')?.kb || 0,
      processi: processi.length,
      // Come i canali per i messaggi: dice quale processo è in più fra due ripetizioni.
      tipiProcessi: processi.reduce((t, p) => ({ ...t, [p.tipo]: (t[p.tipo] || 0) + 1 }), {}),
      // Senza quiete prima o dopo, i conteggi dipendono dall'attimo in cui si leggono: lo scenario va corretto.
      ferma,
      canali,
    };
  } catch (e) {
    throw appesa ? new Error(appesa) : e;
  } finally {
    clearTimeout(tetto);
    if (ctx.app && !globalThis.__sondato) { globalThis.__sondato = true; try { console.log('[banco] sonda: ' + JSON.stringify(await ctx.app.evaluate(async ({ app: x, BrowserWindow, WebContentsView, webContents }) => {
      const R = process.getBuiltinModule('node:module').createRequire(`${x.getAppPath()}/`);
      const M = R('./src/main/popup-menu.js');
      const m = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
      const aspetta = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
      const chi = () => `${BrowserWindow.getFocusedWindow()?.webContents.getURL()} | ${webContents.getFocusedWebContents()?.getURL()}`;
      const prova = async (nome, fn) => {
        m.focus(); await aspetta(400);
        M.showPopupMenu(m, [{ label: 'Voce', action: 'p' }], 40, 40, () => {});
        await aspetta(800);
        const prima = chi(); await fn(); await aspetta(600);
        const r = [nome, prima, chi(), !!M.menuAperto(m)];
        M.chiudiMenu(m); await aspetta(300); return r;
      };
      const out = [await prova('niente', async () => {})];
      for (const f of [true, false]) for (const v of [true, false]) {
        let w; out.push(await prova(`vista fuoco=${f} visibile=${v}`, async () => {
          w = new WebContentsView({ webPreferences: { focusOnNavigation: f } });
          w.setBounds({ x: 0, y: 100, width: 500, height: 400 }); w.setVisible(v); m.contentView.addChildView(w);
          await w.webContents.loadURL('data:text/html,<title>nuova</title>ciao');
        }));
        out.push(await prova(`tolta fuoco=${f} visibile=${v}`, async () => { m.contentView.removeChildView(w); w.webContents.close(); }));
      }
      let b; out.push(await prova('finestra figlia nascosta', async () => { b = new BrowserWindow({ parent: m, show: false, frame: false, focusable: false }); await b.loadURL('data:text/html,ciao'); }));
      out.push(await prova('figlia distrutta', async () => { b.destroy(); }));
      const altra = m._filoTabs.tabs.find((t) => t.id !== m._filoTabs.activeId && t.view?.webContents);
      if (altra) out.push(await prova('scheda dietro ricaricata', async () => { altra.view.webContents.reload(); await aspetta(1500); }));
      const att = m._filoTabs.tabs.find((t) => t.id === m._filoTabs.activeId);
      if (att) out.push(await prova('scheda davanti ricaricata', async () => { att.view.webContents.reload(); await aspetta(1500); }));
      return out;
    }))); } catch (e) { console.log('[banco] sonda: ' + e.message); } }
    if (ctx.app) await chiudiApp(ctx.app);
    // Fuori da qui la corsa può fermarsi anche in un lavoro sincrono sul disco, che nessun tetto interrompe: si vede dove.
    if (process.env.CI) console.log(`[banco] chiusa, si pulisce (ultima fase: ${fase})`);
    if (ctx.userData) try { rmSync(ctx.userData, { recursive: true, force: true }); } catch (_) {}
  }
}

test('banco delle prestazioni', async () => {
  const inizio = Date.now();
  const dati = JSON.parse(readFileSync(FILE_SCENARI, 'utf8'));
  const errori = erroriScenari(dati, NOMI_DEI_PASSI);
  if (errori.length) throw new Error(`scenari.json non valido:\n${errori.join('\n')}`);
  delTempo = dati.messaggiDelTempo || [];
  const scelti = scegliScenari(dati, String(process.env.BANCO_SCENARI || '').split(','));
  if (scelti.errore) throw new Error(scelti.errore);
  scelti.scenari = parteDegliScenari(scelti.scenari, process.env.BANCO_PARTE);
  const quante = ripetizioni();
  const tetto = Number(process.env.BANCO_TETTO_MS) || 0;
  const server = await serverDellePagine();
  // Con un albero «contro» le ripetizioni dei due si alternano: la macchina che rallenta o accelera fra un'ora e l'altra
  // (fino al 25% sull'avvio, fra due corse dello stesso commit) pesa uguale sui due lati del confronto.
  const alberi = [{ nome: 'base', cartella: RADICE_APP }, ...(process.env.BANCO_CONTRO ? [{ nome: 'contro', cartella: process.env.BANCO_CONTRO }] : [])];
  const grezzi = Object.fromEntries(alberi.map((a) => [a.nome, {}]));
  const guasti = {};
  const vissuti = new Map();
  const vissuto = (albero) => {
    if (!vissuti.has(albero.nome)) vissuti.set(albero.nome, usatoDa(albero.cartella, copiaDelModello(albero.modello)));
    return vissuti.get(albero.nome);
  };
  const prova = async (s, albero, passata) => {
    const g = grezzi[albero.nome][s.nome] || (grezzi[albero.nome][s.nome] = { A: [], B: [] });
    // Uno scenario rotto non ferma gli altri: resta senza numeri, col suo errore, e la corsa finisce rossa.
    try {
      const r = await ripetizione(s, s.vissuto ? await vissuto(albero) : albero.modello, albero.cartella);
      g[passata].push(r);
      console.log(`[banco] ${albero.nome} ${passata} ${s.nome} #${g[passata].length}: ${r.tempoMs} ms${r.rispostaMs === undefined ? '' : `, risposta ${r.rispostaMs} ms`}, ${r.richieste} richieste, ${r.messaggi} messaggi`);
      return true;
    } catch (e) {
      guasti[s.nome] = `${alberi.length > 1 ? `${albero.nome}: ` : ''}${String(e?.message || e).split('\n')[0]}`;
      console.log(`[banco] ${albero.nome} ${passata} ${s.nome}: ROTTO, ${guasti[s.nome]}`);
      return false;
    }
  };
  // Oltre il tetto della corsa si tiene il minimo: il numero c'è, con la sua fascia più larga.
  const fuoriTempo = (n, min) => tetto && Date.now() - inizio > tetto && n >= min;
  try {
    // Un modello per albero: il codice compilato che ci resta vale solo per la cartella che l'ha scritto, e con uno solo
    // l'albero di confronto partiva ogni volta senza.
    for (const a of alberi) a.modello = await preparaModello(server.origine, apriEChiudi(a.cartella));
    if (alberi.length === 1) {
      // Un albero solo: due passate intere, una dopo l'altra, e la loro distanza entra nella fascia.
      for (const passata of ['A', 'B']) {
        for (const s of scelti.scenari) {
          for (;;) {
            if (guasti[s.nome]) break;
            const g = grezzi.base[s.nome] || { A: [], B: [] };
            if (passata === 'B' ? g.B.length >= g.A.length : bastano(g.A.map((x) => x.tempoMs), quante)) break;
            if (passata === 'A' && fuoriTempo(g.A.length, quante.min)) break;
            if (!(await prova(s, alberi[0], passata))) break;
          }
        }
      }
    } else {
      // Per albero almeno due volte il minimo (le pari e le dispari fanno le due passate), al massimo il massimo di una
      // corsa sola: con due alberi la corsa raddoppia già.
      const doppie = { ...quante, min: 2 * quante.min, max: Math.max(2 * quante.min, quante.max) };
      for (const s of scelti.scenari) {
        for (let k = 0; ; k += 1) {
          const tempi = alberi.map((a) => { const g = grezzi[a.nome][s.nome]; return g ? [...g.A, ...g.B].map((x) => x.tempoMs) : []; });
          if (tempi.every((t) => bastano(t, doppie)) || fuoriTempo(tempi[0].length, doppie.min)) break;
          const ordine = k % 2 ? [...alberi].reverse() : alberi;
          let ok = true;
          for (const a of ordine) ok = ok && (await prova(s, a, k % 2 ? 'B' : 'A'));
          if (!ok) break;
        }
      }
    }
  } finally {
    await server.chiudi();
    const esiti = Object.fromEntries(alberi.map((a) => [a.nome, {
      scenari: Object.fromEntries(Object.entries(grezzi[a.nome]).filter(([n]) => !guasti[n])
        .map(([nome, g]) => [nome, { ...riassumiScenario(g.A, g.B, { subito: Boolean(scelti.scenari.find((s) => s.nome === nome)?.subito) }), senzaQuiete: [...g.A, ...g.B].filter((r) => !r.ferma).length, grezzi: g }])),
      guasti,
    }]));
    const comune = { v: 1, piattaforma: `${process.platform}-${process.arch}`, profilo: PROFILO, durataMs: Date.now() - inizio };
    writeFileSync(process.env.BANCO_USCITA || 'banco-esito.json', JSON.stringify({ ...comune, esiti }, null, 2));
  }
  if (Object.keys(guasti).length) throw new Error(`scenari rotti: ${Object.entries(guasti).map(([n, e]) => `${n} (${e})`).join('; ')}`);
});
