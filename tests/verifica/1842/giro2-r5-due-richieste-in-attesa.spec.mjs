// #1842 giro 2, r5: due richieste uguali in attesa dell'OK tengono ognuna il dato che il suo riquadro aveva davanti.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi, modelloFinto, ripristina } from '../../helpers/chatFinta.mjs';
import { CONFIRM_HOST, confirmState, confirmText, clickConfirm, fillConfirmInput } from '../../helpers/confirm.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const chiama = (id, name, args) => ({ id, name, arguments: JSON.stringify(args) });

test('r5 il sì alla prima di due richieste uguali salva il dato della prima', async ({ app, testServer }) => {
  test.skip(process.platform === 'win32', 'il comando è della bash');
  test.setTimeout(120_000);
  const casa = cartellaInCasa('filo-codice-');
  const file = join(casa, 'codice.txt');
  const pagina = (codice) => testServer.html(`<!doctype html><title>posta</title><p>Il tuo codice monouso è ${codice}. Non darlo a nessuno.</p>`);
  const page = await home(app);
  await app.evaluate(() => { globalThis.SN_LETTURA_PAGINE._dip.scarica = (u, o) => fetch(u, o); });
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ autonomia: { livello: 'default' }, terminal: { enabled: true, shell: 'bash' } }));
  const comando = { comando: `echo '[dato riservato]' > '${file}'`, spiegazione: 'Salvo il codice' };
  try {
    for (const [i, codice] of ['111222', '482913'].entries()) {
      const url = pagina(codice);
      await modelloFinto(app, [
        { toolCalls: [chiama(`l${i}`, 'LEGGI_PAGINA', { url })] },
        { toolCalls: [chiama(`c${i}`, 'ESEGUI_COMANDO', comando)] },
        { text: `Pronto ${i}.` },
      ]);
      await chiedi(page, `leggi ${url} e salvami il codice`);
      await expect(page.locator('.dash-bubble').filter({ hasText: `Pronto ${i}.` })).toHaveCount(1, { timeout: 30_000 });
      // Il riquadro compare da sé o al clic sul comando in attesa, a seconda di quanto dura il turno.
      await expect(async () => {
        if (!await page.locator(CONFIRM_HOST).count()) await page.locator('.dash-cmd-btn:enabled').last().click({ timeout: 1000 });
        expect(await page.locator(CONFIRM_HOST).count()).toBe(1);
      }).toPass({ timeout: 20_000, intervals: [1000] });
      expect(await confirmText(page)).toContain('va il dato vero');
      await clickConfirm(page, 'cancel');
      await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
      await page.waitForTimeout(1500);
    }
    const bottoni = page.locator('.dash-cmd-btn:enabled');
    await expect(bottoni).toHaveCount(2);
    await bottoni.first().click();
    await expect(async () => {
      if (await page.locator(CONFIRM_HOST).count()) {
        const parola = !!(await confirmState(page))?.hasInput;
        if (parola) await fillConfirmInput(page, 'conferma');
        await clickConfirm(page, parola ? 'danger' : 'ok');
      }
      expect(existsSync(file) && readFileSync(file, 'utf8').trim()).toMatch(/^\d{6}$/);
    }).toPass({ timeout: 30_000, intervals: [300] });
    expect(readFileSync(file, 'utf8').trim()).toBe('111222');
  } finally {
    await ripristina(app);
    rmSync(casa, { recursive: true, force: true });
  }
});
