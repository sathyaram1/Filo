// Verifica #4261, giro 2: l'app «Sicurezza di Windows» già aperta ferma la strada automatica; dopo «Non ora» la chat
// mostra all'utente la frase scritta per il modello; l'intervista non sente il rifiuto; il file ha due regole.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test as base, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { impostazioni, riempi, salvate } from '../../helpers/cassaforte.mjs';
import { chiamateAlModello, chiedi, home, modelloFinto, ripristina } from '../../helpers/chatFinta.mjs';
import { driverFinto } from '../../helpers/cuaDriverFinto.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const finto = driverFinto(base, 'filo-verifica-driver-');
const lavoro = cartellaTemporanea('filo-verifica-browser-');
base.afterAll(() => togliCartella(lavoro));
const aperture = join(lavoro, 'aperture.txt');
const elenco = join(lavoro, 'browser.json');
const programma = join(lavoro, 'browser-finto.cjs');
const test = base.extend({ envInPiu: [{ FILO_BROWSER_PROVA: elenco }, { option: true }] });

function browser(b) {
  writeFileSync(programma, `require('fs').appendFileSync(${JSON.stringify(aperture)}, 'x\\n');`);
  writeFileSync(aperture, '');
  const dati = join(lavoro, `dati-${b.id}`);
  mkdirSync(dati, { recursive: true });
  writeFileSync(join(dati, 'Local State'), JSON.stringify({ profile: { info_cache: { Default: { name: 'Anna' } }, last_used: 'Default' } }));
  writeFileSync(elenco, JSON.stringify({ browser: [{ eseguibile: process.execPath, prima: [programma], dati, ...b }] }));
}
const scheda = (app) => aspettaFinestra(app, (w) => w.url() === 'filo://shell/porta-password.html', 'la scheda del sì non è nata');
async function premi(s, nome) {
  const b = s.getByRole('button', { name: nome, exact: true });
  await expect(b).toBeVisible({ timeout: 20000 });
  await s.waitForTimeout(700);
  await b.click();
}
const EDITOR = { id: 1, app: 'Editor', titolo: 'Editor' };
test.beforeEach(() => { finto.azzera(); finto.scena([EDITOR], []); });

test('r1 con l’app «Sicurezza di Windows» già aperta Filo risponde lo stesso alla finestra del salvataggio', async ({ app, openTab }) => {
  test.setTimeout(120000);
  const CHROME = { id: 9, app: 'Google Chrome', titolo: 'Google Chrome' };
  const SICUREZZA = { id: 40, app: 'SecHealthUI', titolo: 'Sicurezza di Windows' };
  const PAGINA = 'chrome://password-manager/settings';
  const nodi = (barra, tasti = [], fuori = []) => [
    { element_index: 0, role: 'Window', depth: 0, label: 'Google Chrome' },
    { element_index: 1, role: 'Edit', depth: 1, parent_index: 0, label: 'Barra degli indirizzi e di ricerca', value: barra, enabled: true },
    { element_index: 2, role: 'Document', depth: 1, parent_index: 0, label: 'Gestore delle password' },
    ...tasti.map((t, i) => ({ element_index: 3 + i, role: 'Button', depth: 2, parent_index: 2, enabled: true, ...t })),
    ...fuori.map((t, i) => ({ element_index: 20 + i, depth: 1, parent_index: 0, enabled: true, ...t })),
  ];
  const TASTI = [{ label: 'Scarica file', automation_id: 'exportPasswordsButton' }];
  const arriva = (chiamata, prova) => expect.poll(() => finto.atti().some((a) => a.chiamata === chiamata && prova(a.argomenti)), { timeout: 20000, message: `manca ${chiamata}` }).toBe(true);
  browser({ id: 'chrome', automatico: true });
  await riempi(app);
  finto.scena([EDITOR, SICUREZZA], []);
  const page = await openTab('filo://password/password.html');
  await page.waitForSelector('body[data-pronto="1"]');
  await page.getByRole('button', { name: 'Importa da Chrome' }).click();
  const s = await scheda(app);
  await premi(s, 'Portale qui');
  await expect.poll(() => readFileSync(aperture, 'utf8').length, { timeout: 60000 }).toBeGreaterThan(0);
  finto.scena([EDITOR, SICUREZZA, CHROME], nodi('about:blank'));
  await arriva('type_text', (a) => a.text === PAGINA);
  finto.scena([EDITOR, SICUREZZA, CHROME], nodi(PAGINA));
  await arriva('press_key', (a) => /enter/i.test(a.key));
  finto.scena([EDITOR, SICUREZZA, CHROME], nodi(PAGINA, TASTI));
  await arriva('click', (a) => /:3$/.test(a.element_token));
  finto.scena([EDITOR, SICUREZZA, CHROME], nodi(PAGINA, TASTI, [{ role: 'Edit', label: 'Nome file:', value: 'Password.csv', automation_id: '1001' }, { role: 'Button', label: 'Salva', automation_id: '1' }]));
  await arriva('type_text', (a) => /\.csv$/.test(a.text));
});

const daAccogliere = test.extend({ accoglienzaFatta: [false, { option: true }] });
daAccogliere('r3 spenta la proposta, l’intervista rifatta non la ripropone', async ({ app }) => {
  test.setTimeout(90000);
  browser({ id: 'chrome' });
  await riempi(app);
  await impostazioni(app, { compilazione: { porta: false } });
  await modelloFinto(app, [{ text: 'Piacere.' }]);
  await app.evaluate(async () => {
    const M = process.getBuiltinModule('module');
    await M._cache[Object.keys(M._cache).find((x) => /services[\\/]intervista\.js$/.test(x))].exports.ricominciaIntervista();
  });
  const page = await home(app);
  await page.reload();
  await expect(page.locator('body')).toHaveAttribute('data-state', 'thread', { timeout: 15000 });
  await chiedi(page, 'sono Anna');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Piacere.' })).toBeVisible({ timeout: 20000 });
  const mandato = JSON.stringify(await chiamateAlModello(app));
  expect(mandato, 'l’intervista è partita').toContain('privacy');
  expect(mandato).not.toContain('Se vuole qui le password');
  await ripristina(app);
});

test('r4 un file importato dalla pagina Password conserva la password diversa accanto a quella di Filo', async ({ app, openTab }) => {
  test.setTimeout(90000);
  browser({ id: 'chrome' });
  await riempi(app, { accessi: [{ origine: 'https://uno.example', utente: 'anna', password: 'Di-Filo-1' }] });
  const file = join(lavoro, 'esportate.csv');
  writeFileSync(file, 'name,url,username,password,note\na,https://uno.example/,anna,Di-Chrome-2,\nb,https://due.example/,anna,Due-1,');
  await app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }); }, file);
  const page = await openTab('filo://password/password.html');
  await page.waitForSelector('body[data-pronto="1"]');
  await page.evaluate(() => { window.SN_CONFIRM_UI.confirm = async (o) => !/Butti/.test(o.title); });
  await page.getByRole('button', { name: 'Importa da Chrome' }).click({ button: 'right' });
  await page.locator('.pw-menu').getByText('Importa da un file').click();
  await expect.poll(async () => (await salvate(app)).accessi.length, { timeout: 15000 }).toBe(2);
  const mia = (await salvate(app)).accessi.find((x) => x.origine === 'https://uno.example');
  expect(mia.password).toBe('Di-Filo-1');
  expect((mia.altre || []).map((x) => x.password)).toEqual(['Di-Chrome-2']);
});

test('r2 dopo «Non ora» la chat non mostra all’utente la frase scritta per il modello', async ({ app }) => {
  test.setTimeout(90000);
  browser({ id: 'chrome' });
  await riempi(app);
  const page = await home(app);
  await modelloFinto(app, [
    { text: '', toolCalls: [{ id: 'p1', name: 'PULSANTE_PREFERENZE', arguments: JSON.stringify({ pulsante: 'porta_password' }) }] },
    { text: 'Va bene, andiamo avanti.' },
  ]);
  await chiedi(page, 'porta qui le password di Chrome');
  const s = await scheda(app);
  await premi(s, 'Non ora').catch((e) => { if (!/has been closed/.test(e.message)) throw e; });
  await expect(page.locator('.dash-bubble-filo', { hasText: 'andiamo avanti' })).toBeVisible({ timeout: 20000 });
  await page.waitForTimeout(800);
  await expect(page.locator('#bubbles')).not.toContainText('non insistere');
  await ripristina(app);
});
