// Giro 1 di #1835.2: la lezione vive in due posti (riga sua e riga unita). Dopo la ×, uno dei due posti cambia dal
// quaderno (cancellato per sempre, o rimesso); il «Rimetti» della chat deve lasciare la riga d'accordo con la memoria.
import { test, expect } from '../../fixtures/electron.mjs';
import { newtabPage } from '../../helpers/copione.mjs';

const QUADERNO = 'filo://quaderno/quaderno.html';
const LEZIONE = 'L’utente è vegetariano.';
const RIORDINO = 'PREFERENZE:\nÈ vegetariano (fonti: L2)\nNon mangia carne e non beve alcol (fonti: L1, L2)';

async function configura(app) {
  await app.evaluate(async (_e, riordino) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: {
        [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.FILO_CHAT_TRIAGE]: 'deepseek-flash', [C.ACTIONS.FILO_DASHBOARD]: 'deepseek-flash',
        [C.ACTIONS.FILO_LESSON]: 'deepseek-flash', [C.ACTIONS.FILO_COMPACT]: 'deepseek-flash',
      },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__chat = [];
    const rispondi = async ({ attempts, messages }) => {
      const joined = messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
      if (joined.includes('analizzare l\'ultima interazione')) {
        if (/INTERAZIONE:\nUTENTE: [^\n]*vegetarian/i.test(joined)) return { ...base, text: 'LEZIONE: L’utente è vegetariano.' };
        if (/INTERAZIONE:\nUTENTE: [^\n]*alcol/i.test(joined)) return { ...base, text: 'LEZIONE: L’utente non beve alcol.' };
        return { ...base, text: 'NULLA DA IMPARARE' };
      }
      if (joined.includes('integrare le nuove lezioni')) return { ...base, text: riordino };
      if (joined.includes('Classifichi le conversazioni')) return { ...base, text: JSON.stringify({ tipo: 'conversazione', titolo: 'Cibo' }) };
      if (joined.includes('Sei il controllo rapido degli errori')) return { ...base, text: '' };
      if (joined.includes('proponi SUGGERIMENTI')) return { ...base, text: '[][][][nessuno]' };
      globalThis.__chat.push(joined);
      return { ...base, text: `Ne terrò conto. (${globalThis.__chat.length})` };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = rispondi;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = rispondi;
  }, RIORDINO);
}

async function scrivi(page, testo) {
  const prima = await page.locator('.dash-bubble-filo').count();
  await page.locator('#input').fill(testo);
  await page.locator('#sendBtn').click();
  await expect(page.locator('.dash-bubble-filo')).toHaveCount(prima + 1, { timeout: 20_000 });
}

const memoriaNelPrompt = (p) => [...String(p).matchAll(/<<<MEMORIA_FILO>>>([\s\S]*?)<<<FINE_MEMORIA_FILO>>>/g)].map((m) => m[1]).join('\n');

async function preparata(app, page, openTab) {
  await configura(app);
  await scrivi(page, 'non bevo alcol');
  await expect(page.locator('.dash-imparato', { hasText: 'alcol' })).toContainText('Ho imparato', { timeout: 15_000 });
  await scrivi(page, 'sono vegetariano');
  const veg = page.locator('.dash-imparato', { hasText: 'vegetariano' });
  await expect(veg).toContainText(`Ho imparato: ${LEZIONE}`, { timeout: 15_000 });
  const q = await openTab(QUADERNO);
  await q.evaluate(() => chrome.runtime.sendMessage({ type: 'filo_compact_memory' }));
  await expect.poll(() => app.evaluate(() => globalThis.SN_FILO_MEMORY.getMemory().then((m) => m.PREFERENZE)), { timeout: 20_000 }).toMatch(/^È vegetariano$/m);
  await q.close();
  await page.bringToFront();
  await veg.getByRole('button', { name: 'Non ricordarlo' }).click();
  await expect(veg).toContainText(`Non lo ricordo più: ${LEZIONE}`);
  const nascoste = await app.evaluate(() => globalThis.SN_FILO_MEMORY.getFonti().then((m) => m.nascoste.map((n) => ({ id: n.id, testo: n.testo }))));
  expect(nascoste.length, 'la × ha tolto la lezione da due posti').toBe(2);
  return { veg, nascoste };
}

// Quello che la riga dice dopo il «Rimetti» deve essere vero al messaggio dopo.
async function rigaDAccordoColModello(app, page, veg) {
  await scrivi(page, 'cosa mangio stasera?');
  const ultimo = await app.evaluate(() => globalThis.__chat[globalThis.__chat.length - 1]);
  const ricorda = /vegetarian/i.test(memoriaNelPrompt(ultimo));
  if (ricorda) {
    await expect(veg, 'il modello la vede ancora: la riga non può dire che non la ricorda').toContainText(`Ho imparato: ${LEZIONE}`);
    await expect(veg.getByRole('button', { name: 'Non ricordarlo' })).toBeVisible();
  } else {
    await expect(veg).toContainText(`Non lo ricordo più: ${LEZIONE}`);
  }
}

test('r1 un posto cancellato per sempre dal quaderno, «Rimetti» riporta l’altro: la riga dice che non la ricorda, il modello la vede', async ({ app, shell, openTab }) => {
  test.setTimeout(150_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  const { veg, nascoste } = await preparata(app, page, openTab);
  const riga = nascoste.find((n) => n.testo === 'È vegetariano');
  expect(await page.evaluate((id) => chrome.runtime.sendMessage({ type: 'filo_memory_forever', id }), riga.id)).toMatchObject({ ok: true, cancellata: true });
  await veg.getByRole('button', { name: 'Rimetti' }).click();
  await rigaDAccordoColModello(app, page, veg);
});

test('r1 un posto rimesso dal quaderno, poi «Rimetti» in chat: niente è stato cancellato per sempre, eppure la riga dice che non la ricorda', async ({ app, shell, openTab }) => {
  test.setTimeout(150_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  const { veg, nascoste } = await preparata(app, page, openTab);
  const riga = nascoste.find((n) => n.testo === 'È vegetariano');
  expect(await page.evaluate((id) => chrome.runtime.sendMessage({ type: 'filo_memory_restore', id }), riga.id)).toMatchObject({ ok: true, rimessa: true });
  await veg.getByRole('button', { name: 'Rimetti' }).click();
  await rigaDAccordoColModello(app, page, veg);
});
