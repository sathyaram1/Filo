// #847 — Un clic su una voce della Cronologia AI apre il dettaglio: testo selezionato e frase interi (oltre i 400
// caratteri dell'elenco), la risposta e, per una conversazione nel riquadro, tutti i turni in ordine. Tornando
// all'elenco ricerca, filtro e posizione sono quelli di prima, e rimuovere continua a funzionare.

import { test, expect } from './fixtures/electron.mjs';
import { conta, scrivi, clicca, statoDi } from './helpers/riquadri.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { clickConfirm, CONFIRM_HOST } from './helpers/confirm.mjs';

const testoDi = async (app, page, sel) => (await statoDi(app, page, sel))?.testo || '';

const SELEZIONE = `anacoluto ${'(figura della sintassi spezzata) '.repeat(16)}`.trim();
const FRASE = `Nel capitolo terzo ${'il narratore descrive con molta pazienza la valle, '.repeat(14)}e qui compare ${SELEZIONE}, che non conosco affatto.`;

const registra = (app, voci) => app.evaluate(async (_e, lista) => {
  const fatte = [];
  for (const v of lista) fatte.push(await globalThis.SN_HISTORY.append(v));
  return fatte.map((v) => v.id);
}, voci);

const spiega = (selection, sentence, output, extra = {}) => ({
  action: 'explain_selection', provider: 'openrouter', model: 'deepseek/deepseek-v4-pro',
  input: { selection, sentence }, output, origin: 'https://esempio.test/articolo', costEur: 0.001, ...extra,
});

test('aprendo una voce di Spiega si vedono selezione e frase intere, oltre i 400 caratteri, e si torna all\'elenco com\'era', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  expect(SELEZIONE.length).toBeGreaterThan(400);
  expect(FRASE.length).toBeGreaterThan(600);
  const altre = Array.from({ length: 40 }, (_, i) => spiega(`parola ${i}`, `una frase con parola ${i}`, `spiegazione ${i}`));
  // A metà elenco: lì la posizione si può ritrovare esatta, in fondo la pagina non scorre oltre la sua fine.
  await registra(app, [...altre.slice(0, 20), spiega(SELEZIONE, FRASE, 'Un anacoluto è una frase che cambia costruzione a metà.'), ...altre.slice(20)]);
  const page = await openTab('filo://history/history.html');
  await expect(page.locator('.sn-history-item')).toHaveCount(41, { timeout: 20_000 });

  // La ricerca e la posizione da ritrovare al ritorno.
  await page.locator('#search').fill('a');
  const voce = page.locator('.sn-history-item', { hasText: 'Un anacoluto è una frase' });
  await voce.scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => document.scrollingElement.scrollTop)).toBeGreaterThan(100);
  await expect(voce.locator('.sn-history-input')).toHaveText(/…$/);
  await voce.hover();
  await page.screenshot({ path: 'tests/.shots/cronologia-ai-elenco.png' });
  // Misurata subito prima del clic: dopo lo scorrimento le voci sopra prendono la loro altezza vera e la spostano.
  const doveEra = (await voce.boundingBox()).y;

  const t0 = Date.now();
  await voce.click();
  const dettaglio = page.locator('#dettaglio');
  await expect(dettaglio.locator('.sn-history-frase')).toHaveText(FRASE, { timeout: 5000 });
  const attesa = Date.now() - t0;
  console.log(`[#847] dettaglio aperto in ${attesa} ms`);
  expect(attesa).toBeLessThan(2000);
  await expect(dettaglio.locator('.sn-history-frase mark')).toHaveText(SELEZIONE);
  await expect(dettaglio.locator('.sn-history-output')).toHaveText('Un anacoluto è una frase che cambia costruzione a metà.');
  await expect(dettaglio).toContainText('https://esempio.test/articolo');
  await expect(page.locator('#list')).toBeHidden();
  await expect(page.locator('#search')).toBeHidden();
  await page.screenshot({ path: 'tests/.shots/cronologia-ai-dettaglio.png' });

  await dettaglio.locator('.sn-history-back').click();
  await expect(page.locator('#list')).toBeVisible();
  await expect(page.locator('#search')).toHaveValue('a');
  await expect(page.locator('.sn-history-item')).toHaveCount(41);
  // La voce aperta torna dove stava sullo schermo.
  await expect.poll(async () => Math.round((await voce.boundingBox()).y - doveEra)).toBe(0);
  // Indietro del browser e Esc fanno lo stesso del tasto.
  await voce.click();
  await expect(dettaglio.locator('.sn-history-frase')).toBeVisible();
  await page.goBack();
  await expect(page.locator('#list')).toBeVisible();
  await expect(dettaglio).toBeHidden();
  await voce.click();
  await expect(dettaglio.locator('.sn-history-frase')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#list')).toBeVisible();
  await expect(page.locator('#search')).toHaveValue('a');
});

async function modelloCheConta(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.EXPLAIN]: 'deepseek-flash', [C.ACTIONS.EXPLAIN_DEEP]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__orig847 = globalThis.__orig847 || globalThis.SN_PROVIDER_OPENROUTER;
    // La risposta numero k al turno con k domande dell'utente: non dipende da quante altre chiamate fa l'app.
    const testo = (messages) => `Risposta numero ${(messages || []).filter((m) => m && m.role === 'user').length}.`;
    globalThis.SN_PROVIDER_OPENROUTER = {
      ...globalThis.__orig847,
      streamComplete: async ({ messages, onDelta }) => { const t = testo(messages); onDelta(t); return { text: t, usage: {} }; },
    };
  });
}

test('un riquadro con tre domande successive produce un dettaglio con tutti gli scambi in ordine', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await modelloCheConta(app);
  try {
    const page = await openTab('filo://newtab/');
    await page.waitForFunction(() => !!window.SN_POPUP?.openStreaming && !!window.SN_CONST, null, { timeout: 15_000 });
    await page.evaluate(({ selection, sentence }) => {
      window.SN_POPUP.openStreaming({
        action: window.SN_CONST.ACTIONS.EXPLAIN,
        payload: { selection, sentence },
        anchor: { x: 120, y: 200 },
        title: 'Spiega',
      });
    }, { selection: 'anacoluto', sentence: 'Qui compare la parola anacoluto, che non conosco.' });
    await expect.poll(() => conta(app, page, '.sn-popup'), { timeout: 8000 }).toBeGreaterThan(0);
    await expect.poll(() => testoDi(app, page, '.sn-popup .sn-popup-body'), { timeout: 20_000 }).toContain('Risposta numero 1.');
    const domande = ['Mi fai un esempio?', 'E uno nella poesia?', 'Si usa ancora oggi?'];
    for (const [i, d] of domande.entries()) {
      await scrivi(app, page, '.sn-popup .sn-popup-input', d);
      await clicca(app, page, '.sn-popup .sn-popup-send');
      await expect.poll(() => testoDi(app, page, '.sn-popup .sn-popup-body'), { timeout: 20_000 }).toContain(`Risposta numero ${i + 2}.`);
    }
    // Un'altra richiesta in mezzo, fuori dal riquadro: non entra nella conversazione.
    await app.evaluate(() => globalThis.SN_HISTORY.append({ action: 'filo_chat', input: { userMessage: 'altro' }, output: 'altro ancora' }));

    const h = await openTab('filo://history/history.html');
    await expect(h.locator('.sn-history-item')).toHaveCount(5, { timeout: 20_000 });
    for (const quale of ['Risposta numero 4.', 'Risposta numero 1.']) {
      await h.locator('.sn-history-item', { hasText: quale }).click();
      const d = h.locator('#dettaglio');
      await expect(d.locator('.sn-history-turno')).toHaveCount(4, { timeout: 5000 });
      await expect(d.locator('.sn-history-frase')).toHaveText('Qui compare la parola anacoluto, che non conosco.');
      await expect(d.locator('.sn-history-frase mark')).toHaveText('anacoluto');
      await expect(d.locator('.sn-history-domanda')).toHaveText(domande);
      await expect(d.locator('.sn-history-output')).toHaveText(['Risposta numero 1.', 'Risposta numero 2.', 'Risposta numero 3.', 'Risposta numero 4.']);
      await expect(d).not.toContainText('altro ancora');
      if (quale === 'Risposta numero 4.') await h.screenshot({ path: 'tests/.shots/cronologia-ai-conversazione.png' });
      await d.locator('.sn-history-back').click();
      await expect(h.locator('#list')).toBeVisible();
    }
  } finally {
    await app.evaluate(() => { if (globalThis.__orig847) globalThis.SN_PROVIDER_OPENROUTER = globalThis.__orig847; });
  }
});

test('rimuovi, ricerca e filtro funzionano anche tornando dal dettaglio', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await registra(app, [
    spiega('primo', 'il primo esempio', 'spiegazione del primo'),
    { action: 'translate_selection', input: { selection: 'secondo' }, output: 'second', costEur: 0.001 },
    spiega('terzo', 'il terzo esempio', 'spiegazione del terzo'),
    { action: 'translate_selection', input: { selection: 'quarto' }, output: 'fourth', costEur: 0.001 },
  ]);
  const page = await openTab('filo://history/history.html');
  await expect(page.locator('.sn-history-item')).toHaveCount(4, { timeout: 20_000 });
  const etichetta = await page.locator('#filter option').nth(1).textContent();
  await page.locator('#filter').selectOption({ label: etichetta });
  const filtrate = await page.locator('.sn-history-item').count();
  expect(filtrate).toBe(2);

  await page.locator('.sn-history-item').first().click();
  await expect(page.locator('#dettaglio .sn-history-output')).toBeVisible();
  await page.locator('#dettaglio .sn-history-back').click();
  await expect(page.locator('#filter')).toHaveValue(etichetta);
  await expect(page.locator('.sn-history-item')).toHaveCount(2);

  // Rimuovi dopo il ritorno: tolta, e l'altra resta aperta col clic.
  const prima = page.locator('.sn-history-item').first();
  const testo = await prima.locator('.sn-history-output').textContent();
  await prima.hover();
  await prima.locator('.sn-history-remove').click();
  await clickConfirm(page);
  await expect(page.locator('.sn-history-item')).toHaveCount(1);
  await expect(page.locator('.sn-history-item', { hasText: testo })).toHaveCount(0);
  await page.locator('#filter').selectOption('');
  await expect(page.locator('.sn-history-item')).toHaveCount(3);

  // La ricerca dopo il ritorno filtra come prima.
  await page.locator('.sn-history-item').last().click();
  await page.keyboard.press('Escape');
  await page.locator('#search').fill('quarto');
  await expect(page.locator('.sn-history-item')).toHaveCount(1);
  await page.locator('.sn-history-item').click();
  await expect(page.locator('#dettaglio .sn-history-output')).toHaveText('fourth');
  await page.keyboard.press('Escape');
  await expect(page.locator('#search')).toHaveValue('quarto');
  await expect(page.locator('.sn-history-item')).toHaveCount(1);
  // Riaperta, la pagina non ritrova la voce tolta.
  await page.reload();
  await expect(page.locator('.sn-history-item')).toHaveCount(3, { timeout: 20_000 });
});

test('tasto destro: Apri sulla voce, Copia sulla riga in cima porta tutta la conversazione, Rimuovi su un turno', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const conversazione = 'conv-847-tastodestro';
  await registra(app, [
    spiega('ellissi', 'Qui manca il verbo: è una ellissi.', 'Prima risposta sull\'ellissi.', { conversazione }),
    { action: 'explain_selection', model: 'deepseek/deepseek-v4-pro', input: { selection: 'ellissi', sentence: 'Qui manca il verbo: è una ellissi.', turniDopo: [{ role: 'user', content: 'Un esempio?' }] }, output: 'Seconda risposta con un esempio.', costEur: 0.001, conversazione },
    { action: 'translate_selection', input: { selection: 'fuori' }, output: 'outside', costEur: 0.001 },
  ]);
  const page = await openTab('filo://history/history.html');
  await expect(page.locator('.sn-history-item')).toHaveCount(3, { timeout: 20_000 });

  await page.locator('.sn-history-item', { hasText: 'Prima risposta' }).click({ button: 'right' });
  await menuDi(page).scegli('Apri');
  const d = page.locator('#dettaglio');
  await expect(d.locator('.sn-history-turno')).toHaveCount(2, { timeout: 5000 });

  await app.evaluate(({ clipboard }) => clipboard.writeText(''));
  await d.locator('.sn-history-dettaglio-titolo').click({ button: 'right' });
  await menuDi(page).scegli('Copia');
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toContain('Prima risposta sull\'ellissi.');
  const copiato = await app.evaluate(({ clipboard }) => clipboard.readText());
  expect(copiato).toContain('Seconda risposta con un esempio.');
  expect(copiato).not.toContain('outside');

  await d.locator('.sn-history-turno').first().click({ button: 'right' });
  await menuDi(page).scegli('Rimuovi');
  // #2556 — col no il turno resta dov'è.
  await clickConfirm(page, 'cancel');
  await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
  await expect(d.locator('.sn-history-turno')).toHaveCount(2);
  await d.locator('.sn-history-turno').first().click({ button: 'right' });
  await menuDi(page).scegli('Rimuovi');
  await clickConfirm(page);
  await expect(d.locator('.sn-history-turno')).toHaveCount(1);
  await expect(d.locator('.sn-history-output')).toHaveText('Seconda risposta con un esempio.');
  await page.keyboard.press('Escape');
  await expect(page.locator('.sn-history-item')).toHaveCount(2);
  await expect(page.locator('.sn-history-item', { hasText: 'Prima risposta' })).toHaveCount(0);
});

// Il trascinamento consegna al main il riferimento che una chat di Filo riceve (il ricevitore lo prova
// manage-domande-ciclo): dalla voce l'estratto, dalla riga in cima al dettaglio la conversazione intera.
test('trascinata in una chat, una voce porta il suo riferimento, e la riga in cima al dettaglio tutta la conversazione', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const conversazione = 'conv-847-trascina';
  await registra(app, [
    spiega('sineddoche', 'Le vele all\'orizzonte: una sineddoche.', 'Prima risposta sulla sineddoche.', { conversazione }),
    { action: 'explain_selection', model: 'deepseek/deepseek-v4-pro', input: { selection: 'sineddoche', sentence: 'Le vele all\'orizzonte: una sineddoche.', turniDopo: [{ role: 'user', content: 'E la metonimia?' }] }, output: 'Seconda risposta sulla metonimia.', costEur: 0.001, conversazione },
  ]);
  const page = await openTab('filo://history/history.html');
  await expect(page.locator('.sn-history-item')).toHaveCount(2, { timeout: 20_000 });
  const trascina = (sel) => page.evaluate(async (s) => {
    const dt = new DataTransfer();
    document.querySelector(s).dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
    const testo = dt.getData('text/plain');
    for (let i = 0; i < 50; i++) {
      const dati = await window.SN_TRASCINO_INTERNO.arriva(dt, 'riferimento').dati;
      if (dati) return { testo, dati };
      await new Promise((r) => setTimeout(r, 100));
    }
    return { testo, dati: null };
  }, sel);

  const voce = await trascina('.sn-history-item');
  expect(voce.dati?.titolo).toContain('sineddoche');
  expect(voce.dati?.testo).toContain('Seconda risposta sulla metonimia.');
  expect(voce.testo).toContain('Seconda risposta sulla metonimia.');

  await page.locator('.sn-history-item', { hasText: 'Prima risposta' }).click();
  await expect(page.locator('#dettaglio .sn-history-turno')).toHaveCount(2, { timeout: 5000 });
  const tutta = await trascina('.sn-history-dettaglio-titolo');
  expect(tutta.dati?.titolo).toContain('sineddoche');
  expect(tutta.dati?.testo).toContain('Prima risposta sulla sineddoche.');
  expect(tutta.dati?.testo).toContain('E la metonimia?');
  expect(tutta.dati?.testo).toContain('Seconda risposta sulla metonimia.');
});

test('nell\'elenco un pezzo di testo di una voce si seleziona col mouse, e la selezione non apre il dettaglio', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await registra(app, [spiega('parola', 'una parola', 'Una risposta abbastanza lunga da selezionarne un pezzo col mouse trascinando.')]);
  const page = await openTab('filo://history/history.html');
  const out = page.locator('.sn-history-item .sn-history-output').first();
  await expect(out).toBeVisible({ timeout: 20_000 });
  const b = await out.boundingBox();
  await page.mouse.move(b.x + 3, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.5, b.y + b.height / 2, { steps: 10 });
  await page.mouse.up();
  expect((await page.evaluate(() => String(window.getSelection()))).length).toBeGreaterThan(5);
  await expect(page.locator('#dettaglio')).toBeHidden();
  await page.locator('.sn-history-item .sn-history-meta').first().click();
  await expect(page.locator('#dettaglio .sn-history-turno')).toHaveCount(1, { timeout: 5000 });
});
