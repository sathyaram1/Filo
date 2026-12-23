// Giro 2 di #2249: dove la chat dell'owner dice o fa meno della pagina Gestione sulla stessa impostazione.
import { test, expect } from '../../fixtures/electron.mjs';
import { serverDiGestione, entraOwner } from '../../helpers/gestioneServer.mjs';
import { home, modelloFinto, chiamateAlModello, chiedi } from '../../helpers/chatFinta.mjs';
import { clickConfirm, confirmText, fillConfirmInput, scrollConfirmToEnd } from '../../helpers/confirm.mjs';

const ESCLUSI = {
  modelRegistry: { alfa: { provider: 'openrouter', model: 'deepseek/deepseek-v4-pro' }, beta: { provider: 'openrouter', model: 'deepseek/deepseek-v4-flash' } },
  models: { filo_chat: 'alfa', explain: 'alfa', translate_selection: 'alfa', translate_page: 'beta' },
  profiloLeggero: {},
  excludedProviders: ['Azzurro', 'Verde'],
  excludedProviderReasons: [{ name: 'Azzurro', kind: 'privacy', note: 'tiene i testi trenta giorni' }, { name: 'Verde', kind: '', note: '' }],
};
const DOCS = { 'config/automation': { enabled: false, routinesEnabled: true }, 'config/routines': { routinesEnabled: true, filaEsclusi: ['mio.js'] }, 'config/models': ESCLUSI };

let s;
test.beforeAll(async () => { s = await serverDiGestione(); });
test.afterAll(async () => { await s.chiudi(); });
test.beforeEach(() => { s.azzera(DOCS); });

const chiamata = (argomenti) => ({ toolCalls: [{ id: 'g1', name: 'impostazioni', arguments: JSON.stringify(argomenti) }] });
const imposta = (chiave, valore) => chiamata({ azione: 'gestione_imposta', chiave, valore });
const esitoLetto = async (app) => (await chiamateAlModello(app)).at(-1).filter((x) => x.role === 'tool').at(-1).content;

async function owner(app) {
  const page = await home(app);
  await entraOwner(app, s.base);
  return page;
}
// Il testo del riquadro di conferma, o quello che il modello riceve se il riquadro non serve.
async function riquadro(app, page, chiave, valore) {
  await modelloFinto(app, [imposta(chiave, valore), { text: 'Ecco fatto.' }]);
  await chiedi(page, `metti ${chiave} a ${valore}`);
  let testo = '';
  await expect.poll(async () => {
    testo = await confirmText(page) || (await page.locator('.dash-bubble-filo', { hasText: 'Ecco fatto.' }).count() ? await esitoLetto(app) : '');
    return testo;
  }, { timeout: 20_000 }).not.toBe('');
  return testo;
}

test('r1 lo sforzo della fase «Verifica», che la pagina tiene grigio perché non conta: la chat lo dice', async ({ app }) => {
  const page = await owner(app);
  const testo = await riquadro(app, page, 'fase.verifier.effort', 'low');
  expect(testo).toMatch(/non conta|ha il suo|non cambia niente/i);
});

test('r2 il modello della modalità leggera porta la stima che la pagina ha accanto', async ({ app }) => {
  const page = await owner(app);
  const testo = await riquadro(app, page, 'leggera.filo_chat', 'beta');
  expect(testo).toMatch(/credit|\d\s*\$|listino|prezzo|costo/i);
});

test('r2 lo sforzo di una fase della verifica porta costo al mese e minuti, come la pagina', async ({ app }) => {
  const page = await owner(app);
  const testo = await riquadro(app, page, 'fase.verifier-riallineamento.effort', 'max');
  expect(testo).toMatch(/\$ al mese/);
});

test('r2 cosa parte per una classe porta costo e tempo, come la pagina', async ({ app }) => {
  const page = await owner(app);
  const testo = await riquadro(app, page, 'classe.irreparabile.parte', 'Una verifica');
  expect(testo).toMatch(/\d\s*\$/);
});

test('r3 «predefinito» sui fornitori esclusi rimette la lista di partenza di Filo, non la svuota', async ({ app }) => {
  const page = await owner(app);
  const [primo] = await app.evaluate(() => globalThis.SN_CONST.DEFAULT_EXCLUDED_PROVIDERS);
  const testo = await riquadro(app, page, 'fornitori esclusi', 'predefinito');
  expect(testo).toContain(typeof primo === 'string' ? primo : primo.name);
});

test('r3 «predefinito» sui file esclusi dal confronto rimette la lista di partenza', async ({ app }) => {
  const page = await owner(app);
  const testo = await riquadro(app, page, 'filaEsclusi', 'predefinito');
  expect(testo).toContain('PATTERNS.md');
});

test('r4 annullare l’uscita di un fornitore escluso rimette anche il suo motivo', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await owner(app);
  await riquadro(app, page, 'fornitori esclusi', 'togli Azzurro');
  await fillConfirmInput(page, 'conferma');
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'danger');
  await expect.poll(() => s.documenti['config/models'].excludedProviders, { timeout: 15_000 }).toEqual(['Verde']);
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Ecco fatto.' })).toBeVisible({ timeout: 15_000 });
  const r = await app.evaluate(() => globalThis.SN_REGISTRO_CAMBI.annulla(null, { confermato: true }));
  expect(r.ok).toBe(true);
  expect(s.documenti['config/models'].excludedProviders).toContain('Azzurro');
  expect(s.documenti['config/models'].excludedProviderReasons.find((x) => x.name === 'Azzurro')).toMatchObject({ kind: 'privacy', note: 'tiene i testi trenta giorni' });
});

test('r5 «modello della traduzione»: la lettura trova Traduci selezione e Traduci pagina', async ({ app }) => {
  const page = await owner(app);
  await modelloFinto(app, [chiamata({ azione: 'gestione_leggi', cerca: 'modello della traduzione' }), { text: 'Letto.' }]);
  await chiedi(page, 'che modello predefinito usa la traduzione?');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Letto.' })).toBeVisible({ timeout: 15_000 });
  const letto = await esitoLetto(app);
  expect(letto).toContain('Traduci selezione');
  expect(letto).toContain('Traduci pagina');
});
