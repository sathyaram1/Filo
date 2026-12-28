import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';
import { TRACCE, tracceDelleMani } from '../../scripts/lib/android-senza-mani.mjs';
import '../../src/shared/targetClassify.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const parole = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).join(' ');

test('ogni parola che pesa sul computer pesa anche nelle app del telefono', () => {
  const pc = globalThis.SN_TARGET_CLASSIFY.elenchi();
  const qui = JSON.parse(readFileSync(join(ROOT, 'android/app/src/mani/assets/mani/regole.json'), 'utf8'));
  const tutte = (gruppi) => Object.values(gruppi).flat();
  const delPc = (inizio) => Object.entries(pc).filter(([k]) => k.startsWith(inizio)).flatMap(([, v]) => v);
  for (const [dove, elenco, deve] of [
    ['i verbi', tutte(qui.verbi), delPc('VERBI.')],
    ['i nomi di un ordine', qui.ordine.nomi, pc['ORDINE.nomi']],
    ['i verbi di un ordine', qui.ordine.verbi, pc['ORDINE.verbi']],
    ['ciò che non si fa mai', qui.mai, [...delPc('AZIONI_PAVIMENTO.'), ...pc.CAPTCHA]],
    ['i campi segreti', tutte(qui.campi), pc.CAMPI_PAGAMENTO],
  ]) {
    assert.ok(deve.length, dove);
    const noti = new Set(elenco.map(parole));
    assert.deepEqual(deve.map(parole).filter((p) => !noti.has(p)), [], dove);
    // Il telefono confronta parole già ripulite: una scritta con l'apostrofo o l'accento non combacerebbe mai.
    assert.deepEqual(elenco.filter((p) => p !== parole(p)), [], `${dove}, da scrivere senza accenti né segni`);
  }
});
