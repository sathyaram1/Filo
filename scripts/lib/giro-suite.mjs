// Le segnalazioni «rosso su main» del giro di lettura davanti alle corse della suite (#3411): il caso lo dà casoDelRosso
// (lib/rossiSuite.mjs), cosa ne segue lo decide esitoConSuite (src/shared/schede.js). Prove: tests/unit/giroSuite.test.mjs.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { specDellElenco } from './rossi-noti.mjs';
import { casoDelRosso } from './rossiSuite.mjs';
import '../../src/shared/schede.js';

const SS = globalThis.SN_SCHEDE;

const segueUnRosso = (c) => Array.isArray(c.rossi) && c.rossi.length > 0;

/** I file di prova coi rossi noti del contenitore: il registro di una corsa non li dà rossi, quindi non sa dirli verdi. */
function fileNoti(main) {
  try {
    const j = JSON.parse(readFileSync(join(main, 'tests', 'rossi-noti.json'), 'utf8'));
    return specDellElenco(j.contenitore?.specs).map((s) => `tests/${s.replace(/^tests\//, '')}.spec.mjs`);
  } catch { return []; }
}

/**
 * I casi dei candidati che seguono un rosso su main: `leggi()` dà le corse e parte solo se ce n'è uno, `main` è la copia
 * del codice di main. Se le corse non si leggono il giro va avanti come se la suite non dicesse niente, e la riga lo
 * dice senza il testo dell'errore, che il manutentore leggerebbe. → { casi: Map numero → { suite, corsa? }, righe }
 */
export function casiDellaSuite(candidati, { leggi, main }) {
  const casi = new Map();
  const seguono = candidati.filter(segueUnRosso);
  if (!seguono.length) return { casi, righe: [] };
  let corse;
  try { corse = leggi(); } catch (_) {
    return { casi, righe: [`Rossi su main: ${seguono.length} da confrontare, ma le corse della suite non si leggono: li giudica l'agente.`] };
  }
  const noti = fileNoti(main);
  const esiste = (f) => existsSync(join(main, f));
  for (const c of seguono) {
    const caso = casoDelRosso({ file: c.rossi, natoIl: c.natoIl, corse, esiste, noti });
    if (caso) casi.set(c.numero, caso);
  }
  const di = (suite) => [...casi].filter(([, x]) => x.suite === suite);
  const elenco = (l, f) => (l.length ? l.map(f).join(', ') : '-');
  const muti = seguono.filter((c) => !casi.has(c.numero));
  return { casi, righe: [`Rossi su main davanti a ${corse.filter((c) => c.registro).length} corse della suite: ancora rossi ${elenco(di('rossa'), ([n, x]) => `#${n} (corsa ${x.corsa})`)}; `
    + `verdi ${elenco(di('verde'), ([n]) => `#${n}`)}; la suite non basta a dirlo ${elenco(muti, (c) => `#${c.numero}`)}.`] };
}

/** La risposta dell'agente col caso della suite: `suite` e `corsa` li scrive il comando, mai l'agente. PURA. */
export function conSuite(esito, casi) {
  if (!esito || typeof esito !== 'object' || !Array.isArray(esito.voci)) return esito;
  return { ...esito, voci: esito.voci.map((v) => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
    const { suite: _suite, corsa: _corsa, ...resto } = v;
    return { ...resto, ...(casi.get(SS.numeroPulito(String(v.numero == null ? '' : v.numero).trim())) || {}) };
  }) };
}
