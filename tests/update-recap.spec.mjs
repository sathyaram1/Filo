// Il riquadro delle novità dopo un aggiornamento: i punti scelti dal redattore, al massimo cinque, mai le righe di chi ha
// lavorato (#4295). Le note sono forzate nel main (SN_PATCH_NOTES), indipendenti dal registro vero.

import { test, expect, aspettaFinestra } from './fixtures/electron.mjs';

function readLastSeen(app) {
  return app.evaluate(() => globalThis.SN_STORAGE.getRaw(
    globalThis.SN_CONST.STORAGE_KEYS.LAST_SEEN_VERSION, null));
}

const punti = (page) => page.locator('#recapOverlay .dash-recap-list li');

async function riapri(page) {
  await page.reload();
  await page.waitForFunction(() => window.__filoDashActions && window.__filoDashActions.ricompenseAvvio, null, { timeout: 0 });
}

// La home riaperta con `versione` installata e quei blocchi nel registro; `vista` è l'ultima col riquadro letto (null: mai
// avviato; undefined: resta quella che c'è).
async function conNote(app, page, versione, blocchi, vista) {
  await app.evaluate(async ({ app }, { versione, blocchi, vista }) => {
    app.getVersion = () => versione;
    const PN = globalThis.SN_PATCH_NOTES;
    PN.NOTES.length = 0;
    PN.NOTES.push(...blocchi);
    const KEY = globalThis.SN_CONST.STORAGE_KEYS.LAST_SEEN_VERSION;
    if (vista === null) await globalThis.chrome.storage.local.remove(KEY);
    else if (vista) await globalThis.SN_STORAGE.setRaw(KEY, vista);
  }, { versione, blocchi, vista });
  await riapri(page);
}

const righe = (n) => Array.from({ length: n }, (_, i) => `Riga ${i + 1} di chi ci ha lavorato`);
const punto = (testo, importanza) => ({ testo, importanza });
const NOTTE = { version: '0.3.81', date: '2027-01-02', features: righe(6), fixes: [], punti: [punto('Chiedi a Filo di leggerti una pagina.', 4), punto('Trascina una scheda dove vuoi.', 2)] };
const IMMEDIATA = { version: '0.3.82', date: '2027-01-02', features: [], fixes: ['La stampa non si blocca più'] };

test('i punti scelti, dalla versione vecchia alla nuova; tutte le righe a un clic, e chiuso non torna', async ({ app, openTab }) => {
  const page = await openTab('filo://newtab/');
  await conNote(app, page, '0.3.81', [NOTTE], '0.3.80');
  await expect(page.locator('.dash-recap-old')).toHaveText('0.3.80');
  await expect(page.locator('.dash-recap-new')).toHaveText('0.3.81');
  await expect(punti(page)).toHaveText(['Chiedi a Filo di leggerti una pagina.', 'Trascina una scheda dove vuoi.']);
  await expect(page.locator('#recapOverlay')).not.toContainText('di chi ci ha lavorato');

  await page.locator('#recapTutte').click();
  const novita = await aspettaFinestra(app, (w) => w.url().startsWith('filo://novita/'), 'la pagina Novità non si è aperta');
  await expect(novita.locator('body')).toContainText('Riga 6 di chi ci ha lavorato');
  await expect.poll(() => readLastSeen(app)).toBe('0.3.81');
  await riapri(page);
  await expect(page.locator('#recapOverlay')).toHaveCount(0);
});

test('uscita immediata o redattore assente: nessun riquadro, e niente si perde per la notte dopo', async ({ app, openTab }) => {
  const page = await openTab('filo://newtab/');
  // Chi salta la notte 0.3.81 e installa la 0.3.82, uscita subito: la versione non passa per vista.
  await conNote(app, page, '0.3.82', [IMMEDIATA, NOTTE], '0.3.80');
  await expect(page.locator('#recapOverlay')).toHaveCount(0);
  expect(await readLastSeen(app)).toBe('0.3.80');
  const novita = await openTab('filo://novita/novita.html');
  await expect(novita.locator('body')).toContainText('La stampa non si blocca più');

  const dopo = { version: '0.3.83', date: '2027-01-03', features: [], fixes: [], punti: [punto('Stampa una pagina: non si blocca più.', 3)] };
  await conNote(app, page, '0.3.83', [dopo, IMMEDIATA, NOTTE]);
  await expect(punti(page)).toHaveText(['Chiedi a Filo di leggerti una pagina.', 'Stampa una pagina: non si blocca più.', 'Trascina una scheda dove vuoi.']);
});

test('più versioni saltate: un riquadro solo, coi cinque punti più importanti fra tutte', async ({ app, openTab }) => {
  const page = await openTab('filo://newtab/');
  await conNote(app, page, '0.3.84', [
    { version: '0.3.84', date: '2027-01-05', features: [], fixes: [], punti: [punto('Quarto', 3), punto('Fuori', 1)] },
    { version: '0.3.83', date: '2027-01-04', features: righe(3), fixes: [] },
    { version: '0.3.82', date: '2027-01-03', features: [], fixes: [], punti: [punto('Secondo', 4), punto('Quinto', 2)] },
    { version: '0.3.81', date: '2027-01-02', features: [], fixes: [], punti: [punto('Primo', 5), punto('Terzo', 4)] },
    { version: '0.3.80', date: '2027-01-01', features: [], fixes: [], punti: [punto('Già letto', 5)] },
  ], '0.3.80');
  await expect(punti(page)).toHaveText(['Primo', 'Secondo', 'Terzo', 'Quarto', 'Quinto']);
  await page.waitForTimeout(400); // fine della comparsa, per lo scatto
  await page.screenshot({ path: 'tests/.shots/novita-cinque-punti.png' });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.screenshot({ path: 'tests/.shots/novita-cinque-punti-scuro.png' });
});

test('il riassunto del mese dice di quale mese parla', async ({ app, openTab }) => {
  const page = await openTab('filo://newtab/');
  await conNote(app, page, '0.4.0', [{ version: '0.4.0', date: '2027-01-01', features: [], fixes: [], punti: ['Il punto più grosso di dicembre.'], riassume: '0.4.0' }], '0.3.80');
  await expect(page.locator('#recapOverlay .dash-recap-title')).toHaveText('Le novità di dicembre');
  await expect(punti(page)).toHaveText(['Il punto più grosso di dicembre.']);
});

test('al primissimo avvio nessun riquadro, e niente arretrati dopo', async ({ app, openTab }) => {
  const page = await openTab('filo://newtab/');
  await conNote(app, page, '0.3.81', [NOTTE], null);
  await expect.poll(() => readLastSeen(app)).toBe('0.3.81');
  await expect(page.locator('#recapOverlay')).toHaveCount(0);
});
