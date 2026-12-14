// Verifica #3182 giro 2, rilievo 2: quando due corse del banco su main hanno fra loro altre fusioni (le corse in coda
// le salta la concorrenza di GitHub), lo storico deve nominare tutte le fusioni del salto, come fa già la suite.
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { writeFileSync, chmodSync, rmSync } from 'node:fs';
import { join, delimiter } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

const RADICE = fileURLToPath(new URL('../../..', import.meta.url));
const git = (args) => execFileSync('git', args, { cwd: RADICE, encoding: 'utf8' }).trim();

test.skip(process.platform === 'win32', 'il gh finto è uno script con lo shebang');

test('r2 un peggioramento fra due corse lontane nomina ogni fusione del salto, non solo l\'ultima', async () => {
  const primo = git(['rev-list', '--first-parent', '--max-count=4', 'origin/main']).split('\n');
  const [z, y2, y1, x] = primo;
  const riga = (commit, valore) => `2026-12-14T10:00:00.0000000Z [registro-banco] ${JSON.stringify({
    v: 1, commit, piattaforma: 'win32-x64', durataMs: 1000, scenario: 'avvio', ripetizioni: [3, 3],
    numeri: { richieste: [valore, 0], tempoMs: [valore * 10, 0.01] },
  })}`;
  const cartella = cartellaTemporanea('filo-verifica-3182-gh-');
  try {
    const dati = {
      runs: [
        { id: 1, head_sha: x, html_url: 'u1', created_at: '2026-12-14T09:00:00Z', event: 'push' },
        { id: 2, head_sha: z, html_url: 'u2', created_at: '2026-12-14T11:00:00Z', event: 'push' },
      ],
      logs: { 11: riga(x, 10), 12: riga(z, 20) },
    };
    writeFileSync(join(cartella, 'dati.json'), JSON.stringify(dati));
    const gh = join(cartella, 'gh');
    writeFileSync(gh, `#!/usr/bin/env node
const d = require(${JSON.stringify(join(cartella, 'dati.json'))});
const url = process.argv.slice(2).find((a) => a.startsWith('repos/')) || '';
let m;
if (url.includes('/workflows/banco.yml/runs')) process.stdout.write(JSON.stringify(d.runs));
else if ((m = url.match(/runs\\/(\\d+)\\/jobs/))) process.stdout.write(JSON.stringify([{ id: 10 + Number(m[1]), name: 'banco' }]));
else if ((m = url.match(/jobs\\/(\\d+)\\/logs/))) process.stdout.write(d.logs[m[1]] || '');
else process.exit(1);
`);
    chmodSync(gh, 0o755);
    const uscita = execFileSync(process.execPath, [join(RADICE, 'scripts', 'banco-storico.mjs')], {
      cwd: RADICE, encoding: 'utf8',
      env: { ...process.env, GITHUB_REPOSITORY: 'filo/finto', PATH: `${cartella}${delimiter}${process.env.PATH}` },
    });
    expect(uscita).toContain('Fusioni che hanno peggiorato');
    // Le due fusioni saltate stanno nel salto da x a z: una delle tre ha portato il peggioramento.
    for (const c of [y1, y2, z]) {
      const soggetto = git(['log', '-1', '--format=%s', c]);
      expect(uscita.includes(c.slice(0, 7)) || uscita.includes(soggetto), `la fusione ${c.slice(0, 10)} «${soggetto}» non è nominata:\n${uscita}`).toBe(true);
    }
  } finally {
    try { rmSync(cartella, { recursive: true, force: true }); } catch (_) {}
  }
});
