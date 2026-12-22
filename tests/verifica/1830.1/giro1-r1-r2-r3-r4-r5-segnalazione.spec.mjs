// #1830.1, giro 1 — la proposta di segnalazione dalla chat: quando si apre da sola, quale funzione nomina, quali foto porta.
// Modello finto; la conferma si guarda e non si dà: niente parte.

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm, aspettaConfermaPronta } from '../../helpers/confirm.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

const INCOGNITO = 'Per aprire una finestra in incognito premi Ctrl+Shift+N oppure clicca l\'icona Nuova finestra '
  + 'incognito nella barra laterale: lì quello che visiti non resta.';

// Il testo del riquadro che si apre da solo dopo la risposta, o '' se non si apre.
async function proposta(app, domanda, risposta) {
  const page = await home(app);
  await modelloFinto(app, [{ text: risposta }]);
  await chiedi(page, domanda);
  await expect(page.locator('.dash-bubble-filo').last()).toContainText(risposta.slice(0, 30), { timeout: 20_000 });
  const aperto = await page.locator(CONFIRM_HOST).waitFor({ state: 'visible', timeout: 6_000 }).then(() => true, () => false);
  const testo = aperto ? String((await confirmState(page)).text || '') : '';
  await page.screenshot({ path: `tests/.shots/1830.1-${domanda.replace(/[^a-z]+/gi, '-').slice(0, 40)}.png` });
  if (aperto) { await aspettaConfermaPronta(page); await clickConfirm(page, 'cancel'); }
  await ripristina(app);
  return testo;
}

test('r1 la lamentela sullo zoom propone una segnalazione sullo zoom, non sul menu dei siti', async ({ app }) => {
  test.setTimeout(90_000);
  const t = await proposta(app, 'è possibile che lo zoom non funzioni mai?',
    'Lo zoom della pagina si regola con Ctrl e la rotella, oppure dal menu del tasto destro alla voce Zoom. Prova a ricaricare la pagina.');
  expect(t).toContain('lo zoom non funzioni mai');
  expect(t).not.toContain('Il menu del tasto destro dei siti');
});

test('r1 la lamentela sui download non propone una segnalazione su «Ricarica la pagina»', async ({ app }) => {
  test.setTimeout(90_000);
  const t = await proposta(app, 'è possibile che i download non partano mai?',
    'Apri il menu e clicca Scaricamenti: lì vedi quelli in corso. Se un file non parte, prova a ricaricare la pagina e premi di nuovo il pulsante.');
  expect(t).not.toContain('Ricarica la pagina');
});

test('r2 «è possibile che la barra delle schede non si veda?» è una domanda: nessuna proposta', async ({ app }) => {
  test.setTimeout(90_000);
  expect(await proposta(app, 'è possibile che la barra delle schede non si veda?',
    'Sì: premi F11 per lo schermo intero, oppure vai in Preferenze e nascondi la barra delle schede.')).toBe('');
});

test('r2 «è possibile che Filo non apra la home all\'avvio?» è una domanda: nessuna proposta', async ({ app }) => {
  test.setTimeout(90_000);
  expect(await proposta(app, 'è possibile che Filo non apra la home all\'avvio?',
    'Sì: vai in Preferenze, Avvio, e scegli di riaprire le schede di prima invece della home. La trovi in alto a destra.')).toBe('');
});

test('r3 la lamentela detta senza «è possibile» propone la segnalazione, come promette la riga di novità', async ({ app }) => {
  test.setTimeout(90_000);
  expect(await proposta(app, 'lo zoom della pagina non funziona mai',
    'Per ingrandire la pagina premi Ctrl e + sulla tastiera, oppure tieni premuto Ctrl e usa la rotella del mouse: la pagina si ingrandisce di un passo alla volta.'))
    .toContain('lo zoom della pagina non funziona mai');
});

test('r4 «se è possibile» prima di una richiesta cortese non la fa diventare una domanda', async ({ app }) => {
  test.setTimeout(90_000);
  expect(await proposta(app, 'se è possibile potresti aprire una finestra in incognito?', INCOGNITO)).toContain('incognito');
});

test('r4 un comando che nomina un pulsante resta un comando', async ({ app }) => {
  test.setTimeout(90_000);
  expect(await proposta(app, 'apri una finestra in incognito, c\'è un pulsante ma non lo trovo', INCOGNITO)).toContain('incognito');
});

test('r4 «se esiste un modo» in coda a un comando è cortesia come «se c\'è un modo»', async ({ app }) => {
  test.setTimeout(90_000);
  expect(await proposta(app, 'apri una finestra in incognito, se esiste un modo', INCOGNITO)).toContain('incognito');
});

test('r5 una foto incollata e un\'altra allegata come file partono tutte e due', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  const png = await app.evaluate(({ nativeImage }) => {
    const b = Buffer.alloc(40 * 30 * 4, 200);
    return nativeImage.createFromBitmap(b, { width: 40, height: 30 }).toPNG().toString('base64');
  });
  const altra = join(cartellaTemporanea('filo-1830-foto-'), 'altra.png');
  writeFileSync(altra, Buffer.from(png, 'base64'));
  await modelloFinto(app, [{ text: '', toolCalls: [{ id: 'f1', name: 'INVIA_FEEDBACK',
    arguments: JSON.stringify({ titolo: 'Zoom rotto', testo: 'Lo zoom non va.', allegati: ['1', altra] }) }] }, { text: 'Inviata.' }]);
  await page.evaluate(async () => {
    const cv = new OffscreenCanvas(48, 32);
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#c45a3b';
    ctx.fillRect(0, 0, 48, 32);
    const dt = new DataTransfer();
    dt.items.add(new File([await cv.convertToBlob({ type: 'image/png' })], 'foto.png', { type: 'image/png' }));
    document.getElementById('inputForm').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await expect(page.locator('#imgPreviews .dash-img-preview img')).toHaveCount(1, { timeout: 5_000 });
  // «Metti nel messaggio», dal tasto destro su un file della chat: entra come file, col suo percorso.
  await page.evaluate((p) => window.addPendingFile(p), altra);
  await chiedi(page, 'segnala questo con tutte e due le foto');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 15_000 });
  await expect.poll(async () => (await confirmState(page))?.allegati?.length, { timeout: 5_000 }).toBeGreaterThan(0);
  await page.screenshot({ path: 'tests/.shots/1830.1-due-foto.png' });
  const s = await confirmState(page);
  await aspettaConfermaPronta(page);
  await clickConfirm(page, 'cancel');
  await ripristina(app);
  expect(s.allegati.map((v) => v.id)).toEqual(['immagine:1', `file:${altra}`]);
});
