// La richiesta che l'Aiuto manda al modello (#1717). #1098: sistema e cronologia restano uguali fra un passo e l'altro,
// e il contesto del passo apre l'ultimo messaggio. #1449.4: dopo «Valuta» e il campo cambiato, l'immagine allegata a
// una domanda arriva al modello nello stesso turno, come senza «Valuta».

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { nelMondoDiFilo } from './helpers/riquadri.mjs';

const B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const LLMS = '# Negozio di prova\nGli ordini stanno nella pagina Ordini, in alto a destra.';
const PARERE = JSON.stringify({
  text: 'C\'è un refuso.',
  correzioni: [{ prima: 'i mei amici', dopo: 'i miei amici', perche: 'refuso' }],
  status: 'done',
});
const CAMPO = `<!doctype html><meta charset="utf-8"><title>Messaggio</title>
<body style="margin:0;padding:20px;font:16px sans-serif">
  <textarea id="ta" style="display:block;width:520px;height:90px;font:16px sans-serif"></textarea>
</body>`;
const NEGOZIO = `<!doctype html><meta charset="utf-8"><title>Negozio</title>
<body style="margin:0;padding:20px;font:16px sans-serif">
  <h1>Negozio</h1><button id="ordini">Vedi ordini</button>
</body>`;

// Il modello finto risponde subito e tiene ogni richiesta dell'Aiuto, intera, in __chiamate.
async function prepara(app) {
  await app.evaluate(async (_e, parere) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.HELP]: 'deepseek-flash', [C.ACTIONS.FILO_CHAT]: 'deepseek' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      featureFlags: { spellcheck: false, spellcheckContext: false },
    });
    globalThis.__chiamate = [];
    const finto = async ({ attempts, messages }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {} };
      const sistema = String((messages.find((m) => m.role === 'system') || {}).content || '');
      if (!sistema.includes('# Protocollo di risposta')) return { ...base, text: '{"message":"Ciao.","suggestions":[],"issues":[]}' };
      globalThis.__chiamate.push(JSON.parse(JSON.stringify(messages)));
      const ultimo = JSON.stringify(messages[messages.length - 1]);
      const text = ultimo.includes('Valuta il testo') ? parere : JSON.stringify({ text: 'Vista.', status: 'done' });
      return { ...base, text };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  }, PARERE);
}

const chiamate = (app) => app.evaluate(() => globalThis.__chiamate);
const testoDi = (m) => (typeof m.content === 'string' ? m.content : m.content.filter((p) => p.type === 'text').map((p) => p.text).join('\n'));

async function scrivi(page, testo, risposte) {
  await page.fill('.sn-sidebar-input textarea', testo);
  await page.press('.sn-sidebar-input textarea', 'Enter');
  await expect(page.locator('.sn-sidebar-msg-assistant', { hasText: 'Vista.' })).toHaveCount(risposte, { timeout: 20_000 });
}

async function incollaImmagine(app, page) {
  await app.evaluate(async ({ clipboard, ClipboardItem }, b64) => {
    await clipboard.write([new ClipboardItem({ 'image/png': new Blob([Buffer.from(b64, 'base64')], { type: 'image/png' }) })]);
  }, B64);
  await page.click('.sn-sidebar-input textarea');
  await page.keyboard.press('Control+V');
  await expect.poll(() => nelMondoDiFilo(app, page, () => (globalThis.__filoSidebarTest?.allegati?.() || []).length), { timeout: 5_000 }).toBe(1);
}

async function domandaConImmagine(app, page, risposte) {
  await incollaImmagine(app, page);
  await scrivi(page, 'e questa?', risposte);
  const tutte = await chiamate(app);
  return tutte[tutte.length - 1];
}

test('#1098 due passi sullo stesso sito: stesso sistema con l\'llms.txt, la cronologia di prima è il prefisso, il passo sta nell\'ultimo messaggio', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await prepara(app);
  await app.evaluate((_e, llms) => { globalThis.SN_LLMS_TXT.get = async () => ({ present: true, text: llms }); }, LLMS);
  const page = await testServer.openReady(openTab, NEGOZIO);
  await nelMondoDiFilo(app, page, () => { globalThis.SN_SIDEBAR.open(); return 1; });
  await page.waitForSelector('.sn-sidebar-input textarea');

  await scrivi(page, 'dove vedo gli ordini?', 1);
  // Il passo dopo ha un contorno diverso: la pagina è cambiata e l'indirizzo pure.
  await page.evaluate(() => {
    const b = document.createElement('button');
    b.id = 'annulla';
    b.textContent = 'Annulla ordine 42';
    document.body.appendChild(b);
    history.pushState({}, '', `${location.pathname}?ordine=42`);
  });
  await scrivi(page, 'e come lo annullo?', 2);

  const [primo, secondo] = await chiamate(app);
  expect(primo[0].role).toBe('system');
  expect(secondo[0]).toEqual(primo[0]);
  expect(primo[0].content).toContain('Gli ordini stanno nella pagina Ordini');
  expect(primo[0].content).not.toContain('Vedi ordini');
  expect(primo[0].content).not.toContain(testServer.origin);
  // La richiesta di prima, senza il suo passo, apre quella dopo: sistema e cronologia non si riscrivono.
  expect(secondo.slice(0, primo.length - 1)).toEqual(primo.slice(0, -1));
  expect(secondo.length).toBeGreaterThan(primo.length);

  // Il contesto del passo apre l'ultimo messaggio, accanto allo screenshot, e la domanda lo segue.
  const ultimo1 = testoDi(primo[primo.length - 1]);
  const ultimo2 = testoDi(secondo[secondo.length - 1]);
  expect(ultimo1.startsWith('# Contesto della pagina')).toBe(true);
  expect(ultimo1).toContain('Vedi ordini');
  expect(ultimo2).toContain('Annulla ordine 42');
  expect(ultimo2).toContain('?ordine=42');
  expect(ultimo2.indexOf('Annulla ordine 42')).toBeLessThan(ultimo2.indexOf('e come lo annullo?'));
  // Il contesto del passo non entra nella cronologia: il secondo passo non si porta dietro il primo.
  expect(secondo.slice(1, -1).map(testoDi).join('\n')).not.toContain('Contesto della pagina');
  expect(ultimo2).not.toContain('Gli ordini stanno nella pagina Ordini');
});

test('#1449.4 dopo «Valuta» e il campo cambiato, l\'immagine allegata alla domanda arriva al modello in quel turno', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await prepara(app);
  const page = await testServer.openReady(openTab, CAMPO);
  await page.fill('#ta', 'Ieri sono andato al mare con i mei amici.');
  await page.locator('#ta').click({ button: 'right' });
  const menu = menuDi(page);
  await expect(menu.voce('Valuta')).toHaveCount(1, { timeout: 5000 });
  await menu.voce('Valuta').click();
  await page.locator('.sn-sidebar-correzione').click();
  await expect(page.locator('#ta')).toHaveValue(/i miei amici/);

  const ultima = await domandaConImmagine(app, page, 1);
  const turno = ultima[ultima.length - 1];
  expect(testoDi(turno)).toContain('e questa?');
  expect(testoDi(turno)).toContain('i miei amici');
  const immagini = turno.content.filter((p) => p.type === 'image_url').map((p) => p.image_url.url);
  expect(immagini.some((u) => u.includes(B64.slice(20, 60)))).toBe(true);
  expect(testoDi(turno)).toContain('l’ha allegata l’utente');

  // Al turno dopo l'immagine resta in cronologia, una volta sola.
  await scrivi(page, 'grazie, e adesso?', 2);
  const tutte = await chiamate(app);
  const dopo = JSON.stringify(tutte[tutte.length - 1]);
  expect(dopo.split(B64.slice(20, 60)).length - 1).toBe(1);
});

test('#1449.4 controllo: senza «Valuta» la stessa immagine arriva al modello nel suo turno', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await prepara(app);
  const page = await testServer.openReady(openTab, CAMPO);
  await nelMondoDiFilo(app, page, () => { globalThis.SN_SIDEBAR.open(); return 1; });
  await page.waitForSelector('.sn-sidebar-input textarea');
  const ultima = await domandaConImmagine(app, page, 1);
  expect(JSON.stringify(ultima)).toContain(B64.slice(20, 60));
});
