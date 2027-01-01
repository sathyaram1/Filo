// La metà della mappa prova → file che sta nelle pagine (#2502): ogni Electron aperto da una prova porta il nome della
// prova al suo main e qui si registrano le funzioni eseguite dalle pagine, con la regola del main.
// Acceso solo da FILO_COPERTURA (playwright.config.js); il formato lo legge scripts/lib/mappaProve.mjs.

import { _electron, test } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, relative, resolve, dirname } from 'node:path';

const OGNI_MS = 1000;

/** Il nome della prova in corsa, relativo al repo (la cartella della config) e a barre normali; vuoto fuori da una prova. */
function provaInCorsa() {
  try {
    const info = test.info();
    return relative(dirname(info.config.configFile), info.file).split('\\').join('/');
  } catch (_) { return ''; }
}

function segui(app, prova, dir, { accumula: accumulaIn, comeIndirizzi }) {
  const viste = new Map();
  const sessioni = new Set();
  const accumula = (res) => accumulaIn(viste, res);
  const prendi = () => Promise.all([...sessioni].map((s) => s.send('Profiler.takePreciseCoverage').then(accumula, () => sessioni.delete(s))));
  const aggancia = async (bersaglio) => {
    try {
      const s = await app.context().newCDPSession(bersaglio);
      await s.send('Profiler.enable');
      await s.send('Profiler.startPreciseCoverage', { callCount: false, detailed: false });
      sessioni.add(s);
    } catch (_) {}
  };
  const agganciaPagina = (page) => {
    aggancia(page);
    // Un riquadro di un altro sito sta in un processo suo, che la pagina non registra; di uno che sta nel suo la sessione
    // non si apre.
    page.on('framenavigated', (f) => { if (f.parentFrame()) aggancia(f); });
  };
  let contesto = null;
  try { contesto = app.context(); } catch (_) {}
  if (contesto) {
    for (const p of contesto.pages()) agganciaPagina(p);
    contesto.on('page', agganciaPagina);
  }
  const timer = setInterval(() => { prendi().catch(() => {}); }, OGNI_MS);
  timer.unref?.();
  const nome = join(dir, `pagine-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.json`);
  let scritto = false;
  const scrivi = () => {
    if (scritto) return;
    scritto = true;
    clearInterval(timer);
    try {
      mkdirSync(dir, { recursive: true });
      writeFileSync(nome, JSON.stringify({ prova, processo: 'pagine', indirizzi: comeIndirizzi(viste) }));
    } catch (_) {}
  };
  const chiudi = app.close.bind(app);
  app.close = async () => {
    await Promise.race([prendi().catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
    scrivi();
    return chiudi();
  };
  app.once('close', scrivi);
}

// Senza la regola passata, quella del repo della config: gli strumenti fissati non portano src/main
// (tests/unit/toolsPin.test.mjs), e la config letta da Playwright non regge import.meta.
function regolaDelRepo() {
  let radice = process.cwd();
  try { radice = dirname(test.info().config.configFile); } catch (_) {}
  return createRequire(join(radice, 'package.json'))('./src/main/copertura.js');
}

/** `regola`: src/main/copertura.js, che dice quando una funzione conta come eseguita, per il main e per le pagine. */
export function accendiCopertura(regola = null) {
  const dir = process.env.FILO_COPERTURA;
  if (!dir) return;
  const proto = Object.getPrototypeOf(_electron);
  if (proto.__filoCopertura) return;
  proto.__filoCopertura = true;
  const launch = proto.launch;
  proto.launch = async function launchConCopertura(options = {}) {
    const prova = provaInCorsa();
    const env = { ...(options.env || process.env), FILO_COPERTURA: resolve(dir), FILO_COPERTURA_PROVA: prova };
    const app = await launch.call(this, { ...options, env });
    segui(app, prova, resolve(dir), regola || (regola = regolaDelRepo()));
    return app;
  };
}
