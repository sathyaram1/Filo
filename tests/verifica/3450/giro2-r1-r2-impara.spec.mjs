// #3450, giro 2 — le ricerche a vuoto che non si imparano, e la parola imparata che un segno attaccato spegne.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto } from '../../helpers/chatFinta.mjs';
import { homeIntera, campoRicerca } from '../../helpers/tastiHome.mjs';

const impara = (valore) => ({ name: 'impostazioni', id: valore, args: { azione: 'imposta', chiave: 'parole_barra', valore, fonte: 'una ricerca', perche: 'La pagina parla di quello.' } });

async function prepara(app, copione) {
  await homeIntera(app);
  await app.evaluate(async (_e, copione) => {
    const T = globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, models: { ...T.models }, modelRegistry: T.registry });
    globalThis.__rifl = { copione, chiamate: [] };
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages }) => {
      const base = { provider: attempts[0].provider, model: attempts[0].model, servedBy: 'DeepInfra', usage: { promptTokens: 2000, completionTokens: 50, costUsd: 0.01 } };
      if (!String(messages[0].content).includes('rileggi la sua giornata')) return { ...base, text: JSON.stringify({ message: '', suggestions: [] }) };
      const r = globalThis.__rifl;
      r.chiamate.push(JSON.parse(JSON.stringify(messages)));
      const giro = r.copione.shift();
      return { ...base, text: giro ? '' : 'fatto', toolCalls: (giro || []).map((c) => ({ id: c.id, name: c.name, arguments: JSON.stringify(c.args) })) };
    };
    const R = globalThis.SN_RIFLESSIONE;
    const sera = R.apre(R.giornoDi(Date.now()), '22:00') + 60000;
    globalThis.SN_RIFLESSIONE_MAIN.imposta({ adesso: () => Math.max(Date.now() + 1000, sera), fermo: () => 1200, batteria: async () => null });
  }, copione);
}
const visita = (app, titolo, url) => app.evaluate((_e, v) => globalThis.SN_IL_FILO.registraVisita(v, { incognito: false }), { url, titolo });
const rifletti = (app) => app.evaluate(() => globalThis.SN_RIFLESSIONE_MAIN.controlla());
const parole = (app) => app.evaluate(async () => Object.keys((await globalThis.SN_STORAGE.getSettings()).paroleBarra));
const barra = (app) => app.evaluate(async () => (await globalThis.SN_IL_FILO.accaduti({ tipi: ['barra'] }, { incognito: false })).map((e) => e.testo));

async function cerca(app, casa, testo) {
  await (await campoRicerca(casa)).fill(testo);
  await expect.poll(() => barra(app)).toContain(testo);
}

test('r1 la ricerca dice «Niente con tutte le parole» e mostra altro: la parola si impara lo stesso', async ({ app }) => {
  await prepara(app, [[impara('bolletta = enel energia')]]);
  await visita(app, 'Enel Energia, la tua fornitura', 'https://enel.example/fornitura');
  await visita(app, 'Come arredare casa nel 2026', 'https://casa.example/arredare');
  const casa = await home(app);
  await cerca(app, casa, 'bolletta di casa');
  await expect(casa.locator('#cercaRisultati')).toContainText('Niente con tutte le parole');
  expect((await rifletti(app)).esito).toBe('finita');
  expect(await parole(app)).toEqual(['bolletta = enel energia']);
});

test('r1 chi lo chiede prima in chat e poi lo cerca trova solo la sua domanda: la parola si impara lo stesso', async ({ app }) => {
  await prepara(app, [[impara('bollette = enel energia')]]);
  await visita(app, 'Enel Energia, la tua fornitura', 'https://enel.example/fornitura');
  const casa = await home(app);
  await modelloFinto(app, [{ text: 'Non lo so.' }]);
  await casa.locator('#input').fill('dove sono le mie bollette?');
  await casa.locator('#input').press('Enter');
  await expect(casa.locator('.dash-bubble', { hasText: 'Non lo so.' }).first()).toBeVisible();
  await cerca(app, casa, 'bollette');
  await expect(casa.locator('#cercaRisultati .dash-cerca-pagina')).toHaveCount(0);
  expect((await rifletti(app)).esito).toBe('finita');
  expect(await parole(app)).toEqual(['bollette = enel energia']);
});

test('r2 «l’affitto» cercato a vuoto si impara come «affitto»', async ({ app }) => {
  await prepara(app, [[impara('affitto = immobiliare rossi')]]);
  await visita(app, 'Immobiliare Rossi, area inquilini', 'https://rossi.example/');
  const casa = await home(app);
  await cerca(app, casa, 'l’affitto');
  expect((await rifletti(app)).esito).toBe('finita');
  expect(await parole(app)).toEqual(['affitto = immobiliare rossi']);
});

test('r2 una parola imparata vale anche con un segno o un articolo attaccato, come la ricerca di sempre', async ({ app }) => {
  await prepara(app, []);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ paroleBarra: { 'bollette = enel energia': 2, 'affitto = immobiliare rossi': 2 } }));
  await visita(app, 'Enel Energia, la tua fornitura', 'https://enel.example/fornitura');
  await visita(app, 'Immobiliare Rossi, area inquilini', 'https://rossi.example/');
  const casa = await home(app);
  const campo = await campoRicerca(casa);
  const voci = casa.locator('#cercaRisultati .dash-cerca-voce');
  // Ogni ricerca col segno ha accanto la sua senza segno: è quella che dice che la parola imparata funziona.
  for (const [pulita, col, titolo] of [['bollette', 'bollette?', 'Enel Energia'], ['affitto', 'l’affitto', 'Immobiliare Rossi'], ['bollette fornitura', 'bollette, fornitura', 'Enel Energia']]) {
    for (const q of [pulita, col]) {
      await campo.fill('');
      await expect(voci).toHaveCount(0);
      await campo.fill(q);
      await expect.soft(voci.filter({ hasText: titolo }), q).toBeVisible();
    }
  }
});
