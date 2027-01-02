// #1972: i passi che toccano all'owner in una domanda. Un elenco numerato sotto le opzioni, che dice a quale scelta
// serve, coi link che si aprono nel browser del computer e mai in Filo; in un «da fare» sta sopra i suoi pulsanti.
import { test, expect } from './fixtures/electron.mjs';
import { apriScheda } from './helpers/gestione.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const MANAGE = 'filo://manage/manage.html';
const ora = Date.now();
const RIF = { fb1: { num: '#1736', priorita: 1, stato: 'design', motivo: 'locale' } };
const RAMO = 'https://github.com/sathyaram1/Filo/tree/worker/automazione-nuova';
const FIREBASE = 'https://console.firebase.google.com/project/filo/overview?tab=regole&x=1#fondo';
const OPZIONI = [
  { testo: 'Accenderla', pro: 'Prova ogni fusione.', contro: 'Serve un passo suo.', azione: { tipo: 'riprendi', feedbackId: 'fb1' } },
  { testo: 'Lasciar stare', pro: 'Niente da fare.', contro: 'Resta spenta.', azione: { tipo: 'archivia', feedbackId: 'fb1' } },
];
function domanda(numero, over) {
  return Object.assign({
    id: `D-${numero}`, numero, stato: 'aperta', priorita: 'importante', fiducia: 'fidato',
    titolo: `Domanda ${numero}`, creataIl: ora - numero * 1000, modificataIl: ora - numero * 1000,
    opzioni: OPZIONI, consiglio: { opzione: 0, perche: 'Costa due clic.' }, conversazione: [],
  }, over);
}
const DA_DECIDERE = domanda(30, {
  titolo: 'Accendere la nuova automazione', problema: 'Deve scegliere se accenderla.',
  passi: [
    { testo: 'Cancelli il ramo rimasto.', opzione: 1 },
    { testo: 'Apra il ramo di questo lavoro.', link: RAMO, opzione: 0 },
    { testo: 'Sposti il file suite.yml nella cartella delle automazioni <img src=x onerror="window.__bucato=1">.', opzione: 0 },
    { testo: 'Pubblichi le regole.', link: FIREBASE, opzione: 0 },
  ],
});
const DA_FARE = domanda(31, {
  tipo: 'da_fare', titolo: 'Metti il segreto', contesto: 'Senza, il lavoro resta fermo.', consiglio: null, blocca: true, legata: 'fb1',
  opzioni: [{ testo: 'Messo', azione: { tipo: 'riprendi', feedbackId: 'fb1' } }],
  passi: [{ testo: 'Apra la pagina dei segreti.', link: 'https://github.com/sathyaram1/Filo/settings/secrets/actions', opzione: 0 }, { testo: 'Incolli il valore.', opzione: 0 }],
});
const SENZA = domanda(32, { titolo: 'Colore dei pulsanti' });

async function apri(page, lista, id) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate(([l, r]) => window.__mgTest.setDomande(l, { riferimenti: r }), [lista, RIF]);
  await apriScheda(page, 'domande');
  await page.locator(`#mgDomandeLista .mg-domanda[data-id="${id}"]`).click();
  const dq = page.locator(`#mgDomandaDettaglio .mg-dq[data-id="${id}"]`);
  await expect(dq).toBeVisible();
  return dq;
}
const browserFinto = (app, rotto = false) => app.evaluate(({ shell }, r) => {
  globalThis.__esterni = [];
  shell.openExternal = async (u) => { if (r) throw new Error('Failed to open'); globalThis.__esterni.push(String(u)); };
}, rotto);
const esterni = (app) => app.evaluate(() => globalThis.__esterni);
const schede = (app) => app.evaluate(({ webContents }) => webContents.getAllWebContents().filter((w) => /github|firebase/.test(w.getURL())).length);
const inOrdine = (dq, prima, dopo) => dq.evaluate((n, [a, b]) => !!(n.querySelector(a).compareDocumentPosition(n.querySelector(b)) & Node.DOCUMENT_POSITION_FOLLOWING), [prima, dopo]);

test('i passi stanno sotto le opzioni, numerati per scelta e nell’ordine scritto; una domanda senza non ha la sezione', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  const dq = await apri(page, [DA_DECIDERE, SENZA], 'D-30');
  const sez = dq.locator('.mg-dq-passi-sez');
  await expect(sez).toContainText('Cosa deve fare lei');
  expect(await inOrdine(dq, '.mg-dq-opz', '.mg-dq-passi-sez')).toBe(true);
  await expect(sez.locator('.mg-dq-passi-opzione')).toHaveText(['Se sceglie l\'opzione 1: Accenderla', 'Se sceglie l\'opzione 2: Lasciar stare']);
  const prima = sez.locator('ol[data-opzione="0"] > li');
  await expect(prima.locator('.mg-dq-passo-testo')).toHaveText([/^Apra il ramo/, /suite\.yml .*<img src=x/, /^Pubblichi le regole/]);
  await expect(sez.locator('ol[data-opzione="1"] > li')).toHaveCount(1);
  expect(await prima.first().evaluate((li) => getComputedStyle(li).display + getComputedStyle(li.parentElement).listStyleType)).toBe('list-itemdecimal');
  expect(await page.evaluate(() => window.__bucato)).toBeUndefined();
  await expect(prima.nth(0).locator('a')).toHaveText('github.com');
  await expect(prima.nth(0).locator('a')).toHaveAttribute('title', `Apri nel browser: ${RAMO}`);
  await expect(prima.nth(1).locator('a')).toHaveCount(0);

  await page.screenshot({ path: 'tests/.shots/domande-passi-chiaro.png' });
  await page.evaluate(() => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: 'dark' } }));
  await expect.poll(() => page.evaluate(() => { const c = getComputedStyle(document.body).backgroundColor.match(/\d+/g).map(Number); return c[0] < 90; })).toBe(true);
  await page.screenshot({ path: 'tests/.shots/domande-passi-scuro.png' });

  await page.locator('#mgDomandeLista .mg-domanda[data-id="D-32"]').click();
  await expect(page.locator('#mgDomandaDettaglio .mg-dq[data-id="D-32"] .mg-dq-opz')).toBeVisible();
  await expect(page.locator('#mgDomandaDettaglio .mg-dq-passi-sez')).toHaveCount(0);
});

test('in un «da fare» i passi stanno prima del pulsante «Fatto», senza titolo dell’opzione', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  const dq = await apri(page, [DA_FARE], 'D-31');
  expect(await inOrdine(dq, '.mg-dq-passi-sez', '.mg-dq-opz')).toBe(true);
  await expect(dq.locator('.mg-dq-passi-opzione')).toHaveCount(0);
  await expect(dq.locator('.mg-dq-passo')).toHaveCount(2);
  await expect(dq.locator('.mg-dq-azione')).toHaveText(['Fatto: riprendi #1736']);
  await page.screenshot({ path: 'tests/.shots/domande-passi-da-fare.png' });
});

test('il link si apre intero nel browser del computer: clic, clic centrale, Invio e tasto destro; mai una scheda di Filo', async ({ app, openTab }) => {
  const page = await openTab(MANAGE);
  await browserFinto(app);
  const dq = await apri(page, [DA_DECIDERE], 'D-30');
  const link = dq.locator('.mg-dq-passo-link');
  const t0 = Date.now();
  await link.nth(1).click();
  await expect.poll(() => esterni(app)).toEqual([FIREBASE]);
  expect(Date.now() - t0, 'dal clic al browser meno di un secondo e mezzo').toBeLessThan(1500);
  await link.nth(0).click({ button: 'middle' });
  await expect.poll(() => esterni(app)).toEqual([FIREBASE, RAMO]);
  await link.nth(0).focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => esterni(app)).toEqual([FIREBASE, RAMO, RAMO]);

  const menu = menuDi(page);
  await link.nth(0).click({ button: 'right' });
  await expect(menu.principale).toBeVisible();
  expect(await menu.vociScritte()).toEqual(['Apri nel browser', 'Copia l’indirizzo']);
  await menu.superficie.screenshot({ path: 'tests/.shots/domande-passi-menu.png' });
  await menu.scegli('Apri nel browser');
  await expect.poll(() => esterni(app)).toEqual([FIREBASE, RAMO, RAMO, RAMO]);
  await link.nth(0).click({ button: 'right' });
  await expect(menu.principale).toBeVisible();
  await menu.scegli('Copia l’indirizzo');
  await expect(dq).toContainText('Indirizzo copiato.');
  expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toBe(RAMO);

  expect(await schede(app)).toBe(0);
  expect(page.url()).toContain('filo://manage/');
});

test('se il browser non si apre lo dice, e un altro indirizzo o un’altra pagina non passano', async ({ app, openTab }) => {
  const page = await openTab(MANAGE);
  await browserFinto(app, true);
  const dq = await apri(page, [DA_DECIDERE], 'D-30');
  await dq.locator('.mg-dq-passo-link').first().click();
  await expect(dq).toContainText('Non riesco ad aprire il browser.');

  await browserFinto(app);
  const chiedi = (p, link) => p.evaluate((l) => window.filo.message({ type: 'domanda_apri_passo', link: l }), link);
  for (const link of ['javascript:alert(1)', 'file:///etc/passwd', 'ms-settings:network', 'https://u:p@evil.it/', '', null]) {
    expect((await chiedi(page, link)).ok, String(link)).toBe(false);
  }
  const altra = await openTab('filo://preferences/preferences.html');
  expect((await chiedi(altra, RAMO)).ok).toBe(false);
  expect(await esterni(app)).toEqual([]);
  expect((await chiedi(page, RAMO)).ok).toBe(true);
  expect(await esterni(app)).toEqual([RAMO]);
});

test('un link che non è una pagina, arrivato da una domanda salvata, lascia il passo senza il link', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  const dq = await apri(page, [domanda(33, { passi: [{ testo: 'Apra la pagina.', link: 'javascript:alert(1)', opzione: 0 }, null, { testo: '' }] })], 'D-33');
  await expect(dq.locator('.mg-dq-passo')).toHaveCount(1);
  await expect(dq.locator('.mg-dq-passi-sez a')).toHaveCount(0);
});

test('una domanda trascinata nella chat porta i passi coi link per esteso', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apri(page, [DA_DECIDERE], 'D-30');
  const testo = await page.locator('#mgDomandeLista .mg-domanda[data-id="D-30"]').evaluate((riga) => {
    const dt = new DataTransfer();
    riga.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
    return [...dt.types].map((t) => dt.getData(t)).join('\n');
  });
  expect(testo).toContain('Cosa deve fare lei');
  expect(testo).toContain(RAMO);
});
