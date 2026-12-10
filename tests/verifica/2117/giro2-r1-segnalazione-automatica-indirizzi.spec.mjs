// Verifica #2117, giro 2, rilievo 1: la segnalazione automatica, che le Preferenze dicono anonima e senza indirizzi, non
// deve portare gli indirizzi delle pagine aperte dentro versione ed errori. Finte sono solo la rete e il modello.

import { test, expect } from '../../fixtures/electron.mjs';

async function newtabPage(app) {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const win = app.windows().find((w) => w.url().startsWith('filo://newtab'));
    if (win) { await win.waitForLoadState('domcontentloaded'); return win; }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('newtab non trovata');
}

const INDIRIZZO = 'http://127.0.0.1:9/cartella-clinica?paziente=Rossi';

test('r1 la segnalazione automatica non porta gli indirizzi delle pagine aperte', async ({ app, shell, avvisi, openTab, testServer }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const chat = await newtabPage(app);
  await expect(chat.locator('#input')).toBeVisible();

  // Una pagina con un riquadro che non si carica (succede con ogni pubblicità bloccata): l'indirizzo finisce negli
  // errori del processo principale.
  await testServer.openReady(openTab, `<!doctype html><html><head><meta charset="utf-8"><title>Pagina</title></head>
    <body><h1>Pagina</h1><iframe src="${INDIRIZZO}"></iframe></body></html>`);
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_FEEDBACK_DIAGNOSI.componi()).testo), { timeout: 15_000 })
    .toContain('cartella-clinica');
  await shell.locator('.tab').first().click();
  await expect(chat.locator('#input')).toBeVisible();

  await app.evaluate(async () => {
    const M = process.getBuiltinModule('module');
    const k = Object.keys(M._cache).find((x) => /auth[\\/]google-auth\.js$/.test(x));
    const ga = M._cache[k].exports;
    ga.isAdmin = () => false;
    ga.isSignedIn = () => false;
    ga.accessoOwnerCaduto = () => false;
    ga.getIdToken = async () => null;
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, onDelta }) => {
      const text = JSON.stringify({ text: 'Questo non lo so fare.', actions: [] });
      try { onDelta && onDelta(text); } catch (_) {}
      return { text, model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
    const AF = globalThis.SN_AUTO_FEEDBACK;
    AF.analyzeReply = () => ({ kind: 'complaint' });
    AF.composeProposal = () => null;
    AF.chiaveInvio = () => 'verifica-2117';
    AF.compose = () => ({ text: 'Problema riscontrato durante l\'uso di Filo', name: 'Problema segnalato automaticamente', clientId: 'auto:complaint' });
    // La cifratura vera resta: si annota solo cosa le arriva in chiaro.
    globalThis.__inChiaro = [];
    globalThis.__scritte = [];
    const Cr = globalThis.SN_FEEDBACK_CRYPTO;
    const cifra = Cr.encryptForOwner.bind(Cr);
    Cr.encryptForOwner = async (t, ...resto) => { globalThis.__inChiaro.push(String(t)); return cifra(t, ...resto); };
    const rete = globalThis.fetch;
    globalThis.fetch = async (url, opz) => {
      const u = String(url);
      if (u.includes('firestore.googleapis.com')) {
        if (u.includes(':commit')) {
          globalThis.__scritte.push(String((opz && opz.body) || ''));
          return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
        return new Response('{}', { status: 404, headers: { 'Content-Type': 'application/json' } });
      }
      return rete(url, opz);
    };
  });

  await chat.locator('#input').fill('fammi una cosa che non sai fare');
  await chat.locator('#sendBtn').click();
  const vista = await avvisi();
  const toast = vista.locator('.shell-notif.show', { hasText: 'segnalato a chi sviluppa Filo' });
  await expect(toast).toHaveCount(1, { timeout: 20_000 });
  await toast.locator('.shell-notif-close').click();
  await expect.poll(() => app.evaluate(() => globalThis.__scritte.length), { timeout: 20_000 }).toBe(1);

  const inChiaro = await app.evaluate(() => globalThis.__inChiaro);
  expect(inChiaro.join('\n'), 'la segnalazione è partita senza passare dalla cifratura').toContain('Problema riscontrato');
  expect(inChiaro.join('\n'), 'la segnalazione automatica e anonima porta l\'indirizzo di una pagina aperta')
    .not.toContain('cartella-clinica');
});
