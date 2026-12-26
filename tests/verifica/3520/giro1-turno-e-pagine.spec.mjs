// Verifica #3520: il turno della chat e i prompt, divisi in più file, fanno le stesse cose dal punto di vista di chi usa Filo.
import { test, expect } from '../../fixtures/electron.mjs';
import { newtabPage, configureModel, copione, ripristina, quadratoPronto, ricercaLenta, testoDellaChiamata } from '../../helpers/copione.mjs';

const chatCon = (app, testo) => app.evaluate(async (_e, t) => {
  for (const c of await globalThis.SN_FILO_CHATS.list()) {
    const chat = await globalThis.SN_FILO_CHATS.get(c.id);
    if (chat && chat.messages.some((m) => m.text === t)) return chat.messages.map((m) => ({ role: m.role, text: m.text, azioni: m.actions || [] }));
  }
  return [];
}, testo);

test('un turno con azione, seguito e conto; poi uno fermato; poi il turno dopo sa tutto', async ({ app, shell }) => {
  test.setTimeout(90_000);
  try {
    await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
    const page = await newtabPage(app);
    await configureModel(app);
    await ricercaLenta(app, 100);
    await copione(app, [
      { pensa: ['Metto il timer. '], ogni: 200, dopoStrumenti: 2_500, strumenti: [{ id: 'b1', name: 'TIMER', arguments: '{"secondi":600,"etichetta":"Pasta"}' }] },
      { testo: 'Timer messo, e il conto fa [[calc: 1,879*2]].' },
      { pensa: ['Penso a lungo. '], ogni: 200, strumenti: [{ id: 'b2', name: 'CERCA_WEB', arguments: '{"query":"orari treni"}' }] },
      { pensa: ['Ancora. ', 'Ancora. ', 'Ancora. ', 'Ancora. ', 'Ancora. ', 'Ancora. ', 'Ancora. ', 'Ancora. '], ogni: 1_500, testo: 'Non deve arrivare.' },
      { testo: 'Eccomi di nuovo.' },
    ]);
    await page.locator('#input').fill('metti un timer di dieci minuti');
    await page.locator('#input').press('Enter');
    await expect(page.locator('#stopBtn')).toBeVisible({ timeout: 5_000 });
    await page.locator('#input').fill('e quanto fa il doppio di 1,879?');
    await page.locator('#input').press('Enter');
    // La virgola è un decimale solo perché l'ha scritta l'utente nel seguito: senza le parole del seguito esce «—».
    await expect(page.locator('.dash-bubble-filo', { hasText: 'il conto fa' })).toContainText('3,758', { timeout: 20_000 });
    expect(await app.evaluate(() => globalThis.__messaggi.length)).toBe(2);
    expect(testoDellaChiamata(await app.evaluate(() => globalThis.__messaggi[1]))).toContain('mentre lavoravi alla sua richiesta di prima');

    await page.locator('#input').fill('a che ora parte il treno?');
    await page.locator('#input').press('Enter');
    await expect.poll(() => app.evaluate(() => globalThis.__messaggi.length), { timeout: 15_000 }).toBe(4);
    await quadratoPronto(page);
    await page.locator('#stopBtn').click();
    await expect(page.locator('#stopBtn')).toBeHidden({ timeout: 8_000 });
    // Fermato: l'azione successa davvero resta nella conversazione salvata.
    await expect.poll(async () => (await chatCon(app, 'a che ora parte il treno?')).at(-1), { timeout: 10_000 })
      .toMatchObject({ role: 'filo', azioni: ['CERCA_WEB'] });
    await expect(page.locator('.dash-thread')).not.toContainText('Non deve arrivare');

    await page.locator('#input').fill('ci sei?');
    await page.locator('#input').press('Enter');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Eccomi di nuovo.' })).toBeVisible({ timeout: 15_000 });
    const ultima = testoDellaChiamata(await app.evaluate(() => globalThis.__messaggi.at(-1)));
    for (const pezzo of ['metti un timer di dieci minuti', 'e quanto fa il doppio di 1,879?', 'a che ora parte il treno?', 'ci sei?']) expect(ultima).toContain(pezzo);
    const salvata = await chatCon(app, 'ci sei?');
    expect(salvata.filter((m) => m.role === 'user').map((m) => m.text))
      .toEqual(['metti un timer di dieci minuti', 'e quanto fa il doppio di 1,879?', 'a che ora parte il treno?', 'ci sei?']);
    expect(salvata.at(-1).text).toBe('Eccomi di nuovo.');
  } finally {
    await ripristina(app);
  }
});

test('Preferenze e Gestione si aprono senza errori, coi prompt al loro posto', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  // Il confronto è col processo principale, non con un numero: main può aggiungere un prompt.
  const attesi = await app.evaluate(() => Object.keys(globalThis.SN_CONST.PROMPTS).sort());
  expect(attesi.length).toBeGreaterThan(50);
  for (const url of ['filo://options/options.html', 'filo://manage/manage.html']) {
    const page = await openTab(url);
    const errori = [];
    page.on('pageerror', (e) => errori.push(String(e)));
    await page.reload();
    await page.waitForLoadState('load');
    await page.waitForTimeout(1_500);
    const nomi = await page.evaluate(() => Object.keys(window.SN_CONST.PROMPTS).sort());
    expect(nomi, url).toEqual(attesi);
    expect(errori, url).toEqual([]);
  }
});
