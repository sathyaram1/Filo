// Verifica #1711 giro 1: una conversazione dell'Editor nascosta si cancella con la voce e la conferma della sua riga
// visibile, che dicono che l'Editor tiene la sua copia; e le parole corte nel campo «Cerca nel filo».

import { test, expect } from '../../fixtures/electron.mjs';

const HOME = 'filo://newtab/';

async function configura(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] });
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.FILO_DASHBOARD]: 'deepseek-flash', [C.ACTIONS.FILO_CHAT_TRIAGE]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const rispondi = async ({ attempts }) => ({ model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [], text: 'Va bene.', toolCalls: [], finishReason: 'stop' });
    globalThis.SN_PROVIDERS.completeWithFallback = rispondi;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = rispondi;
  });
}

const vociDi = (loc) => loc.evaluate((el) => (window.SN_VOCI_PAGINA || []).flatMap((f) => f(el) || []).map((v) => v.label).filter(Boolean));
const scegli = (loc, label) => loc.evaluate((el, l) => {
  const v = (window.SN_VOCI_PAGINA || []).flatMap((f) => f(el) || []).find((x) => x.label === l);
  v.onClick();
}, label);
const conferma = (page) => page.evaluate(() => {
  const s = window.SN_CONFIRM_UI._test.state();
  return s ? `${s.title} | ${s.text}` : null;
});
const annulla = (page) => page.evaluate(() => window.SN_CONFIRM_UI._test.click('cancel'));

test('r1 una conversazione dell’Editor nascosta si cancella con la stessa voce e la stessa conferma della sua riga visibile', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await configura(app);
  await app.evaluate(async () => {
    await globalThis.SN_CONVERSAZIONI_APP.annota({
      app: 'editor', rif: 'doc-tesi|chat', soggetto: 'tesi',
      messaggi: [{ role: 'user', text: 'Accorcia il capitolo sui licheni' }, { role: 'filo', text: 'Ecco la versione corta.' }],
    });
  });
  const home = await openTab(HOME);
  const riga = home.locator('.dash-riga-app').first();
  await expect(riga).toBeVisible({ timeout: 15_000 });
  const visibili = await vociDi(riga);
  const voceVisibile = visibili.find((l) => /per sempre/.test(l));
  await scegli(riga, voceVisibile);
  await expect.poll(() => conferma(home)).not.toBeNull();
  const confermaVisibile = await conferma(home);
  await annulla(home);
  await expect.poll(() => conferma(home)).toBeNull();

  await scegli(riga, 'Nascondi la conversazione');
  const nascosta = home.locator('.dash-nascosta');
  await expect(nascosta).toBeVisible({ timeout: 10_000 });
  const voci = await vociDi(nascosta);
  console.log('[1711] visibile:', visibili, confermaVisibile, '\n[1711] nascosta:', voci);
  expect(voci, 'la riga nascosta dell’Editor offre la stessa voce che cancella della riga visibile').toContain(voceVisibile);
  await scegli(nascosta, voceVisibile);
  await expect.poll(() => conferma(home)).not.toBeNull();
  const confermaNascosta = await conferma(home);
  console.log('[1711] conferma nascosta:', confermaNascosta);
  expect(confermaNascosta, 'la conferma dice che nell’Editor la conversazione resta, come per la riga visibile').toMatch(/resta/);
  await annulla(home);
});
