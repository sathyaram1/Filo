// Le segnalazioni «rosso su main» del giro di lettura davanti alle corse della suite (#3411): il caso lo dà casoDelRosso
// (lib/rossiSuite.mjs), cosa ne segue lo decide esitoConSuite (src/shared/schede.js). Prove: tests/unit/giroSuite.test.mjs.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { specDellElenco } from './rossi-noti.mjs';
import { casoDelRosso } from './rossiSuite.mjs';
import '../../src/shared/schede.js';

const SS = globalThis.SN_SCHEDE;

const segueUnRosso = (c) => Array.isArray(c.rossi) && c.rossi.length > 0;
const leggiFile = (f) => { try { return readFileSync(f, 'utf8'); } catch { return ''; } };

/** I file di prova coi rossi noti del contenitore: il registro di una corsa non li dà rossi, quindi non sa dirli verdi. */
function fileNoti(main) {
  try {
    const j = JSON.parse(leggiFile(join(main, 'tests', 'rossi-noti.json')));
    return specDellElenco(j.contenitore?.specs).map((s) => `tests/${s.replace(/^tests\//, '')}.spec.mjs`);
  } catch { return []; }
}

/** I titoli dei casi e dei gruppi scritti in un file di prova; quelli composti a macchina restano fuori. PURA. */
export function titoliDelFile(sorgente) {
  const re = /(?<![.\w])(?:test|it|describe)(?:\.\w+)*\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g;
  return [...String(sorgente || '').matchAll(re)].map((m) => m[2].replace(/\\(.)/g, '$1')).filter((t) => !t.includes('${'));
}

/**
 * I casi dei candidati che seguono un rosso su main: `leggi()` dà le corse e parte solo se ce n'è uno, `main` è la copia
 * del codice di main, `testo(numero)` quello della segnalazione. `righe` sono il dettaglio per una prova in sola lettura;
 * `guasto`, senza il testo dell'errore, dice che le corse non si leggono e il giro va avanti come se tacessero.
 * → { casi: Map numero → { suite, corsa?, casi? }, righe, guasto }
 */
export function casiDellaSuite(candidati, { leggi, main, testo = () => '' }) {
  const casi = new Map();
  const seguono = candidati.filter(segueUnRosso);
  if (!seguono.length) return { casi, righe: [], guasto: '' };
  let corse;
  try { corse = leggi(); } catch (_) {
    return { casi, righe: [], guasto: 'Le corse della suite non si leggono: i rossi su main li giudica l\'agente.' };
  }
  const noti = fileNoti(main);
  const esiste = (f) => existsSync(join(main, f));
  const titoli = (f) => titoliDelFile(leggiFile(join(main, f)));
  for (const c of seguono) {
    const caso = casoDelRosso({ file: c.rossi, natoIl: c.natoIl, corse, testo: testo(c.numero), titoli, esiste, noti });
    if (caso) casi.set(c.numero, caso);
  }
  const di = (suite) => [...casi].filter(([, x]) => x.suite === suite);
  const elenco = (l, f) => (l.length ? l.map(f).join(', ') : '-');
  const muti = seguono.filter((c) => !casi.has(c.numero));
  return { casi, guasto: '', righe: [`Rossi su main davanti a ${corse.filter((c) => c.registro).length} corse della suite: ancora rossi ${elenco(di('rossa'), ([n, x]) => `#${n} (corsa ${x.corsa})`)}; `
    + `verdi ${elenco(di('verde'), ([n]) => `#${n}`)}; la suite non basta a dirlo ${elenco(muti, (c) => `#${c.numero}`)}.`] };
}

/**
 * La risposta dell'agente col caso della suite: `suite` e `corsa` li scrive il comando. L'agente può solo dire
 * `suite: "altro"`, cioè che la segnalazione chiede altro da quello che le corse dicono: allora vale il suo esito. PURA.
 */
export function conSuite(esito, casi) {
  if (!esito || typeof esito !== 'object' || !Array.isArray(esito.voci)) return esito;
  return { ...esito, voci: esito.voci.map((v) => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
    const { suite, corsa: _corsa, ...resto } = v;
    const caso = suite === 'altro' ? null : casi.get(SS.numeroPulito(String(v.numero == null ? '' : v.numero).trim()));
    return caso ? { ...resto, suite: caso.suite, ...(caso.corsa ? { corsa: caso.corsa } : {}) } : resto;
  }) };
}
