// #2557 dopo il riallineamento: nella chat dei Mazzi la copia completa di una risposta interrotta (#2557) e la bolla
// del seguito nascosta (#1302.1) stanno insieme.

import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { htmlNegliAppunti } from '../../helpers/cronologiaAppunti.mjs';

const appunti = (app) => app.evaluate(({ clipboard }) => clipboard.readText());
const svuota = (app) => app.evaluate(({ clipboard }) => clipboard.writeText('niente'));

test('Mazzi: interrotta, poi il seguito: Copia porta parole e collegamento, mai la nota', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.DECKS_CHAT]: 'deepseek-flash', [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const P = globalThis.SN_PROVIDERS;
    const risposta = ({ attempts, messages }) => {
      const fatto = (text, finishReason = 'stop') => ({ text, finishReason, model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [] });
      const sistema = String((messages.find((m) => m.role === 'system') || {}).content || '');
      const ultimo = JSON.stringify((messages[messages.length - 1] || {}).content || '');
      if (/CARTE CANDIDATE/.test(ultimo)) return fatto('{"keep":[]}');
      if (sistema.includes('deck builder per Magic')) {
        return ultimo.includes('Continua da dove ti sei interrotto')
          ? fatto('e [qualche rampa](https://guida.test/rampa) in più.')
          : fatto('Prima riga.\n\nServono [più pescate](https://guida.test/pescate) e [[Sol Ring]]', 'length');
      }
      return fatto('{}');
    };
    P.completeWithFallback = async (o) => risposta(o);
    P.streamCompleteWithFallback = async (o) => {
      const r = risposta(o);
      try { o.onDelta && o.onDelta(r.text); } catch (_) {}
      return r;
    };
  });
  await home(app);
  const mazzi = await openTab('filo://decks/decks.html');
  await mazzi.waitForLoadState('domcontentloaded');
  await mazzi.click('#newDeck');
  await mazzi.fill('#chatInput', 'che ne pensi?');
  await mazzi.press('#chatInput', 'Enter');
  await expect(mazzi.locator('[data-continua]')).toBeVisible({ timeout: 15_000 });

  const controlla = async (bolla, { testo, link, via }) => {
    await svuota(app);
    if (via === 'tasto') {
      await bolla.hover();
      await bolla.getByRole('button', { name: 'Copia' }).click();
    } else {
      await bolla.locator('.dk-msg-text').first().click({ button: 'right' });
      await menuDi(mazzi).voce('Copia il messaggio').first().click();
    }
    await expect.poll(() => appunti(app)).toContain(testo);
    const t = await appunti(app);
    const h = await htmlNegliAppunti(app);
    expect(h).toContain(link);
    for (const x of [t, h]) {
      expect(x).not.toContain('si è interrotta');
      expect(x).not.toContain('[[');
      expect(x).not.toContain('Continua');
    }
    return t;
  };

  const prima = mazzi.locator('.dk-msg-bot').first();
  const ultima = mazzi.locator('.dk-msg-bot').last();
  for (const via of ['tasto', 'menu']) {
    expect(await controlla(prima, { testo: 'più pescate', link: 'https://guida.test/pescate', via })).toContain('Sol Ring');
  }
  await mazzi.locator('[data-continua]').click();
  await expect(ultima).toContainText('qualche rampa', { timeout: 15_000 });
  await expect(mazzi.locator('.dk-msg-user')).toHaveText(['che ne pensi?']);
  await mazzi.reload();
  await expect(ultima).toContainText('qualche rampa', { timeout: 15_000 });
  await expect(mazzi.locator('.dk-msg-user')).toHaveText(['che ne pensi?']);
  for (const via of ['tasto', 'menu']) {
    await controlla(prima, { testo: 'più pescate', link: 'https://guida.test/pescate', via });
    await controlla(ultima, { testo: 'qualche rampa', link: 'https://guida.test/rampa', via });
  }
});
