// Verifica #3358 giro 1, rilievo 1: in una chat incognito «rimettimi la seconda foto da sola» deve rimettere la foto
// già mostrata, come fuori dall'incognito (o il modello non deve vedere codici che non valgono più).

import { test, expect } from '../../fixtures/electron.mjs';
import { preparaImmagini, stubModello, chiedi } from '../../helpers/chatImmagini.mjs';

async function homeIncognito(app, shell) {
  await shell.evaluate(() => window.filoShell.openIncognito());
  await expect.poll(() => app.evaluate(async ({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoIncognito);
    const t = w && w._filoTabs && w._filoTabs.tabs[0];
    if (!t || !t.view || !String(t.view.webContents.getURL()).startsWith('filo://newtab')) return false;
    try { await t.view.webContents.executeJavaScript('document.documentElement.dataset.provaIncognito = "1"; true'); } catch (_) { return false; }
    return true;
  }), { timeout: 15_000 }).toBe(true);
  let incog = null;
  await expect.poll(async () => {
    for (const w of app.windows()) {
      if (!w.url().startsWith('filo://newtab')) continue;
      if (await w.evaluate(() => document.documentElement.dataset.provaIncognito === '1').catch(() => false)) { incog = w; return true; }
    }
    return false;
  }, { timeout: 15_000 }).toBe(true);
  await expect(incog.locator('#input')).toBeVisible();
  return incog;
}

test('r1 in incognito la foto già mostrata torna nella risposta al messaggio dopo', async ({ app, shell }) => {
  test.setTimeout(150_000);
  await preparaImmagini(app, 3);
  await stubModello(app, { chiamata: { azione: 'immagini', query: 'antilope' }, finale: 'Ecco tre antilopi.\n\n[[immagini: $ID0, $ID1, $ID2]]' });
  const page = await homeIncognito(app, shell);
  await chiedi(page, 'antilope immagine');
  const prima = page.locator('.dash-bubble-filo', { hasText: 'Ecco tre antilopi.' });
  await expect(prima.locator('.filo-galleria-img')).toHaveCount(3, { timeout: 30_000 });
  const seconda = await prima.locator('.filo-galleria-img').nth(1).getAttribute('src');
  // Il turno dopo il modello non cerca: cita la seconda foto col codice che ha ancora davanti nella conversazione.
  await app.evaluate(() => {
    globalThis.__citata = null;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta }) => {
      const visto = messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');
      const ids = [...new Set(visto.match(/\b[ig]\d+\b(?=:|,|\))/g) || [])];
      // Senza codici davanti il modello finto cerca di nuovo invece di fingere: qui li ha, e li usa.
      const text = ids[1] ? `Eccola di nuovo.\n\n[[immagine: ${ids[1]}]]` : 'Non ho più i codici.';
      globalThis.__citata = ids[1] || '';
      if (onDelta) onDelta(text);
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [], text, toolCalls: [], finishReason: 'stop' };
    };
  });
  await chiedi(page, 'rimettimi la seconda foto da sola');
  const dopo = page.locator('.dash-bubble-filo').last();
  await expect(dopo).toContainText(/Eccola di nuovo|Non ho più i codici/, { timeout: 30_000 });
  // Se il modello ha ancora davanti il codice, la foto deve comparire: «Eccola di nuovo» con sotto niente è il difetto.
  if (await app.evaluate(() => globalThis.__citata)) {
    await expect(dopo.locator('.filo-galleria-img')).toHaveCount(1, { timeout: 10_000 });
    await expect(dopo.locator('.filo-galleria-img')).toHaveAttribute('src', seconda);
  }
});
