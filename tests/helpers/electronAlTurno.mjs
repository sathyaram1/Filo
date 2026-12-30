// L'unica porta da cui le prove aprono Filo con Playwright: `electron.launch` con app.evaluate al suo turno.
// Fuori di qui nessun file importa `_electron` da Playwright: sentinella tests/unit/electronAlTurno.test.mjs.
import { _electron } from '@playwright/test';

// L'ispettore consegna una valutazione a metà di qualunque lavoro sincrono del main: la prova ne vedeva lo stato a metà,
// un modulo ancora senza exports (#2945), e ne ereditava il contesto incognito (#2577). Il corpo aspetta il suo turno e
// gira nel contesto normale; l'incognito si chiede con runIncognito. Gira nel main: niente chiusure su variabili di qui.
export async function alSuoTurno(moduli, [sorgente, a]) {
  await new Promise((r) => setImmediate(r));
  // Playwright legge `performance` alla prima valutazione: a metà del caricamento di perf_hooks Node lo lascia undefined
  // per sempre in quel processo, e con lui il codice di Filo (#3413). Il suo turno è il primo momento per rimetterlo.
  if (globalThis.performance === undefined) globalThis.performance = process.getBuiltinModule('node:perf_hooks').performance;
  const f = (0, eval)(`(${sorgente})`);
  const S = globalThis.__filoStorage;
  return S ? S.runNormale(() => f(moduli, a)) : f(moduli, a);
}

function evaluateAlSuoTurno(app) {
  const evaluate = app.evaluate.bind(app);
  app.evaluate = (fn, arg) => (typeof fn === 'function' ? evaluate(alSuoTurno, [String(fn), arg]) : evaluate(fn, arg));
  return app;
}

export const electron = Object.freeze({
  launch: async (opzioni) => evaluateAlSuoTurno(await _electron.launch(opzioni)),
});
