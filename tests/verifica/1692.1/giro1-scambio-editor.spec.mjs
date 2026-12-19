// Verifica #1692.1 giro 1: lo scambio dell'Editor riaperto dalla Cronologia esce dal contesto del modello con
// «Chiudi la conversazione» e con /home, non solo con /clear.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiamateAlModello, ripristina, chiedi } from '../../helpers/chatFinta.mjs';

async function chatDellEditor(app, { id, ts, messaggi }) {
  await app.evaluate(async (_e, { id: chat, ts: quando, messaggi: ms }) => {
    const T = globalThis.SN_FILO_EVENTI.TIPI;
    await globalThis.SN_IL_FILO.transazione(async (t) => {
      const passo = (k) => new Date(Date.parse(quando) + k * 1000).toISOString();
      await t.scrivi([
        t.evento(T.CHAT_APERTA, { chat, app: 'editor', rif: `doc-${chat}`, soggetto: 'tesi' }, { autore: 'utente', ts: passo(0) }),
        t.evento(T.CHAT_TITOLO, { chat, title: 'Editor su tesi', kind: globalThis.SN_CHAT_ARCHIVE.KIND_TALK, soggetto: 'tesi' }, { autore: 'filo', ts: passo(0) }),
        ...ms.map((m, k) => t.evento(T.MESSAGGIO, {
          chat, msg: { role: m.role, text: m.text, ...(m.role === 'filo' ? { esterno: globalThis.SN_CONVERSAZIONI_APP.ESTERNO.editor } : {}) },
        }, { autore: m.role === 'user' ? 'utente' : 'filo', ts: passo(k + 1) })),
      ]);
    });
    globalThis.__filoHandlers.broadcastToFiloPages({ type: globalThis.SN_MSG.MSG.FILO_RIGHE_APP_CAMBIATE });
  }, { id, ts, messaggi });
}

const GIA_QUI = [
  { toolCalls: [{ id: 'h1', name: 'COMANDO_FINESTRA', arguments: '{"comando":"home"}' }] },
  { text: 'Sei già qui, nella home.' },
];

async function riapertaERiassunta(app, openTab, id, giri = [{ text: 'Parlavate del capitolo sui licheni.' }], risposta = 'Parlavate del capitolo') {
  await home(app);
  await chatDellEditor(app, {
    id, ts: new Date(Date.now() - 10 * 86400000).toISOString(),
    messaggi: [{ role: 'user', text: 'Cosa ne pensi del capitolo sui licheni?' }, { role: 'filo', text: 'Va accorciato di metà.' }],
  });
  const riaperta = await openTab(`filo://dashboard/dashboard.html?chat=${id}`);
  await expect(riaperta.locator('.dash-riga-app-msg-filo', { hasText: 'Va accorciato di metà.' })).toBeVisible({ timeout: 10_000 });
  await modelloFinto(app, giri);
  await chiedi(riaperta, 'riassumimi questa conversazione');
  await expect(riaperta.locator('.dash-bubble-filo', { hasText: risposta })).toBeVisible({ timeout: 10_000 });
  expect(JSON.stringify((await chiamateAlModello(app))[0] || [])).toContain(id);
  await expect(riaperta.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  return riaperta;
}

async function nuovaNonLoPorta(app, riaperta, id) {
  await ripristina(app);
  await modelloFinto(app, [{ text: 'È appena cominciata.' }]);
  await chiedi(riaperta, 'riassumimi questa conversazione');
  await expect(riaperta.locator('.dash-bubble-filo', { hasText: 'È appena cominciata.' })).toBeVisible({ timeout: 10_000 });
  expect(JSON.stringify((await chiamateAlModello(app))[0] || []), 'dopo la chiusura').not.toContain(id);
  await ripristina(app);
}

test('riaperta dalla Cronologia, chiusa con «Chiudi la conversazione»: la conversazione nuova non porta lo scambio dell’Editor', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const id = 'editor-chiudi';
  const riaperta = await riapertaERiassunta(app, openTab, id, GIA_QUI, 'Sei già qui');
  await riaperta.locator('.dash-action-btn', { hasText: 'Chiudi la conversazione' }).last().click();
  await expect(riaperta.locator('.dash-action-btn', { hasText: 'Conversazione chiusa' }).last()).toBeVisible({ timeout: 10_000 });
  await nuovaNonLoPorta(app, riaperta, id);
});

test('riaperta dalla Cronologia, poi /home: la conversazione nuova non porta lo scambio dell’Editor', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const id = 'editor-home';
  const riaperta = await riapertaERiassunta(app, openTab, id);
  await riaperta.locator('#input').fill('/home');
  await riaperta.locator('#input').press('Enter');
  await expect(riaperta.locator('#input')).toHaveValue('');
  await riaperta.waitForTimeout(1000);
  const aSchermo = await riaperta.evaluate((x) => {
    const r = document.querySelector(`#bubbles .dash-riga-app[data-chat="${x}"]`);
    return { riga: !!r, visibile: !!(r && r.offsetParent), aperta: !!(r && r.classList.contains('dash-riga-app-aperta')),
      messaggi: [...document.querySelectorAll('.dash-riga-app-msg-filo')].filter((m) => m.offsetParent).length };
  }, id);
  console.log('dopo /home, lo scambio a schermo:', JSON.stringify(aSchermo));
  await riaperta.screenshot({ path: 'tests/.shots/1692.1-dopo-home.png' });
  await nuovaNonLoPorta(app, riaperta, id);
});
