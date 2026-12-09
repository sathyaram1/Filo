// Verifica #2997.2, giro 2: una connessione aperta da una prova e lasciata accesa è un avanzo della prova, come un
// programma dimenticato: il file si chiude col margine breve, e il rosso non la dice «aperta fuori dalle prove».
import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const ROOT = resolve(process.cwd());
const MARGINE = 3000;
test.setTimeout(5 * 60_000);

test('r1 connessione aperta e accettata dentro una prova, poi dimenticata: margine breve e nessun «fuori dalle prove»', () => {
  const dir = cartellaTemporanea('filo-2997-2-g2-');
  try {
    writeFileSync(join(dir, 'a-connessione-dimenticata.test.mjs'), "import { test } from 'node:test';\nimport net from 'node:net';\n"
      + "test('apre e dimentica', () => new Promise((ok) => { const s = net.createServer(() => {}).listen(0, '127.0.0.1', () => { net.connect(s.address().port, '127.0.0.1', ok); s.unref(); }); }));\n");
    const env = { ...process.env, FILO_UNIT_DIR: dir, FILO_UNIT_TETTO_FERMO_MS: '60000', FILO_UNIT_MARGINE_FINITE_MS: String(MARGINE), FILO_UNIT_MARGINE_LAVORO_MS: String(4 * MARGINE) };
    delete env.NODE_TEST_CONTEXT;
    const r = spawnSync(process.execPath, ['scripts/run-unit-tests.mjs'], { cwd: ROOT, env, encoding: 'utf8', timeout: 4 * 60_000 });
    const out = `${r.stdout}\n${r.stderr}`;
    expect(out).toMatch(/a-connessione-dimenticata\.test\.mjs ha dato l'esito di tutte le sue prove ma per 3 secondi non è uscito/);
    expect(out).not.toMatch(/fuori dalle prove/);
  } finally {
    togliCartella(dir);
  }
});
