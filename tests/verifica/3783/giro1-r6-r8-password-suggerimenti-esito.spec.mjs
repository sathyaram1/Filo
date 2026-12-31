// #3783 giro 1, rilievi 6, 7 e 8 — pagine delle password negli altri browser, sito di un suggerimento, perché del no.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { CONFIRM_HOST, clickConfirm, confirmState, scrollConfirmToEnd, fillConfirmInput } from '../../helpers/confirm.mjs';
import { sito, aperta, nellaScheda, chiamata, MANDA } from './_aiuti.mjs';

test('r6 il gestore password di Google e quello nelle impostazioni di Edge restano vietati anche quando l\'indirizzo si legge', async ({ app }) => {
  await home(app);
  const livelli = await app.evaluate(() => [
    ['chrome.exe', 'Google Password Manager - Google Chrome', 'passwords.google.com'],
    ['msedge.exe', 'Password - Personale - Microsoft Edge', 'edge://settings/autofill/passwords'],
  ].map(([appl, window, url]) => globalThis.SN_TARGET_CLASSIFY.classifyDetail({ app: appl, window, url, role: 'window', name: window, resolvedBy: 'tree' }, 'leggi').level));
  expect(livelli).toEqual(['floor', 'floor']);
});

test('r7 un suggerimento con l\'indirizzo scritto senza «https://» dice lo stesso quale sito apre', async ({ app }) => {
  const page = await home(app);
  const carta = page.locator('#tieni .dash-carta[data-tipo="suggerimenti"]');
  await expect(carta.locator('.dash-carta-stato')).not.toHaveText('…', { timeout: 15_000 });
  await page.evaluate(() => window.SN_DASH_CARTE.setSuggerimenti([
    { text: 'Rinnovo carta d\'identità', icon: 'link', importance: 9, action: { type: 'NAVIGA', url: 'www.comune.milano.it/carta' } },
  ]));
  await expect(carta.locator('.dash-carta-voce', { hasText: 'Rinnovo' }).locator('.dash-carta-voce-coda')).toHaveText('comune.milano.it', { timeout: 5_000 });
});

test('r8 dopo un sì fermato la chat dice che la pagina è cambiata, senza aspettare le parole del modello', async ({ app }) => {
  test.setTimeout(90_000);
  const s = await sito({ '/shop': `<title>Richiesta</title><h1>Richiesta</h1><button id="b">Invia</button>${MANDA}` });
  try {
    const page = await home(app);
    const url = `${s.base}/shop`;
    await aperta(app, url);
    await modelloFinto(app, [
      { toolCalls: [chiamata('g', 'ELEMENTI_PAGINA', { url })] },
      { toolCalls: [chiamata('c', 'CLICCA', { url, elemento: 1 })] },
      { text: 'Aspetto te.' }, { text: 'Riprendo.' },
    ]);
    await chiedi(page, 'invia');
    const b = page.locator('.dash-bubble-filo .dash-action-btn').last();
    await expect(b).toBeVisible({ timeout: 20_000 });
    await b.click();
    await expect(page.locator(CONFIRM_HOST)).toBeVisible();
    await nellaScheda(app, '/shop', 'document.getElementById("b").textContent = "Elimina"');
    await scrollConfirmToEnd(page);
    const parola = (await confirmState(page)).hasInput;
    if (parola) await fillConfirmInput(page, 'conferma');
    await clickConfirm(page, parola ? 'danger' : 'ok');
    await expect(b).toContainText('✗', { timeout: 15_000 });
    expect(`${await b.innerText()} ${await b.getAttribute('title')}`).toMatch(/cambiat/);
  } finally { await ripristina(app); s.chiudi(); }
});
