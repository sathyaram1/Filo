// Precaricato dal lanciatore degli unit in ogni file di prova: dice, su un file della corsa, quando le prove del file
// sono finite e quando ne riparte una dopo, perché chi non esce per un figlio rimasto vivo si chiuda presto (#2842.2).
// Fuori da quel lancio non fa niente. Sentinella: tests/unit/unitRunner.test.mjs.
import { after, beforeEach } from 'node:test';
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
  try { principale = pathToFileURL(realpathSync(file)).href; } catch (_) { /* si dice subito, come senza attesa */ }
  let prove = 0;
  let dette = false;
  const segna = () => { if (dette) scrivi({ finite: file }); };
  // L'after della radice parte appena la coda si svuota, anche in un `await` in cima al file fra una prova e l'altra:
  // le prove sono finite solo a corpo del file finito, quando si risolve l'import del modulo stesso (#2997).
  beforeEach(() => {
    prove++;
    if (dette) { dette = false; scrivi({ riprende: file }); }
  });
  after(() => {
    if (!prove) return;
    dette = true;
    if (principale) import(principale).then(segna, segna);
    else segna();
  });
}
