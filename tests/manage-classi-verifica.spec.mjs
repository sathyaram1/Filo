// Gestione → Automazioni, cosa parte dopo la consegna per classe di rischio (#2506), sul main vero con un Firestore
// finto che applica la maschera foglia per foglia. Quello che difendono: le partenze si vedono, una scelta arriva in
// config/routines.classiVerifica come sola foglia, si ritrova riaprendo la pagina, un bilancio si svuota, mai un valore
// non letto; lo sforzo per classe sta fra i modelli per fase; il vecchio interruttore del giro stretto non c'è più.
import { test, expect } from './fixtures/electron.mjs';
import { apriScheda } from './helpers/gestione.mjs';
import { preparaServer, sulServer } from './helpers/configRoutinesFinta.mjs';

const URL = 'filo://manage/manage.html';
const PARTENZE = { visibile: { parte: 'verifica', cap3: 2, cap2: 1, cap1: 0 }, nascosto: { parte: 'verifica', cap3: 2, cap2: 1, cap1: 0 }, irreparabile: { parte: 'catena' } };

async function pronta(page) {
  await page.waitForFunction(() => window.__mgTest && window.filo && window.SN_CONSEGNA);
  await page.evaluate(() => window.__mgTest.whenReady());
  await apriScheda(page, 'automation');
  return page;
}
const apri = async (openTab) => pronta(await openTab(URL));
async function riapri(page) {
  await page.reload();
  return pronta(page);
}

const parte = (page, classe) => page.locator('.sn-select-wrap', { has: page.locator(`select[data-classe="${classe}"][data-campo="parte"]`) });
const bilancio = (page, classe, k) => page.locator(`#mgClassi input[data-classe="${classe}"][data-campo="${k}"]`);
async function scegli(page, classe, voce) {
  const t = parte(page, classe);
  await t.locator('.sn-select-button').click();
  await t.locator('.sn-select-option', { hasText: voce }).click();
}

test('per classe si vede cosa parte coi bilanci e la stima; una scelta scrive la sola foglia, si ritrova, e un bilancio si svuota', async ({ app, openTab }) => {
  await preparaServer(app, { routines: { enabled: true, cap3: 3, cap2: 1, cap1: 0, classiVerifica: PARTENZE } });
  let page = await apri(openTab);

  await expect(page.locator('#mgGiroStretto')).toHaveCount(0);
  await expect(page.locator('#mgClassi .mg-role-name')).toHaveText(['Visibile', 'Nascosto', 'Irreparabile']);
  await expect(parte(page, 'visibile').locator('.sn-select-value')).toHaveText('Una verifica');
  await expect(parte(page, 'nascosto').locator('.sn-select-value')).toHaveText('Una verifica');
  await expect(parte(page, 'irreparabile').locator('.sn-select-value')).toHaveText('Verifiche in catena');
  await expect(bilancio(page, 'nascosto', 'cap3')).toHaveValue('2');
  // Vuoto: vale il bilancio generale, che si legge in grigio dentro la casella.
  await expect(bilancio(page, 'irreparabile', 'cap3')).toHaveValue('');
  await expect(bilancio(page, 'irreparabile', 'cap3')).toHaveAttribute('placeholder', '3');
  // La stima sta accanto alla scelta, e la spiegazione nell'hover.
  const stime = page.locator('#mgClassi .mg-role-stima');
  await expect(stime.nth(1)).toHaveText(/^Una verifica: circa \d+ \$ al mese/);
  await expect(stime.nth(1)).toHaveAttribute('title', /68 lavori di questa classe/);
  await expect(stime.nth(0)).toHaveText(/^Una verifica: circa \d+ \$ al mese/);
  await page.locator('#mgClassiBlock').screenshot({ path: 'tests/.shots/2506-classi.png' });

  const t0 = Date.now();
  await scegli(page, 'nascosto', 'Verifiche in catena');
  await expect(page.locator('#mgClassiMsg')).toHaveText('Nascosto: salvato.');
  expect(Date.now() - t0, 'la scelta si salva in meno di un secondo').toBeLessThan(1000);
  await expect(stime.nth(1)).toHaveText(/^Verifiche in catena: circa \d+ \$ al mese/);

  await bilancio(page, 'irreparabile', 'cap3').fill('1');
  await bilancio(page, 'irreparabile', 'cap3').press('Enter');
  await expect(page.locator('#mgClassiMsg')).toHaveText('Irreparabile: salvato.');

  await bilancio(page, 'nascosto', 'cap1').fill('');
  await bilancio(page, 'nascosto', 'cap1').press('Enter');
  await expect(page.locator('#mgClassiMsg')).toHaveText('Nascosto: salvato.');

  const doc = await sulServer(app);
  expect(doc.classiVerifica).toEqual({
    visibile: { parte: 'verifica', cap3: 2, cap2: 1, cap1: 0 }, nascosto: { parte: 'catena', cap3: 2, cap2: 1, cap1: null }, irreparabile: { parte: 'catena', cap3: 1 },
  });
  expect(await app.evaluate(() => globalThis.__g1193.maschere)).toEqual([['classiVerifica.nascosto.parte'], ['classiVerifica.irreparabile.cap3'], ['classiVerifica.nascosto.cap1']]);

  page = await riapri(page);
  await expect(parte(page, 'nascosto').locator('.sn-select-value')).toHaveText('Verifiche in catena');
  await expect(bilancio(page, 'irreparabile', 'cap3')).toHaveValue('1');
  await expect(bilancio(page, 'nascosto', 'cap1')).toHaveValue('');
  await expect(bilancio(page, 'nascosto', 'cap1')).toHaveAttribute('placeholder', '0');

  await page.emulateMedia({ colorScheme: 'dark' });
  await page.locator('#mgClassiBlock').screenshot({ path: 'tests/.shots/2506-classi-scuro.png' });
});

test('un bilancio fuori misura non si salva e lo dice; il valore sullo schermo torna quello del server', async ({ app, openTab }) => {
  await preparaServer(app, { routines: { enabled: true, cap3: 3, cap2: 1, cap1: 0, classiVerifica: PARTENZE } });
  const page = await apri(openTab);
  await bilancio(page, 'nascosto', 'cap2').fill('11');
  await bilancio(page, 'nascosto', 'cap2').press('Enter');
  await expect(page.locator('#mgClassiMsg')).toHaveText(/intero da 0 a 10.*Non salvato/);
  await expect(bilancio(page, 'nascosto', 'cap2')).toHaveValue('1');
  expect(await app.evaluate(() => globalThis.__g1193.maschere)).toEqual([]);
});

test('config senza le classi: si vedono le partenze; config non letta: nessuna scelta e lo dice', async ({ app, openTab }) => {
  await preparaServer(app, { routines: { enabled: true, cap3: 3, cap2: 1, cap1: 0 } });
  let page = await apri(openTab);
  await expect(parte(page, 'visibile').locator('.sn-select-value')).toHaveText('Una verifica');
  await expect(bilancio(page, 'visibile', 'cap3')).toHaveValue('2');
  await expect(bilancio(page, 'nascosto', 'cap3')).toHaveValue('2');

  await preparaServer(app, { getGiu: true });
  page = await riapri(page);
  await expect(page.locator('select[data-classe="visibile"][data-campo="parte"]')).toHaveJSProperty('selectedIndex', -1);
  await expect(page.locator('#mgClassiMsg')).toContainText('Non ho potuto leggere dal server');
});

test('lo sforzo di chi verifica, per classe, sta fra i modelli per fase, alto di partenza', async ({ app, openTab }) => {
  await preparaServer(app, { routines: { enabled: true } });
  const page = await apri(openTab);
  for (const classe of ['visibile', 'nascosto', 'irreparabile']) {
    const t = page.locator('.sn-select-wrap', { has: page.locator(`select[data-ruolo="verifier-${classe}"][data-campo="effort"]`) });
    await expect(t.locator('.sn-select-value')).toHaveText('high (partenza)');
  }
});

const dollari = (t) => Number((String(t).match(/circa ([\d.]+) \$/) || [])[1]);

// Lo sguardo è spento (#2506, bocciatura del controllo di sicurezza): non si sceglie, e uno rimasto scritto vale la verifica.
test('lo sguardo non si sceglie: uno rimasto nella config si legge come una verifica, coi giri e la stima che partono davvero', async ({ app, openTab }) => {
  await preparaServer(app, { routines: { enabled: true, cap3: 3, cap2: 1, cap1: 0, classiVerifica: Object.assign({}, PARTENZE, { visibile: { parte: 'sguardo' } }) } });
  const page = await apri(openTab);
  for (const classe of ['visibile', 'nascosto', 'irreparabile']) {
    const voci = await page.locator(`select[data-classe="${classe}"][data-campo="parte"] option`).allTextContents();
    expect(voci).toEqual(['Una verifica', 'Verifiche in catena']);
  }
  await expect(parte(page, 'visibile').locator('.sn-select-value')).toHaveText('Una verifica');
  for (const k of ['cap3', 'cap2', 'cap1']) await expect(bilancio(page, 'visibile', k)).toBeEnabled();
  const fase = (classe) => page.locator(`.mg-role-stima[data-ruolo="verifier-${classe}"]`);
  await expect(fase('visibile')).toHaveText(/^Sforzo high: circa \d+ \$ al mese più i controlli stretti/);
  const classe = dollari(await page.locator('#mgClassi .mg-role-stima').nth(1).textContent());
  await expect(fase('nascosto')).toHaveText(/più i controlli stretti/);
  expect(dollari(await fase('nascosto').textContent()), 'a sforzo alto, la stessa spesa del riquadro delle classi').toBe(classe);
  await page.locator('#mgRoleModelsBlock').screenshot({ path: 'tests/.shots/2506-modelli.png' });

  await scegli(page, 'visibile', 'Verifiche in catena');
  await expect(page.locator('#mgClassiMsg')).toHaveText('Visibile: salvato.');
  await expect(fase('visibile')).toHaveText(/^Sforzo high: circa \d+ \$ al mese, una verifica/);
});
