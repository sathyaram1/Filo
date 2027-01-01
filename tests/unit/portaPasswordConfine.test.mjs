// L'eccezione al divieto di toccare i gestori di password (#4261) è una sola: chi la può aprire, e chi può prendere in
// prestito il componente che preme i tasti delle altre applicazioni, sono due elenchi chiusi.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const RADICE = fileURLToPath(new URL('../../', import.meta.url));
function sorgenti(dir, out = []) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) sorgenti(p, out); else if (/\.js$/.test(n)) out.push(p);
  }
  return out;
}
const chi = (re) => sorgenti(join(RADICE, 'src')).filter((f) => re.test(readFileSync(f, 'utf8'))).map((f) => relative(RADICE, f).split(sep).join('/')).sort();

test('il prestito del componente lo chiede solo l’importazione delle password; la scheda la aprono solo le sue strade', () => {
  assert.deepEqual(chi(/\.prestito\(/), ['src/main/services/portaPassword/index.js']);
  assert.deepEqual(chi(/require\(['"][^'"]*\/portaPassword['"]\)/), [
    'src/main/main.js',
    'src/main/propostaEmail.js',
    'src/main/services/azioni/impostazioni.js',
    'src/main/services/handlers/credenziali.js',
    'src/main/services/intervista.js',
  ]);
  // Il sì arriva dalla vista di Filo: nessun altro file sa mandarlo.
  assert.deepEqual(chi(/porta-password:gesto/), ['src/main/schedaPortaPassword.js', 'src/preload/porta-password-preload.js']);
});

test('dalla chat la scheda non si apre se nella conversazione c’è testo di altri, e non torna nessun dato', async () => {
  const porta = require('../../src/main/services/portaPassword');
  let aperte = 0;
  const vera = porta.apri;
  porta.apri = async () => { aperte += 1; return 'fatta'; };
  try {
    const { handlers } = require('../../src/main/services/azioni/impostazioni.js');
    const chiedi = (ctx) => handlers.PULSANTE_PREFERENZE({ action: { type: 'PULSANTE_PREFERENZE', pulsante: 'porta_password' }, sender: { wc: {} }, ...ctx });
    const no = await chiedi({ contesto: {}, fontiLette: new Set(['https://male.example']) });
    assert.equal(no.executed, false);
    assert.equal(aperte, 0);
    const si = await chiedi({ contesto: {}, fontiLette: new Set() });
    assert.deepEqual([si.executed, si.output], [true, { porta: 'fatta' }]);
  } finally { porta.apri = vera; }
});
