import { test, expect, argomentiScala } from './fixtures/electron.mjs';
import { electron } from './helpers/electronAlTurno.mjs';
import { writeFileSync, rmSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONFIRM_HOST, confirmText } from './helpers/confirm.mjs';
import {
  apriCronologia, cliccaNellaCronologia, confermaDellaCronologia, statoCronologia, tastieraDellaCronologia, testiCronologia,
} from './helpers/cronologiaAppunti.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { primaFinestra } from './helpers/primaFinestra.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

// Feedback #256: nella cronologia degli appunti (freccia accanto a "Incolla")
// l'utente poteva solo incollare le voci, non rimuoverne una singola né svuotare
// la cronologia — un problema di privacy (una password copiata resta lì e non c'è
// modo di toglierla se non perdendo tutto, e nemmeno quello era accessibile).
//
// Questo spec ASSERISCE IL SUCCESSO della feature:
//  - ogni voce ha un "×" per rimuoverla;
//  - cliccando "×" la voce sparisce dalla lista E resta rimossa (ri-aprendo il
//    sotto-menu, che rilegge la cronologia salvata, non ricompare);
//  - in fondo c'è "Svuota cronologia" che, essendo distruttivo, chiede conferma
//    prima di agire.
// Pre-fix il sotto-menu non aveva alcun "×" né "Svuota cronologia": rossi.

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

async function findTabPage(app, hostname, timeout = 10000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const w = app.windows().find((p) => {
      try { return new URL(p.url()).hostname === hostname; } catch (_) { return false; }
    });
    if (w) return w;
    await new Promise((r) => setTimeout(r, 100));
  }
  return null;
}

const PAGE_HTML = `<!doctype html><html><body style="padding:40px"><textarea id="ta" rows="5" cols="60"></textarea></body></html>`;

async function launchWithHistory(userData) {
  return electron.launch({
    args: [...argomentiScala, '.'],
    cwd: APP_ROOT,
    env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test' },
  });
}

test('paste history: rimuovi una singola voce e svuota tutta la cronologia', async ({ testServer }) => {
  const SENSITIVE = 'password-super-segreta-9F3';
  const history = [
    { type: 'text', text: SENSITIVE, ts: Date.now() - 3000 },
    { type: 'text', text: 'secondo testo generico', ts: Date.now() - 2000 },
    { type: 'text', text: 'terzo testo normale', ts: Date.now() - 1000 },
  ];
  const userData = cartellaTemporanea('filo-clip-rm-');
  writeFileSync(join(userData, 'storage.json'), JSON.stringify({ clipboardHistory: history }), 'utf8');

  const url = testServer.html(
    `<!doctype html><html><body style="padding:40px"><textarea id="ta" rows="5" cols="60"></textarea></body></html>`,
  );
  const host = new URL(url).hostname;

  const app = await electron.launch({
    args: [...argomentiScala, '.'],
    cwd: APP_ROOT,
    env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test' },
  });

  try {
    const shell = await primaFinestra(app);
    await shell.waitForLoadState('domcontentloaded');
    await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
    const page = await findTabPage(app, host);
    expect(page, 'la pagina di test deve aprirsi').toBeTruthy();
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });

    // (1) Apri il sotto-menu: 3 voci, ciascuna con il proprio "×".
    let stato = await apriCronologia(app, page, '#ta');
    expect(stato.voci).toHaveLength(3);
    expect(stato.voci.every((v) => v.rimuovi)).toBe(true);

    // (2) Rimuovi la voce sensibile cliccando il suo "×".
    const sensibile = stato.voci.find((v) => v.testo === SENSITIVE);
    expect(sensibile).toBeTruthy();
    await cliccaNellaCronologia(page, sensibile.rimuovi);

    // La riga resta al suo posto barrata (le righe sotto non devono salire di
    // una posizione sotto la mano di chi clicca, #256 giro 4): le voci VIVE
    // scendono a due.
    await expect.poll(async () => (await statoCronologia(app, page)).voci.map((v) => [v.testo, v.tolta]))
      .toEqual([[SENSITIVE, true], ['secondo testo generico', false], ['terzo testo normale', false]]);

    // (3) Persistenza: chiudi il menu e riaprilo — la cronologia riletta dallo
    // storage NON contiene più la voce sensibile (la rimozione è stata salvata).
    await tastieraDellaCronologia(page).press('Escape');
    await expect(menuDi(page).locator('.sn-menu')).toHaveCount(0);
    expect(await statoCronologia(app, page)).toBeNull();
    stato = await apriCronologia(app, page, '#ta');
    expect(stato.voci.map((v) => v.testo)).toEqual(['secondo testo generico', 'terzo testo normale']);

    // (4) "Svuota cronologia" è presente e, essendo distruttivo, chiede conferma.
    expect(stato.svuota).toBeTruthy();
    await cliccaNellaCronologia(page, stato.svuota);
    // Compare il dialogo di conferma di Filo: nello strato del menu, fuori dal documento del sito (#592.6), e finché
    // non si risponde le voci restano.
    const sopra = await confermaDellaCronologia(page);
    expect(await confirmText(sopra)).toContain('Svuota');
    await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
    expect((await statoCronologia(app, page)).voci.map((v) => v.testo)).toEqual(['secondo testo generico', 'terzo testo normale']);

    await sopra.screenshot({ path: 'tests/.shots/clipboard-history-remove.png' });
  } finally {
    try { await app.close(); } catch (_) {}
    rmSync(userData, { recursive: true, force: true });
  }
});

// Seconda metà del #256, scoperta rileggendo il flusso reale: la cronologia
// viene letta UNA volta sola, quando si apre il menu del tasto destro, e il
// sotto-menu si riapre da quella stessa lista ogni volta che ci passi sopra col
// mouse. Rimuovendo una voce spariva solo la riga a schermo: bastava uscire col
// mouse (il sotto-menu si richiude da solo) e rientrare sulla freccetta perché
// la voce appena rimossa ricomparisse — cancellata davvero sul disco, ma
// ancora lì sotto gli occhi. Su una password è la bugia peggiore possibile.
//
// Questo spec ASSERISCE IL SUCCESSO: dopo la rimozione, riaprendo il sotto-menu
// SENZA chiudere il menu del tasto destro, la voce non c'è più.
// Pre-fix: rosso (la voce ricompare e le righe tornano 3).
test('paste history: la voce rimossa non ricompare riaprendo la cronologia nello stesso menu', async ({ testServer }) => {
  const SENSITIVE = 'password-super-segreta-9F3';
  const history = [
    { type: 'text', text: SENSITIVE, ts: Date.now() - 3000 },
    // Una nascosta in mezzo (#1257): il posto che il menu manda non la conta, e la rimessa non le finisce accanto.
    { type: 'text', text: 'testo nascosto', ts: Date.now() - 2500, nascosta: Date.now() - 2400 },
    { type: 'text', text: 'secondo testo generico', ts: Date.now() - 2000 },
    { type: 'text', text: 'terzo testo normale', ts: Date.now() - 1000 },
  ];
  const userData = cartellaTemporanea('filo-clip-rm2-');
  writeFileSync(join(userData, 'storage.json'), JSON.stringify({ clipboardHistory: history }), 'utf8');

  const url = testServer.html(PAGE_HTML);
  const host = new URL(url).hostname;
  const app = await launchWithHistory(userData);

  try {
    const shell = await primaFinestra(app);
    await shell.waitForLoadState('domcontentloaded');
    await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
    const page = await findTabPage(app, host);
    expect(page, 'la pagina di test deve aprirsi').toBeTruthy();
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });

    // Apri il menu e la cronologia: è il menu dell'icona Incolla, col tasto destro sull'icona (#2555).
    await page.locator('#ta').click({ button: 'right' });
    await expect(menuDi(page).locator('.sn-menu')).toBeVisible();
    const incolla = menuDi(page).incolla;
    await incolla.click({ button: 'right' });
    await expect.poll(() => testiCronologia(app, page)).toHaveLength(3);

    // Rimuovi la voce sensibile.
    const sensibile = (await statoCronologia(app, page)).voci.find((v) => v.testo === SENSITIVE);
    await cliccaNellaCronologia(page, sensibile.rimuovi);
    await expect.poll(async () => (await statoCronologia(app, page)).voci.filter((v) => !v.tolta).length).toBe(2);

    // #2556 — tolta per sbaglio: lo stesso bottone la rimette al suo posto, sul disco compreso. Il secondo clic di un
    // doppio clic invece non rimette niente.
    const terzo = (await statoCronologia(app, page)).voci.find((v) => v.testo === 'terzo testo normale');
    await cliccaNellaCronologia(page, terzo.rimuovi, { volte: 2 });
    const vive = async () => (await statoCronologia(app, page)).voci.filter((v) => !v.tolta).map((v) => v.testo);
    await expect.poll(vive).toEqual(['secondo testo generico']);
    await page.waitForTimeout(600);
    expect(await vive()).toEqual(['secondo testo generico']);
    await menuDi(page).superficie.screenshot({ path: 'tests/.shots/clipboard-history-rimetti.png' });
    await cliccaNellaCronologia(page, terzo.rimuovi);
    await expect.poll(vive).toEqual(['secondo testo generico', 'terzo testo normale']);
    await expect.poll(() => app.evaluate(async () => (await globalThis.SN_HANDLE_MESSAGE({ type: 'get_clipboard_history' }, { url: 'filo://security/', isShell: false })).items.map((v) => v.text)))
      .toEqual(['secondo testo generico', 'terzo testo normale']);

    // Porta il mouse lontano: il sotto-menu si richiude da solo, il menu del
    // tasto destro resta aperto (si chiude solo con un click o Esc).
    //
    // Il punto "lontano" si CHIEDE alla pagina invece di scriverlo a mano: menu
    // e sotto-menu nascono dove capita il click e sono grandi quanto li fa il
    // testo, che cambia coi font di sistema. Un angolo fisso che su una macchina
    // è vuoto, su un'altra sta ancora dentro il sotto-menu — e allora il mouse
    // non ne è mai uscito, il timer di chiusura non parte, e il rosso dice
    // "non si chiude" parlando del test, non di Filo. E ci si arriva muovendosi,
    // non teletrasportandosi: è quello che fa una mano.
    const pannello = (await statoCronologia(app, page)).riquadro;
    const lontano = await menuDi(page).valuta((p) => {
      const rects = Array.from(document.querySelectorAll('.sn-menu'))
        .map((el) => el.getBoundingClientRect()).concat([p]);
      const dentro = (x, y) => rects.some((r) => x >= r.left - 4 && x <= r.right + 4 && y >= r.top - 4 && y <= r.bottom + 4);
      const candidati = [
        [4, 4], [window.innerWidth - 4, 4],
        [4, window.innerHeight - 4], [window.innerWidth - 4, window.innerHeight - 4],
      ];
      const buono = candidati.find(([x, y]) => !dentro(x, y));
      return buono ? { x: buono[0], y: buono[1] } : null;
    }, pannello);
    expect(lontano, 'nessun angolo della pagina è fuori dal menu').toBeTruthy();
    await menuDi(page).mouse.move(lontano.x, lontano.y, { steps: 12 });
    await expect.poll(() => statoCronologia(app, page), { timeout: 5000 }).toBeNull();
    await expect(menuDi(page).locator('.sn-menu')).toBeVisible();

    // Riapri la cronologia dalla stessa icona: la voce rimossa NON torna.
    await incolla.click({ button: 'right' });
    await expect.poll(() => testiCronologia(app, page)).toEqual(['secondo testo generico', 'terzo testo normale']);

    await page.screenshot({ path: 'tests/.shots/clipboard-history-remove-reopen.png' });
  } finally {
    try { await app.close(); } catch (_) {}
    rmSync(userData, { recursive: true, force: true });
  }
});
