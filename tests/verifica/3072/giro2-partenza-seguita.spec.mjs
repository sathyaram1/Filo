// #3072, giro 2: con una partenza dell'owner diversa dal codice, ogni strada che «torna di serie» la segue davvero.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi, modelloFinto } from '../../helpers/chatFinta.mjs';
import { accendi, spegni, azzera, metti, daOwner, rileggi, impostazioni, grezze, stato } from './finto.mjs';

test.beforeAll(accendi);
test.beforeEach(() => azzera());
test.afterAll(spegni);

const cambia = (app, s) => app.evaluate((_, x) => globalThis.SN_STORAGE.updateSettings(x), s);
const toccate = async (app) => ((await grezze(app)) || {})._toccate || [];

async function preferenze(openTab) {
  const page = await openTab('filo://preferences/preferences.html');
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
  await expect(page.locator('#tokenCode .sn-token-row').first()).toBeAttached({ timeout: 10_000 });
  await page.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
  return page;
}

test('«Ripristina tutte le impostazioni» porta alla partenza dell\'owner e la segue', async ({ app, openTab }) => {
  metti({ theme: 'dark', 'tabColor.opacita_tab': 0.2, 'tabPreview.enabled': false });
  await rileggi(app);
  await cambia(app, { theme: 'light', tabColor: { opacita_tab: 0.9 }, tabPreview: { enabled: true } });
  const page = await openTab('filo://preferences/preferences.html');
  await page.evaluate(() => chrome.runtime.sendMessage({ type: SN_MSG.MSG.RESET_SETTINGS }));
  const s = await impostazioni(app);
  expect([s.theme, s.tabColor.opacita_tab, s.tabPreview.enabled]).toEqual(['dark', 0.2, false]);
  expect(await toccate(app)).toEqual([]);
  metti({ theme: 'light' });
  await rileggi(app);
  expect((await impostazioni(app)).theme).toBe('light');
});

test('in chat: «rimetti l\'aspetto di serie» e «torna alla partenza» seguono l\'owner', async ({ app }) => {
  test.setTimeout(90_000);
  metti({ 'tabColor.opacita_tab': 0.2, theme: 'dark' });
  await rileggi(app);
  await cambia(app, { theme: 'light', tabColor: { opacita_tab: 0.9 } });
  await modelloFinto(app, [
    { toolCalls: [{ id: 'a', name: 'impostazioni', arguments: JSON.stringify({ azione: 'pulsante', pulsante: 'ripristina_aspetto' }) }] },
    { toolCalls: [{ id: 'b', name: 'impostazioni', arguments: JSON.stringify({ azione: 'imposta', chiave: 'tema', valore: 'torna alla partenza' }) }] },
    { text: 'Fatto due.' },
  ]);
  const h = await home(app);
  await chiedi(h, 'rimetti l\'aspetto di serie');
  await expect.poll(async () => (await impostazioni(app)).tabColor.opacita_tab, { timeout: 15_000 }).toBe(0.2);
  await chiedi(h, 'riporta il tema alla partenza');
  await expect.poll(async () => (await impostazioni(app)).theme, { timeout: 15_000 }).toBe('dark');
  expect(await toccate(app)).not.toContain('theme');
  expect(await toccate(app)).not.toContain('tabColor.opacita_tab');
  metti({ theme: 'light', 'tabColor.opacita_tab': 0.3 });
  await rileggi(app);
  const s = await impostazioni(app);
  expect([s.theme, s.tabColor.opacita_tab]).toEqual(['light', 0.3]);
});

test('la freccia di un colore delle schede e il pulsante che li rimette tutti seguono l\'owner', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  metti({ 'tabColor.opacita_tab': 0.2, 'tabColor.saturazione_tab': 0.7 });
  await rileggi(app);
  await cambia(app, { tabColor: { opacita_tab: 0.9, saturazione_tab: 0.3 } });
  const page = await preferenze(openTab);
  const riga = page.locator('.sn-token-row', { has: page.locator('#tabcol-opacita_tab') });
  await riga.locator('.sn-token-reset').click();
  await expect.poll(async () => (await impostazioni(app)).tabColor.opacita_tab).toBe(0.2);
  expect(await toccate(app)).toEqual(['tabColor.saturazione_tab']);
  // L'owner cambia con la pagina aperta: la riga segue, e il ↺ porta al valore nuovo.
  metti({ 'tabColor.opacita_tab': 0.4, 'tabColor.saturazione_tab': 0.8 });
  await rileggi(app);
  await expect(page.locator('#tabcol-opacita_tab')).toHaveValue('0.4');
  const tutti = page.locator('#tabColorReset, #resetTabColor').first();
  const id = await page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => /schede|predefinit|serie/i.test(b.textContent)).map((b) => `${b.id}|${b.textContent.trim()}`));
  console.log('pulsanti', JSON.stringify(id));
  if (await tutti.count()) {
    await tutti.click();
    await expect.poll(async () => (await impostazioni(app)).tabColor.saturazione_tab).toBe(0.8);
    expect(await toccate(app)).toEqual([]);
  }
});

test('l\'annullo di una prima scelta torna a seguire la partenza', async ({ app, openTab }) => {
  metti({ 'tabPreview.enabled': false });
  await rileggi(app);
  const page = await preferenze(openTab);
  await expect(page.locator('#tabPreviewEnabled')).not.toBeChecked();
  await page.evaluate(() => chrome.runtime.sendMessage({ type: SN_MSG.MSG.UPDATE_SETTINGS, settings: { tabPreview: { enabled: true } } }));
  expect(await toccate(app)).toEqual(['tabPreview.enabled']);
  const r = await app.evaluate(async () => {
    const R = globalThis.SN_REGISTRO_CAMBI;
    await R.attesa?.();
    const l = await R.lista();
    return R.annulla(l[l.length - 1].id === undefined ? l[0].id : (l.at(-1).ts > l[0].ts ? l.at(-1).id : l[0].id));
  });
  expect(r.ok, JSON.stringify(r)).toBe(true);
  expect((await impostazioni(app)).tabPreview.enabled).toBe(false);
  expect(await toccate(app)).toEqual([]);
  metti({});
  await rileggi(app);
  expect((await impostazioni(app)).tabPreview.enabled).toBe(true);
});

test('una scelta e un ritorno fatti in incognito valgono anche fuori', async ({ app, openTab }) => {
  metti({ theme: 'dark', 'tabPreview.enabled': false });
  await rileggi(app);
  await cambia(app, { theme: 'light' });
  const r = await app.evaluate(async () => {
    const req = process.getBuiltinModule('module').createRequire(process.cwd() + '/src/main/main.js');
    const Disco = req('./shim/storage');
    const { applySettingsUpdate } = req('./services/handlers');
    const corri = Disco.runIncognito || Disco.runInIncognito;
    if (!corri) return { chiavi: Object.keys(Disco) };
    await corri(() => applySettingsUpdate({ tabPreview: { enabled: true } }, { scelta: true }));
    await corri(() => applySettingsUpdate({ theme: 'dark' }, { scelta: true, partenza: ['theme'] }));
    return corri(() => globalThis.SN_STORAGE.getSettings()).then((s) => [s.theme, s.tabPreview.enabled]);
  });
  expect(r).toEqual(['dark', true]);
  expect(await toccate(app)).toEqual(['tabPreview.enabled']);
  metti({ theme: 'system' });
  await rileggi(app);
  const s = await impostazioni(app);
  expect([s.theme, s.tabPreview.enabled]).toEqual(['system', true]);
});

test('una voce di sicurezza vera è rifiutata anche col messaggio diretto dell\'owner', async ({ app, openTab }) => {
  await daOwner(app);
  const page = await openTab('filo://preferences/preferences.html');
  for (const [voce, valore] of [['security.blockPopups', false], ['autonomia.livello', 'automatico'], ['terminal.enabled', true]]) {
    const no = await page.evaluate((m) => chrome.runtime.sendMessage({ type: SN_MSG.MSG.PARTENZE_CAMBIA, ...m }), { voce, valore });
    expect(no.ok, voce).toBe(false);
    expect(no.error, voce).toContain('solo con una versione nuova');
  }
  expect(stato.scritture).toBe(0);
});

test('la spiegazione di «In prova» dice la forma messa dall\'owner', async ({ app, openTab }) => {
  metti({ 'menuIcone.nome': 'passaggio' });
  await rileggi(app);
  const page = await preferenze(openTab);
  const t = page.locator('.prova-riga[data-prova="riga-del-nome"]');
  await expect(t).toHaveAttribute('title', /Di serie: «solo al passaggio»/);
  metti({});
  await rileggi(app);
  await expect(t).toHaveAttribute('title', /Di serie: «sempre»/);
});

test('girare una casella delle Preferenze segna toccata solo lei', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  const page = await preferenze(openTab);
  const caselle = await page.evaluate(() => {
    const n = window.SN_VOCI_IMPOSTAZIONI.campi('preferences');
    return Object.entries(n).filter(([id]) => (document.getElementById(id) || {}).type === 'checkbox').map(([id, p]) => [id, p]);
  });
  const aperte = await app.evaluate(() => globalThis.SN_ELENCO_IMPOSTAZIONI.APERTE);
  const strane = [];
  for (const [id, p] of caselle.filter(([, x]) => aperte.includes(x))) {
    const prima = await toccate(app);
    await page.evaluate((i) => document.getElementById(i).click(), id);
    await expect.poll(async () => (await toccate(app)).length, { message: p, timeout: 5000 }).toBeGreaterThan(prima.length).catch(() => strane.push([p, 'non segnata']));
    const nuove = (await toccate(app)).filter((x) => !prima.includes(x));
    if (JSON.stringify(nuove) !== JSON.stringify([p])) strane.push([p, nuove]);
  }
  expect(caselle.length).toBeGreaterThan(20);
  expect(strane).toEqual([]);
});
