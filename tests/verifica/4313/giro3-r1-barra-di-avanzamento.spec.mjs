import { test, expect } from '../../fixtures/electron.mjs';
import { join } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { clickConfirm } from '../../helpers/confirm.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

// Un programma che riscrive la sua riga (curl, robocopy, wget) come in un terminale: una riga sola, che cambia sul posto.
function scaricamento() {
  const dir = join(cartellaTemporanea('filo-verifica-'), 'lavoro');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'scarica.js');
  writeFileSync(file, `let n = 0;
const t = setInterval(() => { n += 1; process.stdout.write('\\r\\x1b[32mscaricati ' + n + '%\\x1b[0m'); }, 70);
setTimeout(() => { clearInterval(t); console.error('\\n\\x1b[31mnpm error\\x1b[0m disco pieno'); process.exitCode = 1; }, 9000);`);
  return `node "${file}"`;
}
const volte = (testo) => testo.split('scaricati').length - 1;

test('r1: la percentuale che un comando riscrive resta una riga sola, e i codici dei colori non si leggono', async ({ app }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } }));
  await modelloFinto(app, [
    { toolCalls: [{ id: 'c1', name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando: scaricamento() }) }] },
    { text: 'Non è riuscito.' },
  ]);
  const page = await home(app);
  await chiedi(page, 'scarica');
  await page.locator('.dash-action-btn-primary:enabled').last().click();
  await clickConfirm(page);
  const vivo = page.locator('.dash-cmd-vivo');
  await expect(vivo).toContainText('scaricati', { timeout: 15_000 });
  const inCorso = await vivo.locator('pre').innerText();
  const esito = page.locator('.dash-cmd-result').first();
  await expect(esito).toContainText('disco pieno', { timeout: 20_000 });
  const finale = await esito.innerText();
  await ripristina(app);
  expect.soft(volte(inCorso), 'dal vivo').toBe(1);
  expect.soft(volte(finale), 'alla fine').toBe(1);
  expect.soft(finale.includes('\x1b'), 'codici dei colori nel riquadro finale').toBe(false);
});
