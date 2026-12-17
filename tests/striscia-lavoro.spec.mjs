// #782 — la striscia del lavoro fuori da Filo, col Cua Driver finto: durante un compito di più passi dice l'ultima azione
// e il numero del passo, su un bordo che non copre la finestra toccata; il suo quadrato e la scorciatoia fermano prima del
// passo dopo e il driver non riceve altri gesti; al passo 40 compare la domanda e il 41° non parte; «Cosa ho fatto» elenca
// i passi e su disco non resta niente. Foto in tests/.shots/.

import { test, expect } from './fixtures/electron.mjs';
import { mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { home, modelloFinto, chiamateAlModello, chiedi } from './helpers/chatFinta.mjs';
import { driverFinto } from './helpers/cuaDriverFinto.mjs';
import { confirmState, clickConfirm, scrollConfirmToEnd } from './helpers/confirm.mjs';

test.skip(process.platform === 'win32', 'il driver finto è uno script sh: su Windows lo coprono gli unit test');

const SHOTS = 'tests/.shots';
const D = driverFinto(test, 'filo-striscia-e2e-');
const TITOLO = 'Appunti - Blocco note';
const el = (i, role, label, extra = {}) => ({ element_index: i, element_token: `tok:${i}`, role, depth: i ? 1 : 0, ...(i ? { parent_index: 0 } : {}), label, ...extra });

test.beforeEach(() => {
  D.scena([{ id: 4242, app: 'Blocco note', titolo: TITOLO }], [el(0, 'Window', TITOLO), el(1, 'Button', 'Grassetto'), el(2, 'Edit', 'Testo', { value: '' })]);
  D.azzera();
});

const scrolli = () => D.atti().filter((a) => a.chiamata === 'scroll').length;
const usa = (id, args) => ({ id, name: 'computer', arguments: JSON.stringify({ azione: 'usa', finestra: TITOLO, ...args }) });
const giro = (...calls) => ({ toolCalls: calls });

async function accendi(page) {
  await page.evaluate(() => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { altreApp: { enabled: true, applicazioni: { 'Blocco note': 'usa' } } } }));
  await expect.poll(async () => (await page.evaluate(() => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.ALTRE_APP_STATO }))).stato.fase,
    { timeout: 20_000 }).toBe('pronto');
}

const PAGINA = 'filo://riquadri/striscia.html';
async function striscia(app) {
  let p = null;
  await expect.poll(() => { p = app.windows().find((w) => !w.isClosed() && w.url().startsWith(PAGINA)) || null; return !!p; },
    { timeout: 15_000, message: 'la striscia non è nata' }).toBe(true);
  return p;
}
const visibile = (app) => app.evaluate(({ BrowserWindow }, pagina) => {
  const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().startsWith(pagina));
  return !!w && w.isVisible();
}, PAGINA);
const limiti = (app) => app.evaluate(({ BrowserWindow }, pagina) => {
  const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().startsWith(pagina));
  return w ? { ...w.getBounds(), sopra: w.isAlwaysOnTop(), fuoco: w.isFocusable() } : null;
}, PAGINA);

// Due scorrimenti, e un terzo giro lento con un altro: lo stop arriva mentre Filo aspetta il modello. Niente letture prima:
// dopo aver letto una finestra un gesto chiede l'OK (testo di altri nel compito), e qui si prova lo stop, non quello.
const TRE_GIRI = [
  giro(usa('s0', { gesto: 'scorri', direzione: 'giu', quanto: 2 })),
  giro(usa('s1', { gesto: 'scorri', direzione: 'giu' })),
  { ...giro(usa('s2', { gesto: 'scorri', direzione: 'su' })), ritardoMs: 10_000 },
  { text: 'Fatto.' },
];

async function finoAlSecondoPasso(app, page) {
  await accendi(page);
  await modelloFinto(app, TRE_GIRI);
  await chiedi(page, 'leggi il blocco note e scorrilo');
  const s = await striscia(app);
  await expect(s.locator('#passo')).toHaveText('Passo 2', { timeout: 15_000 });
  await expect(s.locator('#azione')).toContainText('Scorso');
  expect(scrolli()).toBe(2);
  await expect.poll(() => visibile(app)).toBe(true);
  return s;
}

test('durante il compito la striscia dice l\'ultima azione e il passo; il suo quadrato ferma prima del passo dopo', async ({ app }) => {
  test.setTimeout(120_000);
  const page = await home(app);
  const s = await finoAlSecondoPasso(app, page);
  const b = await limiti(app);
  expect(b.sopra, 'sopra le altre finestre').toBe(true);
  expect(b.fuoco, 'non ruba il fuoco').toBe(false);
  // La finestra finta sta in 0,0 800×600: la striscia non la copre.
  expect(b.x >= 800 || b.y >= 600 || b.x + b.width <= 0 || b.y + b.height <= 0, JSON.stringify(b)).toBe(true);
  mkdirSync(SHOTS, { recursive: true });
  for (const t of ['light', 'dark']) {
    await page.evaluate((x) => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: x } }), t);
    // Il tema cambiato mentre la striscia è a schermo arriva anche a lei.
    await expect(s.locator('html')).toHaveAttribute('data-sn-theme', t);
    await page.waitForTimeout(200);
    await s.screenshot({ path: `${SHOTS}/striscia-lavoro-${t}.png` });
  }
  const t0 = Date.now();
  await s.locator('#ferma').click();
  // La chat si ferma subito, come col suo quadrato: niente attesa della risposta del modello.
  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 3_000 });
  expect(Date.now() - t0).toBeLessThan(3_000);
  await expect(s.locator('#passo')).toHaveText('Fermato al passo 2');
  // Il terzo giro del modello torna dopo 10 s col suo scorrimento: non parte.
  await page.waitForTimeout(11_000);
  expect(scrolli(), 'nessun gesto dopo lo stop').toBe(2);
  await expect.poll(() => visibile(app), { timeout: 8_000 }).toBe(false);
  // Fermato, Filo dice fin dove è arrivato e cosa ha fatto, senza disfare.
  const riga = page.locator('.dash-fuori');
  await expect(riga).toContainText('Fermato al passo 2', { timeout: 15_000 });
  await riga.locator('.dash-fuori-tasto').click();
  await expect(riga.locator('.dash-fuori-elenco li')).toHaveCount(2);
  await expect(riga.locator('.dash-fuori-elenco li').nth(0)).toContainText('Scorso');
  await expect(riga.locator('.dash-fuori-elenco li').nth(1)).toContainText('Scorso');
  await expect(riga.locator('.dash-fuori-elenco li').nth(1)).toContainText(/\d\d:\d\d/);
  await expect(page.getByText(/Ripristina|Annulla i passi/)).toHaveCount(0);
});

test('la scorciatoia dello stop fa la stessa cosa del quadrato, e c\'è solo mentre Filo agisce', async ({ app }) => {
  test.setTimeout(120_000);
  const page = await home(app);
  const s = await finoAlSecondoPasso(app, page);
  expect(await app.evaluate(() => globalThis.SN_STRISCIA_LAVORO.tastoPreso())).toBe(true);
  await expect(s.locator('#ferma')).toHaveAttribute('title', /^Ferma · .+Spazio$/);
  await app.evaluate(() => globalThis.SN_STRISCIA_LAVORO.fermaDaQui());
  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 3_000 });
  await page.waitForTimeout(11_000);
  expect(scrolli(), 'nessun gesto dopo lo stop').toBe(2);
  await expect.poll(() => visibile(app), { timeout: 8_000 }).toBe(false);
  expect(await app.evaluate(() => globalThis.SN_STRISCIA_LAVORO.tastoPreso()), 'il tasto torna al sistema').toBe(false);
  await expect(page.locator('.dash-fuori')).toContainText('Fermato al passo 2', { timeout: 15_000 });
});

test('al passo 40 Filo chiede se andare avanti e il 41° non parte; Continua ne fa partire altri', async ({ app }) => {
  test.setTimeout(150_000);
  const page = await home(app);
  await accendi(page);
  const quaranta = Array.from({ length: 41 }, (_, i) => usa(`q${i}`, { gesto: 'scorri', direzione: i % 2 ? 'su' : 'giu', quanto: (i % 50) + 1 }));
  await modelloFinto(app, [giro(...quaranta), giro(usa('dopo', { gesto: 'scorri', direzione: 'giu' })), { text: 'Fatto.' }]);
  await chiedi(page, 'scorri il blocco note quaranta volte e una');
  await expect.poll(scrolli, { timeout: 60_000 }).toBe(40);
  const continua = page.locator('.dash-continua');
  await expect(continua).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.dash-basta')).toBeVisible();
  await expect(page.locator('.dash-bubble').last()).toContainText('40 passi');
  await page.waitForTimeout(3_000);
  expect(scrolli(), 'senza risposta il 41° non parte').toBe(40);
  expect((await chiamateAlModello(app)).length, 'il modello non riparte da solo').toBe(1);
  await page.screenshot({ path: `${SHOTS}/striscia-lavoro-tetto.png` });
  await continua.click();
  await expect.poll(scrolli, { timeout: 20_000 }).toBe(41);
  await expect(page.locator('.dash-basta')).toHaveCount(0);
});

test('«Basta così» chiude il compito; «Cosa ho fatto» elenca i passi e su disco non ne resta traccia', async ({ app }) => {
  test.setTimeout(150_000);
  const page = await home(app);
  await accendi(page);
  const quaranta = Array.from({ length: 41 }, (_, i) => usa(`b${i}`, { gesto: 'scorri', direzione: i % 2 ? 'su' : 'giu', quanto: (i % 50) + 1 }));
  await modelloFinto(app, [giro(...quaranta), { text: 'Fatto.' }]);
  await chiedi(page, 'scorri il blocco note');
  await expect(page.locator('.dash-basta')).toBeVisible({ timeout: 60_000 });
  await page.locator('.dash-basta').click();
  await expect(page.locator('.dash-basta')).toHaveCount(0);
  await expect(page.locator('.dash-continua')).toHaveCount(0);
  const riga = page.locator('.dash-fuori');
  await riga.locator('.dash-fuori-tasto').click();
  await expect(riga.locator('.dash-fuori-elenco li')).toHaveCount(40);
  const compito = await riga.getAttribute('data-compito');
  expect(compito).toMatch(/^fuori/);
  await page.waitForTimeout(1_500);
  expect(scrolli()).toBe(40);
  // Il registro dei passi vive in memoria: nessun file della cartella di Filo lo contiene.
  const dati = await app.evaluate(() => process.env.FILO_USER_DATA);
  const trovati = [];
  const guarda = (d) => {
    for (const n of readdirSync(d)) {
      const f = join(d, n);
      let st;
      try { st = statSync(f); } catch (_) { continue; }
      if (st.isDirectory()) { if (!/Cache|GPU|blob_storage|Crashpad|componenti/i.test(n)) guarda(f); continue; }
      if (st.size > 20_000_000) continue;
      try { if (readFileSync(f).includes(compito)) trovati.push(f); } catch (_) {}
    }
  };
  guarda(dati);
  expect(trovati).toEqual([]);
});

// Il cammino dei gesti che cambiano qualcosa: un clic per messaggio dell'utente (la richiesta, poi ogni «dopo l'OK»),
// `quanti` in tutto, poi «Fatto.» come un modello vero. L'ultimo turno non fa azioni e il suo blocco di attività sparisce.
async function modelloAClic(app, quanti) {
  await modelloFinto(app, [{ text: '' }]);
  await app.evaluate(async (_e, { titolo, quanti }) => {
    globalThis.__clic782 = { proposti: 0, fatto: false };
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta, onToolCall }) => {
      const st = globalThis.__clic782;
      const ultimo = messages[messages.length - 1] || {};
      let calls = [];
      let text = '';
      if (ultimo.role === 'user' && st.proposti < quanti) {
        st.proposti += 1;
        calls = [{ id: `c${st.proposti}`, name: 'computer', arguments: JSON.stringify({ azione: 'usa', finestra: titolo, gesto: 'clic', ruolo: 'pulsante', nome: 'Grassetto' }) }];
      } else if (ultimo.role === 'user') { text = 'Fatto.'; st.fatto = true; } else text = 'Ti chiedo l\'OK.';
      for (const c of calls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      if (text) { try { onDelta && onDelta(text); } catch (_) {} }
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text, toolCalls: calls, reasoningDetails: [], finishReason: calls.length ? 'tool_calls' : 'stop' };
    };
  }, { titolo: TITOLO, quanti });
}

async function confermaUnoPerUno(app, page, quanti) {
  await accendi(page);
  await modelloAClic(app, quanti);
  await chiedi(page, 'metti in grassetto nel blocco note');
  const clic = () => D.atti().filter((a) => a.chiamata === 'click').length;
  for (let k = 1; k <= quanti; k += 1) {
    await expect.poll(() => app.evaluate(() => globalThis.__clic782.proposti), { timeout: 30_000 }).toBe(k);
    await expect.poll(() => confirmState(page).then((x) => !!x), { timeout: 20_000 }).toBe(true);
    expect(clic(), 'prima dell\'OK niente').toBe(k - 1);
    await scrollConfirmToEnd(page);
    await clickConfirm(page, 'ok');
    await expect.poll(clic, { timeout: 15_000 }).toBe(k);
    // I passi confermati sono dello stesso compito: la striscia li conta.
    const s = await striscia(app);
    await expect(s.locator('#passo')).toHaveText(`Passo ${k}`, { timeout: 10_000 });
    await expect(s.locator('#azione')).not.toContainText('Conferma chiesta');
  }
  await expect.poll(() => app.evaluate(() => globalThis.__clic782.fatto), { timeout: 30_000 }).toBe(true);
  await expect(page.locator('.dash-bubble', { hasText: 'Fatto.' })).toBeVisible({ timeout: 15_000 });
}

for (const quanti of [1, 2]) {
  test(`${quanti} ${quanti === 1 ? 'clic confermato' : 'clic confermati uno per uno'}: a compito finito «Cosa ho fatto» li elenca tutti, come fatti`, async ({ app }) => {
    test.setTimeout(150_000);
    const page = await home(app);
    await confermaUnoPerUno(app, page, quanti);
    await expect(page.locator('.dash-fuori'), 'una riga sola per il compito').toHaveCount(1, { timeout: 10_000 });
    const riga = page.locator('.dash-fuori');
    await riga.locator('.dash-fuori-tasto').click();
    const voci = riga.locator('.dash-fuori-elenco li');
    await expect(voci).toHaveCount(quanti, { timeout: 10_000 });
    for (const t of await voci.allTextContents()) {
      expect(t).toContain('Grassetto');
      expect(t, 'un clic fatto dopo l\'OK non è una conferma chiesta').not.toContain('Conferma chiesta');
    }
  });
}
