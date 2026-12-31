// #535 giro 1: ciò che resta storto del giro della posta, dal punto di vista di chi guarda la home.
import { test, expect } from '../../fixtures/electron.mjs';
import { modello, gmailDietro } from '../../helpers/postaInChat.mjs';

const mail = (n, extra = {}) => ({
  id: `n${n}`, da: `Mittente ${n}`, indirizzo: `m${n}@x.it`, oggetto: `Oggetto ${n}`, nuovo: true,
  data: `dom 4 ott 2026, 08:${String(n).padStart(2, '0')}`, breve: '08:00', testo: `Testo ${n}`, ...extra,
});

// `proposte`: chiamate in più del compito; senza `chiama` il giro usa la strada vera verso il servizio.
async function giroFinto(app, { classe = 'personale', proposte = [], vero = false } = {}) {
  await app.evaluate((_e, o) => {
    globalThis.__adesso = Date.parse('2026-10-04T12:00:00');
    globalThis.SN_POSTA_GIRO_MAIN.imposta({
      adesso: () => globalThis.__adesso,
      attendi: async () => {},
      ...(o.vero ? {} : {
        chiama: async ({ messages }) => {
          const ogg = (messages[1].content.match(/Oggetto: (.*)/) || [])[1] || '?';
          return { text: '', toolCalls: messages.some((m) => m.role === 'assistant') ? [] : [
            { name: 'posta_letta', arguments: JSON.stringify({ riassunto: `Riassunto di ${ogg}`, fatti: [] }) },
            { name: 'avvisa', arguments: JSON.stringify({ cosa: `Avviso ${ogg}`, serve: '', classe: o.classe }) },
            ...o.proposte.map((a) => ({ name: a.name, arguments: JSON.stringify(a.a) })),
          ] };
        },
      }),
    });
  }, { classe, proposte, vero });
}
const giro = (app) => app.evaluate(async () => { const G = globalThis.SN_POSTA_GIRO_MAIN; await G.giro(); return G.finito(); });
const avvia = (app) => app.evaluate(async () => { const G = globalThis.SN_POSTA_GIRO_MAIN; await G.controlla(); return G.finito(); });
const carte = (page) => page.locator('.dash-carta[data-chiave^="posta:"]');

test('r1 otto newsletter lasciate lì per dieci giorni: la nona non si propone, e Filo lo dice', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(150_000);
  await modello(app, [{ text: 'ok' }]);
  await giroFinto(app, { classe: 'newsletter' });
  const { page } = await gmailDietro(app, shell, openTab, testServer, { posta: Array.from({ length: 8 }, (_, i) => mail(i)) });
  await avvia(app);
  await expect(carte(page).filter({ hasText: 'Avviso Oggetto 7' })).toBeVisible({ timeout: 15_000 });
  await app.evaluate(async ({ webContents }, m) => {
    globalThis.__adesso += 10 * 86400e3;
    // Alla posta della copia e della scheda si aggiunge la nona, arrivata dieci giorni dopo.
    const copia = globalThis.SN_POSTA_GIRO_MAIN._dip.copia;
    globalThis.SN_POSTA_GIRO_MAIN.imposta({ copia: {
      ...copia,
      elenca: async () => ({ righe: [{ firma: m.oggetto, mittente: m.da, indirizzi: [m.indirizzo], oggetto: m.oggetto, data: m.data, nuovo: true }], intero: true }),
      leggi: async () => ({ oggetto: m.oggetto, account: '', messaggi: [{ mittente: m.da, indirizzo: m.indirizzo, data: m.data, testo: m.testo }] }),
    } });
  }, mail(9, { data: 'mer 14 ott 2026, 08:00' }));
  await giro(app);
  await expect(carte(page).filter({ hasText: 'Non ti segnalo più le newsletter' })).toBeVisible({ timeout: 15_000 });
  await expect(carte(page).filter({ hasText: 'Avviso Oggetto 9' })).toHaveCount(0);
});

test('r2 la proposta dice che cosa farebbe: il giorno e l\'ora dell\'evento, il testo dell\'appunto, la durata del timer', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(150_000);
  await modello(app, [{ text: 'ok' }]);
  await giroFinto(app, { proposte: [
    { name: 'promemoria', a: { azione: 'evento', titolo: 'Visita', data: '2026-10-21', ora: '15:45' } },
    { name: 'file', a: { azione: 'appunto', testo: 'Bonifico a IBAN di prova', contesto: 'visita' } },
    { name: 'promemoria', a: { azione: 'timer', secondi: 600, etichetta: 'Forno' } },
  ] });
  const { page } = await gmailDietro(app, shell, openTab, testServer, { posta: [mail(1)] });
  await avvia(app);
  const carta = carte(page).filter({ hasText: 'Ti propongo' });
  const detto = () => carta.evaluate((el) => [el.innerText, el.title, ...[...el.querySelectorAll('[title]')].map((x) => x.title)].join('\n'));
  await expect(carta).toContainText('Visita', { timeout: 15_000 });
  const evento = await detto();
  await carta.getByRole('button', { name: 'No, grazie' }).click();
  await expect(carta).toContainText('appunto');
  const appunto = await detto();
  await carta.getByRole('button', { name: 'No, grazie' }).click();
  await expect(carta).toContainText('Forno');
  const timer = await detto();
  expect.soft(evento).toMatch(/21/);
  expect.soft(evento).toContain('15:45');
  expect.soft(appunto).toContain('Bonifico');
  expect.soft(timer).toMatch(/10 min/);
});

test('r3 due mail diverse con lo stesso mittente, oggetto e minuto si leggono tutte e due', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(150_000);
  await modello(app, [{ text: 'ok' }]);
  await giroFinto(app);
  const pari = { da: 'Banca', indirizzo: 'avvisi@banca.it', oggetto: 'Pagamento eseguito', data: 'dom 4 ott 2026, 10:04' };
  const { page } = await gmailDietro(app, shell, openTab, testServer, { posta: [mail(1, { ...pari, testo: 'Pagati 10 euro' }), mail(2, { ...pari, testo: 'Pagati 900 euro' })] });
  await avvia(app);
  await expect(carte(page).first()).toBeVisible({ timeout: 15_000 });
  const r = await page.evaluate(() => chrome.runtime.sendMessage({ type: globalThis.SN_MSG.MSG.POSTA, cosa: 'pagina' }));
  expect(r.voci.length).toBe(2);
});

for (const [stato, messaggio, no, si] of [
  [402, 'Insufficient credits', /limite di questa settimana/i, /credit|conto|saldo/i],
  [401, 'User not found.', /capirla/i, /chiave|accesso/i],
  [503, 'Service unavailable', /capirla/i, /servizio|risponde|modell/i],
]) {
  test(`r4 il servizio risponde ${stato}: il giro si ferma e dice la causa vera`, async ({ app, shell, openTab, testServer }) => {
    test.setTimeout(150_000);
    await modello(app, [{ text: 'ok' }]);
    await giroFinto(app, { vero: true });
    await app.evaluate((_e, [s, m]) => {
      const vero = globalThis.fetch;
      globalThis.fetch = async (u, i) => (/openrouter\.ai.*chat\/completions/.test(String((u && u.url) || u))
        ? new Response(JSON.stringify({ error: { code: s, message: m } }), { status: s, headers: { 'content-type': 'application/json' } }) : vero(u, i));
    }, [stato, messaggio]);
    const { page } = await gmailDietro(app, shell, openTab, testServer, { posta: [mail(1), mail(2), mail(3)] });
    await avvia(app);
    const conto = carte(page).filter({ hasText: 'Lettura della posta' });
    await expect(conto).toContainText(/fallit|fermo/, { timeout: 20_000 });
    const detto = await conto.evaluate((el) => [el.innerText, el.title, ...[...el.querySelectorAll('[title]')].map((x) => x.title)].join('\n'));
    expect(detto).not.toMatch(no);
    expect(detto).toMatch(si);
  });
}
