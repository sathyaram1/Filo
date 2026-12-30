// #3452 — i compiti ricorrenti e il cerca bonus dall'app vera: finti sono il modello, il motore di ricerca e il sito
// dell'ente; le pagine del mini server si leggono davvero. Regole:
// patterns/i-compiti-ricorrenti-tornano-solo-col-nuovo.md.

import { test, expect } from './fixtures/electron.mjs';
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { home, modelloFinto, chiedi } from './helpers/chatFinta.mjs';
import { homeIntera } from './helpers/tastiHome.mjs';
import { menuDi, davanti } from './helpers/menuContestuale.mjs';
import { confirmText, clickConfirm } from './helpers/confirm.mjs';

const SHOTS = 'tests/.shots';
mkdirSync(SHOTS, { recursive: true });
const PAGINA = 'filo://ricorrenti/ricorrenti.html';
const INPS = 'https://www.inps.it/assegno-unico';
const SEGRETI = /due bambini|cassiere|fra 10\.000 e 15\.000|12\.300/;

const s = (name, args) => ({ name, args });
const scrive = (titolo, testo, cadenza = 'settimana') => [s('compito', { titolo, testo, cadenza })];

// Il modello risponde per funzione: ogni copione è un elenco di giri; finito, una risposta di solo testo.
async function prepara(app) {
  await homeIntera(app);
  await app.evaluate(async ({ safeStorage }, INPS) => {
    // Il contenitore non ha un portachiavi: uno finto, che sul disco non lascia testo leggibile.
    safeStorage.isEncryptionAvailable = () => true;
    safeStorage.getSelectedStorageBackend = () => 'gnome_libsecret';
    safeStorage.encryptString = (x) => Buffer.from(Buffer.from(String(x)).toString('base64').split('').reverse().join(''));
    safeStorage.decryptString = (b) => Buffer.from(String(b).split('').reverse().join(''), 'base64').toString();

    const T = globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, models: { ...T.models }, modelRegistry: T.registry });
    const g = globalThis.__ric = { copioni: { giro: [], bonus: [], confronto: [], scrittura: [], avvio: [] }, chiamate: [], uscite: [], cerca: [], scarto: 0 };
    const FUNZIONI = [['bonus', 'Cerchi bonus, sussidi'], ['confronto', 'Confronti i requisiti'], ['scrittura', 'tenere d\'occhio qualcosa'], ['avvio', 'preparare la ricerca dei bonus'], ['giro', 'ti ha lasciato un compito']];
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages, tools, signal }) => {
      const base = { provider: attempts[0].provider, model: attempts[0].model, servedBy: 'DeepInfra', usage: { promptTokens: 2000, completionTokens: 50, costUsd: 0.01 } };
      const f = FUNZIONI.find(([, x]) => String(messages[0].content).includes(x));
      if (!f) return { ...base, text: JSON.stringify({ message: '', suggestions: [] }) };
      g.chiamate.push(JSON.parse(JSON.stringify({ funzione: f[0], messages, tools, modelli: attempts.map((a) => a.model), zdr: attempts.every((a) => a.providerRouting?.zdr === true) })));
      let giro = g.copioni[f[0]].shift();
      if (giro && giro.dopo) { await new Promise((r) => setTimeout(r, giro.dopo)); giro = giro.poi; }
      if (giro === 'aspetta') await new Promise((_, no) => signal.addEventListener('abort', () => no(new Error('aborted'))));
      if (giro === 'rotto') throw new Error('rete giù');
      const detto = typeof giro === 'string' ? giro : giro ? '' : 'niente';
      return { ...base, text: detto, toolCalls: Array.isArray(giro) ? giro.map((c, i) => ({ id: `${f[0]}${g.chiamate.length}_${i}`, name: c.name, arguments: JSON.stringify(c.args) })) : [] };
    };

    const L = globalThis.SN_LETTURA_PAGINE._dip;
    const pubblico = L.pubblico;
    L.pubblico = async (h) => (h === 'sito-pubblico.test' ? undefined : pubblico(h));
    const rendi = L.rendi;
    L.rendi = async (url, o) => (url === INPS
      ? { ok: true, url, html: `<html><head><title>Assegno unico</title></head><body><main><h1>Assegno unico</h1><p>${'Spetta a chi ha figli minorenni. '.repeat(12)}</p></main></body></html>` }
      : rendi(url, o));

    // Tutto quello che esce dal processo principale resta scritto, e il motore di ricerca risponde da qui.
    const vero = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      const u = String(url && url.url ? url.url : url);
      let corpo = '';
      try { corpo = init && init.body != null ? (typeof init.body === 'string' ? init.body : Buffer.from(init.body).toString()) : ''; } catch (_) { corpo = '[non leggibile]'; }
      g.uscite.push(`${u}\n${corpo}`);
      if (u.startsWith('https://html.duckduckgo.com/')) {
        const voci = g.cerca.map((x) => `<a rel="nofollow" class="result__a" href="${x}">Una pagina</a><a class="result__snippet" href="x">qualcosa</a>`).join('');
        return new Response(`<html><body>${voci}</body></html>`, { status: 200, headers: { 'content-type': 'text/html' } });
      }
      return vero(url, init);
    };
    const R = globalThis.SN_RIFLESSIONE;
    const ora = () => Date.now() + g.scarto;
    const sera = () => Math.max(ora() + 1000, R.apre(R.giornoDi(ora()), '22:00') + 60000);
    globalThis.SN_RIFLESSIONE_MAIN.imposta({ adesso: sera, fermo: () => 1200, batteria: async () => null });
    globalThis.SN_COMPITI_RICORRENTI_MAIN.imposta({ adesso: ora, stima: async () => 0.01 });
  }, INPS);
}
const copione = (app, funzione, giri) => app.evaluate((_e, { funzione, giri }) => { globalThis.__ric.copioni[funzione].push(...giri); }, { funzione, giri });
const chiamate = (app, funzione) => app.evaluate((_e, f) => globalThis.__ric.chiamate.filter((c) => c.funzione === f), funzione);
const compiti = (app) => app.evaluate(() => globalThis.SN_COMPITI_RICORRENTI_MAIN.tutti());
const dati = (app) => app.evaluate(({ app: a }) => a.getPath('userData'));
async function tema(page, t) {
  await page.evaluate((theme) => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme } }), t);
  await expect(page.locator('html')).toHaveAttribute('data-sn-theme', t);
}
const fatto = (page) => expect(page.locator('.ric-gira')).toHaveCount(0, { timeout: 20_000 });
const compito = (page, nome) => page.locator('.ric-compito', { hasText: nome });
const riga = (page) => page.locator('.dash-riflessione');
async function menuSu(app, page, dove, voce) {
  await davanti(app, page);
  await dove.click({ button: 'right' });
  await expect.poll(() => menuDi(page).scritte()).toContain(voce);
  await menuDi(page).scegli(voce);
}

test('un compito scritto a parole: il giro porta la novità con la fonte in pagina e nella home, il secondo senza niente di nuovo non mostra niente', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await prepara(app);
  const notizia = testServer.html(`<html><head><title>Via Roma chiusa</title></head><body><article><h1>Via Roma chiusa al traffico</h1><p>${'Da lunedì 4 gennaio via Roma è chiusa per lavori. '.repeat(10)}</p></article></body></html>`, { pubblico: true });
  await app.evaluate((_e, u) => { globalThis.__ric.cerca = [u]; }, notizia);

  const t0 = Date.now();
  const page = await openTab(PAGINA);
  await expect(compito(page, 'Bonus che ti spettano')).toBeVisible();
  console.log(`[misura] la pagina Ricorrenti si apre e mostra i compiti in ${Date.now() - t0} ms`);
  await expect(compito(page, 'Bonus che ti spettano')).toContainText('Da avviare');

  await copione(app, 'scrittura', [scrive('Strade chiuse a Torino', 'Cerca le strade che chiudono a Torino, sul sito del comune. È una novità una chiusura annunciata adesso.')]);
  await page.locator('#detto').fill('dimmi ogni settimana quali strade chiudono a Torino');
  await page.locator('#detto').press('Enter');
  await expect(compito(page, 'Strade chiuse a Torino')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#detto')).toHaveValue('');
  await expect(page.locator('.ric-testo')).toContainText('sul sito del comune');
  await expect(page.locator('.ric-cadenze input:checked')).toHaveCount(1);
  await expect(page.locator('.ric-cadenze label', { hasText: 'Ogni settimana' })).toContainText(/al mese/);
  await expect(page.locator('.ric-cadenze label', { hasText: 'Ogni settimana' }).locator('input')).toBeChecked();
  await page.screenshot({ path: `${SHOTS}/ricorrenti-nuovo.png` });

  await copione(app, 'giro', [[s('cerca', { query: 'strade chiuse Torino' })], [s('leggi', { url: notizia })],
    [s('novita', { titolo: 'Via Roma chiude da lunedì', testo: 'Lavori fino a marzo.', perche: 'Hai chiesto le chiusure di Torino.', fonte: notizia, data: '4 gennaio' })]]);
  await page.getByRole('button', { name: 'Lancia adesso' }).click();
  const ris = page.locator('.ric-risultato');
  await expect(ris).toHaveCount(1, { timeout: 30_000 });
  await fatto(page);
  await expect(ris.locator('a.ric-titolo')).toHaveText('Via Roma chiude da lunedì');
  await expect(ris.locator('a.ric-titolo')).toHaveAttribute('href', notizia);
  await expect(ris.locator('.ric-dove')).toHaveText('sito-pubblico.test · 4 gennaio');
  await expect(ris.locator('.ric-perche')).toHaveText('Hai chiesto le chiusure di Torino.');
  // La pagina l'ha letta davvero: il testo del sito è tornato al modello, imbustato.
  const letta = (await chiamate(app, 'giro')).at(-1).messages.filter((m) => m.role === 'tool').map((m) => m.content).join('\n');
  expect(letta).toContain('Da lunedì 4 gennaio via Roma è chiusa');
  await expect(compito(page, 'Strade chiuse')).toContainText(/Oggi: una novità\. Prossima corsa/);
  await expect(compito(page, 'Strade chiuse')).toHaveAttribute('title', /^Ultimo giro: .+ s$/);
  await page.screenshot({ path: `${SHOTS}/ricorrenti-risultato.png` });
  await tema(page, 'dark');
  await page.screenshot({ path: `${SHOTS}/ricorrenti-risultato-scuro.png` });
  await tema(page, 'light');

  await openTab('filo://newtab/');
  const casa = await home(app);
  await expect(riga(casa).locator('.dash-pagine-testo')).toHaveText('Filo ha trovato una novità per «Strade chiuse a Torino»');
  await riga(casa).locator('.dash-pagine-testa').click();
  const voce = riga(casa).locator('.dash-riflessione-voce');
  await expect(voce.locator('a')).toHaveText('Via Roma chiude da lunedì');
  await expect(voce).toContainText('sito-pubblico.test · 4 gennaio');
  await expect(voce).toHaveAttribute('title', /Hai chiesto le chiusure di Torino/);
  await casa.screenshot({ path: `${SHOTS}/ricorrenti-home.png` });
  await tema(casa, 'dark');
  await casa.screenshot({ path: `${SHOTS}/ricorrenti-home-scuro.png` });
  await tema(casa, 'light');
  await voce.locator('a').click();
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().flatMap((w) => (w._filoTabs ? w._filoTabs.tabs.map((t) => t.view.webContents.getURL()) : [])))).toContain(notizia);

  // La settimana dopo il giro lo fa la riflessione: la stessa pagina non è una novità, e non nasce nessuna riga.
  await app.evaluate(() => { globalThis.__ric.scarto = 7 * 86400e3; });
  await copione(app, 'giro', [[s('leggi', { url: notizia })], [s('novita', { titolo: 'Via Roma chiude da lunedì', testo: '', perche: 'x', fonte: notizia })]]);
  const r = await app.evaluate(() => globalThis.SN_RIFLESSIONE_MAIN.controlla());
  expect(r.compiti).toBe('finiti');
  const ultimo = (await compiti(app)).find((c) => c.tipo === 'utente');
  expect([ultimo.ultimo.esito, ultimo.ultimo.nuovi, ultimo.risultati.length]).toEqual(['fatto', 0, 1]);
  await expect(riga(casa)).toHaveCount(1);
  await expect(page.locator('.ric-risultato')).toHaveCount(1);
  await expect(compito(page, 'Strade chiuse')).toContainText(/niente di nuovo/);
});

test('un compito si crea dalla chat, che ne mostra il testo e quanto costa', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await prepara(app);
  const casa = await home(app);
  await modelloFinto(app, [
    { text: '', toolCalls: [{ id: 'c1', name: 'promemoria', arguments: JSON.stringify({ azione: 'ricorrente', operazione: 'crea', titolo: 'Concerti a Torino', testo: 'Cerca i concerti annunciati a Torino.', cadenza: 'settimana' }) }] },
    { text: 'Fatto, ci guardo ogni settimana.' },
  ]);
  await chiedi(casa, 'tienimi aggiornato sui concerti a Torino');
  // Resta e costa: si chiede una volta, col testo e la spesa davanti.
  const chiede = casa.locator('.dash-bubble-filo .dash-action-btn').last();
  await expect(chiede).toContainText(/ogni settimana \(circa .+ al mese\):.*Concerti a Torino/s);
  await casa.screenshot({ path: `${SHOTS}/ricorrenti-chat-chiede.png` });
  await chiede.click();
  await expect.poll(() => confirmText(casa)).toContain('Cerca i concerti annunciati a Torino.');
  await casa.screenshot({ path: `${SHOTS}/ricorrenti-chat-conferma.png` });
  await clickConfirm(casa, 'ok');
  await expect(casa.locator('.dash-bubble', { hasText: 'ci guardo ogni settimana' }).first()).toBeVisible({ timeout: 20_000 });
  await expect.poll(async () => (await compiti(app)).filter((c) => c.tipo === 'utente').map((c) => [c.titolo, c.testo, c.cadenza, c.stato])).toEqual([['Concerti a Torino', 'Cerca i concerti annunciati a Torino.', 'settimana', 'attivo']]);
  await casa.screenshot({ path: `${SHOTS}/ricorrenti-chat.png` });
  const page = await openTab(PAGINA);
  await expect(compito(page, 'Concerti a Torino')).toContainText('Prossima corsa oggi.');
});

test('tasto destro, correzione a parole, sospensione, eliminazione e ritorno; un compito trascinato porta il suo contenuto', async ({ app, openTab, avvisi }) => {
  test.setTimeout(120_000);
  void avvisi;
  await prepara(app);
  await app.evaluate(() => globalThis.SN_COMPITI_RICORRENTI_MAIN.crea({ titolo: 'Concerti', testo: 'Cerca i concerti a Torino.', cadenza: 'settimana' }));
  const page = await openTab(PAGINA);
  const c = compito(page, 'Concerti');
  await davanti(app, page);
  await c.click({ button: 'right' });
  await expect.poll(() => menuDi(page).scritte()).toEqual(expect.arrayContaining(['Lancia adesso', 'Modifica', 'Sospendi', 'Elimina']));
  await menuDi(page).superficie.screenshot({ path: `${SHOTS}/ricorrenti-menu.png` });
  await menuDi(page).scegli('Modifica');

  const correggi = page.locator('#scheda textarea');
  await expect(correggi).toBeFocused();
  // Un guasto non perde le parole.
  await copione(app, 'scrittura', ['rotto']);
  await correggi.fill('anche a Milano, ogni giorno');
  await correggi.press('Enter');
  await expect(page.locator('#errore')).toContainText('Non riuscito');
  await expect(correggi).toHaveValue('anche a Milano, ogni giorno');
  await copione(app, 'scrittura', [scrive('Concerti', 'Cerca i concerti a Torino e a Milano.', 'giorno')]);
  await correggi.press('Enter');
  await expect(page.locator('.ric-testo')).toHaveText('Cerca i concerti a Torino e a Milano.');
  await expect(page.locator('#errore')).toBeHidden();
  await expect(page.locator('.ric-cadenze label', { hasText: 'Ogni giorno' }).locator('input')).toBeChecked();
  await page.getByRole('button', { name: 'Annulla la modifica' }).click();
  await expect(page.locator('.ric-testo')).toHaveText('Cerca i concerti a Torino.');
  await page.locator('.ric-cadenze label', { hasText: 'Ogni mese' }).click();
  await expect.poll(async () => (await compiti(app)).find((x) => x.tipo === 'utente').cadenza).toBe('mese');

  // Mentre gira si ferma, e fermato non conta come giro.
  await copione(app, 'giro', ['aspetta']);
  await menuSu(app, page, c, 'Lancia adesso');
  await page.locator('#scheda').getByRole('button', { name: 'Ferma' }).click();
  await fatto(page);
  await expect(c).toContainText('Prossima corsa oggi.');

  await menuSu(app, page, c, 'Sospendi');
  await expect(c).toContainText('Sospeso.');
  await menuSu(app, page, c, 'Riprendi');
  await expect(c).not.toContainText('Sospeso');

  // Trascinato: il titolo come riferimento e il contenuto dentro.
  const portato = await c.evaluate((n) => {
    const dataTransfer = new DataTransfer();
    n.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer }));
    return Object.fromEntries([...dataTransfer.types].map((t) => [t, dataTransfer.getData(t)]));
  });
  expect(Object.values(portato).join('\n')).toContain('Cerca i concerti a Torino.');
  await openTab('filo://newtab/');
  const casa = await home(app);
  await casa.evaluate((tutto) => {
    const dataTransfer = new DataTransfer();
    for (const [t, v] of Object.entries(tutto)) dataTransfer.setData(t, v);
    const n = document.getElementById('input');
    for (const tipo of ['dragenter', 'dragover', 'drop']) n.dispatchEvent(new DragEvent(tipo, { bubbles: true, cancelable: true, dataTransfer }));
  }, portato);
  await modelloFinto(app, [{ text: 'Letto.' }]);
  await chiedi(casa, 'quanto manca al prossimo giro?');
  await expect(casa.locator('.dash-bubble', { hasText: 'Letto.' }).first()).toBeVisible({ timeout: 20_000 });
  const visto = await app.evaluate(() => JSON.stringify(globalThis.__chatFinta_calls[0]));
  expect(visto).toContain('Cerca i concerti a Torino.');

  await menuSu(app, page, c, 'Elimina');
  await expect(c).toHaveCount(0);
  await expect(page.locator('#eliminati')).toContainText('Concerti');
  await page.locator('#eliminati').getByRole('button', { name: 'Rimetti' }).click();
  await expect(c).toHaveCount(1);
});

test('un giro legge le pagine come le vede chiunque, porta tutte le novità di una pagina, e dice perché si è fermato', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await prepara(app);
  const url = testServer.html(`<html><head><title>Concerti</title></head><body><main><h1>Concerti a Torino</h1><p>${'Il 3 marzo suona A, il 4 marzo suona B, il 5 marzo suona C. '.repeat(8)}</p><p id="c"></p></main>
<script>document.getElementById('c').textContent = 'Biscotto: ' + (document.cookie || 'nessuno');</script></body></html>`, { pubblico: true });
  // Il caso peggiore: accessi concessi alle letture della chat, un login su quel sito, e la pagina aperta in una scheda.
  await app.evaluate(async ({ session }, origin) => {
    await globalThis.SN_STORAGE.updateSettings({ letturaPagineAccessi: 'con' });
    await session.defaultSession.cookies.set({ url: origin, name: 'login', value: 'UTENTE_LOGGATO' });
    await globalThis.SN_COMPITI_RICORRENTI_MAIN.crea({ titolo: 'Concerti a Torino', testo: 'Cerca i concerti annunciati a Torino.', cadenza: 'settimana' });
  }, testServer.originPubblico);
  const scheda = await openTab(url);
  await expect(scheda.locator('#c')).toContainText('UTENTE_LOGGATO');
  const page = await openTab(PAGINA);
  await compito(page, 'Concerti').click();
  const nov = (titolo) => s('novita', { titolo, testo: 'Al palazzetto.', perche: 'Hai chiesto i concerti.', fonte: url });
  await copione(app, 'giro', [[s('leggi', { url })], [nov('A suona il 3 marzo'), nov('B suona il 4 marzo'), nov('C suona il 5 marzo')]]);
  await page.getByRole('button', { name: 'Lancia adesso' }).click();
  await expect(page.locator('.ric-risultato')).toHaveCount(3, { timeout: 30_000 });
  await fatto(page);
  await expect(page.locator('.ric-risultati')).not.toContainText('Cosa è cambiato');
  const letto = (await chiamate(app, 'giro')).at(-1).messages.filter((m) => m.role === 'tool').map((m) => m.content).join('\n');
  expect(letto).toContain('Biscotto: nessuno');
  expect(letto).not.toContain('UTENTE_LOGGATO');

  // Troppi passaggi non è troppa spesa.
  await copione(app, 'giro', Array.from({ length: 16 }, () => [s('cerca', { query: 'concerti' })]));
  await page.getByRole('button', { name: 'Lancia adesso' }).click();
  await expect(compito(page, 'Concerti')).toContainText('niente di nuovo, fermato dopo troppi passaggi', { timeout: 40_000 });

  // Con la riflessione spenta la pagina non promette corse.
  await expect(compito(page, 'Concerti')).toContainText('Prossima corsa');
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.updateSettings({ riflessione: { ...(await globalThis.SN_STORAGE.getSettings()).riflessione, acceso: false } });
    await globalThis.SN_COMPITI_RICORRENTI_MAIN.crea({ titolo: 'Treni', testo: 'Cerca gli scioperi.', cadenza: 'settimana' });
  });
  await expect(page.locator('#spenta')).toBeVisible();
  await compito(page, 'Treni').click();
  await expect(compito(page, 'Concerti')).not.toContainText('Prossima corsa');
  await expect(page.locator('#scheda')).not.toContainText('parte da solo');
  await page.screenshot({ path: `${SHOTS}/ricorrenti-spenta.png` });
});

test('con venti compiti il clic sull’ultimo ne mostra la scheda, le cadenze si cambiano da tastiera, e chi chiede i bonus nella casella arriva al cerca bonus', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await prepara(app);
  await app.evaluate(async () => { for (let i = 1; i <= 20; i++) await globalThis.SN_COMPITI_RICORRENTI_MAIN.crea({ titolo: `Compito numero ${i}`, testo: 'Cerca.', cadenza: 'giorno' }); });
  const page = await openTab(PAGINA);
  const titolo = page.locator('#scheda h2');
  await compito(page, 'Compito numero 20').click();
  await expect(titolo).toHaveText('Compito numero 20');
  await expect(titolo).toBeInViewport();
  await page.screenshot({ path: `${SHOTS}/ricorrenti-tanti.png` });

  await page.locator('.ric-cadenze input').first().focus();
  for (const [nome, id] of [['Ogni settimana', 'settimana'], ['Ogni mese', 'mese']]) {
    await page.keyboard.press('ArrowRight');
    await expect.poll(async () => (await compiti(app)).find((c) => c.titolo === 'Compito numero 20').cadenza).toBe(id);
    await expect(page.locator('.ric-cadenze label', { hasText: nome }).locator('input')).toBeFocused();
  }

  // Stretta, la scheda sta sotto l'elenco.
  await page.setViewportSize({ width: 700, height: 700 });
  await compito(page, 'Compito numero 15').click();
  await expect(titolo).toHaveText('Compito numero 15');
  await expect(titolo).toBeInViewport();

  // Le parole passano nella casella dei bonus e aspettano: prima si legge cosa ne fa Filo.
  await copione(app, 'scrittura', [[s('cerca_bonus', {})]]);
  await page.locator('#detto').fill('dimmi i bonus che mi spettano: ISEE 12.300 e un figlio disabile');
  await page.locator('#detto').press('Enter');
  await expect(page.locator('#bonusDetto')).toHaveValue('dimmi i bonus che mi spettano: ISEE 12.300 e un figlio disabile');
  await expect(page.locator('#detto')).toHaveValue('');
  expect(await chiamate(app, 'avvio')).toHaveLength(0);
  expect((await compiti(app)).filter((c) => c.tipo === 'utente')).toHaveLength(20);
});

test('i dati dei bonus: quello che è scritto conta anche senza Invio, cancellati non tornano, ed eliminare chiede prima', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await prepara(app);
  const page = await openTab(`${PAGINA}#bonus`);
  const casella = page.locator('#bonusDetto');
  const errore = page.locator('.ric-chat .ric-errore');

  // Cancellati mentre Filo risponde: la risposta che arriva dopo non li riporta.
  await copione(app, 'avvio', [[s('profilo', { comune: 'Torino' })], 'Segnato.', { dopo: 1500, poi: [s('profilo', { disabilita: 'un figlio' })] }, 'Anche questo.']);
  await casella.fill('vivo a Torino');
  await casella.press('Enter');
  await expect(page.locator('.ric-dato')).toHaveCount(1);
  await casella.fill('mio figlio ha una disabilità');
  await casella.press('Enter');
  await page.getByRole('button', { name: 'Cancella i miei dati' }).click();
  await clickConfirm(page, 'ok');
  await expect(page.locator('.ric-dato')).toHaveCount(0);
  await page.waitForTimeout(2000);
  await expect(page.locator('.ric-dato')).toHaveCount(0);
  await expect(page.locator('.ric-chat [data-di]')).toHaveCount(0);
  await expect(errore).toHaveCount(0);
  expect(existsSync(join(await dati(app), 'profilo-bonus.bin'))).toBe(false);

  // Eliminare con dei dati dentro li cancella: si chiede.
  await app.evaluate(() => { globalThis.__ric.copioni.avvio.length = 0; });
  await copione(app, 'avvio', [[s('profilo', { comune: 'Torino' })], 'Segnato.']);
  await casella.fill('vivo a Torino');
  await casella.press('Enter');
  await expect(page.locator('.ric-dato')).toHaveCount(1);
  await menuSu(app, page, compito(page, 'Bonus'), 'Elimina');
  await expect.poll(() => confirmText(page)).toContain('Cancella per sempre anche i dati');
  await clickConfirm(page, 'cancel');
  await expect(page.locator('.ric-dato')).toHaveCount(1);

  // Se Filo non riesce a leggerlo la ricerca non parte senza, e le parole restano; al secondo tentativo partono coi dati.
  await copione(app, 'avvio', ['rotto', [s('profilo', { famiglia: 'due bambini piccoli' })], 'Segnato.']);
  await casella.fill('due bambini piccoli');
  await page.getByRole('button', { name: 'Comincia a cercare' }).click();
  await expect(errore).toContainText('Non riuscito');
  await expect(casella).toHaveValue('due bambini piccoli');
  await expect(compito(page, 'Bonus')).toContainText('Da avviare');
  await page.getByRole('button', { name: 'Comincia a cercare' }).click();
  await expect(page.locator('.ric-dato', { hasText: 'due bambini piccoli' })).toHaveCount(1);
  await expect(compito(page, 'Bonus')).toContainText(/Oggi: niente di nuovo/, { timeout: 30_000 });
});

test('chi usa un modello venduto solo da chi lo fa: i dati dei bonus vanno a un altro dei suoi, o Filo dice che nessuno va bene', async ({ app, openTab }) => {
  await prepara(app);
  const modelli = (quali) => app.evaluate(async (_e, quali) => {
    const { models } = globalThis.SN_TEST_MODELS;
    const A = globalThis.SN_CONST.ACTIONS;
    await globalThis.SN_STORAGE.updateSettings({ models: quali === 'tutti' ? Object.fromEntries(Object.keys(models).map((k) => [k, 'claude'])) : { ...models, [A.COMPITO_RICORRENTE]: 'claude' } });
  }, quali);
  const page = await openTab(`${PAGINA}#bonus`);
  const manda = async (x) => { await page.locator('#bonusDetto').fill(x); await page.locator('#bonusDetto').press('Enter'); };
  await modelli('uno');
  await copione(app, 'avvio', ['Dove vivi?']);
  await manda('ciao');
  await expect(page.locator('.ric-chat [data-di="assistant"]')).toHaveText('Dove vivi?');
  const [c] = await chiamate(app, 'avvio');
  expect(c.zdr).toBe(true);
  expect(c.modelli.join()).not.toContain('anthropic/');
  await modelli('tutti');
  await manda('vivo a Torino');
  await expect(page.locator('.ric-chat .ric-errore')).toContainText('Nessuno dei modelli impostati è venduto da chi si impegna a non conservare i dati');
  expect(await chiamate(app, 'avvio')).toHaveLength(1);
});

test('il cerca bonus: la chat spiega perché, il profilo sta cifrato e non esce verso Filo né in un feedback, e cancellarlo toglie tutto', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  await prepara(app);
  await app.evaluate((_e, u) => {
    globalThis.__ric.cerca = [u];
    globalThis.__feedback = [];
    globalThis.SN_FEEDBACK.submit = async (p) => { globalThis.__feedback.push(JSON.parse(JSON.stringify(p))); return { id: 'fb-1', seq: 1, failed: [] }; };
  }, INPS);
  const page = await openTab(`${PAGINA}#bonus`);
  const uscitePagine = [];
  page.context().on('request', (r) => { if (!r.url().startsWith('filo:')) uscitePagine.push(`${r.url()}\n${r.postData() || ''}`); });

  const chat = page.locator('.ric-chat');
  await expect(chat).toContainText('la fascia, non il documento');
  await expect(chat).toContainText('Ogni dato è facoltativo: con meno dati ti mostro più bonus in dubbio');
  await expect(page.locator('.ric-cadenze label', { hasText: 'Ogni settimana' }).locator('input')).toBeChecked();
  await page.screenshot({ path: `${SHOTS}/ricorrenti-bonus-avvio.png`, fullPage: true });

  await copione(app, 'avvio', [[s('profilo', { comune: 'Torino', regione: 'Piemonte', isee: 'fra 10.000 e 15.000 €', famiglia: 'due bambini piccoli', lavoro: 'cassiere' })], 'Segnato. C’è altro?']);
  await page.locator('#bonusDetto').fill('vivo a Torino, ISEE 12.300, due bambini piccoli, faccio il cassiere');
  await page.locator('#bonusDetto').press('Enter');
  await expect(chat.locator('[data-di="assistant"]')).toHaveText('Segnato. C’è altro?');
  await expect(page.locator('.ric-dato')).toHaveCount(5);
  await page.screenshot({ path: `${SHOTS}/ricorrenti-bonus-dati.png`, fullPage: true });

  await copione(app, 'bonus', [[s('cerca', { query: 'bonus figli Torino' })], [s('leggi', { url: INPS })], [
    s('bonus', { titolo: 'Assegno unico', cosa: 'Un assegno ogni mese per ogni figlio.', ente: 'INPS', fonte: INPS, requisiti: ['Avere figli minorenni'], isee_massimo: 40000, importo: 'da 57 a 199 € al mese', scadenza: '28 febbraio', serve: 'SPID' }),
    s('bonus', { titolo: 'Bonus nido', cosa: 'Rimborsa la retta.', ente: 'Comune di Torino', fonte: INPS, requisiti: ['Avere figli sotto i tre anni', 'Residenza in Italia da due anni'] })]]);
  await copione(app, 'confronto', [[s('valuta', { bonus: 0, requisiti: [{ i: 0, esito: 'si', campo: 'famiglia' }] }), s('valuta', { bonus: 1, requisiti: [{ i: 0, esito: 'non_so' }, { i: 1, esito: 'non_so' }] })]]);
  await page.getByRole('button', { name: 'Comincia a cercare' }).click();
  await expect(page.locator('.ric-risultato')).toHaveCount(2, { timeout: 30_000 });
  await fatto(page);
  const unico = page.locator('.ric-risultato', { hasText: 'Assegno unico' });
  await expect(unico.locator('.ric-spetta')).toContainText('Ti spetta');
  await expect(unico).toContainText('Importo: da 57 a 199 € al mese. Scadenza: 28 febbraio.');
  await expect(unico).toContainText('ISEE fino a 40.000 €');
  await expect(unico).toContainText('Per chiederlo serve: SPID');
  await expect(unico.locator('a.ric-titolo')).toHaveAttribute('href', INPS);
  await expect(page.locator('.ric-risultato', { hasText: 'Bonus nido' }).locator('.ric-forse')).toHaveText('Potrebbe spettarti, manca da verificare: Avere figli sotto i tre anni; Residenza in Italia da due anni.');
  await page.screenshot({ path: `${SHOTS}/ricorrenti-bonus.png`, fullPage: true });
  await tema(page, 'dark');
  await page.screenshot({ path: `${SHOTS}/ricorrenti-bonus-scuro.png`, fullPage: true });
  await tema(page, 'light');

  // Ogni chiamata a chi non conserva; la ricerca non vede i dati, il confronto sì e senza web.
  for (const f of ['avvio', 'bonus', 'confronto']) for (const c of await chiamate(app, f)) expect(c.zdr, f).toBe(true);
  expect(JSON.stringify(await chiamate(app, 'bonus'))).not.toMatch(SEGRETI);
  const [confronto] = await chiamate(app, 'confronto');
  expect(JSON.stringify(confronto.messages)).toContain('fra 10.000 e 15.000 €');
  expect(JSON.stringify(confronto.messages)).not.toContain('12.300');

  // Sul disco il file c'è, e nessun file dei dati di Filo ha i dati in chiaro.
  const cartella = await dati(app);
  const file = join(cartella, 'profilo-bonus.bin');
  await expect.poll(() => existsSync(file)).toBe(true);
  const inChiaro = readdirSync(cartella, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
    .filter((f) => { try { return SEGRETI.test(readFileSync(join(f.parentPath || f.path, f.name), 'latin1')); } catch (_) { return false; } }).map((f) => f.name);
  expect(inChiaro).toEqual([]);

  // La foto che un modello o un feedback prendono di questa pagina copre i dati: uguale con dati diversi sotto.
  const foto = () => app.evaluate(async ({ BrowserWindow }, file) => {
    const F = process.mainModule.require(file);
    const t = BrowserWindow.getAllWindows().flatMap((w) => (w._filoTabs ? w._filoTabs.tabs : [])).find((x) => x.view.webContents.getURL().includes('ricorrenti'));
    const r = await F.fotoPerSegnalazione(t.view.webContents);
    return { ok: r.ok, coperta: r.ok && r.img.toDataURL(), piena: r.piena && r.piena.toDataURL() };
  }, fileURLToPath(new URL('../src/main/services/fotoDellaPagina.js', import.meta.url)));
  await davanti(app, page);
  await page.locator('.ric-dati').first().scrollIntoViewIfNeeded();
  await page.mouse.move(2, 2);
  // Ferma lo scorrimento e le dissolvenze: due foto di fila uguali.
  let prima = null;
  await expect.poll(async () => { const f = await foto(); const ferma = f.ok && !!prima && prima.piena === f.piena; prima = f; return ferma; }).toBe(true);
  // Stessa larghezza, così cambia solo ciò che sta sotto la copertura.
  await page.locator('.ric-dato').first().evaluate((n) => { n.style.width = `${n.offsetWidth}px`; n.childNodes[1].textContent = 'Lucca'; });
  let dopo = null;
  await expect.poll(async () => { dopo = await foto(); return dopo.piena === prima.piena; }, { message: 'sullo schermo il dato è cambiato' }).toBe(false);
  expect(dopo.coperta === prima.coperta, 'nella foto no').toBe(true);
  // Anche l'ente di un bonus dice dove vive.
  prima = dopo;
  await page.locator('.ric-risultato', { hasText: 'Bonus nido' }).locator('.ric-dove').evaluate((n) => { n.textContent = n.textContent.replace('Torino', 'Milano'); });
  await expect.poll(async () => { dopo = await foto(); return dopo.piena === prima.piena; }, { message: 'sullo schermo l’ente è cambiato' }).toBe(false);
  expect(dopo.coperta === prima.coperta, 'nella foto l’ente non si legge').toBe(true);

  // Un feedback mandato subito dopo, da questa pagina.
  await page.evaluate(() => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.SUBMIT_FEEDBACK, payload: { text: 'La pagina dei bonus è lenta' } }));
  await expect.poll(() => app.evaluate(() => globalThis.__feedback.length)).toBe(1);
  const mandato = await app.evaluate(() => JSON.stringify(globalThis.__feedback));
  expect(mandato).toContain('La pagina dei bonus è lenta');
  expect(mandato).not.toMatch(/due bambini|cassiere|fra 10\.000|Assegno unico|Torino/);

  // Niente dei dati in ciò che è uscito dal computer: comune e regione solo verso il motore di ricerca.
  const uscite = [...(await app.evaluate(() => globalThis.__ric.uscite)), ...uscitePagine];
  expect(uscite.some((u) => u.startsWith('https://html.duckduckgo.com/')), 'la rete si guarda davvero').toBe(true);
  for (const u of uscite) expect(u).not.toMatch(SEGRETI);
  for (const u of uscite.filter((x) => !x.startsWith('https://html.duckduckgo.com/'))) expect(u).not.toMatch(/Torino|Piemonte/);

  // Nella home solo quanti.
  await openTab('filo://newtab/');
  const casa = await home(app);
  await expect(riga(casa).locator('.dash-pagine-testo')).toHaveText('Filo ha trovato 2 bonus da guardare');

  await davanti(app, page);
  await page.getByRole('button', { name: 'Cancella i miei dati' }).click();
  await clickConfirm(page, 'ok');
  await expect(page.locator('.ric-risultato')).toHaveCount(0);
  await expect(page.locator('.ric-dato')).toHaveCount(0);
  await expect(chat.locator('[data-di="user"]')).toHaveCount(0);
  await expect(compito(page, 'Bonus che ti spettano')).toContainText('Da avviare');
  expect(existsSync(file)).toBe(false);
  await expect(riga(casa)).toHaveCount(0);
});
