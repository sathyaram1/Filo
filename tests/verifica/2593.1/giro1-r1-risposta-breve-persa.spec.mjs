// #2593.1, giro 1 — la risposta breve scritta insieme all'azione resta visibile anche se il secondo giro dice solo «Fatto».
// Le due frasi del secondo giro sono di modelli veri (DeepSeek V4 Pro, Gemma 4 31B), chiamati con questo stesso turno.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

for (const [domanda, risposta, chiave, secondo] of [
  ['cos\'è il tema scuro?', 'Il tema scuro usa sfondi scuri e scritte chiare: di sera stanca meno gli occhi. Te l\'ho acceso.', 'stanca meno gli occhi',
    'Fatto. Se vuoi tornare indietro, trovi «annulla» accanto al tuo messaggio.'],
  ['il tema scuro consuma meno batteria?', 'Sì, ma solo sugli schermi OLED: lì i punti neri sono spenti. Te lo attivo.', 'solo sugli schermi OLED',
    'Ho impostato il tema scuro. Puoi rimetterlo com\'era chiedendo a me.'],
]) {
  test(`r1 «${domanda}»: la risposta scritta con l'azione resta nella chat`, async ({ app }) => {
    test.setTimeout(60_000);
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ theme: 'light' }));
    const page = await home(app);
    await modelloFinto(app, [
      { text: risposta, toolCalls: [{ id: 'p1', name: 'IMPOSTA_PREFERENZA', arguments: '{"chiave":"tema","valore":"scuro"}' }] },
      { text: secondo },
    ]);
    await chiedi(page, domanda);
    await expect(page.locator('.dash-activity').last()).toHaveAttribute('data-phase', 'done', { timeout: 15_000 });
    await expect(page.locator('#sendBtn')).toBeVisible();
    await expect(page.locator('.dash-bubble-filo', { hasText: chiave })).toBeVisible({ timeout: 3000 });
    await ripristina(app);
  });
}
