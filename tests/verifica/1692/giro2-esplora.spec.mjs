// Esplorazione della verifica #1692 giro 2.
import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { home, modelloFinto, chiamateAlModello, ripristina, chiedi } from '../../helpers/chatFinta.mjs';
import { campoRicerca, homeIntera } from '../../helpers/tastiHome.mjs';

const SHOTS = 'tests/.shots';

async function chatDellEditor(app, { id, ts, messaggi, soggetto = 'tesi' }) {
  await app.evaluate(async (_e, { id: chat, ts: quando, messaggi: ms, soggetto: sogg }) => {
    const T = globalThis.SN_FILO_EVENTI.TIPI;
    await globalThis.SN_IL_FILO.transazione(async (t) => {
      const passo = (k) => new Date(Date.parse(quando) + k * 1000).toISOString();
      await t.scrivi([
        t.evento(T.CHAT_APERTA, { chat, app: 'editor', rif: `doc-${chat}`, soggetto: sogg }, { autore: 'utente', ts: passo(0) }),
        t.evento(T.CHAT_TITOLO, { chat, title: `Editor su ${sogg}`, kind: globalThis.SN_CHAT_ARCHIVE.KIND_TALK, soggetto: sogg }, { autore: 'filo', ts: passo(0) }),
        ...ms.map((m, k) => t.evento(T.MESSAGGIO, {
          chat, msg: { role: m.role, text: m.text, ...(m.role === 'filo' ? { esterno: globalThis.SN_CONVERSAZIONI_APP.ESTERNO.editor } : {}) },
        }, { autore: m.role === 'user' ? 'utente' : 'filo', ts: passo(k + 1) })),
      ]);
    });
    globalThis.__filoHandlers.broadcastToFiloPages({ type: globalThis.SN_MSG.MSG.FILO_RIGHE_APP_CAMBIATE });
  }, { id, ts, messaggi, soggetto });
}

test('A conversazione dell’Editor di dieci giorni fa ritrovata con «Cerca nel filo» e aperta: arriva al modello', async ({ app }) => {
  test.setTimeout(90_000);
  await homeIntera(app);
  await modelloFinto(app, [{ text: 'Ciao.' }, { text: 'Parlavate del capitolo.' }]);
  const page = await home(app);
  const id = 'editor-cercata';
  await chatDellEditor(app, {
    id, ts: new Date(Date.now() - 10 * 86400000).toISOString(),
    messaggi: [{ role: 'user', text: 'Cosa ne pensi del capitolo sui licheni?' }, { role: 'filo', text: 'Va accorciato di metà, troppe digressioni.' }],
  });
  await page.reload();
  await expect(page.locator('#input')).toBeVisible();
  await page.waitForTimeout(1000);
  await chiedi(page, 'ciao');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Ciao.' })).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  await (await campoRicerca(page)).fill('digressioni');
  const trovato = page.locator('#cercaRisultati .dash-cerca-msg').first();
  await expect(trovato).toBeVisible({ timeout: 10_000 });
  await trovato.click();
  await page.waitForTimeout(2000);
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/1692-g2-cercata.png` });
  // se la riga è chiusa la si apre come farebbe l'utente
  const riga = page.locator('.dash-riga-app', { hasText: 'licheni' }).first();
  const aperta = await riga.evaluate((el) => el.classList.contains('dash-riga-app-aperta')).catch(() => null);
  console.log('riga trovata/aperta:', aperta);
  if (aperta === false) await riga.locator('.dash-riga-app-testa, [aria-expanded]').first().click();
  await page.screenshot({ path: `${SHOTS}/1692-g2-cercata-aperta.png` });
  await page.keyboard.press('Escape');
  await chiedi(page, 'riassumimi questa conversazione');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Parlavate del capitolo' })).toBeVisible({ timeout: 10_000 });
  const mandato = JSON.stringify((await chiamateAlModello(app))[1] || []);
  console.log('contiene id:', mandato.includes(id), 'contiene testo:', mandato.includes('digressioni'));
  expect(mandato.includes(id) || mandato.includes('digressioni')).toBe(true);
  await ripristina(app);
});

test('B dopo /clear la home mostra le stesse righe che mostra ricaricata', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await modelloFinto(app, [{ text: 'Ciao, dimmi pure.' }]);
  await chiedi(page, 'ciao Filo');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Ciao, dimmi pure.' })).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  await chatDellEditor(app, {
    id: 'editor-adesso', ts: new Date().toISOString(),
    messaggi: [{ role: 'user', text: 'Accorcio i licheni?' }, { role: 'filo', text: 'Sì, di metà.' }],
  });
  await expect(page.locator('#bubbles .dash-riga-app')).toHaveCount(1, { timeout: 10_000 });
  const righe = () => page.locator('#bubbles').evaluate((b) => [...b.querySelectorAll('.dash-bubble, .dash-riga-app')]
    .filter((x) => x.offsetParent !== null).map((x) => (x.classList.contains('dash-riga-app')
      ? `riga:${x.querySelector('.dash-riga-app-testo').textContent}` : `bolla:${x.textContent.trim().slice(0, 40)}`)));
  await page.locator('#input').fill('/clear');
  await page.locator('#input').press('Enter');
  await expect(page.locator('#input')).toHaveValue('');
  await page.waitForTimeout(500);
  const dopo = await righe();
  console.log('dopo /clear', dopo);
  await page.reload();
  await expect(page.locator('#input')).toBeVisible();
  await expect(page.locator('#bubbles .dash-bubble-filo', { hasText: 'Ciao, dimmi pure.' })).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(800);
  console.log('dopo ricarica', await righe());
  await expect.poll(righe, { timeout: 5_000 }).toEqual(dopo);
  await ripristina(app);
});

test('C una terza home aperta dopo lo scambio lo continua', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  const prima = await home(app);
  await modelloFinto(app, [{ text: 'Le orche cacciano in gruppo.' }, { text: 'Le balene filtrano il krill.' }]);
  await chiedi(prima, 'come cacciano le orche?');
  await expect(prima.locator('.dash-bubble-filo', { hasText: 'Le orche cacciano' })).toBeVisible({ timeout: 10_000 });
  await expect(prima.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  const nuova = await openTab('filo://newtab/');
  await expect(nuova.locator('#bubbles .dash-bubble-filo', { hasText: 'Le orche cacciano' })).toBeVisible({ timeout: 10_000 });
  await chiedi(nuova, 'e le balene?');
  await expect(nuova.locator('.dash-bubble-filo', { hasText: 'Le balene filtrano' })).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_IL_FILO.chats()).filter((c) => !c.app && c.messages.length).length)).toBe(1);
  await ripristina(app);
});

test('D doppio clic sulla spunta dell’appunto: il cursore resta nella casella', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await modelloFinto(app, [{ text: 'Segnato.', toolCalls: [{ id: 'a1', name: 'SALVA_APPUNTO', arguments: '{"testo":"comprare il latte","contesto":"spesa"}' }] }, { text: '' }]);
  await chiedi(page, 'segnati di comprare il latte');
  const spunta = page.locator('.dash-bubble-filo .dash-action-btn[title="Chiudi la conversazione"]');
  await expect(spunta).toHaveCount(1, { timeout: 10_000 });
  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  await spunta.dblclick({ force: true });
  await page.waitForTimeout(300);
  await page.keyboard.type('pane');
  await expect(page.locator('#input')).toHaveValue('pane');
  await spunta.click({ force: true });
  await page.keyboard.type(' e uova');
  await expect(page.locator('#input')).toHaveValue('pane e uova');
  await ripristina(app);
});
