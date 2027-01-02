// Quanto aspetta una lettera (#4469): una frase scritta a velocità umana, e per ogni tasto il tempo fino al disegno che
// la mostra, a PC scarico o con tutti i core occupati da processi a priorità normale.
import os from 'node:os';
import { spawn } from '../../scripts/lib/lanci-nascosti.cjs';
import { mediana } from '../../scripts/lib/banco.mjs';

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

// Il motore dà la durata di un evento solo da qui in su: una lettera più veloce conta come questa.
const SOGLIA_MS = 16;
// Da un tasto all'altro, in ms: chi scrive veloce, con le esitazioni di una mano vera. Sempre le stesse.
const RITMO = [95, 120, 80, 150, 110, 90, 180, 105];

// Gira finché chi l'ha lanciato è vivo: un banco ucciso a metà non lascia i core occupati.
const OCCUPA = `process.on('disconnect', () => process.exit(0)); process.send('pronto');
(function giro() { const fine = Date.now() + 200; while (Date.now() < fine) { /* un core intero */ } setImmediate(giro); })();`;

/** Occupa tutti i core: due processi per core, così c'è sempre chi aspetta il suo turno. */
export async function occupaICore({ perCore = 2 } = {}) {
  const figli = Array.from({ length: os.availableParallelism() * perCore }, () => spawn(process.execPath, ['-e', OCCUPA], { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] }));
  const libera = () => { for (const f of figli) try { f.kill(); } catch (_) {} };
  try {
    await Promise.all(figli.map((f) => new Promise((ok, no) => { f.once('message', ok); f.once('error', no); f.once('exit', () => no(new Error('banco: un processo del carico è morto subito'))); })));
  } catch (e) { libera(); throw e; }
  await pausa(1000);
  return libera;
}

// Le lettere le manda questo processo: sopra il carico, o il suo ritardo finirebbe nel numero di Filo.
function sopraIlCarico(si) {
  try { os.setPriority(si ? os.constants.priority.PRIORITY_HIGH : os.constants.priority.PRIORITY_NORMAL); } catch (_) { /* su Linux e Mac solo root */ }
}

/**
 * Scrive `testo` in `selettore` e torna le attese, una per lettera: `totale` dal tasto al disegno, divisa in `coda`
 * (prima che la pagina lo veda), `pagina` (chi lavora sul tasto) e `disegno`.
 */
export async function scriviMisurando(pagina, selettore, testo) {
  await pagina.locator(selettore).first().click();
  const leggi = () => pagina.locator(selettore).first().evaluate((el) => ('value' in el ? el.value : el.textContent));
  const prima = (await leggi()).length;
  await pagina.evaluate((soglia) => {
    window.__bancoLettere?.disconnect();
    window.__bancoTasti = [];
    window.__bancoLettere = new PerformanceObserver((l) => {
      for (const e of l.getEntries()) if (e.name === 'keypress') window.__bancoTasti.push([e.duration, e.processingStart - e.startTime, e.processingEnd - e.processingStart]);
    });
    window.__bancoLettere.observe({ type: 'event', durationThreshold: soglia });
  }, SOGLIA_MS);
  const cdp = await pagina.context().newCDPSession(pagina);
  const mandate = [];
  sopraIlCarico(true);
  try {
    let quando = performance.now() + 300;
    for (const [i, c] of [...testo].entries()) {
      await pausa(Math.max(0, quando - performance.now()));
      quando += RITMO[i % RITMO.length];
      const tasto = { key: c, code: c === ' ' ? 'Space' : `Key${c.toUpperCase()}`, windowsVirtualKeyCode: c.toUpperCase().charCodeAt(0) };
      // L'ora del tasto è quella in cui il dito lo preme, non quella in cui Filo lo riceve. Senza aspettare risposta: chi
      // scrive non si ferma se la lettera tarda. Date.now e non performance: il suo orologio parte con la corsa, e in
      // mezz'ora si era allontanato di 30 ms da quello di un Filo appena aperto.
      const timestamp = Date.now() / 1000;
      mandate.push(cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', text: c, unmodifiedText: c, ...tasto, timestamp }));
      mandate.push(cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...tasto }));
    }
    await Promise.all(mandate);
    const fine = Date.now() + 30_000;
    while ((await leggi()).length < prima + testo.length) {
      if (Date.now() > fine) throw new Error(`banco: in ${selettore} sono arrivate ${(await leggi()).length - prima} lettere su ${testo.length}`);
      await pausa(50);
    }
    // Le durate arrivano dopo il disegno, a gruppi.
    await pausa(1500);
  } finally {
    sopraIlCarico(false);
    await cdp.detach().catch(() => {});
  }
  const tasti = await pagina.evaluate(() => window.__bancoTasti);
  const svelte = Array.from({ length: Math.max(0, testo.length - tasti.length) }, () => ({ totale: SOGLIA_MS, coda: 0, pagina: 0, disegno: 0 }));
  return [...svelte, ...tasti.map(([totale, coda, lavoro]) => ({ totale, coda, pagina: lavoro, disegno: Math.max(0, totale - coda - lavoro) }))];
}

/** La mediana e il caso peggiore di una frase, e la mediana di ogni pezzo dell'attesa. PURA. */
export function riassuntoLettere(attese) {
  const di = (k) => attese.map((a) => a[k]);
  const tondo = (x) => Math.round(x * 10) / 10;
  return {
    mediana: tondo(mediana(di('totale'))),
    peggiore: tondo(Math.max(...di('totale'))),
    pezzi: Object.fromEntries(['coda', 'pagina', 'disegno'].map((k) => [k, [tondo(mediana(di(k))), tondo(Math.max(...di(k)))]])),
  };
}
