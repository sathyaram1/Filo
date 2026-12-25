// #1700.1 — La home ricaricata mentre Filo lavora riprende il turno dov'è: la risposta compare sotto la sua domanda, una
// volta sola, col filo, il quadrato e l'errore di sempre. Il modello è finto (helpers/copione.mjs), coi tempi della prova.

import { test, expect } from './fixtures/electron.mjs';
import { newtabPage, configureModel, copione, lascia, quadratoPronto, ripristina } from './helpers/copione.mjs';

const PENSA = { pensa: ['Ci penso. '], trattieni: ['pensa'], testo: 'Prima risposta.' };

async function pronta(app, shell, passi) {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await configureModel(app);
  await copione(app, passi);
  return page;
}
async function chiedi(page, testo = 'prima domanda') {
  await page.locator('#input').fill(testo);
  await page.locator('#input').press('Enter');
  await expect(page.locator('.dash-activity-trama').first()).toContainText('Ci penso', { timeout: 8_000 });
}
async function ricarica(page) {
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('.dash-bubble-user', { hasText: 'prima domanda' })).toHaveCount(1, { timeout: 10_000 });
}
// Le bolle del filo come si leggono a schermo, dall'alto.
const bolle = (page) => page.evaluate(() => [...document.querySelectorAll('.dash-bubble-user, .dash-bubble-filo')]
  .filter((b) => !b.hidden).map((b) => `${b.classList.contains('dash-bubble-user') ? 'tu' : 'filo'}: ${b.textContent.trim()}`));
const chiamate = (app) => app.evaluate(() => globalThis.__messaggi.length);

test('ricaricata la home, la risposta che arriva dopo compare, e il seguito mandato ha la sua sotto', async ({ app, shell }) => {
  test.setTimeout(60_000);
  try {
    const page = await pronta(app, shell, [PENSA, { testo: 'Risposta al seguito.' }]);
    await chiedi(page);
    await page.locator('#input').fill('e anche il meteo');
    await page.locator('#input').press('Enter');
    await expect(page.locator('.dash-bubble-attesa')).toHaveCount(1);
    await ricarica(page);
    await expect(page.locator('#input')).toHaveValue('e anche il meteo', { timeout: 10_000 });
    // Filo sta ancora lavorando, e si vede: il quadrato e quello che aveva già pensato.
    await expect(page.locator('#stopBtn')).toBeVisible();
    await expect(page.locator('.dash-activity-trama').first()).toContainText('Ci penso');
    await page.screenshot({ path: 'tests/.shots/chat-ricarica-lavora.png' });
    await lascia(app, 'pensa');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Prima risposta.' })).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('#stopBtn')).toBeHidden();
    await expect(page.locator('#input')).toHaveValue('e anche il meteo');
    expect(await bolle(page)).toEqual(['tu: prima domanda', 'filo: Prima risposta.']);
    await page.locator('#input').press('Enter');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Risposta al seguito.' })).toBeVisible({ timeout: 10_000 });
    expect(await bolle(page)).toEqual(['tu: prima domanda', 'filo: Prima risposta.', 'tu: e anche il meteo', 'filo: Risposta al seguito.']);
    expect(await chiamate(app)).toBe(2);
    await page.screenshot({ path: 'tests/.shots/chat-ricarica-risposta.png' });
    // Riletta dall'archivio la conversazione è la stessa: niente di doppio, niente perso.
    await ricarica(page);
    await expect.poll(() => bolle(page)).toEqual(['tu: prima domanda', 'filo: Prima risposta.', 'tu: e anche il meteo', 'filo: Risposta al seguito.']);
  } finally {
    await ripristina(app);
  }
});

test('ricaricata due volte mentre la risposta scorre, la parte già scritta torna e il resto continua', async ({ app, shell }) => {
  test.setTimeout(60_000);
  try {
    const page = await pronta(app, shell, [{ pensa: ['Ci penso. '], comincia: 'Ecco la prima parte', testo: 'Ecco la prima parte e la seconda.' }]);
    await chiedi(page);
    await expect(page.locator('.dash-bubble-filo')).toContainText('prima parte', { timeout: 8_000 });
    await ricarica(page);
    await expect(page.locator('.dash-bubble-filo')).toContainText('Ecco la prima parte', { timeout: 10_000 });
    await ricarica(page);
    await expect(page.locator('.dash-bubble-filo')).toContainText('Ecco la prima parte', { timeout: 10_000 });
    await lascia(app, 'testo');
    await expect.poll(() => bolle(page)).toEqual(['tu: prima domanda', 'filo: Ecco la prima parte e la seconda.']);
    expect(await chiamate(app)).toBe(1);
  } finally {
    await ripristina(app);
  }
});

test('dopo la ricarica il quadrato ferma lo stesso turno, e un seguito nuovo entra nella conversazione', async ({ app, shell }) => {
  test.setTimeout(60_000);
  try {
    const page = await pronta(app, shell, [PENSA, { testo: 'Seconda risposta.' }]);
    await chiedi(page);
    await ricarica(page);
    await quadratoPronto(page);
    await page.locator('#stopBtn').click();
    await expect(page.locator('.dash-bubble-fermato')).toBeVisible({ timeout: 5_000 });
    await expect.poll(() => app.evaluate(() => globalThis.__interrotte)).toBeGreaterThan(0);
    expect(await chiamate(app)).toBe(1);
    await expect(page.locator('#stopBtn')).toBeHidden({ timeout: 5_000 });
    await page.locator('#input').fill('altro');
    await page.locator('#input').press('Enter');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Seconda risposta.' })).toBeVisible({ timeout: 10_000 });
  } finally {
    await ripristina(app);
  }
});

test('se dopo la ricarica il modello fallisce, l\'errore si vede e «Riprova» rimanda la domanda', async ({ app, shell }) => {
  test.setTimeout(60_000);
  try {
    const page = await pronta(app, shell, [{ ...PENSA, errore: 'guasto di prova' }, { testo: 'Adesso sì.' }]);
    await chiedi(page);
    await ricarica(page);
    await expect(page.locator('#stopBtn')).toBeVisible({ timeout: 8_000 });
    await lascia(app, 'pensa');
    const riprova = page.locator('.dash-bubble-filo button', { hasText: 'Riprova' });
    await expect(riprova).toBeVisible({ timeout: 10_000 });
    await riprova.click();
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Adesso sì.' })).toBeVisible({ timeout: 10_000 });
    expect(await bolle(page)).toEqual(['tu: prima domanda', 'filo: Adesso sì.']);
  } finally {
    await ripristina(app);
  }
});

test('la risposta che arriva mentre la home si sta riaprendo compare una volta sola', async ({ app, shell }) => {
  test.setTimeout(90_000);
  try {
    const page = await pronta(app, shell, [PENSA]);
    await chiedi(page);
    // Finisce fra la lettura del filo e la ripresa del turno: la pagina nuova chiede il turno solo dopo la risposta.
    await app.evaluate(({ ipcMain }) => {
      const mappa = ipcMain._invokeHandlers;
      const vero = mappa.get('filo:message');
      globalThis.__verIpc = () => { mappa.set('filo:message', vero); };
      mappa.set('filo:message', async (e, m, ...resto) => {
        if (m && m.type === 'filo_chat_riaggancia' && !m.reqId) {
          globalThis.__cancello('pensa').apri();
          await new Promise((ok) => setTimeout(ok, 1_500));
        }
        return vero(e, m, ...resto);
      });
    });
    await ricarica(page);
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Prima risposta.' })).toHaveCount(1, { timeout: 15_000 });
    expect(await bolle(page)).toEqual(['tu: prima domanda', 'filo: Prima risposta.']);
    await expect(page.locator('#stopBtn')).toBeHidden();
  } finally {
    await app.evaluate(() => { if (globalThis.__verIpc) globalThis.__verIpc(); });
    await ripristina(app);
  }
});

const SCHEDA = { id: 't9', titolo: 'Articolo', url: 'https://esempio.it/articolo', icona: '' };
const conSchedaERiferimento = async (page) => {
  await page.locator('#input').fill('confronta ');
  await page.evaluate((s) => {
    Gettoni.aggiungi(s); aggiungiRiferimento({ titolo: 'Appunto', testo: 'il testo dell\'appunto' });
  }, SCHEDA);
  await page.locator('#input').press('Enter');
  await expect(page.locator('.dash-bubble-attesa .sn-bolla-gettone')).toHaveCount(1);
};
const nellaCasella = async (page) => {
  await expect(page.locator('#input')).toHaveValue(/confronta ⟦.Articolo⟧/, { timeout: 10_000 });
  await expect(page.locator('#imgPreviews .dash-rif b')).toHaveText('Appunto');
  expect(await page.evaluate(() => Gettoni.schede().map((s) => s.url))).toEqual([SCHEDA.url]);
};

const tornaIntero = async (app, shell, torna) => {
  test.setTimeout(60_000);
  try {
    const page = await pronta(app, shell, [PENSA]);
    await chiedi(page);
    await conSchedaERiferimento(page);
    await torna(page);
    await nellaCasella(page);
    await page.screenshot({ path: 'tests/.shots/chat-ricarica-scheda.png' });
    await lascia(app, 'pensa');
  } finally {
    await ripristina(app);
  }
};
test('ricaricata la pagina, un seguito in attesa torna con la scheda e il riferimento che portava',
  async ({ app, shell }) => tornaIntero(app, shell, ricarica));
test('con «Rimetti nella casella» un seguito in attesa torna con la scheda e il riferimento che portava',
  async ({ app, shell }) => tornaIntero(app, shell,
    (page) => page.evaluate(() => { vociSeguito(document.querySelector('.dash-bubble-attesa'))[0].onClick(); })));
