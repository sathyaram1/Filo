// Precaricato dal lanciatore degli unit in ogni file di prova: dice, su un file della corsa, quando le prove del file
// sono finite e quando ne riparte una dopo (#2842.2), e i suoi passi, che node mostra in diretta solo per il primo file
// (#3004). Fuori da quel lancio non fa niente. Sentinella: tests/unit/unitRunner.test.mjs.
import { after, afterEach, beforeEach } from 'node:test';
import { createHook, executionAsyncResource } from 'node:async_hooks';
import { appendFileSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const destinazione = process.env.FILO_UNIT_FINITE;
const file = process.argv[1] ? resolve(process.argv[1]) : '';

// Le attese da fuori (un altro processo, la rete, un segnale, un file sorvegliato): avanzi se le ha avviate una prova,
// lavoro del file se partite fuori dalle prove (#2997.2). Il resto (un timer, una lettura in corso) è sempre lavoro suo,
// con un margine più lungo (#2997.1). Elenco unico: un tipo nuovo si aggiunge qui, con la voce che il rosso dirà.
export const ATTESE_DA_FUORI = new Map([
  ['ProcessWrap', 'programma avviato fuori dalle prove'], ['PipeWrap', 'tubo aperto fuori dalle prove'],
  ['TTYWrap', 'terminale aperto fuori dalle prove'], ['TCPWrap', 'connessione aperta fuori dalle prove'],
  ['TCPServerWrap', 'server in ascolto fuori dalle prove'], ['UDPWrap', 'scambio UDP fuori dalle prove'],
  ['SignalWrap', 'attesa di un segnale fuori dalle prove'], ['FSEventWrap', 'sorveglianza di un file fuori dalle prove'],
  ['StatWatcher', 'sorveglianza di un file fuori dalle prove'],
]);

/** I tipi di lavoro in programma fra le risorse vive, una volta ciascuno. PURA. */
export const lavoroInProgramma = (risorse) => [...new Set(risorse.filter((r) => !ATTESE_DA_FUORI.has(r)))].sort();

/** Chi tiene acceso il file: i processi figli vivi, per nome, perché il rosso dica cosa cercare (#2992). PURA. */
export function figliVivi(maniglie) {
  const righe = maniglie.filter((h) => h && Array.isArray(h.spawnargs) && h.exitCode === null && h.signalCode === null)
    .map((h) => `${h.pid} ${h.spawnargs.join(' ')}`)
    .map((r) => (r.length > 300 ? `${r.slice(0, 299)}…` : r));
  return righe.length > 5 ? [...righe.slice(0, 5), `e altri ${righe.length - 5}`] : righe;
}

/**
 * Le attese da fuori partite fuori dalle prove (`{ nome, risorsa }`) ancora accese, una volta ciascuna; `escluse` sono
 * stdin, stdout e stderr del file, che non aspettano niente. PURA.
 */
export const attesaDelFile = (avviate, escluse = []) => [...new Set(avviate
  .filter(({ risorsa }) => risorsa && !escluse.includes(risorsa) && risorsa.hasRef?.() === true)
  .map(({ nome }) => ATTESE_DA_FUORI.get(nome)))].sort();

// Chi ha avviato un'attesa lo dice il contesto asincrono, non l'orologio: una prova, una sua preparazione o chiusura
// (le risorse di tipo Test, tranne il corpo di un describe) e quello che ne discende. Tutto il resto è cima del file.
const DENTRO = Symbol('filo.unit.dentroUnaProva');
const PER_TIPO = new Map([...ATTESE_DA_FUORI.keys()].map((n) => [n.toUpperCase(), n]));

// Un nipote che eredita ambiente e opzioni di node non è un file di prova della corsa.
if (destinazione && /\.test\.mjs$/.test(file) && String(process.env.NODE_TEST_CONTEXT || '').startsWith('child')) {
  // `da`: il node --test che ha lanciato il file. Il lanciatore tiene solo le righe del suo (#1866).
  const scrivi = (riga) => { try { appendFileSync(destinazione, `${JSON.stringify({ ...riga, da: process.ppid })}\n`); } catch (_) { /* resta il tetto lungo */ } };
  // L'URL con cui node ha caricato il file (dal percorso reale): con un altro URL l'import lo rieseguirebbe da capo.
  let principale = null;
  try { principale = pathToFileURL(realpathSync(file)).href; } catch (_) { /* senza, vale la coda vuota */ }
  // Finite = corpo del file eseguito tutto (un `await` in cima fra due prove, #2997), coda di node vuota con le
  // preparazioni e chiusure dei gruppi (un `before` che aspetta un programma esterno, #2997.1), nessuna prova in corso
  // con le chiusure del file comprese. Il lavoro ancora in programma va nel segnale: decide il margine.
  let corpoFinito = !principale;
  let codaVuota = false;
  let avviato = false;
  let prove = 0;
  let inCorso = 0;
  let dette = null;
  // Uno al secondo basta a un tetto di minuti, e tiene piccolo il file che il lanciatore rilegge.
  let ultimoPasso = -Infinity;
  const passo = () => {
    const ora = Date.now();
    if (ora - ultimoPasso < 1000) return;
    ultimoPasso = ora;
    scrivi({ passo: file });
  };
  let avviate = [];
  createHook({
    init(_id, tipo, _da, risorsa) {
      if (!risorsa || typeof risorsa !== 'object') return;
      const dentro = (tipo === 'Test' && risorsa.constructor?.name !== 'Suite') || executionAsyncResource()?.[DENTRO] === true;
      if (dentro) risorsa[DENTRO] = true;
      else if (PER_TIPO.has(tipo)) avviate.push({ nome: PER_TIPO.get(tipo), risorsa });
    },
  }).enable();
  const guarda = () => {
    const finite = corpoFinito && codaVuota && prove > 0 && !inCorso;
    let maniglie = [];
    if (finite) try { maniglie = process._getActiveHandles(); } catch (_) { /* il rosso resta generico */ }
    // Le chiuse non tornano: via, così l'elenco resta corto.
    avviate = avviate.filter(({ risorsa }) => risorsa.hasRef?.() === true);
    const lavoro = finite
      ? [...lavoroInProgramma(process.getActiveResourcesInfo()), ...attesaDelFile(avviate, [process.stdout?._handle, process.stderr?._handle])]
      : null;
    const ora = lavoro && lavoro.join(',');
    if (ora === dette) return;
    const prima = dette;
    dette = ora;
    if (ora === null) { if (prima !== null) scrivi({ riprende: file }); return; }
    const figli = figliVivi(maniglie);
    scrivi({ finite: file, ...(figli.length ? { figli } : {}), ...(lavoro.length ? { lavoro } : {}) });
  };
  // Senza ref: non tiene acceso il file, e non conta fra le sue risorse.
  setInterval(guarda, 500).unref();
  beforeEach(() => {
    passo();
    prove++;
    inCorso++;
    guarda();
    if (!avviato && principale) {
      avviato = true;
      const finito = () => { corpoFinito = true; guarda(); };
      import(principale).then(finito, finito);
    }
  });
  // Le chiusure del file vengono dopo questa: la prova finisce con un `after` suo, aggiunto qui, che node corre per ultimo.
  afterEach((t) => {
    passo();
    const fine = () => { passo(); inCorso = Math.max(0, inCorso - 1); guarda(); };
    if (typeof t?.after === 'function') t.after(fine); else fine();
  });
  // Node corre le chiusure in cima al file quando la sua coda si vuota; quella aggiunta qui va dopo quelle del file.
  after((t) => {
    const vuota = () => { codaVuota = true; guarda(); };
    if (typeof t?.after === 'function') t.after(vuota); else vuota();
  });
}
