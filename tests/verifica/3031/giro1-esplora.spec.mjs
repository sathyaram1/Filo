// Verifica #3031 giro 1: filo(vai) sulle righe dell'Editor e dei Mazzi, la riga resta in vista dopo la risposta,
// due salti di fila, la home vuota.
import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { home, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';

const SHOTS = 'tests/.shots';
const giorniFa = (g) => new Date(Date.now() - g * 86_400_000).toISOString();

async function semina(app, { chat, ts, messaggi, app: nomeApp = null }) {
  await app.evaluate(async (_e, { chat, ts, messaggi, nomeApp }) => {
    const T = globalThis.SN_FILO_EVENTI.TIPI;
    await globalThis.SN_IL_FILO.transazione(async (t) => {
      const passo = (k) => new Date(Date.parse(ts) + k * 1000).toISOString();
      const apertura = nomeApp ? { chat, app: nomeApp, rif: nomeApp === 'aiuto' ? 'https://www.youtube.com/' : 'Documento prova', soggetto: nomeApp === 'aiuto' ? 'YouTube' : 'Documento prova' } : { chat };
      await t.scrivi([
        t.evento(T.CHAT_APERTA, apertura, { autore: 'utente', ts: passo(0) }),
        ...messaggi.map((m, k) => t.evento(T.MESSAGGIO, {
          chat, msg: { role: m.role, text: m.text, ...(nomeApp && m.role === 'filo' ? { esterno: globalThis.SN_CONVERSAZIONI_APP.ESTERNO[nomeApp] } : {}) },
        }, { autore: m.role === 'user' ? 'utente' : 'filo', ts: passo(k + 1) })),
      ]);
    });
  }, { chat, ts, messaggi, nomeApp });
}
const recenti = (n) => Array.from({ length: n }, (_, k) => ({ role: k % 2 ? 'filo' : 'user', text: `Messaggio recente numero ${k}` }));
const vai = (id, testo) => [
  { toolCalls: [{ id: `v-${id}`, name: 'filo', arguments: JSON.stringify({ azione: 'vai', id }) }] },
  { text: testo },
];

test('editor e mazzi: la riga vecchia si apre, resta in vista dopo la risposta, e un secondo salto va al secondo punto', async ({ app }) => {
  test.setTimeout(150_000);
  await semina(app, { chat: 'r-editor', app: 'editor', ts: giorniFa(14), messaggi: [
    { role: 'user', text: 'Riassumi il capitolo due' },
    { role: 'filo', text: 'Il capitolo due racconta il viaggio verso il mare.' },
  ] });
  await semina(app, { chat: 'r-mazzi', app: 'mazzi', ts: giorniFa(10), messaggi: [
    { role: 'user', text: 'Fammi un mazzo sui verbi irregolari' },
    { role: 'filo', text: 'Ho preparato venti carte sui verbi irregolari.' },
  ] });
  await semina(app, { chat: 'c-recente', ts: giorniFa(1), messaggi: recenti(90) });
  const page = await home(app);
  await expect(page.locator('.dash-bubble', { hasText: 'Messaggio recente numero 89' })).toBeVisible({ timeout: 15_000 });

  const editor = page.locator('.dash-riga-app[data-chat="r-editor"]');
  const mazzi = page.locator('.dash-riga-app[data-chat="r-mazzi"]');
  await modelloFinto(app, [...vai('r-editor', 'Ecco la chat dell’Editor.'), ...vai('r-mazzi', 'Ecco quella dei Mazzi.')]);
  await chiedi(page, 'portami alla chat dell’editor sul capitolo due');
  await expect(editor).toHaveClass(/dash-riga-app-aperta/, { timeout: 15_000 });
  await expect(page.getByText('Ecco la chat dell’Editor.')).toHaveCount(1, { timeout: 15_000 });
  await page.waitForTimeout(1500);
  await expect(editor).toBeInViewport();
  await expect(editor.getByText('Il capitolo due racconta il viaggio')).toBeVisible();
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/verifica-3031-editor.png` });

  await chiedi(page, 'e adesso quella dei mazzi sui verbi');
  await expect(mazzi).toHaveClass(/dash-riga-app-aperta/, { timeout: 15_000 });
  await expect(page.getByText('Ecco quella dei Mazzi.')).toHaveCount(1, { timeout: 15_000 });
  await page.waitForTimeout(1500);
  await expect(mazzi).toBeInViewport();
  await expect(mazzi.getByText('Ho preparato venti carte')).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/verifica-3031-mazzi.png` });
});

test('da fuori dalla home, una riga dell’Aiuto vecchia: la home nuova la mostra aperta', async ({ app }) => {
  test.setTimeout(120_000);
  const AIUTO = 'aiuto-vecchio';
  await semina(app, { chat: AIUTO, app: 'aiuto', ts: giorniFa(12), messaggi: [
    { role: 'user', text: 'Dove sta il tasto per iscrivermi al canale?' },
    { role: 'filo', text: 'Il pulsante Iscriviti è sotto il video.' },
  ] });
  await semina(app, { chat: 'c-recente', ts: giorniFa(1), messaggi: recenti(90) });
  await home(app);
  const r = await app.evaluate((_e, x) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'VAI_ALLA_CHAT', id: x }), AIUTO);
  expect(r.output).toEqual({ aperta: true, homeNuova: true });
  let nuova = null;
  await expect.poll(async () => { nuova = await home(app); return nuova.url(); }).toContain(`evento=${AIUTO}`);
  const riga = nuova.locator(`.dash-riga-app[data-chat="${AIUTO}"]`);
  await expect(riga).toBeInViewport({ timeout: 15_000 });
  await expect(riga).toHaveClass(/dash-riga-app-aperta/, { timeout: 5_000 });
  await expect(riga.getByText('Il pulsante Iscriviti è sotto il video.')).toBeVisible();
  await nuova.screenshot({ path: `${SHOTS}/verifica-3031-homenuova.png` });
});

test('home senza conversazioni recenti: la riga dell’Aiuto si apre lo stesso', async ({ app }) => {
  test.setTimeout(120_000);
  const AIUTO = '27eb8cf9-a5c7-4ede-8af6-0b6dac3f900e';
  await semina(app, { chat: AIUTO, app: 'aiuto', ts: giorniFa(12), messaggi: [
    { role: 'user', text: 'Dove sta il tasto per iscrivermi al canale?' },
    { role: 'filo', text: 'Il pulsante Iscriviti è sotto il video.' },
  ] });
  const page = await home(app);
  await modelloFinto(app, vai(AIUTO, 'Eccola.'));
  await chiedi(page, 'apri la conversazione dell’aiuto su youtube');
  const riga = page.locator(`.dash-riga-app[data-chat="${AIUTO}"]`);
  await expect(riga).toHaveClass(/dash-riga-app-aperta/, { timeout: 15_000 });
  await expect(page.getByText('Eccola.')).toHaveCount(1, { timeout: 15_000 });
  await page.waitForTimeout(1500);
  await expect(riga).toBeInViewport();
  await expect(riga.getByText('Il pulsante Iscriviti è sotto il video.')).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/verifica-3031-vuota.png` });
});
