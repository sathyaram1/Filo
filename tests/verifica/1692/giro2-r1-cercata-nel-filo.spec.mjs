// Verifica #1692 giro 2, rilievo 1: la conversazione dell'Editor di dieci giorni fa ritrovata con «Cerca nel filo» e
// aperta nella home non arriva al modello (la strada di oggi per riaprirla: la pagina Cronologia non c'è più).
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiamateAlModello, ripristina, chiedi } from '../../helpers/chatFinta.mjs';
import { campoRicerca, homeIntera } from '../../helpers/tastiHome.mjs';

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
  }, { id, ts, messaggi, soggetto });
}

test('r1 la conversazione dell’Editor di dieci giorni fa, ritrovata con «Cerca nel filo» e aperta, arriva al modello', async ({ app }) => {
  test.setTimeout(90_000);
  await homeIntera(app);
  await modelloFinto(app, [{ text: 'Ciao.' }, { text: 'Parlavate del capitolo sui licheni.' }]);
  const page = await home(app);
  const id = 'editor-cercata';
  await chatDellEditor(app, {
    id, ts: new Date(Date.now() - 10 * 86400000).toISOString(),
    messaggi: [{ role: 'user', text: 'Cosa ne pensi del capitolo sui licheni?' }, { role: 'filo', text: 'Va accorciato di metà, troppe digressioni.' }],
  });
  await page.reload();
  await expect(page.locator('#input')).toBeVisible();
  await chiedi(page, 'ciao');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Ciao.' })).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });

  await (await campoRicerca(page)).fill('digressioni');
  const trovato = page.locator('#cercaRisultati .dash-cerca-msg').first();
  await expect(trovato).toBeVisible({ timeout: 10_000 });
  await trovato.click();
  const riga = page.locator('#bubbles .dash-riga-app', { hasText: 'Editor' }).first();
  await expect(riga).toHaveClass(/dash-riga-app-aperta/, { timeout: 10_000 });
  await expect(riga).toContainText('troppe digressioni');

  await page.keyboard.press('Escape');
  await chiedi(page, 'riassumimi questa conversazione');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Parlavate del capitolo' })).toBeVisible({ timeout: 10_000 });
  const mandato = JSON.stringify((await chiamateAlModello(app))[1] || []);
  expect(mandato.includes(id) || mandato.includes('troppe digressioni'), 'la conversazione o il riferimento per rileggerla').toBe(true);
  await ripristina(app);
});
