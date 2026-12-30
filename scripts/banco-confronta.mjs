// banco-confronta.mjs: il confronto fra due corse del banco (#3182), numero per numero meglio, uguale o peggio fuori
// dal rumore, e la regola del passo «senza compromessi» detta con l'uscita (0 senza compromessi, 1 peggiora,
// 3 compromesso, 4 niente cambia, 2 errore). Un lato è un file d'esito o un commit (esito locale, poi lo storico).

import { execFileSync } from './lib/lanci-nascosti.cjs';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { confronta, regolaDelPasso, riassumiScenario, scenariSpaiati, testoConfronto } from './lib/banco.mjs';
import { CARTELLA_ESITI } from './banco.mjs';
import { corseDelBanco, repoDiQui } from './banco-storico.mjs';

const USO = 'Uso: npm run banco:confronta -- <prima> <dopo> [--tutte]\n  <prima>/<dopo>: un file d\'esito del banco, o un commit (anche HEAD, origin/main)';

/** Le opzioni. PURA. */
export function leggiArgomenti(argv) {
  const a = Array.isArray(argv) ? argv.map(String) : [];
  const tutte = a.includes('--tutte');
  const altre = a.filter((x) => x.startsWith('--') && x !== '--tutte');
  const lati = a.filter((x) => !x.startsWith('--'));
  if (altre.length) return { errore: `Opzione non capita: ${altre[0]}\n${USO}` };
  if (lati.length !== 2) return { errore: USO };
  return { prima: lati[0], dopo: lati[1], tutte };
}

const sha = (rev) => { try { return execFileSync('git', ['rev-parse', '--verify', `${rev}^{commit}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch (_) { return ''; } };

// Un esito locale porta le ripetizioni: si riassume con le regole di adesso, così due file di giorni diversi si
// confrontano con la stessa fascia. Lo storico di GitHub porta solo i riassunti.
export function riassumiDiNuovo(esito) {
  const scenari = Object.fromEntries(Object.entries(esito?.scenari || {}).map(([n, s]) => [n, s.grezzi ? { ...riassumiScenario(s.grezzi.A, s.grezzi.B), grezzi: s.grezzi } : s]));
  return { ...esito, scenari };
}
const leggiFile = (f) => riassumiDiNuovo(JSON.parse(readFileSync(f, 'utf8')));

let storicoLetto = null;
function esitoDi(lato) {
  if (existsSync(lato)) return { esito: leggiFile(lato), etichetta: lato };
  const s = sha(lato);
  if (!s) return { errore: `«${lato}» non è un file né un commit.` };
  const locale = join(CARTELLA_ESITI, `${s}.json`);
  if (existsSync(locale)) return { esito: leggiFile(locale), etichetta: `${lato} (${s.slice(0, 10)})` };
  if (storicoLetto === null) {
    const repo = repoDiQui();
    try { storicoLetto = repo ? corseDelBanco(repo, 90) : []; } catch (_) { storicoLetto = []; }
  }
  const corsa = storicoLetto.find((c) => c.commit === s && c.esito);
  if (corsa) return { esito: corsa.esito, etichetta: `${lato} (${s.slice(0, 10)}, da GitHub)` };
  return { errore: `Nessun esito del banco per ${lato} (${s.slice(0, 10)}): né in ${CARTELLA_ESITI} né nello storico di GitHub. Si fa con: npm run banco -- --commit ${s}` };
}

function main() {
  const opt = leggiArgomenti(process.argv.slice(2));
  if (opt.errore) { console.error(opt.errore); process.exit(2); }
  const a = esitoDi(opt.prima);
  const b = esitoDi(opt.dopo);
  for (const x of [a, b]) if (x.errore) { console.error(x.errore); process.exit(2); }
  if (a.esito.piattaforma && b.esito.piattaforma && a.esito.piattaforma !== b.esito.piattaforma) {
    console.error(`Le due corse sono su macchine diverse (${a.esito.piattaforma} e ${b.esito.piattaforma}): i tempi non si confrontano.`);
    process.exit(2);
  }
  const righe = confronta(a.esito, b.esito);
  console.log(testoConfronto(righe, { etichettaA: a.etichetta, etichettaB: b.etichetta, tutte: opt.tutte, spaiati: scenariSpaiati(a.esito, b.esito) }));
  // Due corse fatte in momenti diversi portano anche quanto è cambiata la macchina (fino al 25% sull'avvio).
  console.log('\nSono corse fatte in momenti diversi: per decidere un passo vale npm run banco -- --contro <prima>, che alterna i due alberi.');
  process.exit(regolaDelPasso(righe).uscita);
}

const eseguitoDirettamente = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (eseguitoDirettamente) main();
