// #1825 — Barra della home in modalità terminale. #968.1: un file o una cartella lasciati sulla riga di un comando ne
// scrivono il percorso fra virgolette, non un allegato. #1176.2: un comando giusto non resta rosso mentre il controllo
// «esiste?» tarda: entro ~1 s diventa grigio, al verdetto prende il suo colore (scrittura, trascinamento, accensione).

import { test, expect } from './fixtures/electron.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

async function newtabPage(app) {
  let win = null;
  await expect.poll(() => {
    win = app.windows().find((w) => w.url().startsWith('filo://newtab')) || null;
    return Boolean(win);
  }, { timeout: 10_000 }).toBe(true);
  await win.waitForLoadState('domcontentloaded');
  await expect(win.locator('#input')).toBeVisible({ timeout: 8_000 });
  await expect.poll(() => win.evaluate(() => window.SN_DASH_TERMINALE?.isEnabled?.() === true), { timeout: 8_000 }).toBe(true);
  return win;
}

function preparaCartelle() {
  const dir = cartellaTemporanea('filo-trascinato-');
  const cartella = path.join(dir, 'Nome Cognome');
  mkdirSync(cartella);
  writeFileSync(path.join(cartella, 'dentro-968.txt'), 'x');
  const a = path.join(cartella, 'primo file.txt');
  const b = path.join(cartella, 'secondo file.txt');
  writeFileSync(a, 'a');
  writeFileSync(b, 'b');
  return { dir, cartella, a, b };
}

// Il percorso di un file trascinato lo dà il sistema (webUtils): un File creato dalla prova non ne ha uno, quindi lo
// dà la prova, per nome. `dove`: 'campo' (la barra) o 'fuori' (un altro punto della home).
async function rilascia(page, percorsi, dove = 'campo') {
  await page.evaluate(({ percorsi, dove }) => {
    const perNome = {};
    const dt = new DataTransfer();
    percorsi.forEach((p, i) => {
      const nome = `f${i}-${p.split(/[\\/]/).pop()}`;
      perNome[nome] = p;
      dt.items.add(new File(['x'], nome, { type: 'text/plain' }));
    });
    window.filo.percorsoDelFile = (f) => perNome[f.name] || '';
    const bersaglio = dove === 'campo' ? document.getElementById('inputForm') : document.body;
    bersaglio.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, { percorsi, dove });
}

test('#968.1: una cartella trascinata su «/ls » scrive il suo percorso fra virgolette e il comando la elenca', async ({ app }) => {
  const { cartella } = preparaCartelle();
  const page = await newtabPage(app);
  const input = page.locator('#input');

  await input.click();
  await input.fill('/ls ');
  await rilascia(page, [cartella]);
  await expect(input).toHaveValue(`/ls "${cartella}"`, { timeout: 8_000 });
  await expect(page.locator('.dash-file-chip'), 'nessun allegato sopra la riga').toHaveCount(0);
  await page.screenshot({ path: 'tests/.shots/968-1-trascinato.png' }).catch(() => {});

  // Come ogni modifica, un Ctrl+Z lo toglie.
  await page.keyboard.press('ControlOrMeta+Z');
  await expect(input).toHaveValue('/ls ');

  await rilascia(page, [cartella]);
  await expect(input).toHaveValue(`/ls "${cartella}"`, { timeout: 8_000 });
  await expect(input, 'il percorso non rende la riga rossa').not.toHaveClass(/is-cmd-unknown/, { timeout: 8_000 });
  await input.press('Enter');
  await expect(page.locator('.dash-term-out').last()).toContainText('dentro-968.txt', { timeout: 15_000 });
  await expect(page.locator('.dash-term-cmd').last()).toContainText(`ls "${cartella}"`);
  await expect(page.locator('.dash-file-chip'), 'nessun allegato rimasto per il messaggio dopo').toHaveCount(0);
});

test('#968.1: due file sono due percorsi; anche lasciati fuori dalla barra e nel mezzo della riga', async ({ app }) => {
  const { a, b, cartella } = preparaCartelle();
  const page = await newtabPage(app);
  const input = page.locator('#input');

  await input.click();
  await input.fill('/cat');
  await rilascia(page, [a, b]);
  await expect(input).toHaveValue(`/cat "${a}" "${b}"`, { timeout: 8_000 });
  await expect(page.locator('.dash-file-chip')).toHaveCount(0);

  // Fuori dalla barra il rilascio va alla chat, e con la riga di un comando scrive il percorso lo stesso.
  await input.fill('/ls ');
  await rilascia(page, [cartella], 'fuori');
  await expect(input).toHaveValue(`/ls "${cartella}"`, { timeout: 8_000 });
  await expect(page.locator('.dash-file-chip')).toHaveCount(0);

  // Al posto del cursore, non in fondo.
  await input.fill('/cp  copia');
  await input.evaluate((el) => el.setSelectionRange(4, 4));
  await rilascia(page, [a]);
  await expect(input).toHaveValue(`/cp "${a}" copia`, { timeout: 8_000 });
});

test('#968.1: fuori da un comando o a terminale spento il file resta un allegato', async ({ app }) => {
  const { a } = preparaCartelle();
  const page = await newtabPage(app);
  const input = page.locator('#input');

  await input.click();
  await input.fill('guarda questo ');
  await rilascia(page, [a]);
  await expect(page.locator('.dash-file-chip')).toHaveCount(1);
  await expect(input).toHaveValue('guarda questo ');
  await page.locator('.dash-file-chip-togli').click();
  await expect(page.locator('.dash-file-chip')).toHaveCount(0);

  await page.evaluate(() => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { terminal: { enabled: false } } }));
  await expect.poll(() => page.evaluate(() => window.SN_DASH_TERMINALE.isEnabled()), { timeout: 8_000 }).toBe(false);
  await input.fill('/ls ');
  await rilascia(page, [a]);
  await expect(page.locator('.dash-file-chip')).toHaveCount(1);
  await expect(input).toHaveValue('/ls ');
});

// Il controllo «il comando esiste?» del main, rallentato: risponde in `ritardo` ms, «non esiste» solo per `ignoto`.
async function controlloLento(app, ritardo) {
  await app.evaluate(({ ipcMain }, ms) => {
    ipcMain.removeHandler('shell:which');
    ipcMain.handle('shell:which', async (_e, { command } = {}) => {
      if (command === 'ignoto1176') return { ok: true, exists: false };
      await new Promise((r) => setTimeout(r, ms));
      return { ok: true, exists: true };
    });
  }, ritardo);
}

// Quanto ci mette la riga a lasciare il rosso, e se resta rossa per tutto il primo istante (niente lampeggio).
async function misuraGrigio(page, cambia) {
  return page.evaluate(async (azione) => {
    const el = document.getElementById('input');
    const t0 = performance.now();
    if (azione.tipo === 'scrivi') {
      el.focus();
      el.select();
      document.execCommand('insertText', false, azione.testo);
    } else {
      el.focus();
      el.select();
      const dt = new DataTransfer();
      dt.setData('text/plain', azione.testo);
      document.getElementById('inputForm').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    }
    const subito = el.classList.contains('is-cmd-unknown');
    while (el.classList.contains('is-cmd-unknown') && performance.now() - t0 < 4000) await new Promise((r) => setTimeout(r, 20));
    return { subito, ms: performance.now() - t0, grigio: el.classList.contains('is-cmd-attesa'), valore: el.value };
  }, cambia);
}

test('#1176.2: corretto o trascinato, un comando giusto passa dal rosso al grigio entro un secondo e mezzo, poi azzurro', async ({ app }) => {
  const page = await newtabPage(app);
  const input = page.locator('#input');
  await controlloLento(app, 3_000);

  await input.click();
  await input.fill('/ignoto1176');
  await expect(input).toHaveClass(/is-cmd-unknown/, { timeout: 8_000 });
  const scritto = await misuraGrigio(page, { tipo: 'scrivi', testo: '/giusto1176a' });
  expect(scritto.valore).toBe('/giusto1176a');
  expect(scritto.subito, 'nel primo istante il colore resta quello di prima').toBe(true);
  expect(scritto.ms, 'il rosso se ne va entro circa un secondo').toBeLessThan(1_500);
  expect(scritto.grigio, 'al posto del rosso c\'è il grigio dell\'attesa').toBe(true);
  await page.screenshot({ path: 'tests/.shots/1176-2-grigio.png' }).catch(() => {});
  await expect(input, 'al verdetto prende il colore del comando valido').toHaveClass(/is-cmd-shell/, { timeout: 6_000 });
  await expect(input).not.toHaveClass(/is-cmd-attesa/);

  await input.fill('/ignoto1176');
  await expect(input).toHaveClass(/is-cmd-unknown/, { timeout: 8_000 });
  const trascinato = await misuraGrigio(page, { tipo: 'trascina', testo: '/giusto1176b' });
  expect(trascinato.valore).toBe('/giusto1176b');
  expect(trascinato.ms).toBeLessThan(1_500);
  expect(trascinato.grigio).toBe(true);
  await expect(input).toHaveClass(/is-cmd-shell/, { timeout: 6_000 });

  // Un verdetto vecchio non colora la riga cambiata nel frattempo: «giusto» arriva dopo che la riga è tornata rossa.
  await input.fill('/giusto1176x');
  await page.waitForTimeout(300);
  await input.fill('/ignoto1176');
  await expect(input).toHaveClass(/is-cmd-unknown/, { timeout: 2_000 });
  await page.waitForTimeout(3_500);
  await expect(input, 'il sì per il comando di prima non tocca quello scritto adesso').toHaveClass(/is-cmd-unknown/);
});

test('#1176.2: accendendo il terminale con un comando già rosso nella casella, la riga diventa grigia e poi azzurra', async ({ app }) => {
  const page = await newtabPage(app);
  const input = page.locator('#input');
  await controlloLento(app, 3_000);

  await page.evaluate(() => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { terminal: { enabled: false } } }));
  await expect.poll(() => page.evaluate(() => window.SN_DASH_TERMINALE.isEnabled()), { timeout: 8_000 }).toBe(false);
  await input.click();
  await input.fill('/giusto1176c');
  await expect(input, 'a terminale spento un /comando sconosciuto è rosso').toHaveClass(/is-cmd-unknown/, { timeout: 8_000 });

  const t0 = Date.now();
  await page.evaluate(() => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { terminal: { enabled: true } } }));
  await expect(input).toHaveClass(/is-cmd-attesa/, { timeout: 2_500 });
  await expect(input).not.toHaveClass(/is-cmd-unknown/);
  expect(Date.now() - t0, 'accesa la modalità, il rosso se ne va entro circa un secondo').toBeLessThan(2_500);
  await expect(input).toHaveClass(/is-cmd-shell/, { timeout: 6_000 });
});

test('#1176.2: il ritardo prima del grigio è un token dell\'aspetto', async ({ app }) => {
  const page = await newtabPage(app);
  const input = page.locator('#input');
  await controlloLento(app, 3_000);
  await page.evaluate(() => document.documentElement.style.setProperty('--sn-terminale-attesa', '2000ms'));

  await input.click();
  await input.fill('/ignoto1176');
  await expect(input).toHaveClass(/is-cmd-unknown/, { timeout: 8_000 });
  const lento = await misuraGrigio(page, { tipo: 'scrivi', testo: '/giusto1176d' });
  expect(lento.ms, 'col token a 2 s il rosso resta per i suoi 2 secondi').toBeGreaterThan(1_800);
  expect(lento.grigio).toBe(true);
  await expect(input).toHaveClass(/is-cmd-shell/, { timeout: 6_000 });
});
