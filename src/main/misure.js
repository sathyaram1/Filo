// Contatori del banco delle prestazioni (#3182): richieste filo:// coi byte di script e CSS, messaggi pagina→main,
// metriche DevTools di ogni webContents dalla nascita. Accesi solo con FILO_BANCO=1; spenti non toccano niente.
// Chi li legge: tests/banco/ (regole in scripts/lib/banco.mjs).
const fs = require('node:fs');

const ACCESO = process.env.FILO_BANCO === '1';

// Le attività sopra i 50 ms di una pagina e i suoi elementi. L'osservatore nasce alla prima lettura e si fa dare anche
// quelle già passate (buffered), che arrivano un giro dopo: lo script registrato alla nascita della pagina non partiva.
const LEGGI_PAGINA = `(async () => {
  if (window.__filoBancoLunghe === undefined) {
    window.__filoBancoLunghe = 0;
    try { new PerformanceObserver((l) => { window.__filoBancoLunghe += l.getEntries().length; }).observe({ type: 'longtask', buffered: true }); } catch (_) {}
    await new Promise((r) => setTimeout(r, 50));
  }
  return [window.__filoBancoLunghe, document.getElementsByTagName('*').length];
})()`;

function nuovi() {
  return { richieste: 0, byteScript: 0, byteCss: 0, messaggi: 0, canali: {} };
}
let conti = nuovi();
const inAttesa = new Set();
// Quello che il debugger ha rifiutato: il banco lo mostra invece di contare zero in silenzio.
const errori = [];

function tipoDi(percorso) {
  const p = String(percorso || '').toLowerCase();
  if (/\.(m?js|cjs)$/.test(p)) return 'byteScript';
  if (p.endsWith('.css')) return 'byteCss';
  return null;
}

// La dimensione dal file servito, non dal corpo della risposta: leggerlo due volte sposterebbe i tempi che si misurano.
function richiesta(percorso) {
  if (!ACCESO) return;
  conti.richieste += 1;
  const tipo = tipoDi(percorso);
  if (!tipo) return;
  const generazione = conti;
  const p = fs.promises.stat(percorso).then((s) => { generazione[tipo] += s.size; }, () => {}).finally(() => inAttesa.delete(p));
  inAttesa.add(p);
}

function messaggio(canale) {
  if (!ACCESO) return;
  conti.messaggi += 1;
  conti.canali[canale] = (conti.canali[canale] || 0) + 1;
}

// Il debugger si aggancia alla nascita: Performance.enable conta solo da quando lo si accende, e una pagina aperta
// dal gesto misurato non deve partire da zero a metà strada.
function agganciaDebugger(wc) {
  try {
    if (wc.debugger.isAttached()) return;
    wc.debugger.attach('1.3');
    const manda = (cmd, arg) => wc.debugger.sendCommand(cmd, arg).catch((e) => errori.push(`${cmd}: ${e?.message || e}`));
    manda('Performance.enable');
  } catch (e) { errori.push(`debugger: ${e?.message || e}`); }
}

// A un processo che muore a domanda in volo il debugger non risponde mai, nemmeno con un rifiuto: il banco restava appeso.
async function chiedi(wc, comando, parametri) {
  let caduta;
  const morta = new Promise((_, no) => { caduta = () => no(new Error('pagina spenta')); });
  wc.once('render-process-gone', caduta);
  wc.once('destroyed', caduta);
  try {
    if (wc.isCrashed()) throw new Error('pagina spenta');
    return await Promise.race([wc.debugger.sendCommand(comando, parametri), morta]);
  } finally {
    wc.removeListener('render-process-gone', caduta);
    wc.removeListener('destroyed', caduta);
  }
}

async function metricheDi(wc) {
  try {
    if (wc.isDestroyed() || wc._filoRiposa || !wc.debugger.isAttached()) return null;
    const { metrics } = await chiedi(wc, 'Performance.getMetrics');
    const m = Object.fromEntries(metrics.map((x) => [x.name, x.value]));
    // Gli elementi del documento, non i nodi del motore: quelli contano anche gli staccati che la raccolta non ha preso.
    let lunghe = 0;
    let elementi = 0;
    try {
      const r = await chiedi(wc, 'Runtime.evaluate', { expression: LEGGI_PAGINA, returnByValue: true, awaitPromise: true });
      [lunghe, elementi] = (r?.result?.value || []).map((x) => Number(x) || 0);
    } catch (e) { errori.push(`Runtime.evaluate: ${e?.message || e}`); }
    return {
      id: wc.id, url: wc.getURL(), tipo: wc.getType(),
      nodi: elementi, layout: m.LayoutCount || 0, stili: m.RecalcStyleCount || 0,
      scriptMs: (m.ScriptDuration || 0) * 1000, compitiMs: (m.TaskDuration || 0) * 1000,
      heap: m.JSHeapUsedSize || 0, lunghe,
    };
  } catch (_) { return null; }
}

// Il canale unico dei messaggi delle pagine si conta anche per tipo: dice quale messaggio è cambiato fra due corse.
function nomeDel(canale, args) {
  const tipo = args[0] && typeof args[0] === 'object' && typeof args[0].type === 'string' ? args[0].type : '';
  return tipo ? `${canale}/${tipo}` : canale;
}

// Le richieste con risposta hanno due porte, ipcMain e la `ipc` di ogni pagina: si contano entrambe.
function contaLeRisposte(ipc) {
  if (!ipc || typeof ipc.handle !== 'function') return;
  const handle = ipc.handle.bind(ipc);
  ipc.handle = (canale, fn) => handle(canale, (event, ...args) => {
    messaggio(nomeDel(canale, args));
    return fn(event, ...args);
  });
}

function installa(electron) {
  if (!ACCESO || !electron?.ipcMain) return;
  const { ipcMain: ipc, app, webContents } = electron;
  contaLeRisposte(ipc);
  app.on('web-contents-created', (_e, wc) => {
    agganciaDebugger(wc);
    contaLeRisposte(wc.ipc);
    // Ogni messaggio senza risposta passa da qui prima di ipcMain, della `ipc` della pagina o di un ascoltatore suo
    // (zoom, riquadri, menu): una porta sola li vede tutti, e nessun ascoltatore viene avvolto.
    wc.on('ipc-message', (_ev, canale, ...args) => messaggio(nomeDel(canale, args)));
    wc.on('ipc-message-sync', (_ev, canale, ...args) => messaggio(nomeDel(canale, args)));
  });

  globalThis.__filoMisure = {
    // Leggero, per capire quando Filo si è fermato: richieste e messaggi soltanto.
    battito: () => conti.richieste + conti.messaggi,
    async leggi() {
      await Promise.all([...inAttesa]);
      const pagine = (await Promise.all(webContents.getAllWebContents().map(metricheDi))).filter(Boolean);
      const cpu = process.cpuUsage();
      return {
        ...JSON.parse(JSON.stringify(conti)),
        pagine,
        mainCpuMs: (cpu.user + cpu.system) / 1000,
        mainHeap: process.memoryUsage().heapUsed,
        errori: errori.slice(-20),
      };
    },
    // La memoria a riposo si legge dopo la raccolta, nel main e in ogni pagina.
    async raccogli() {
      for (const wc of webContents.getAllWebContents()) {
        try { if (!wc.isDestroyed() && !wc._filoRiposa && wc.debugger.isAttached()) await chiedi(wc, 'HeapProfiler.collectGarbage'); } catch (_) {}
      }
      try {
        require('node:v8').setFlagsFromString('--expose-gc');
        require('node:vm').runInNewContext('gc')();
      } catch (_) {}
    },
  };
}

module.exports = { ACCESO, installa, richiesta, messaggio, tipoDi };
