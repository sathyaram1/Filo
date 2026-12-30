// #2593.1, giro 1 — la risposta breve scritta insieme all'azione resta visibile anche se il secondo giro dice solo «Fatto».
// La frase del secondo giro è di un modello vero (DeepSeek V4 Pro), chiamato con questo stesso turno.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

test('r1 «cos\'è il tema scuro?»: la risposta breve scritta con l\'azione resta nella chat', async ({ app }) => {
  test.setTimeout(60_000);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ theme: 'light' }));
  const page = await home(app);
  await modelloFinto(app, [
    { text: 'Il tema scuro usa sfondi scuri e scritte chiare: di sera stanca meno gli occhi. Te l\'ho acceso.',
      toolCalls: [{ id: 'p1', name: 'IMPOSTA_PREFERENZA', arguments: '{"chiave":"tema","valore":"scuro"}' }] },
    { text: 'Fatto. Se vuoi tornare indietro, trovi «annulla» accanto al tuo messaggio.' },
  ]);
  await chiedi(page, 'cos\'è il tema scuro?');
  await expect(page.locator('.dash-activity').last()).toHaveAttribute('data-phase', 'done', { timeout: 15_000 });
  await expect(page.locator('#sendBtn')).toBeVisible();
  await expect(page.locator('.dash-bubble-filo', { hasText: 'stanca meno gli occhi' })).toBeVisible({ timeout: 3000 });
  await ripristina(app);
});
