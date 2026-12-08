// Precaricato dal lanciatore degli unit in ogni file di prova: dice, su un file della corsa, quando le prove del file
// sono finite e quando ne riparte una dopo (#2842.2), e i suoi passi, che node mostra in diretta solo per il primo file
// (#3004). Fuori da quel lancio non fa niente. Sentinella: tests/unit/unitRunner.test.mjs.
import { afterEach, beforeEach } from 'node:test';
import { appendFileSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const destinazione = process.env.FILO_UNIT_FINITE;
const file = process.argv[1] ? resolve(process.argv[1]) : '';

// Un nipote che eredita ambiente e opzioni di node non è un file di prova della corsa.
if (destinazione && /\.test\.mjs$/.test(file) && String(process.env.NODE_TEST_CONTEXT || '').startsWith('child')) {
  const scrivi = (riga) => { try { appendFileSync(destinazione, `${JSON.stringify(riga)}\n`); } catch (_) { /* resta il tetto lungo */ } };
  // L'URL con cui node ha caricato il file (dal percorso reale): con un altro URL l'import lo rieseguirebbe da capo.
  let principale = null;
  try { principale = pathToFileURL(realpathSync(file)).href; } catch (_) { /* senza, vale la coda vuota */ }
  // Finite = nessuna prova in corso e il corpo del file eseguito tutto: con un `await` in cima fra due prove la coda si
  // svuota prima che la seconda esista (#2997). L'import del modulo stesso si risolve a corpo finito.
  let corpoFinito = !principale;
  let avviato = false;
  let prove = 0;
  let inCorso = 0;
  let dette = false;
  // Uno al secondo basta a un tetto di minuti, e tiene piccolo il file che il lanciatore rilegge.
  let ultimoPasso = -Infinity;
  const passo = () => {
    const ora = Date.now();
    if (ora - ultimoPasso < 1000) return;
    ultimoPasso = ora;
    scrivi({ passo: file });
  };
  const forse = () => {
    if (!corpoFinito || !prove || inCorso || dette) return;
    dette = true;
    scrivi({ finite: file });
  };
  beforeEach(() => {
    passo();
    prove++;
    inCorso++;
    if (dette) { dette = false; scrivi({ riprende: file }); }
    if (!avviato && principale) {
      avviato = true;
      const finito = () => { corpoFinito = true; forse(); };
      import(principale).then(finito, finito);
    }
  });
  afterEach(() => {
    passo();
    inCorso = Math.max(0, inCorso - 1);
    forse();
  });
}
