// La richiesta che l'Aiuto manda al modello (#1717). #1098: sistema e cronologia restano uguali fra un passo e l'altro,
// e il contesto del passo apre l'ultimo messaggio. #1449.4: dopo «Valuta» e il campo cambiato, l'immagine allegata a
// una domanda arriva al modello nello stesso turno, come senza «Valuta», e nella forma che avrà ai turni dopo (#1717.1).

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { cartellaInCasa } from './helpers/percorsi.mjs';
import { neiRiquadri, nelMondoDiFilo, paginaDellAiuto } from './helpers/riquadri.mjs';

const B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const IMPRONTA = B64.slice(20, 60);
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
      // La richiesta di «Valuta» è l'ultimo messaggio della cronologia, subito prima del passo.
      const turno = JSON.stringify(messages.slice(-2));
      const text = turno.includes('Valuta il testo') ? parere : JSON.stringify({ text: 'Vista.', status: 'done' });
      return { ...base, text };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  }, PARERE);
}

const chiamate = (app) => app.evaluate(() => globalThis.__chiamate);
const testoDi = (m) => (typeof m.content === 'string' ? m.content : m.content.filter((p) => p.type === 'text').map((p) => p.text).join('\n'));

async function scrivi(A, testo, risposte) {
  await A.fill('.sn-sidebar-input textarea', testo);
  await A.press('.sn-sidebar-input textarea', 'Enter');
  await expect(A.locator('.sn-sidebar-msg-assistant', { hasText: 'Vista.' })).toHaveCount(risposte, { timeout: 20_000 });
}

// Un file lasciato su una pagina che non ne vuole va all'Aiuto, come in aiuto-segnala-con-immagine.
async function allegaImmagine(app, page) {
  const foto = join(cartellaInCasa('filo-aiuto-richiesta-'), 'foto.png');
  writeFileSync(foto, Buffer.from(B64, 'base64'));
  const s = await page.context().newCDPSession(page);
  const data = { items: [], files: [foto], dragOperationsMask: 1 };
  for (const type of ['dragEnter', 'dragOver', 'drop']) await s.send('Input.dispatchDragEvent', { type, x: 300, y: 300, data });
  await s.detach().catch(() => {});
  await expect.poll(() => neiRiquadri(app, page, () => (globalThis.__filoSidebarTest?.allegati?.() || []).length), { timeout: 8_000 }).toBe(1);
}

const immaginiDi = (m) => (Array.isArray(m.content) ? m.content.filter((p) => p.type === 'image_url').map((p) => p.image_url.url) : []);

test('#1098 due passi sullo stesso sito: stesso sistema con l\'llms.txt, la cronologia di prima è il prefisso, il passo sta nell\'ultimo messaggio', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await prepara(app);
  await app.evaluate((_e, llms) => { globalThis.SN_LLMS_TXT.get = async () => ({ present: true, text: llms }); }, LLMS);
  const page = await testServer.openReady(openTab, NEGOZIO);
  await nelMondoDiFilo(app, page, () => { globalThis.SN_SIDEBAR.open(); return 1; });
  const A = await paginaDellAiuto(app, page);
  await A.waitForSelector('.sn-sidebar-input textarea', { timeout: 8_000 });

  await scrivi(A, 'dove vedo gli ordini?', 1);
  // Il passo dopo ha un contorno diverso: la pagina è cambiata e l'indirizzo pure.
  await page.evaluate(() => {
    const b = document.createElement('button');
    b.id = 'annulla';
    b.textContent = 'Annulla ordine 42';
    document.body.appendChild(b);
    history.pushState({}, '', `${location.pathname}?ordine=42`);
  });
  await scrivi(A, 'e come lo annullo?', 2);

  const [primo, secondo] = await chiamate(app);
  expect(primo[0].role).toBe('system');
  expect(secondo[0]).toEqual(primo[0]);
  expect(primo[0].content).toContain('Gli ordini stanno nella pagina Ordini');
  expect(primo[0].content).not.toContain('Vedi ordini');
  expect(primo[0].content).not.toContain(testServer.origin);
  // La richiesta di prima, senza il suo passo, apre quella dopo: sistema e cronologia non si riscrivono.
  expect(secondo.length).toBeGreaterThan(primo.length);
  expect(secondo.slice(0, primo.length - 1)).toEqual(primo.slice(0, -1));

  // Il contesto del passo apre l'ultimo messaggio, accanto allo screenshot, e la domanda lo segue.
  const ultimo1 = testoDi(primo[primo.length - 1]);
  const ultimo2 = testoDi(secondo[secondo.length - 1]);
  expect(ultimo1.startsWith('# Contesto della pagina')).toBe(true);
  expect(ultimo1).toContain('Vedi ordini');
  expect(ultimo2).toContain('Annulla ordine 42');
  expect(ultimo2).toContain('?ordine=42');
  expect(ultimo2.indexOf('Annulla ordine 42')).toBeLessThan(ultimo2.indexOf('e come lo annullo?'));
  expect(ultimo2).not.toContain('Gli ordini stanno nella pagina Ordini');
  // Il contesto del passo non entra nella cronologia: il secondo passo non si porta dietro il primo.
  expect(secondo.slice(1, -1).map(testoDi).join('\n')).not.toContain('Contesto della pagina');
});

test('#1449.4 dopo «Valuta» e il campo cambiato, l\'immagine allegata alla domanda arriva al modello in quel turno', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await prepara(app);
  const page = await testServer.openReady(openTab, CAMPO);
  await page.fill('#ta', 'Ieri sono andato al mare con i mei amici.');
  await page.locator('#ta').click({ button: 'right' });
  const menu = menuDi(page);
  await expect(menu.voce('Valuta')).toHaveCount(1, { timeout: 5000 });
  await menu.scegli('Valuta');
  const A = await paginaDellAiuto(app, page);
  await A.locator('.sn-sidebar-correzione').click({ timeout: 20_000 });
  await expect(page.locator('#ta')).toHaveValue(/i miei amici/);

  await allegaImmagine(app, page);
  await scrivi(A, 'e questa?', 1);
  let tutte = await chiamate(app);
  const conImmagine = (chiamata) => chiamata.filter((m) => m.role === 'user' && immaginiDi(m).some((u) => u.includes(IMPRONTA)));
  const [turno, ...altri] = conImmagine(tutte[tutte.length - 1]);
  expect(turno, 'l\'immagine allegata arriva in questo turno').toBeTruthy();
  expect(altri).toEqual([]);
  expect(testoDi(turno)).toContain('e questa?');
  expect(testoDi(turno), 'il testo del campo com\'è adesso').toContain('i miei amici');
  expect(testoDi(turno)).toContain('l’ha allegata l’utente');

  // Al turno dopo l'immagine resta in cronologia, una volta sola, nello stesso messaggio con la stessa forma.
  await scrivi(A, 'grazie, e adesso?', 2);
  tutte = await chiamate(app);
  expect(JSON.stringify(tutte[tutte.length - 1]).split(IMPRONTA).length - 1).toBe(1);
  expect(conImmagine(tutte[tutte.length - 1])).toEqual([turno]);
});

test('#1449.4 controllo: senza «Valuta» la stessa immagine arriva al modello nel suo turno', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await prepara(app);
  const page = await testServer.openReady(openTab, CAMPO);
  await allegaImmagine(app, page);
  const A = await paginaDellAiuto(app, page);
  await scrivi(A, 'e questa?', 1);
  const tutte = await chiamate(app);
  expect(JSON.stringify(tutte[tutte.length - 1])).toContain(IMPRONTA);
});
