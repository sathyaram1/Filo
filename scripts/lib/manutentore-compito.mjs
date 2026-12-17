// Il sottocomando `compito` del manutentore (SPEC-MANUTENTORE § 6, #2014): opzioni, corpo per il server e riga di
// risposta. «Non prima di», modello e sforzo seguono le regole di src/shared/compiti.js, le stesse di compito.mjs e
// di Gestione. Prove: tests/unit/manutentore.test.mjs.

import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const SHARED = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'shared');
require(join(SHARED, 'ambiti.js'));
require(join(SHARED, 'compiti.js'));
const K = globalThis.SN_COMPITI;

// `--alle` è il nome di prima: resta, con la stessa lettura di `--non-prima-di`.
export const OPZIONI_COMPITO = Object.freeze(['--non-prima-di', '--alle', '--urgenza', '--modello', '--sforzo', '--ambito']);
export const USO_COMPITO = 'compito "<titolo>" - [--non-prima-di +2h|+1d|"2026-12-20 09:00"] [--urgenza U] [--modello M] [--sforzo S] [--ambito A]';

function valore(argv, nome) {
  const l = (argv || []).map(String);
  const i = l.findIndex((a) => a === nome || a.startsWith(`${nome}=`));
  if (i < 0) return undefined;
  return l[i].includes('=') ? l[i].slice(nome.length + 1) : l[i + 1];
}

/**
 * I dati dell'op `compito` dalle opzioni: `alle` è l'istante ISO già letto, così il server non interpreta una data
 * senza zona con l'orologio della macchina. PURA.
 * @returns {{ ok:true, dati } | { ok:false, motivo }}
 */
export function richiestaCompito(argv, { titolo = '', istruzioni = '', adessoMs = Date.now() } = {}) {
  const u = valore(argv, '--urgenza');
  if (u !== undefined && !/^\d{1,2}$/.test(String(u))) return { ok: false, motivo: `--urgenza: «${String(u).slice(0, 20)}» non è un intero da 0 a 99` };
  const np = valore(argv, '--non-prima-di');
  const alle = valore(argv, '--alle');
  if (np !== undefined && alle !== undefined) return { ok: false, motivo: '--non-prima-di e --alle dicono la stessa cosa: scrivine una' };
  const nome = np !== undefined ? '--non-prima-di' : '--alle';
  const quando = np !== undefined ? np : alle;
  let nonPrimaDi = 0;
  if (quando !== undefined) {
    const q = K.leggiNonPrimaDi(String(quando), adessoMs);
    if (!q.ok) return { ok: false, motivo: `${nome}: ${q.testo}` };
    nonPrimaDi = q.ms;
  }
  const modello = valore(argv, '--modello');
  if (modello !== undefined && !K.MODELLI.includes(String(modello))) return { ok: false, motivo: `--modello fra ${K.MODELLI.join(', ')}` };
  const sforzo = valore(argv, '--sforzo');
  if (sforzo !== undefined && !K.SFORZI.includes(String(sforzo))) return { ok: false, motivo: `--sforzo fra ${K.SFORZI.join(', ')}` };
  const ambito = valore(argv, '--ambito');
  return {
    ok: true,
    dati: {
      titolo, istruzioni,
      ...(u !== undefined ? { urgenza: Number(u) } : {}), ...(nonPrimaDi ? { alle: new Date(nonPrimaDi).toISOString() } : {}),
      ...(modello ? { modello: String(modello) } : {}), ...(sforzo ? { sforzo: String(sforzo) } : {}), ...(ambito ? { ambito: String(ambito) } : {}),
    },
  };
}

/** La risposta del server, con l'ora in italiano; un «non prima di» chiesto e non tornato si dice. PURA. */
export function rigaCompito(x, dati) {
  const chiesto = dati && dati.alle ? Date.parse(dati.alle) : 0;
  const q = K.confermaNonPrimaDi(chiesto, x && x.alle);
  const id = String((x && x.compito) || '');
  return [
    `Aperto il compito ${id}${x && x.fiducia ? ` (${x.fiducia})` : ''}${q.ok && q.testo ? `, ${q.testo}` : ''}: mettilo nell'ordine (accendi …,${id},…) per dargli il suo posto, o lascia che lo prenda la coda per urgenza.`,
    ...(q.ok ? [] : [`ATTENZIONE: ${q.testo} Se non deve partire adesso, chiudilo.`]),
  ].join('\n');
}
