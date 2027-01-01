// Verifica #4261, giro 1: doppio clic sul sì, tasto di Chrome rinominato, profili non nominati, diverse fra profili.
// Poi: il modello sulla pagina delle password, il file scelto a mano, l'esportazione a mano dopo un no.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { test as base, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { riempi } from '../../helpers/cassaforte.mjs';
import { driverFinto } from '../../helpers/cuaDriverFinto.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const finto = driverFinto(base, 'filo-verifica-driver-');
const lavoro = cartellaTemporanea('filo-verifica-browser-');
base.afterAll(() => togliCartella(lavoro));
const aperture = join(lavoro, 'aperture.txt');
const elenco = join(lavoro, 'browser.json');
const programma = join(lavoro, 'browser-finto.cjs');
const test = base.extend({ envInPiu: [{ FILO_BROWSER_PROVA: elenco }, { option: true }] });

function browser({ profili = { Default: { name: 'Anna' } }, ...b }) {
  writeFileSync(programma, `require('fs').appendFileSync(${JSON.stringify(aperture)}, process.argv.slice(2).join(' ') + '\\n');`);
  writeFileSync(aperture, '');
  const dati = join(lavoro, `dati-${b.id}`);
  mkdirSync(dati, { recursive: true });
  writeFileSync(join(dati, 'Local State'), JSON.stringify({ profile: { info_cache: profili, last_used: Object.keys(profili)[0] } }));
  writeFileSync(elenco, JSON.stringify({ browser: [{ eseguibile: process.execPath, prima: [programma], dati, ...b }] }));
}
const aperti = () => readFileSync(aperture, 'utf8').split('\n').filter(Boolean);
const csv = (...righe) => ['name,url,username,password,note', ...righe].join('\n');
async function esporta(app, testo, nome) {
  const d = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
  mkdirSync(d, { recursive: true });
  writeFileSync(join(d, nome), testo);
}
async function apriScheda(app, openTab) {
  await riempi(app);
  const page = await openTab('filo://password/password.html');
  await page.waitForSelector('body[data-pronto="1"]');
  await page.getByRole('button', { name: 'Importa da Chrome' }).click();
  const s = await aspettaFinestra(app, (w) => w.url() === 'filo://shell/porta-password.html', 'la scheda del sì non è nata');
  await expect(s.getByRole('button', { name: 'Portale qui' })).toBeVisible();
  await s.waitForTimeout(900);
  return s;
}
const DUE = { Default: { name: 'Lavoro' }, 'Profile 1': { name: 'Casa' } };

test.beforeEach(() => { finto.azzera(); finto.scena([{ id: 1, app: 'Editor', titolo: 'Editor' }], []); });

test('r1 un doppio clic su «Portale qui» apre Chrome una volta sola', async ({ app, openTab }) => {
  test.setTimeout(90000);
  browser({ id: 'chrome' });
  const s = await apriScheda(app, openTab);
  await s.getByRole('button', { name: 'Portale qui' }).dblclick();
  await expect(s.locator('#testo')).toContainText('Scarica file', { timeout: 15000 });
  await s.waitForTimeout(2000);
  expect(aperti()).toHaveLength(1);
});

test('r2 il tasto dell’esportazione ha un altro nome: si passa alla riga guidata, non a «non ci sono password»', async ({ app, openTab }) => {
  test.setTimeout(120000);
  browser({ id: 'chrome', automatico: true });
  const s = await apriScheda(app, openTab);
  await s.getByRole('button', { name: 'Portale qui' }).click();
  const CHROME = { id: 9, app: 'Google Chrome', titolo: 'Google Chrome' };
  const EDITOR = { id: 1, app: 'Editor', titolo: 'Editor' };
  const PAGINA = 'chrome://password-manager/settings';
  const nodi = (barra, tasti = []) => [
    { element_index: 0, role: 'Window', depth: 0, label: 'Google Chrome' },
    { element_index: 1, role: 'Edit', depth: 1, parent_index: 0, label: 'Barra degli indirizzi e di ricerca', value: barra, enabled: true },
    { element_index: 2, role: 'Document', depth: 1, parent_index: 0, label: 'Gestore delle password' },
    ...tasti.map((t, i) => ({ element_index: 3 + i, role: 'Button', depth: 2, parent_index: 2, enabled: true, ...t })),
  ];
  const arriva = (chiamata, prova) => expect.poll(() => finto.atti().some((a) => a.chiamata === chiamata && prova(a.argomenti)), { timeout: 20000 }).toBe(true);
  await expect.poll(() => aperti().length, { timeout: 60000 }).toBe(1);
  finto.scena([EDITOR, CHROME], nodi('about:blank'));
  await arriva('type_text', (a) => a.text === PAGINA);
  finto.scena([EDITOR, CHROME], nodi(PAGINA));
  await arriva('press_key', (a) => /enter/i.test(a.key));
  finto.scena([EDITOR, CHROME], nodi(PAGINA, [
    { label: 'Seleziona file', automation_id: 'selectFileButtonLinkRow' },
    { label: 'Esporta le password', automation_id: 'exportRow' },
    { label: 'Elimina dati', automation_id: 'deleteAllButton' },
  ]));
  await expect(s.locator('#testo')).toContainText(/non ci sono password|il resto lo faccio io/, { timeout: 30000 });
  await expect(s.locator('#testo')).toContainText('il resto lo faccio io');
});

test('r3 con due profili la riga guidata e il profilo vuoto dicono di quale si parla', async ({ app, openTab }) => {
  test.setTimeout(120000);
  browser({ id: 'chrome', profili: DUE });
  const s = await apriScheda(app, openTab);
  await s.getByRole('checkbox', { name: 'Casa' }).click();
  await s.getByRole('button', { name: 'Portale qui' }).click();
  await expect(s.locator('#testo')).toContainText('Scarica file', { timeout: 15000 });
  await esporta(app, csv(), 'uno.csv');
  await expect.poll(() => aperti().length, { timeout: 20000 }).toBe(2);
  await s.waitForTimeout(800);
  await expect.soft(s.locator('#testo')).toContainText('Casa');
  await esporta(app, csv('a,https://uno.example/,anna,Parola-1-x,'), 'due.csv');
  await expect(s.locator('#testo')).toContainText('1 password portata qui', { timeout: 15000 });
  await expect.soft(s.locator('#testo')).toContainText('Lavoro');
});

test('r4 due profili con una password diversa per lo stesso accesso: l’esito lo dice', async ({ app, openTab }) => {
  test.setTimeout(120000);
  browser({ id: 'chrome', profili: DUE });
  const s = await apriScheda(app, openTab);
  await s.getByRole('checkbox', { name: 'Casa' }).click();
  await s.getByRole('button', { name: 'Portale qui' }).click();
  await expect(s.locator('#testo')).toContainText('Scarica file', { timeout: 15000 });
  await esporta(app, csv('a,https://uno.example/,anna,Parola-1-x,'), 'uno.csv');
  await expect.poll(() => aperti().length, { timeout: 20000 }).toBe(2);
  await s.waitForTimeout(800);
  await esporta(app, csv('a,https://uno.example/,anna,Parola-2-y,'), 'due.csv');
  await expect(s.locator('#testo')).toContainText('1 password portata qui', { timeout: 15000 });
  await expect(s.locator('#testo')).toContainText('1 diversa');
});

test('r5 sulla pagina delle password del browser il clic chiesto dal modello si ferma sempre', async () => {
  const U = createRequire(import.meta.url)('../../../src/main/services/altreApp/usoComputer.js');
  const titolo = 'Impostazioni - Google Chrome';
  const nodi = [
    { id: '0', ruolo: 'finestra', nome: titolo },
    { id: '1', genitore: '0', ruolo: 'campo', nome: 'Barra degli indirizzi e di ricerca', valore: 'chrome://password-manager/settings' },
    { id: '2', genitore: '0', ruolo: 'documento', nome: titolo },
    { id: '3', genitore: '2', ruolo: 'pulsante', nome: 'Scarica file' },
  ];
  const b = U.bersaglio({ id: 9, applicazione: 'Google Chrome', titolo }, nodi[3], nodi);
  expect(U.classifica(b, { nome: 'clic', tipo: 'clic' }, nodi[3]).livello).toBe('floor');
});

test('r6 un file di prima, scelto a mano, non sparisce senza averlo chiesto', async ({ app, openTab }) => {
  test.setTimeout(90000);
  browser({ id: 'chrome' });
  const vecchio = join(cartellaTemporanea('filo-verifica-csv-'), 'vecchio-computer.csv');
  writeFileSync(vecchio, csv('a,https://uno.example/,anna,Parola-1-x,', 'app,android://chiave@com.banca.app/,anna,Parola-2-y,'));
  const s = await apriScheda(app, openTab);
  await app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }); }, vecchio);
  await s.getByRole('button', { name: 'Portale qui' }).click();
  await expect(s.locator('#testo')).toContainText('Scarica file', { timeout: 15000 });
  await s.waitForTimeout(900);
  await s.getByRole('button', { name: 'Scegli il file' }).click();
  await expect(s.locator('#testo')).toContainText('1 password portata qui', { timeout: 15000 });
  expect(existsSync(vecchio), 'la riga dell’app non è entrata, e il file era l’unico posto dove stava').toBe(true);
});

test('r7 detto di no alla conferma, un’esportazione fatta a mano subito dopo resta dov’è', async ({ app, openTab }) => {
  test.setTimeout(150000);
  browser({ id: 'chrome', automatico: true, tempi: { rifiuto: 800 } });
  const s = await apriScheda(app, openTab);
  await s.getByRole('button', { name: 'Portale qui' }).click();
  const CHROME = { id: 9, app: 'Google Chrome', titolo: 'Google Chrome' };
  const EDITOR = { id: 1, app: 'Editor', titolo: 'Editor' };
  const PAGINA = 'chrome://password-manager/settings';
  const nodi = (barra, tasti = []) => [
    { element_index: 0, role: 'Window', depth: 0, label: 'Google Chrome' },
    { element_index: 1, role: 'Edit', depth: 1, parent_index: 0, label: 'Barra degli indirizzi e di ricerca', value: barra, enabled: true },
    { element_index: 2, role: 'Document', depth: 1, parent_index: 0, label: 'Gestore delle password' },
    ...tasti.map((t, i) => ({ element_index: 3 + i, role: 'Button', depth: 2, parent_index: 2, enabled: true, ...t })),
  ];
  const TASTI = [{ label: 'Scarica file', automation_id: 'exportPasswordsButton' }];
  const arriva = (chiamata, prova) => expect.poll(() => finto.atti().some((a) => a.chiamata === chiamata && prova(a.argomenti)), { timeout: 20000 }).toBe(true);
  await expect.poll(() => aperti().length, { timeout: 60000 }).toBe(1);
  finto.scena([EDITOR, CHROME], nodi('about:blank'));
  await arriva('type_text', (a) => a.text === PAGINA);
  finto.scena([EDITOR, CHROME], nodi(PAGINA));
  await arriva('press_key', (a) => /enter/i.test(a.key));
  finto.scena([EDITOR, CHROME], nodi(PAGINA, TASTI));
  await arriva('click', (a) => /:3$/.test(a.element_token));
  finto.scena([EDITOR, CHROME, { id: 30, app: 'CredentialUIBroker', titolo: 'Sicurezza di Windows' }], nodi(PAGINA, TASTI));
  await expect(s.locator('#testo')).toContainText('Conferma nella finestra di Windows');
  await s.waitForTimeout(800);
  finto.scena([EDITOR, CHROME], nodi(PAGINA, TASTI));
  await expect(s.locator('#testo')).toContainText('Non hai confermato', { timeout: 15000 });
  await s.waitForTimeout(700);
  await s.getByRole('button', { name: 'Chiudi' }).click().catch(() => {});
  await esporta(app, csv('a,https://uno.example/,anna,Parola-1-x,'), 'a-mano.csv');
  const file = await app.evaluate(() => `${process.env.FILO_DOWNLOAD_DIR}/a-mano.csv`);
  await new Promise((r) => { setTimeout(r, 5000); });
  expect(existsSync(file)).toBe(true);
});
