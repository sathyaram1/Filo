// Verifica #1710, giro 1: un filo vero oltre i 512 MB, esportato con una chiave salvata e rimesso in un altro profilo.
import { test, expect, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { clickConfirm, confirmText } from '../../helpers/confirm.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';
import { createWriteStream, existsSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import '../../../src/shared/filoEventi.js';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const E = globalThis.SN_FILO_EVENTI;
const CHIAVE = ['sk', 'or', 'v1', 'prova'.repeat(9)].join('-');
const N = 150_000;

async function avvia(userData) {
  const app = await electron.launch({ args: [...argomentiScala, '.'], cwd: APP_ROOT, env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test', FILO_TEST_ACCOLTO: '1' } });
  const shell = await primaFinestra(app);
  await shell.waitForLoadState('domcontentloaded');
  await shell.evaluate(() => window.filoShell.tabs.open('filo://security/security.html'));
  let p = null;
  await expect.poll(() => { p = app.windows().find((w) => w.url().includes('security')); return !!p; }, { timeout: 60_000 }).toBe(true);
  await p.waitForLoadState('domcontentloaded');
  return { app, p };
}

test('filo oltre 512 MB: esporta senza chiave, importa tutto', async () => {
  test.setTimeout(1_500_000);
  const a = cartellaTemporanea('v1710-a-');
  const b = cartellaTemporanea('v1710-b-');
  const zip = join(b, 'backup.zip');
  try {
    mkdirSync(join(a, 'filo'), { recursive: true });
    writeFileSync(join(a, 'storage.json'), JSON.stringify({ settings: { apiKeys: { openrouter: CHIAVE } } }));
    const f = join(a, 'filo', 'eventi.jsonl');
    const w = createWriteStream(f);
    const riempi = 'parole di una pagina molto lunga '.repeat(125);
    for (let i = 0; i < N; i++) {
      const ev = E.crea(E.TIPI.NAVIGAZIONE, { url: `https://sito.example/${i}`, titolo: `Pagina ${i} ${i % 50_000 === 7 ? CHIAVE : ''} ${riempi}` }, { dispositivo: 'prova' });
      if (!w.write(E.riga(ev))) await new Promise((r) => w.once('drain', r));
    }
    await new Promise((r) => w.end(r));
    console.log('filo MB', Math.round(statSync(f).size / 1e6));
    expect(statSync(f).size).toBeGreaterThan(560e6);

    let { app, p } = await avvia(a);
    try {
      await app.evaluate(({ dialog }, z) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: z }); }, zip);
      await expect.poll(() => app.evaluate(async () => (await globalThis.SN_IL_FILO.pagine()).length), { timeout: 180_000 }).toBe(N);
      const t0 = Date.now();
      await p.locator('#sec-export-btn').click();
      await expect.poll(() => existsSync(zip), { timeout: 400_000 }).toBe(true);
      await expect(p.locator('#sec-export-btn')).toBeEnabled({ timeout: 60_000 });
      console.log('esporta s', (Date.now() - t0) / 1000, 'zip MB', Math.round(statSync(zip).size / 1e6), await p.locator('#sec-export-hint').textContent().catch(() => ''));
    } finally { await chiudiApp(app); }
    expect(statSync(zip).size).toBeGreaterThan(560e6);
    const g = spawnSync('grep', ['-c', '-a', CHIAVE, zip], { encoding: 'utf8' });
    console.log('righe con la chiave:', g.stdout.trim());
    expect(g.stdout.trim()).toBe('0');
    console.log(spawnSync('unzip', ['-t', zip], { encoding: 'utf8' }).stdout?.slice(0, 400));

    ({ app, p } = await avvia(b));
    try {
      await app.evaluate(({ dialog }, z) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [z] }); }, zip);
      const t1 = Date.now();
      await p.locator('#sec-import-btn').click();
      await expect.poll(() => confirmText(p), { timeout: 300_000 }).toContain('150');
      console.log('anteprima s', (Date.now() - t1) / 1000, JSON.stringify(await confirmText(p)));
      await clickConfirm(p, 'ok');
      await expect.poll(() => app.evaluate(async () => (await globalThis.SN_IL_FILO.pagine()).filter((x) => x.url.includes('sito.example')).length).catch(() => -1), { timeout: 400_000 }).toBe(N);
      console.log('importa s', (Date.now() - t1) / 1000, 'filo MB', Math.round(statSync(join(b, 'filo', 'eventi.jsonl')).size / 1e6));
    } finally { await chiudiApp(app); }
  } finally {
    rmSync(a, { recursive: true, force: true });
    rmSync(b, { recursive: true, force: true });
  }
});
