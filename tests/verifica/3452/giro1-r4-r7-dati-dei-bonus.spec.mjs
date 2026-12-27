// Giro 1 di #3452: dove i dati del cerca bonus escono o restano contro la promessa. Il numero nel titolo è il posto nella critica.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { prepara, copione, PAGINA, s } from './_banco.mjs';
import { clickConfirm } from '../../helpers/confirm.mjs';

test('r4 un rifiuto del fornitore che ripete la richiesta non porta i dati dei bonus in un feedback', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await app.evaluate(() => { globalThis.__veroGiro = globalThis.SN_PROVIDERS.completeWithFallback; });
  await prepara(app);
  await app.evaluate(() => {
    globalThis.SN_PROVIDERS.completeWithFallback = globalThis.__veroGiro;
    globalThis.__feedback = [];
    globalThis.SN_FEEDBACK.submit = async (p) => { globalThis.__feedback.push(JSON.stringify(p)); return { id: 'fb-1', seq: 1, failed: [] }; };
    // La forma documentata di un rifiuto per moderazione: `flagged_input` è un pezzo del testo mandato.
    const prima = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      const u = String(url && url.url ? url.url : url);
      if (!/openrouter\.ai\/api\/v1\/chat\/completions/.test(u)) return prima(url, init);
      const detto = JSON.parse(init.body).messages.at(-1).content;
      const testo = typeof detto === 'string' ? detto : detto.map((x) => x.text || '').join(' ');
      return new Response(JSON.stringify({ error: { code: 403, message: 'flagged', metadata: { reasons: ['health'], flagged_input: testo.slice(0, 100) } } }), { status: 403, headers: { 'content-type': 'application/json' } });
    };
  });
  const page = await openTab(`${PAGINA}#bonus`);
  await page.locator('#bonusDetto').fill('mio figlio ha una disabilità grave e faccio il cassiere');
  await page.locator('#bonusDetto').press('Enter');
  await expect(page.locator('.ric-chat .ric-errore')).toContainText('Non riuscito', { timeout: 30_000 });
  await page.evaluate(() => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.SUBMIT_FEEDBACK, payload: { text: 'I bonus non vanno' } }));
  await expect.poll(() => app.evaluate(() => globalThis.__feedback.length), { timeout: 20_000 }).toBe(1);
  const mandato = await app.evaluate(() => globalThis.__feedback[0]);
  expect(mandato).toContain('I bonus non vanno');
  expect(mandato).not.toMatch(/disabilit|cassiere/);
});

test('r5 «Cancella i miei dati» durante una risposta non lascia tornare i dati', async ({ app, openTab }) => {
  await prepara(app);
  const page = await openTab(`${PAGINA}#bonus`);
  const manda = async (t) => { await page.locator('#bonusDetto').fill(t); await page.locator('#bonusDetto').press('Enter'); };
  await copione(app, 'avvio', [[s('profilo', { comune: 'Torino' })], 'Segnato.', { dopo: 2500, poi: [s('profilo', { disabilita: 'un figlio con disabilità' })] }, 'Segnato.']);
  await manda('vivo a Torino');
  await expect(page.locator('.ric-dato')).toHaveCount(1);
  await manda('mio figlio ha una disabilità');
  await page.getByRole('button', { name: 'Cancella i miei dati' }).click();
  await clickConfirm(page, 'ok');
  await expect(page.locator('.ric-dato')).toHaveCount(0);
  await page.waitForTimeout(3500);
  const cartella = await app.evaluate(({ app: a }) => a.getPath('userData'));
  expect.soft(existsSync(join(cartella, 'profilo-bonus.bin'))).toBe(false);
  await expect(page.locator('.ric-dato')).toHaveCount(0);
});
