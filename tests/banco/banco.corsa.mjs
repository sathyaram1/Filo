// La corsa del banco delle prestazioni (#3182): ogni scenario di scenari.json su un albero (due passate) o su due
// alternati, ogni ripetizione su un Filo nuovo col profilo finto. La lancia scripts/banco.mjs con l'ambiente BANCO_*;
// i numeri e le regole stanno in scripts/lib/banco.mjs.
import { test } from '@playwright/test';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chiudiApp } from '../fixtures/electron.mjs';
import { electron } from '../helpers/electronAlTurno.mjs';
import { argomentiScala } from '../helpers/scala.mjs';
import { primaFinestra } from '../helpers/primaFinestra.mjs';
import { erroriScenari, scegliScenari, bastano, riassumiScenario, dividiMessaggi, RIPETIZIONI, QUIETE } from '../../scripts/lib/banco.mjs';
import { PASSI, NOMI_DEI_PASSI } from './passi.mjs';
import { serverDellePagine, preparaModello, PROFILO } from './profilo.mjs';

const RADICE_APP = process.env.BANCO_APP || fileURLToPath(new URL('../..', import.meta.url));
const FILE_SCENARI = fileURLToPath(new URL('./scenari.json', import.meta.url));
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
let delTempo = [];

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

async function quiete(app) {
  const fine = Date.now() + QUIETE.tettoMs;
  let ultimo = -1;
  let fermoDa = Date.now();
  while (Date.now() < fine) {
    const b = await app.evaluate(() => globalThis.__filoMisure.battito());
    if (b !== ultimo) { ultimo = b; fermoDa = Date.now(); } else if (Date.now() - fermoDa >= QUIETE.ms) return true;
    await pausa(100);
  }
  return false;
}

// I processi a riposo: Chromium chiude il processo di una pagina lasciata, o ne prepara uno di scorta, qualche istante
// dopo la quiete dei messaggi; letti al primo colpo erano 30 o 31 nello stesso scenario.
async function processiFermi(app) {
  const leggiProcessi = () => app.evaluate(({ app: a }) => a.getAppMetrics().map((m) => ({ kb: m.memory.workingSetSize, tipo: m.type })));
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

async function ripetizione(scenario, modello, radiceApp, origine) {
  const ctx = { modello, radiceApp, origine };
  try {
    let s0 = null;
    for (const p of scenario.prima || []) await PASSI[p.passo](ctx, p);
    let ferma = true;
    if (ctx.app) { ferma = await quiete(ctx.app); s0 = await leggi(ctx.app); }
    const t0 = performance.now();
    for (const p of scenario.gesto) await PASSI[p.passo](ctx, p);
    // Il gesto è finito quando il suo effetto è disegnato: due frame dopo l'ultima condizione.
    await ctx.pagina.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))).catch(() => {});
    const tempoMs = performance.now() - t0;
    ferma = (await quiete(ctx.app)) && ferma;
    const s1 = await leggi(ctx.app);
    await ctx.app.evaluate(() => globalThis.__filoMisure.raccogli());
    const s2 = await domFermo(ctx.app);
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
      scriptMs: Math.round(deltaPagine(s0, s1, 'scriptMs') * 10) / 10,
      mainCpuMs: Math.round(s1.mainCpuMs - z.mainCpuMs),
      heapPagineKB: Math.round(somma(s2, 'heap') / 1024),
      heapMainKB: Math.round(s2.mainHeap / 1024),
      memoriaKB: processi.reduce((a, p) => a + p.kb, 0),
      processi: processi.length,
      ...(ctx.lettere || {}),
      // Come i canali per i messaggi: dice quale processo è in più fra due ripetizioni.
      tipiProcessi: processi.reduce((t, p) => ({ ...t, [p.tipo]: (t[p.tipo] || 0) + 1 }), {}),
      // Senza quiete prima o dopo, i conteggi dipendono dall'attimo in cui si leggono: lo scenario va corretto.
      ferma,
      canali,
    };
  } finally {
    if (ctx.app) await chiudiApp(ctx.app);
    if (ctx.userData) try { rmSync(ctx.userData, { recursive: true, force: true }); } catch (_) {}
  }
}

// Sessanta conversazioni nel filo, metà sulle pagine: la ricerca della home ha di che trovare.
function seminaIlFilo(app) {
  return app.evaluate(async (_e, n) => {
    const E = globalThis.SN_FILO_EVENTI;
    const qui = await globalThis.SN_IL_FILO.dispositivo();
    const base = Date.parse('2026-11-01T09:00:00Z');
    const iso = (min) => new Date(base + min * 60_000).toISOString();
    const ev = [];
    for (let i = 0; i < n; i += 1) {
      const chat = `banco-${i}`;
      ev.push(E.crea(E.TIPI.CHAT_APERTA, { chat }, { ts: iso(i * 10), dispositivo: qui }));
      const domanda = i % 2 ? `cosa dice la pagina ${i} sul tema?` : `una domanda qualunque numero ${i}`;
      ev.push(E.crea(E.TIPI.MESSAGGIO, { chat, msg: { role: 'user', text: domanda } }, { ts: iso(i * 10 + 1), dispositivo: qui, autore: 'utente' }));
      ev.push(E.crea(E.TIPI.MESSAGGIO, { chat, msg: { role: 'assistant', text: `Una risposta di qualche riga alla domanda ${i}.` } }, { ts: iso(i * 10 + 2), dispositivo: qui, autore: 'filo' }));
      ev.push(E.crea(E.TIPI.CHAT_CHIUSA, { chat }, { ts: iso(i * 10 + 3), dispositivo: qui }));
    }
    await globalThis.SN_IL_FILO.importa(ev.map(E.riga).join(''));
    await globalThis.SN_IL_FILO.quandoFermo?.();
  }, 60);
}

async function apriEChiudi(cartella, radiceApp) {
  const app = await electron.launch({ args: [...argomentiScala, '.'], cwd: radiceApp, env: { ...process.env, FILO_USER_DATA: cartella, NODE_ENV: 'test' } });
  try {
    const shell = await primaFinestra(app);
    await shell.waitForLoadState('domcontentloaded');
    const fine = Date.now() + 60_000;
    // La migrazione della cronologia toglie la chiave da storage.json quando ha finito.
    while (Date.now() < fine) {
      let migrata = false;
      try { migrata = !('aiHistory' in JSON.parse(readFileSync(join(cartella, 'storage.json'), 'utf8'))); } catch (_) {}
      if (migrata) break;
      await pausa(200);
    }
    await seminaIlFilo(app);
    // Chi usa Filo da tempo ha già il codice compilato su disco: main e pagine lo scrivono entro 5 s dall'avvio (#3183).
    await pausa(8000);
  } finally {
    await chiudiApp(app, { tetto: 15_000 });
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
  const quante = ripetizioni();
  const tetto = Number(process.env.BANCO_TETTO_MS) || 0;
  const server = await serverDellePagine();
  // Con un albero «contro» le ripetizioni dei due si alternano: la macchina che rallenta o accelera fra un'ora e l'altra
  // (fino al 25% sull'avvio, fra due corse dello stesso commit) pesa uguale sui due lati del confronto.
  const alberi = [{ nome: 'base', cartella: RADICE_APP }, ...(process.env.BANCO_CONTRO ? [{ nome: 'contro', cartella: process.env.BANCO_CONTRO }] : [])];
  const grezzi = Object.fromEntries(alberi.map((a) => [a.nome, {}]));
  const guasti = {};
  const prova = async (s, albero, passata, modelli) => {
    const g = grezzi[albero.nome][s.nome] || (grezzi[albero.nome][s.nome] = { A: [], B: [] });
    // Uno scenario rotto non ferma gli altri: resta senza numeri, col suo errore, e la corsa finisce rossa.
    try {
      const r = await ripetizione(s, modelli[albero.nome], albero.cartella, server.origine);
      g[passata].push(r);
      console.log(`[banco] ${albero.nome} ${passata} ${s.nome} #${g[passata].length}: ${r.tempoMs} ms, ${r.richieste} richieste, ${r.messaggi} messaggi`);
      return true;
    } catch (e) {
      guasti[s.nome] = `${alberi.length > 1 ? `${albero.nome}: ` : ''}${String(e?.message || e).split('\n')[0]}`;
      console.log(`[banco] ${albero.nome} ${passata} ${s.nome}: ROTTO, ${guasti[s.nome]}`);
      return false;
    }
  };
  // Su quale numero si decide se bastano le ripetizioni: il primo che lo scenario tiene, di serie il tempo del gesto.
  const tempiDi = (s, ripetute) => ripetute.map((x) => x[s.numeri?.[0] || 'tempoMs']);
  // Oltre il tetto della corsa si tiene il minimo: il numero c'è, con la sua fascia più larga.
  const fuoriTempo = (n, min) => tetto && Date.now() - inizio > tetto && n >= min;
  try {
    // Un modello per albero: la cache del codice vale solo per la cartella dell'app che l'ha scritta.
    const modelli = {};
    for (const a of alberi) modelli[a.nome] = await preparaModello(server.origine, (c) => apriEChiudi(c, a.cartella));
    if (alberi.length === 1) {
      // Un albero solo: due passate intere, una dopo l'altra, e la loro distanza entra nella fascia.
      for (const passata of ['A', 'B']) {
        for (const s of scelti.scenari) {
          for (;;) {
            if (guasti[s.nome]) break;
            const g = grezzi.base[s.nome] || { A: [], B: [] };
            if (passata === 'B' ? g.B.length >= g.A.length : bastano(tempiDi(s, g.A), quante)) break;
            if (passata === 'A' && fuoriTempo(g.A.length, quante.min)) break;
            if (!(await prova(s, alberi[0], passata, modelli))) break;
          }
        }
      }
    } else {
      // Per albero almeno due volte il minimo (le pari e le dispari fanno le due passate), al massimo il massimo di una
      // corsa sola: con due alberi la corsa raddoppia già.
      const doppie = { ...quante, min: 2 * quante.min, max: Math.max(2 * quante.min, quante.max) };
      for (const s of scelti.scenari) {
        for (let k = 0; ; k += 1) {
          const tempi = alberi.map((a) => { const g = grezzi[a.nome][s.nome]; return g ? tempiDi(s, [...g.A, ...g.B]) : []; });
          if (tempi.every((t) => bastano(t, doppie)) || fuoriTempo(tempi[0].length, doppie.min)) break;
          const ordine = k % 2 ? [...alberi].reverse() : alberi;
          let ok = true;
          for (const a of ordine) ok = ok && (await prova(s, a, k % 2 ? 'B' : 'A', modelli));
          if (!ok) break;
        }
      }
    }
  } finally {
    await server.chiudi();
    const esiti = Object.fromEntries(alberi.map((a) => [a.nome, {
      scenari: Object.fromEntries(Object.entries(grezzi[a.nome]).filter(([n]) => !guasti[n])
        .map(([nome, g]) => [nome, { ...riassumiScenario(g.A, g.B, scelti.scenari.find((s) => s.nome === nome).numeri), senzaQuiete: [...g.A, ...g.B].filter((r) => !r.ferma).length, grezzi: g }])),
      guasti,
    }]));
    const comune = { v: 1, piattaforma: `${process.platform}-${process.arch}`, profilo: PROFILO, durataMs: Date.now() - inizio };
    writeFileSync(process.env.BANCO_USCITA || 'banco-esito.json', JSON.stringify({ ...comune, esiti }, null, 2));
  }
  if (Object.keys(guasti).length) throw new Error(`scenari rotti: ${Object.entries(guasti).map(([n, e]) => `${n} (${e})`).join('; ')}`);
});
