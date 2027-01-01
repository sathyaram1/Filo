// #4303 giro 1, rilievo 1: quello che si scrive nella barra non va a nessun modello prima di Invio, nemmeno al correttore.
import { test, expect } from '../../fixtures/electron.mjs';
import { batti, tastieraAllaPagina } from '../../helpers/barraIndirizzo.mjs';
import { modelloFinto, ripristina } from '../../helpers/chatFinta.mjs';

// La chat si prepara da sola, come nell'uso vero.
test.use({ riservaNuovaScheda: true });

test('r1 il testo scritto nella barra non parte verso un modello prima di Invio', async ({ app, openTab, testServer }) => {
  await modelloFinto(app, [{ text: 'ok' }]);
  await app.evaluate(() => {
    globalThis.__partiti = [];
    const P = globalThis.SN_PROVIDERS;
    for (const n of ['completeWithFallback', 'streamCompleteWithFallback']) {
      const vero = P[n];
      P[n] = (a) => { if (JSON.stringify(a.messages || '').includes('rssmra80a01h501u')) globalThis.__partiti.push(n); return vero(a); };
    }
  });
  try {
    await testServer.openReady(openTab, '<!doctype html><title>Catasto</title><body><h1>Visura</h1></body>');
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.chatAccanto.pronta), { timeout: 15000 }).toBe(true);
    await tastieraAllaPagina(app);
    await batti(app, [...'il mio codyce fiscale e rssmra80a01h501u'].map((c) => (c === ' ' ? 'Space' : c)));
    const chat = app.windows().find((p) => p.url().includes('accanto=1'));
    await expect(chat.locator('#input')).toHaveValue('il mio codyce fiscale e rssmra80a01h501u');
    await chat.waitForTimeout(6000);
    expect(await app.evaluate(() => globalThis.__partiti)).toEqual([]);
  } finally { await ripristina(app); }
});
