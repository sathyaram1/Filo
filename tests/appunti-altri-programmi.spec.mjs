// #2557 — ciò che si copia negli altri programmi entra nella cronologia degli appunti, dice da dove viene, e ciò che un
// gestore di password segna resta fuori. Gli appunti qui li scrive Electron senza passare da Filo: per la guardia è la
// stessa cosa di un altro programma. La regola dei tempi: tests/unit/guardiaAppunti.test.mjs.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { apriCronologia, cliccaNellaCronologia } from './helpers/cronologiaAppunti.mjs';

const daFuori = (app, testo) => app.evaluate(({ clipboard }, t) => clipboard.writeText(t), testo);
const daUnGestore = (app, testo) => app.evaluate(({ clipboard, ClipboardItem }, t) => {
  const segno = 'electron application/osclipboard;format="x-kde-passwordManagerHint"';
  return clipboard.write([new ClipboardItem({
    'text/plain': new Blob([t], { type: 'text/plain' }), [segno]: new Blob(['secret'], { type: segno }),
  })]);
}, testo);
const voci = (pagina) => pagina.locator('#sec-clip-list .sn-clip-item');
const PAGINA = '<!doctype html><html><body style="padding:40px"><p id="p">una frase del sito</p><input id="campo" style="width:420px"></body></html>';

test('una copia di un altro programma compare da sola nella pagina Sicurezza, con la sua origine; quella di un gestore di password no', async ({ app, shell, openTab, testServer }) => {
  void shell;
  const pagina = await openTab('filo://security/');
  await expect(pagina.locator('#sec-clip-empty')).toBeVisible();

  await daFuori(app, 'copiata fuori da Filo');
  await expect(voci(pagina)).toHaveCount(1, { timeout: 5_000 });
  await expect(voci(pagina).first()).toContainText('copiata fuori da Filo');
  await expect(voci(pagina).first()).toContainText('un altro programma');

  // La copia dopo quella segnata entra: la guardia era passata, e quella segnata l'ha saltata.
  await daUnGestore(app, 'Parola-Del-Gestore-1');
  await pagina.waitForTimeout(1_500);
  await daFuori(app, 'dopo il gestore');
  await expect(voci(pagina)).toHaveCount(2, { timeout: 5_000 });
  await expect(pagina.locator('#sec-clip-list')).not.toContainText('Parola-Del-Gestore');

  // Una copia fatta in un sito dice quale.
  const sito = await testServer.openReady(openTab, PAGINA);
  await sito.locator('#p').selectText();
  await sito.locator('#p').click({ button: 'right', position: { x: 20, y: 8 } });
  await menuDi(sito).icona('copy').click();
  await expect(voci(pagina)).toHaveCount(3, { timeout: 5_000 });
  await expect(voci(pagina).first()).toContainText(new URL(sito.url()).hostname);

  for (const tema of ['light', 'dark']) {
    await pagina.emulateMedia({ colorScheme: tema });
    await pagina.locator('#sec-clipboard').screenshot({ path: `tests/.shots/2557-sicurezza-${tema}.png` });
  }
});

test('la copia fatta fuori si sceglie dal menu di Incolla, insieme alle forme di quella di adesso', async ({ app, openTab, testServer }) => {
  const pagina = await testServer.openReady(openTab, PAGINA);
  await daFuori(app, 'la prima di fuori');
  await pagina.waitForTimeout(1_500);
  await app.evaluate(({ clipboard, ClipboardItem }) => clipboard.write([new ClipboardItem({
    'text/plain': new Blob(['vedi il sito'], { type: 'text/plain' }),
    'text/html': new Blob(['vedi <a href="https://esempio.test/">il sito</a>'], { type: 'text/html' }),
  })]));
  await pagina.waitForTimeout(1_500);
  const s = await apriCronologia(app, pagina, '#campo');
  expect(s.voci.map((v) => v.testo)).toEqual(['vedi il sito', 'la prima di fuori']);
  expect(s.voci.map((v) => v.da)).toEqual(['Copiata da un altro programma', 'Copiata da un altro programma']);
  expect(s.forme.map((f) => f.forma)).toEqual(['indirizzo', 'parentesi']);
  const strato = menuDi(pagina).superficie;
  for (const tema of ['light', 'dark']) {
    await strato.emulateMedia({ colorScheme: tema });
    await strato.screenshot({ path: `tests/.shots/2557-incolla-come-${tema}.png` });
  }
  await cliccaNellaCronologia(pagina, s.voci[1].incolla);
  await expect(pagina.locator('#campo')).toHaveValue('la prima di fuori');
});

test('l\'interruttore: spenta non entra più niente e le voci restano; riaccesa non riprende ciò che si era copiato nel frattempo', async ({ app, shell, openTab }) => {
  void shell;
  const pagina = await openTab('filo://security/');
  await daFuori(app, 'prima di spegnere');
  await expect(voci(pagina)).toHaveCount(1, { timeout: 5_000 });

  await pagina.locator('#sec-clip-tieni').click();
  await expect(pagina.locator('#savedHint')).toBeVisible();
  await daFuori(app, 'a cronologia spenta');
  await pagina.waitForTimeout(2_000);
  await expect(voci(pagina)).toHaveCount(1);

  await expect(pagina.locator('#sec-clip-scelta')).toBeHidden();
  await pagina.locator('#sec-clip-tieni').click();
  await pagina.waitForTimeout(1_500);
  await daFuori(app, 'riaccesa');
  await expect(voci(pagina)).toHaveCount(2, { timeout: 5_000 });
  await expect(pagina.locator('#sec-clip-list')).not.toContainText('a cronologia spenta');

  await expect(pagina.locator('#sec-clip-scelta')).toHaveValue('tutti');
  await pagina.locator('#sec-clip-scelta').selectOption('filo');
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).appuntiDa)).toBe('filo');
  await pagina.reload();
  await expect(pagina.locator('#sec-clip-scelta')).toHaveValue('filo');
});

test('una copia troppo grande per la cronologia non entra, e Filo lo dice', async ({ app, shell, openTab, avvisi }) => {
  void shell;
  const pagina = await openTab('filo://security/');
  await app.evaluate(({ clipboard }) => clipboard.writeText('a'.repeat(globalThis.SN_CONST.CLIPBOARD_VOCE_MAX_BYTE + 1)));
  await expect((await avvisi()).locator('body')).toContainText('troppo grande per la cronologia degli appunti', { timeout: 8_000 });
  await expect(voci(pagina)).toHaveCount(0);
});
