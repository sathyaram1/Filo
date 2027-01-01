// r3 — un server lasciato acceso da un comando di Filo muore con Filo: finché gira, l'aggiornamento aspetta.
import { test, expect } from '../../fixtures/electron.mjs';
import { execFileSync } from 'node:child_process';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';
import { clickConfirm } from '../../helpers/confirm.mjs';
import { impedimento } from './giro3-aiuti.mjs';

const vivo = (n) => { try { return !!execFileSync('pgrep', ['-x', '-f', `sleep ${n}`]).toString().trim(); } catch (_) { return false; } };
test.skip(process.platform === 'win32', 'la prova usa sleep e pgrep');
test.afterAll(() => { for (const n of [7777, 7778]) { try { execFileSync('pkill', ['-x', '-f', `sleep ${n}`]); } catch (_) {} } });

test('r3 un comando scritto a mano e lasciato andare in sottofondo', async ({ app }) => {
  const h = await home(app);
  await h.locator('#input').fill('/sleep 7777 &');
  await h.keyboard.press('Enter');
  await expect(h.locator('.sn-confirm-host')).toBeVisible({ timeout: 10_000 });
  const chiesto = await impedimento(app);
  await clickConfirm(h, 'ok');
  await expect.poll(() => vivo(7777), { timeout: 10_000 }).toBe(true);
  await h.waitForTimeout(3000);
  expect({ domandaAperta: !!chiesto, server: await impedimento(app) }).toEqual({ domandaAperta: true, server: 'comando' });
});

test('r3 un server avviato dalla chat', async ({ app }) => {
  const h = await home(app);
  await modelloFinto(app, [{ toolCalls: [{ id: 'a', name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando: 'nohup sleep 7778 > /dev/null 2>&1 &', spiegazione: 'avvio il server' }) }] }, { text: 'Il server è partito.' }]);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true, shell: 'bash' } }));
  await chiedi(h, 'avvia il server');
  await h.locator('text=nohup sleep 7778 >> visible=true').first().click({ timeout: 10_000 });
  await clickConfirm(h, 'ok', { timeout: 10_000 });
  await expect.poll(() => vivo(7778), { timeout: 10_000 }).toBe(true);
  await h.waitForTimeout(5000);
  expect(await impedimento(app)).toBe('comando');
});
