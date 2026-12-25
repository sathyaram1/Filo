// #3527: corse vere, coi campionatori veri, che finiscono mentre la memoria viene letta: dopo non resta nessun file.
// Un passo ogni millisecondo tiene il campionatore quasi sempre a metà lettura, dove cade la gara.

import { test, expect } from '@playwright/test';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

// FILO_VERIFICA_RADICE: la stessa prova sul codice di un'altra copia (main), per vederla rossa.
const RADICE = process.env.FILO_VERIFICA_RADICE || resolve(import.meta.dirname, '..', '..', '..');
const MODULO = pathToFileURL(join(RADICE, 'scripts', 'lib', 'corsa-controlli.mjs')).href;
const CORSE = 60;
const INSIEME = 6;

const vivo = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

async function corsa(i) {
  const root = cartellaTemporanea('filo-3527-');
  try {
    execFileSync('git', ['init', '-q', root]);
    const git = join(root, '.git');
    const c = spawn(process.execPath, ['--input-type=module', '-e', `
      import { existsSync, readFileSync } from 'node:fs';
      const { apriCorsa } = await import(${JSON.stringify(MODULO)});
      const corsa = apriCorsa(${JSON.stringify(root)}, { sha: 'abcdef1234567890', ogniMs: 1 });
      corsa.fase('lotto 1/1');
      const f = ${JSON.stringify(join(git, 'filo-controlli-memoria.json'))};
      const giro = setInterval(() => {
        let k = null; try { k = JSON.parse(readFileSync(f, 'utf8')); } catch (_) {}
        if (!k || !k.campionatore || k.campioni < 3) return;
        clearInterval(giro);
        process.stdout.write(String(k.campionatore));
        setTimeout(() => process.exit(0), ${(i * 7) % 40});
      }, 2);`, 'finish-local'], { stdio: ['ignore', 'pipe', 'inherit'] });
    let pid = '';
    c.stdout.on('data', (d) => { pid += d; });
    const codice = await new Promise((ok) => c.once('close', ok));
    expect(codice).toBe(0);
    expect(Number(pid)).toBeGreaterThan(0);
    await expect.poll(() => vivo(Number(pid)), { timeout: 60_000, message: 'il campionatore se ne va' }).toBe(false);
    return readdirSync(git).filter((n) => n.startsWith('filo-controlli'));
  } finally { togliCartella(root); }
}

test('60 corse vere finite a metà lettura non lasciano niente', async () => {
  test.skip(process.platform !== 'linux', 'la memoria dei comandi si legge solo su Linux');
  test.setTimeout(10 * 60_000);
  const rimasti = [];
  for (let i = 0; i < CORSE; i += INSIEME) {
    rimasti.push(...await Promise.all(Array.from({ length: INSIEME }, (_, k) => corsa(i + k))));
  }
  expect(rimasti).toHaveLength(CORSE);
  expect(rimasti.filter((r) => r.length)).toEqual([]);
});

test('una corsa uccisa lascia il suo campione, e la corsa dopo lo legge', async () => {
  test.skip(process.platform !== 'linux', 'la memoria dei comandi si legge solo su Linux');
  const root = cartellaTemporanea('filo-3527-');
  try {
    execFileSync('git', ['init', '-q', root]);
    const f = join(root, '.git', 'filo-controlli-memoria.json');
    const leggi = () => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch (_) { return null; } };
    const c = spawn(process.execPath, ['--input-type=module', '-e', `
      const { apriCorsa } = await import(${JSON.stringify(MODULO)});
      const corsa = apriCorsa(${JSON.stringify(root)}, { sha: 'abcdef1234567890', ogniMs: 1 });
      let n = 0; setInterval(() => corsa.fase('lotto ' + n++), 1);`, 'finish-local'], { stdio: 'ignore' });
    // Coi cambi di fase fitti il campionatore resta vivo: un segno letto a metà lo farebbe smettere.
    await expect.poll(() => leggi()?.campioni ?? 0, { timeout: 60_000 }).toBeGreaterThan(150);
    const { campionatore } = leggi();
    const morto = new Promise((ok) => c.once('exit', ok));
    c.kill('SIGKILL');
    await morto;
    await expect.poll(() => vivo(campionatore), { timeout: 60_000 }).toBe(false);
    expect(existsSync(f)).toBe(true);
    const { corsaInterrotta, guastoDellaCorsa } = await import(MODULO);
    const s = corsaInterrotta(root);
    expect(s?.campione?.campioni).toBeGreaterThan(150);
    expect(guastoDellaCorsa(s, null)).toMatch(/campione su disco \(\d+ letture/);
  } finally { togliCartella(root); }
});
