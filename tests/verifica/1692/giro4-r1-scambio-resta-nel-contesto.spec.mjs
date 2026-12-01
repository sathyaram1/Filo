// Verifica #1692 giro 4: uno scambio dell'Editor uscito di vista per una strada diversa da quelle già provate
// (un secondo scambio aperto dopo, la home ricaricata) resta davanti al modello nelle conversazioni dopo.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiamateAlModello, ripristina, chiedi } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';

async function chatDellEditor(app, { id, ts, messaggi, soggetto }) {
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

async function preparata(app) {
  await homeIntera(app);
  const page = await home(app);
  const vecchia = Date.now() - 10 * 86400000;
  await chatDellEditor(app, {
    id: 'editor-licheni', ts: new Date(vecchia).toISOString(), soggetto: 'licheni',
    messaggi: [{ role: 'user', text: 'Cosa ne pensi del capitolo sui licheni?' }, { role: 'filo', text: 'Va accorciato di metà.' }],
  });
  await chatDellEditor(app, {
    id: 'editor-muschi', ts: new Date(vecchia + 3600000).toISOString(), soggetto: 'muschi',
    messaggi: [{ role: 'user', text: 'E il capitolo sui muschi?' }, { role: 'filo', text: 'Quello regge.' }],
  });
  await page.reload();
  await expect(page.locator('#input')).toBeVisible();
  const turno = async (domanda, risposta) => {
    await ripristina(app);
    await modelloFinto(app, [{ text: risposta }]);
    await chiedi(page, domanda);
    await expect(page.locator('.dash-bubble-filo', { hasText: risposta })).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
    return JSON.stringify((await chiamateAlModello(app)).filter((c) => JSON.stringify(c).includes(domanda)).at(-1) || []);
  };
  const riga = (id) => page.locator(`#bubbles .dash-riga-app[data-chat="${id}"]`);
  return { page, turno, riga };
}

test('r1 aperto un secondo scambio dopo il primo, chiusa la conversazione il primo resta davanti al modello', async ({ app }) => {
  test.setTimeout(120_000);
  const { page, turno, riga } = await preparata(app);
  await riga('editor-licheni').locator('.dash-riga-app-testa').click();
  await expect(riga('editor-licheni')).toHaveClass(/dash-riga-app-aperta/);
  expect(await turno('riassumimi questa conversazione', 'Parlavate dei licheni.'), 'primo aperto').toContain('editor-licheni');
  await riga('editor-muschi').locator('.dash-riga-app-testa').click();
  await expect(riga('editor-muschi')).toHaveClass(/dash-riga-app-aperta/);
  expect(await turno('e di questa?', 'Parlavate dei muschi.'), 'secondo aperto').toContain('editor-muschi');
  // Richiusi tutti e due a mano, poi la conversazione della home chiusa con /clear.
  await riga('editor-muschi').locator('.dash-riga-app-testa').click();
  await riga('editor-licheni').locator('.dash-riga-app-testa').click();
  await expect(riga('editor-licheni')).not.toHaveClass(/dash-riga-app-aperta/);
  await expect(riga('editor-muschi')).not.toHaveClass(/dash-riga-app-aperta/);
  await page.locator('#input').fill('/clear');
  await page.locator('#input').press('Enter');
  await expect(page.locator('#input')).toHaveValue('');
  const dopo = await turno('parliamo di orche', 'Volentieri.');
  expect(dopo, 'il secondo è uscito').not.toContain('editor-muschi');
  expect(dopo, 'il primo deve uscire anche lui').not.toContain('editor-licheni');
  await ripristina(app);
});

test('r1 ricaricata la home, lo scambio che era aperto resta davanti al modello', async ({ app }) => {
  test.setTimeout(120_000);
  const { page, turno, riga } = await preparata(app);
  await riga('editor-licheni').locator('.dash-riga-app-testa').click();
  await expect(riga('editor-licheni')).toHaveClass(/dash-riga-app-aperta/);
  expect(await turno('riassumimi questa conversazione', 'Parlavate dei licheni.'), 'aperto').toContain('editor-licheni');
  await page.reload();
  await expect(page.locator('#input')).toBeVisible();
  await expect(riga('editor-licheni')).not.toHaveClass(/dash-riga-app-aperta/);
  expect(await turno('parliamo di orche', 'Volentieri.'), 'dopo il ricaricamento').not.toContain('editor-licheni');
  await ripristina(app);
});
