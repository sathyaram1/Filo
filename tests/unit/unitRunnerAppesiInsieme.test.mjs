// Il lanciatore degli unit con più file appesi in mezzo ai sani (#1322): un tetto e poco più per tutti, ogni rosso col
// suo tempo vero, nessun esito di un sano perso; a gruppi conti uguali a node. Le regole stanno in scripts/run-unit-tests.mjs.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawn } from 'node:child_process';

import {
  REPO_ROOT, guardiaPerFile, testoFileChiusi, testoFermo, sommaRiepiloghi, testoRiepilogo, argomentiInPiu,
} from '../../scripts/run-unit-tests.mjs';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { TETTO_ATTESA_MS } from '../helpers/attese.mjs';

const LANCIATORE = join(REPO_ROOT, 'scripts', 'run-unit-tests.mjs');

const APPESO = "import { test } from 'node:test';\ntest('prima', () => {});\n"
  + "test('appesa', async () => { setInterval(() => {}, 1000); await new Promise(() => {}); });\n";
const SANO = (n) => `import { test } from 'node:test';\ntest('sana ${n}', () => new Promise((ok) => setTimeout(ok, 200)));\n`;

/** Il lanciatore su `dir`, con l'uscita raccolta e la durata vera. */
function corsa(dir, args, env = {}) {
  return new Promise((ok) => {
    const e = { ...process.env, FILO_UNIT_DIR: dir, ...env };
    delete e.NODE_TEST_CONTEXT;
    const t0 = Date.now();
    const c = spawn(process.execPath, [LANCIATORE, ...args], { env: e, cwd: REPO_ROOT });
    let stdout = '';
    let stderr = '';
    c.stdout.on('data', (d) => { stdout += d; });
    c.stderr.on('data', (d) => { stderr += d; });
    const ferma = setTimeout(() => c.kill('SIGKILL'), TETTO_ATTESA_MS);
    c.on('close', (status) => { clearTimeout(ferma); ok({ status, stdout, stderr, durata: Date.now() - t0 }); });
  });
}

const secondiDetti = (uscita, nome) => {
  const m = uscita.match(new RegExp(`ROSSO: .*${nome.replace(/\./g, '\\.')} non è andato avanti per (\\d+) (secondi|minut[oi])`));
  return m ? Number(m[1]) * (m[2] === 'secondi' ? 1 : 60) : null;
};

test('tre appesi in mezzo a sedici sani, quattro alla volta: un tetto e poco più, e ogni rosso dice il suo tempo vero', async () => {
  const dir = cartellaTemporanea('filo-appesi-sparsi-');
  try {
    const tetto = 4000;
    const appesi = [];
    for (let i = 1; i <= 19; i++) {
      const appeso = i % 6 === 3;
      const nome = `f${String(i).padStart(2, '0')}-${appeso ? 'appeso' : 'sano'}.test.mjs`;
      if (appeso) appesi.push(nome);
      writeFileSync(join(dir, nome), appeso ? APPESO : SANO(i));
    }
    assert.equal(appesi.length, 3);
    const r = await corsa(dir, ['--test-concurrency=4'], { FILO_UNIT_TETTO_FERMO_MS: String(tetto) });
    const uscita = `${r.stdout}\n${r.stderr}`;
    for (let i = 1; i <= 19; i++) if (i % 6 !== 3) assert.match(r.stdout, new RegExp(`^ok \\d+ - sana ${i}$`, 'm'), uscita);
    for (const n of appesi) {
      const s = secondiDetti(r.stdout, n);
      assert.ok(s !== null, `${n} senza il suo rosso:\n${uscita}`);
      assert.ok(s * 1000 >= tetto - 500 && s * 1000 <= r.durata, `${n}: detto fermo ${s} s, la corsa è durata ${r.durata} ms`);
    }
    assert.doesNotMatch(r.stdout, /la corsa è stata chiusa/, uscita);
    assert.ok(r.durata < tetto * 2.5, `la corsa è durata ${r.durata} ms: in fila tre appesi costano tre tetti (${tetto * 3} ms)`);
    assert.equal(r.status, 1);
  } finally {
    togliCartella(dir);
  }
});
