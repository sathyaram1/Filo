// #3031 — filo(vai): chiesto a parole, Filo porta la home al punto del filo dove sta una conversazione e la apre, come
// «Vai a questo punto del filo» del campo di ricerca: anche una riga dell'Aiuto vecchia, fuori dal pezzo caricato.
// Chiesto da un'altra pagina di Filo apre una home nuova su quel punto; nascosta o inesistente, non si muove niente.
import { test, expect } from './fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { home, modelloFinto, chiamateAlModello, chiedi } from './helpers/chatFinta.mjs';

const SHOTS = 'tests/.shots';
const giorniFa = (g) => new Date(Date.now() - g * 86_400_000).toISOString();

// Una conversazione scritta nel filo come la scrivono la home o le app, all'ora data; `app` per una riga delle app.
async function semina(app, { chat, ts, messaggi, app: nomeApp = null, nascosta = false }) {
  await app.evaluate(async (_e, { chat, ts, messaggi, nomeApp, nascosta }) => {
    const T = globalThis.SN_FILO_EVENTI.TIPI;
    await globalThis.SN_IL_FILO.transazione(async (t) => {
      const passo = (k) => new Date(Date.parse(ts) + k * 1000).toISOString();
      const apertura = nomeApp ? { chat, app: nomeApp, rif: 'https://www.youtube.com/', soggetto: 'YouTube' } : { chat };
      await t.scrivi([
        t.evento(T.CHAT_APERTA, apertura, { autore: 'utente', ts: passo(0) }),
        ...messaggi.map((m, k) => t.evento(T.MESSAGGIO, {
          chat, msg: { role: m.role, text: m.text, ...(nomeApp && m.role === 'filo' ? { esterno: globalThis.SN_CONVERSAZIONI_APP.ESTERNO[nomeApp] } : {}) },
        }, { autore: m.role === 'user' ? 'utente' : 'filo', ts: passo(k + 1) })),
        ...(nascosta ? [t.evento(T.CHAT_NASCOSTA, { chat, nascosta: true }, { autore: 'utente', ts: passo(messaggi.length + 1) })] : []),
      ]);
    });
  }, { chat, ts, messaggi, nomeApp, nascosta });
}

// Abbastanza messaggi recenti da lasciare fuori dal primo pezzo della home tutto quello che è più vecchio.
const recenti = (n) => Array.from({ length: n }, (_, k) => ({ role: k % 2 ? 'filo' : 'user', text: `Messaggio recente numero ${k}` }));

const AIUTO = '27eb8cf9-a5c7-4ede-8af6-0b6dac3f900e';

test('«portami alla chat dell’Aiuto su YouTube» porta la home alla riga, anche fuori dal pezzo caricato, e la apre', async ({ app }) => {
  test.setTimeout(120_000);
  await semina(app, { chat: AIUTO, app: 'aiuto', ts: giorniFa(12), messaggi: [
    { role: 'user', text: 'Dove sta il tasto per iscrivermi al canale?' },
    { role: 'filo', text: 'Il pulsante Iscriviti è sotto il video, a destra del nome del canale.' },
  ] });
  await semina(app, { chat: 'c-recente', ts: giorniFa(1), messaggi: recenti(90) });
  const page = await home(app);
  const riga = page.locator(`.dash-riga-app[data-chat="${AIUTO}"]`);
  await expect(page.locator('.dash-bubble', { hasText: 'Messaggio recente numero 89' })).toBeVisible({ timeout: 15_000 });
  // Senza filo(vai) la riga non c'è: sta più su del pezzo che la home carica.
  await expect(riga).toHaveCount(0);

  await modelloFinto(app, [
    { toolCalls: [{ id: 'v1', name: 'filo', arguments: JSON.stringify({ azione: 'vai', id: AIUTO }) }] },
    { text: 'Eccola.' },
  ]);
  const t0 = Date.now();
  await chiedi(page, 'portami alla conversazione dell’Aiuto su YouTube e aprila');
  await expect(riga).toHaveClass(/dash-riga-app-aperta/, { timeout: 15_000 });
  const ms = Date.now() - t0;
  test.info().annotations.push({ type: 'attesa', description: `dalla richiesta alla riga aperta: ${ms} ms (modello finto)` });
  await expect(riga).toBeInViewport();
  await expect(riga.getByText('Il pulsante Iscriviti è sotto il video')).toBeVisible();
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/chat-vai-alla-chat-aiuto.png` });

  // Il modello sa che è andata, e non deve rileggerla per raccontarla.
  await expect.poll(async () => JSON.stringify(await chiamateAlModello(app)), { timeout: 10_000 }).toContain('La home è andata al punto del filo');
});

test('da fuori dalla home si apre una home nuova su quel punto; nascosta o inesistente non si muove niente', async ({ app }) => {
  test.setTimeout(120_000);
  await semina(app, { chat: 'c-pane', ts: giorniFa(20), messaggi: [
    { role: 'user', text: 'Come si fa il pane con la pasta madre?' },
    { role: 'filo', text: 'Rinfresca la pasta madre la sera prima.' },
  ] });
  await semina(app, { chat: 'c-segreta', ts: giorniFa(15), nascosta: true, messaggi: [{ role: 'user', text: 'Una cosa nascosta' }] });
  await semina(app, { chat: 'c-recente', ts: giorniFa(1), messaggi: recenti(90) });
  await home(app);

  const vai = (id) => app.evaluate((_e, x) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'VAI_ALLA_CHAT', id: x }), id);
  const schedeHome = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
    .flatMap((w) => (w._filoTabs ? w._filoTabs.tabs : [])).filter((t) => String(t.url).startsWith('filo://newtab')).length);
  const prima = await schedeHome();

  expect((await vai('non-esiste')).output).toEqual({ trovata: false });
  expect((await vai('c-segreta')).output).toEqual({ nascosta: true });
  expect(await schedeHome()).toBe(prima);

  const r = await vai('c-pane');
  expect(r.executed).toBe(true);
  expect(r.output).toEqual({ aperta: true, homeNuova: true });
  await expect.poll(schedeHome).toBe(prima + 1);
  const nuova = await home(app);
  expect(nuova.url()).toContain('evento=c-pane');
  const bolla = nuova.locator('.dash-bubble[data-chat="c-pane"]', { hasText: 'Come si fa il pane' });
  await expect(bolla).toBeInViewport({ timeout: 15_000 });
});
