// Gestione → Automazioni: la chat Telegram col manutentore (#3117). Collegamento col codice, registro come chat (testo,
// mai markup), latenze, scartati, tetto del giorno, scollegamento dal tasto destro. Il main è finto in pagina, come in
// manage-recap.spec.mjs; il server vero lo provano le prove di filo-security (telegram-3117).

import { test, expect } from './fixtures/electron.mjs';
import { apriScheda } from './helpers/gestione.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const URL = 'filo://manage/manage.html';
const SHOTS = join(dirname(fileURLToPath(import.meta.url)), '.shots');
const ORA = Date.parse('2026-12-10T13:00:00Z');

const REGISTRO = [
  { id: 'x9', tipo: 'uscita', esito: 'mandato', testo: 'Fatto: il #812 è a 2.', atMs: ORA + 5 * 60000, latenzaMs: 3000, risponde: 'u-77' },
  { id: 'a2', tipo: 'azione', entrata: 'u-77', testo: 'Messo il #812 a 2.', atMs: ORA + 4 * 60000 },
  { id: 'a1', tipo: 'azione', entrata: 'u-77', op: 'priorita', numero: '812', auto: true, atMs: ORA + 3 * 60000 },
  { id: 'u-77', tipo: 'entrata', testo: 'Metti il #812 a 2 <img src=x onerror="window.__xss=1">', atMs: ORA, latenzaMs: 1200 },
  { id: 'x1', tipo: 'uscita', esito: 'errore', errore: 'Forbidden: bot was blocked by the user', testo: 'Allarme: suite rossa.', atMs: ORA - 60 * 60000 },
  { id: 'x0', tipo: 'uscita', esito: 'mandato', testo: 'Il #3043 è fermo su di te.', opzioni: ['Lo faccio oggi', 'Aspetta'], atMs: ORA - 2 * 60 * 60000, latenzaMs: 95000 },
];

async function apri(openTab, { stato, registro = REGISTRO, owner = true } = {}) {
  const page = await openTab(URL);
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.filo && window.__mgTelegram);
  await page.evaluate(({ stato, registro, owner }) => {
    window.__tg = { chieste: [], stato, registro };
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      if (msg && msg.type === 'auth_status') return { ok: true, isAdmin: owner, signedIn: true };
      if (msg && msg.type === 'manutentore_recap_get') return { ok: true, recap: [], stato: null };
      if (msg && msg.type === 'automation_sessions_get') return { ok: true, letto: true, maxSessions: 20, priorityAccount: 'B', accountAOff: false, accountBOff: false, manutentoreAcceso: true };
      if (msg && msg.type === 'manutentore_telegram') {
        const { type: _t, ...campi } = msg;
        window.__tg.chieste.push(campi);
        const t0 = performance.now();
        let collegamento;
        if (campi.azione === 'collega') {
          collegamento = { bot: 'FiloManBot', codice: 'Ab12Cd34Ef56Gh78', link: 'https://t.me/FiloManBot?start=Ab12Cd34Ef56Gh78', scadeMs: Date.now() + 15 * 60000 };
        }
        if (campi.azione === 'tetto') window.__tg.stato = Object.assign({}, window.__tg.stato, { tettoGiorno: campi.tettoGiorno });
        if (campi.azione === 'scollega') window.__tg.stato = Object.assign({}, window.__tg.stato, { collegato: false });
        window.__tg.ms = performance.now() - t0;
        return { ok: true, stato: window.__tg.stato, registro: window.__tg.stato.collegato ? window.__tg.registro : [], ...(collegamento ? { collegamento } : {}) };
      }
      return orig(msg);
    };
  }, { stato, registro, owner });
  await page.evaluate(() => window.__mgTest.setAdmin(true));
  await apriScheda(page, 'automation');
  await page.evaluate(() => window.__mgTelegram.carica());
  await expect(page.locator('#panel-automation')).toHaveClass(/mg-panel--active/);
  return page;
}

const COLLEGATO = { token: true, collegato: true, bot: 'FiloManBot', registratoMs: ORA - 86400000, tettoGiorno: 20, mandatiOggi: 3, raccolti: 1, scartati: 2, scartatoUltimoMs: ORA - 30 * 60000 };

test('collegato: il registro si legge come una chat, come testo, con latenze, azioni, errori e scartati', async ({ openTab }) => {
  const page = await apri(openTab, { stato: COLLEGATO });
  const blocco = page.locator('#mgTelegram');
  await expect(blocco).toBeVisible();
  await expect(page.locator('#mgTgStato')).toHaveText('Collegato a @FiloManBot');
  await expect(page.locator('#mgTgCollega')).toBeHidden();
  const voci = page.locator('#mgTgRegistro .mg-tg-voce');
  await expect(voci).toHaveCount(6);
  // Dal più vecchio in alto, come una chat.
  await expect(voci.first()).toContainText('Il #3043 è fermo su di te.');
  await expect(voci.first()).toContainText('[Lo faccio oggi · Aspetta]');
  await expect(voci.first()).toContainText('sul telefono 95 s dopo l\'evento');
  const entrata = page.locator('#mgTgRegistro .mg-tg-voce--entrata');
  await expect(entrata).toContainText('<img src=x onerror=');
  await expect(entrata).toContainText('arrivato in 1 s');
  expect(await page.locator('#mgTgRegistro img, #mgTgRegistro script').count()).toBe(0);
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  await expect(page.locator('#mgTgRegistro .mg-tg-voce--azione').nth(0)).toHaveText(/Ha fatto: priorità sul #812/);
  await expect(page.locator('#mgTgRegistro .mg-tg-voce--azione').nth(1)).toContainText('Fatto: Messo il #812 a 2.');
  await expect(page.locator('#mgTgRegistro .mg-tg-voce--errore')).toContainText('non partito: Forbidden: bot was blocked by the user');
  await expect(page.locator('#mgTgContiTesto')).toContainText('oggi 3 · 1 raccolto per domattina · 2 messaggi da altri account scartati');
  await expect(page.locator('#mgTgTetto')).toHaveValue('20');
  mkdirSync(SHOTS, { recursive: true });
  await blocco.screenshot({ path: join(SHOTS, 'manage-telegram.png') });

  // Il tetto del giorno si cambia nel numero, e torna riletto.
  await page.locator('#mgTgTetto').fill('5');
  await page.locator('#mgTgTetto').press('Enter');
  await expect.poll(() => page.evaluate(() => window.__tg.chieste.find((c) => c.azione === 'tetto'))).toEqual({ azione: 'tetto', tettoGiorno: 5 });
  await page.locator('#mgTgTetto').blur();
  await expect(page.locator('#mgTgTetto')).toHaveValue('5');
  await page.locator('#mgTgTetto').fill('0');
  await page.locator('#mgTgTetto').press('Enter');
  await expect(page.locator('#mgTgMsg')).toHaveText('Il tetto è un numero intero da 1 a 200.');
  expect(await page.evaluate(() => window.__tg.chieste.filter((c) => c.azione === 'tetto').length)).toBe(1);

  // Dal tasto destro: copia il messaggio, scollega.
  await entrata.click({ button: 'right' });
  await expect(menuDi(page).voce('Copia il messaggio')).toBeVisible();
  await expect(menuDi(page).voce('Collega un altro account')).toBeVisible();
  await menuDi(page).scegli('Scollega');
  await expect(page.locator('#mgTgStato')).toHaveText('Non collegato');
  await expect(page.locator('#mgTgCollegaBtn')).toBeVisible();
  await expect(page.locator('#mgTgConti')).toBeHidden();
});

test('non collegato: Collega dà il link e il codice per il telefono, e registrato l’account il codice sparisce', async ({ openTab }) => {
  const page = await apri(openTab, { stato: { token: true, collegato: false, bot: '', tettoGiorno: 20 }, registro: [] });
  await expect(page.locator('#mgTgStato')).toHaveText('Non collegato');
  await expect(page.locator('#mgTgConti')).toBeHidden();
  const t0 = Date.now();
  await page.locator('#mgTgCollegaBtn').click();
  const codice = page.locator('#mgTgCodice');
  await expect(codice).toContainText('t.me/FiloManBot?start=Ab12Cd34Ef56Gh78');
  await expect(codice).toContainText('«/start Ab12Cd34Ef56Gh78» entro le');
  // L'attesa del collegamento: la risposta del main finto più il disegno, misurata.
  expect(Date.now() - t0).toBeLessThan(2000);
  await expect(codice.locator('a')).toHaveAttribute('href', 'https://t.me/FiloManBot?start=Ab12Cd34Ef56Gh78');
  await expect(page.locator('#mgTgCollegaBtn')).toBeHidden();
  // L'owner manda il codice dal telefono: la pagina che aspetta lo vede da sé.
  await page.evaluate(() => { window.__tg.stato = Object.assign({}, window.__tg.stato, { collegato: true, bot: 'FiloManBot', registratoMs: Date.now(), mandatiOggi: 0 }); });
  await expect(page.locator('#mgTgStato')).toHaveText('Collegato a @FiloManBot', { timeout: 8000 });
  await expect(codice).toBeEmpty();
  await expect(page.locator('#mgTgCollega')).toBeHidden();
  await expect(page.locator('#mgTgMsg')).toHaveText('Nessun messaggio ancora.');
});

test('senza il bot sul server lo dice, e non offre di collegare', async ({ openTab }) => {
  const page = await apri(openTab, { stato: { token: false, collegato: false, tettoGiorno: 20 } });
  await expect(page.locator('#mgTgStato')).toHaveText('Manca il bot sul server');
  await expect(page.locator('#mgTgCollega')).toBeHidden();
  await expect(page.locator('#mgTgMsg')).toContainText('TELEGRAM_BOT_TOKEN');
});

test('chi non è owner non vede la chat', async ({ openTab }) => {
  const page = await apri(openTab, { stato: COLLEGATO, owner: false });
  await expect(page.locator('#mgTelegram')).toBeHidden();
  expect(await page.evaluate(() => window.__tg.chieste.length)).toBe(0);
});
