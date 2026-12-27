import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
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

test('una traccia del modulo delle altre app si trova ovunque sia nell\'APK', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'filo-mani-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const metti = (nome, dati) => { mkdirSync(dirname(join(dir, nome)), { recursive: true }); writeFileSync(join(dir, nome), dati); };
  metti('classes.dex', 'red/filo/app/aree/casa/Casa');
  metti('assets/ascolto/regole.json', '{}');
  assert.deepEqual(tracceDelleMani(dir), []);
  // Il manifesto compilato usa due byte per lettera, le classi uno.
  metti('AndroidManifest.xml', Buffer.from(TRACCE[0], 'utf16le'));
  metti('classes2.dex', 'Lred/filo/app/aree/mani/Motore;');
  metti('assets/mani/regole.json', '{}');
  const trovate = tracceDelleMani(dir).join('\n');
  for (const f of ['AndroidManifest.xml', 'classes2.dex', join('assets', 'mani', 'regole.json')]) assert.ok(trovate.includes(f), `${f}\n${trovate}`);
});
