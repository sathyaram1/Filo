// #1692 — la conversazione della home: chiuderla non butta la bozza, il cursore resta nella casella, più schede home
// continuano la stessa, «Copia il testo» della ricerca copia il messaggio intero, la conversazione di un'altra app
// riaperta arriva al modello a ogni età, /home mostra quello che mostra la home ricaricata, una barra sola.
import { test, expect } from './fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { home, modelloFinto, chiamateAlModello, ripristina, chiedi } from './helpers/chatFinta.mjs';
import { htmlNegliAppunti } from './helpers/cronologiaAppunti.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { campoRicerca, homeIntera } from './helpers/tastiHome.mjs';

const SHOTS = 'tests/.shots';
const GIA_QUI = [
  { toolCalls: [{ id: 'h1', name: 'COMANDO_FINESTRA', arguments: '{"comando":"home"}' }] },
  { text: 'Sei già qui, nella home.' },
];

const chatDi = (app, testo) => app.evaluate(async (_e, t) => (await globalThis.SN_IL_FILO.chats())
  .filter((c) => !c.app && c.messages.some((m) => m.text === t)).map((c) => c.id), testo);
const finita = (app, id) => app.evaluate(async (_e, x) => !!(await globalThis.SN_IL_FILO.chats()).find((c) => c.id === x)?.finita, id);

// Una conversazione dell'Editor scritta nel filo come la scrive l'app, all'ora data.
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

// La home numero `i` torna davanti: nella finestra parcheggiata dei test il cambio di visibilità si annuncia a mano.
async function davanti(shell, page, i) {
  await shell.evaluate(async (k) => {
    const s = await window.filoShell.tabs.snapshot();
    const t = s.tabs.filter((x) => String(x.url).startsWith('filo://newtab'))[k];
    await window.filoShell.tabs.activate(t.id);
  }, i);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
}

test('#1204.6 chiudere la conversazione col bottone o con la spunta dell’appunto lascia la bozza nella casella', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await modelloFinto(app, GIA_QUI);
  await chiedi(page, 'portami alla home');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Sei già qui' })).toBeVisible({ timeout: 10_000 });
  await page.locator('#input').fill('e domani che tempo fa?');
  await page.locator('.dash-action-btn', { hasText: 'Chiudi la conversazione' }).click();
  await expect(page.locator('.dash-action-btn', { hasText: 'Conversazione chiusa' })).toBeDisabled();
  const [chiusa] = await chatDi(app, 'portami alla home');
  await expect.poll(() => finita(app, chiusa)).toBe(true);
  await expect(page.locator('#input')).toHaveValue('e domani che tempo fa?');
  await expect(page.locator('#input')).toBeFocused();
  await ripristina(app);

  await page.locator('#input').fill('');
  await modelloFinto(app, [{ text: 'Segnato.', toolCalls: [{ id: 'a1', name: 'SALVA_APPUNTO', arguments: '{"testo":"comprare il latte","contesto":"spesa"}' }] }, { text: '' }]);
  await chiedi(page, 'segnati di comprare il latte');
  const spunta = page.locator('.dash-bubble-filo .dash-action-btn[title="Chiudi la conversazione"]');
  await expect(spunta).toHaveCount(1, { timeout: 10_000 });
  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  await page.locator('#input').fill('anche il pane');
  await spunta.click();
  const [dellAppunto] = await chatDi(app, 'segnati di comprare il latte');
  await expect.poll(() => finita(app, dellAppunto)).toBe(true);
  await expect(page.locator('#input')).toHaveValue('anche il pane');
  await ripristina(app);

  // /clear chiude anche lui, e lì la casella conteneva il comando: si svuota.
  await modelloFinto(app, [{ text: 'Certo.' }]);
  await chiedi(page, 'ciao di nuovo');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Certo.' })).toBeVisible({ timeout: 10_000 });
  const [diNuovo] = await chatDi(app, 'ciao di nuovo');
  await page.locator('#input').fill('/clear');
  await page.locator('#input').press('Enter');
  await expect.poll(() => finita(app, diNuovo)).toBe(true);
  await expect(page.locator('#input')).toHaveValue('');
  await ripristina(app);
});

test('#1115.6 un secondo clic (o un doppio clic) su «Conversazione chiusa» lascia il cursore nella casella', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await home(app);
  const page = await openTab('filo://newtab/');
  await expect(page.locator('#input')).toBeVisible();
  await modelloFinto(app, GIA_QUI);
  await chiedi(page, 'portami alla home');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Sei già qui' })).toBeVisible({ timeout: 10_000 });
  await page.locator('.dash-action-btn', { hasText: 'Chiudi la conversazione' }).click();
  const chiusa = page.locator('.dash-action-btn', { hasText: 'Conversazione chiusa' });
  await expect(chiusa).toBeDisabled();
  await chiusa.click({ force: true });
  await page.keyboard.type('primo');
  await expect(page.locator('#input')).toHaveValue('primo');
  await chiusa.dblclick({ force: true });
  await page.keyboard.type(' e secondo');
  await expect(page.locator('#input')).toHaveValue('primo e secondo');
  await ripristina(app);
});

test('#869.2 due schede home continuano una conversazione sola, da tutte e due le parti', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const prima = await home(app);
  const seconda = await openTab('filo://newtab/');
  await expect(seconda.locator('#input')).toBeVisible();
  await modelloFinto(app, [{ text: 'Le orche cacciano in gruppo.' }, { text: 'Le balene filtrano il krill.' }, { text: 'Anche i delfini.' }]);

  await davanti(shell, prima, 0);
  await chiedi(prima, 'come cacciano le orche?');
  await expect(prima.locator('.dash-bubble-filo', { hasText: 'Le orche cacciano' })).toBeVisible({ timeout: 10_000 });
  await expect(prima.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });

  await davanti(shell, seconda, 1);
  await expect(seconda.locator('#bubbles .dash-bubble-filo', { hasText: 'Le orche cacciano' })).toBeVisible({ timeout: 10_000 });
  await chiedi(seconda, 'e le balene?');
  await expect(seconda.locator('.dash-bubble-filo', { hasText: 'Le balene filtrano' })).toBeVisible({ timeout: 10_000 });
  await expect(seconda.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  const [orche] = await chatDi(app, 'come cacciano le orche?');
  await expect.poll(() => chatDi(app, 'e le balene?')).toEqual([orche]);

  await davanti(shell, prima, 0);
  await chiedi(prima, 'e i delfini?');
  await expect(prima.locator('.dash-bubble-filo', { hasText: 'Anche i delfini' })).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => chatDi(app, 'e i delfini?')).toEqual([orche]);
  const conversazioni = await app.evaluate(async () => (await globalThis.SN_IL_FILO.chats()).filter((c) => !c.app && c.messages.length).length);
  expect(conversazioni, 'in Cronologia una conversazione sola').toBe(1);
  await ripristina(app);
});

test('#869.2 una conversazione riaperta apposta in un’altra scheda continua lei, anche con un’altra viva nella prima', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await app.evaluate(async () => {
    await globalThis.SN_FILO_CHATS.append('chat-licheni', { role: 'user', text: 'parlami dei licheni' });
    await globalThis.SN_FILO_CHATS.append('chat-licheni', { role: 'filo', text: 'Sono funghi e alghe insieme.' });
  });
  const prima = await home(app);
  await modelloFinto(app, [{ text: 'Le orche cacciano in gruppo.' }, { text: 'Crescono piano.' }]);
  await davanti(shell, prima, 0);
  await chiedi(prima, 'come cacciano le orche?');
  await expect(prima.locator('.dash-bubble-filo', { hasText: 'Le orche cacciano' })).toBeVisible({ timeout: 10_000 });
  await expect(prima.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  const [orche] = await chatDi(app, 'come cacciano le orche?');

  const riaperta = await openTab('filo://newtab/?chat=chat-licheni');
  await expect(riaperta.locator('#input')).toBeVisible();
  await davanti(shell, riaperta, 1);
  await chiedi(riaperta, 'e quanto crescono?');
  await expect(riaperta.locator('.dash-bubble-filo', { hasText: 'Crescono piano.' })).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => chatDi(app, 'e quanto crescono?')).toEqual(['chat-licheni']);
  expect(await chatDi(app, 'come cacciano le orche?')).toEqual([orche]);
  await ripristina(app);
});

test('#869.2 «Copia il testo» di un messaggio trovato copia il messaggio intero, non l’estratto', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  const inizio = 'Le orche vivono in gruppi familiari guidati dalle femmine più anziane.';
  const fine = 'Per questo la loro caccia al leone marino sembra un balletto provato.';
  const lungo = [inizio, ...Array.from({ length: 12 }, (_, k) => `Riga di mezzo numero ${k} con dettagli sulle abitudini del branco.`), fine].join(' ');
  await app.evaluate(async (_e, testo) => {
    await globalThis.SN_FILO_CHATS.append('chat-orche', { role: 'user', text: 'raccontami delle orche' });
    await globalThis.SN_FILO_CHATS.append('chat-orche', { role: 'filo', text: testo.replace('Riga di mezzo', '[Riga](https://orche.test/) di mezzo') });
  }, lungo);
  await (await campoRicerca(page)).fill('balletto');
  const trovato = page.locator('#cercaRisultati .dash-cerca-msg').first();
  await expect(trovato).toBeVisible({ timeout: 10_000 });
  await expect(trovato).toContainText('…');
  await trovato.click({ button: 'right' });
  const menu = menuDi(page);
  await menu.voce('Copia il testo').click();
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe(lungo);
  expect(await htmlNegliAppunti(app)).toContain('<a href="https://orche.test/">Riga</a> di mezzo');
});

test('#974.1 la conversazione dell’Editor di dieci giorni fa, riaperta dalla Cronologia, arriva al modello', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await home(app);
  const id = 'editor-dieci-giorni';
  await chatDellEditor(app, {
    id, ts: new Date(Date.now() - 10 * 86400000).toISOString(),
    messaggi: [{ role: 'user', text: 'Cosa ne pensi del capitolo sui licheni?' }, { role: 'filo', text: 'Va accorciato di metà.' }],
  });
  const riaperta = await openTab(`filo://dashboard/dashboard.html?chat=${id}`);
  await expect(riaperta.locator('.dash-riga-app-msg-filo', { hasText: 'Va accorciato di metà.' })).toBeVisible({ timeout: 10_000 });
  await modelloFinto(app, [{ text: 'Parlavate del capitolo sui licheni.' }]);
  await chiedi(riaperta, 'riassumimi questa conversazione');
  await expect(riaperta.locator('.dash-bubble-filo', { hasText: 'Parlavate del capitolo' })).toBeVisible({ timeout: 10_000 });
  const mandato = JSON.stringify((await chiamateAlModello(app))[0] || []);
  expect(mandato, 'il riferimento per rileggerla').toContain(id);
  // #1692.1 — chiusa la conversazione, quella nuova della stessa scheda non porta più lo scambio dell'Editor.
  await expect(riaperta.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  await riaperta.locator('#input').fill('/clear');
  await riaperta.locator('#input').press('Enter');
  await expect(riaperta.locator('#input')).toHaveValue('');
  await ripristina(app);
  await modelloFinto(app, [{ text: 'È appena cominciata.' }]);
  await chiedi(riaperta, 'riassumimi questa conversazione');
  await expect(riaperta.locator('.dash-bubble-filo', { hasText: 'È appena cominciata.' })).toBeVisible({ timeout: 10_000 });
  expect(JSON.stringify((await chiamateAlModello(app))[0] || []), 'dopo la chiusura').not.toContain(id);
  await ripristina(app);
});

// La strada di oggi per riaprire uno scambio vecchio: «Cerca nel filo», o il clic sulla sua riga risalendo il filo.
test('#974.1 la conversazione dell’Editor di dieci giorni fa, ritrovata con «Cerca nel filo» o aperta dalla sua riga, arriva al modello', async ({ app }) => {
  test.setTimeout(90_000);
  await homeIntera(app);
  await modelloFinto(app, [{ text: 'Ciao.' }, { text: 'Parlavate del capitolo sui licheni.' }, { text: 'Parlavate dei muschi.' }]);
  const page = await home(app);
  const vecchia = new Date(Date.now() - 10 * 86400000).toISOString();
  await chatDellEditor(app, {
    id: 'editor-cercata', ts: vecchia,
    messaggi: [{ role: 'user', text: 'Cosa ne pensi del capitolo sui licheni?' }, { role: 'filo', text: 'Va accorciato di metà, troppe digressioni.' }],
  });
  await chatDellEditor(app, {
    id: 'editor-cliccata', ts: new Date(Date.parse(vecchia) + 3600000).toISOString(), soggetto: 'muschi',
    messaggi: [{ role: 'user', text: 'E il capitolo sui muschi?' }, { role: 'filo', text: 'Quello regge.' }],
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
  const cercata = page.locator('#bubbles .dash-riga-app[data-chat="editor-cercata"]');
  await expect(cercata).toHaveClass(/dash-riga-app-aperta/, { timeout: 10_000 });
  await page.keyboard.press('Escape');
  await chiedi(page, 'riassumimi questa conversazione');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Parlavate del capitolo' })).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  expect(JSON.stringify((await chiamateAlModello(app))[1] || []), 'dalla ricerca').toContain('editor-cercata');

  const cliccata = page.locator('#bubbles .dash-riga-app[data-chat="editor-cliccata"]');
  await cliccata.locator('.dash-riga-app-testa').click();
  await expect(cliccata).toHaveClass(/dash-riga-app-aperta/);
  await chiedi(page, 'e di questa?');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Parlavate dei muschi' })).toBeVisible({ timeout: 10_000 });
  expect(JSON.stringify((await chiamateAlModello(app))[2] || []), 'dal clic sulla riga').toContain('editor-cliccata');
  await ripristina(app);
});

// Uscito di vista lo scambio (richiuso, /clear, «Chiudi la conversazione»), la conversazione nuova non se lo porta dietro.
test('#974.1 la conversazione dell’Editor esce dal contesto quando lo scambio si richiude o la conversazione della home si chiude', async ({ app }) => {
  test.setTimeout(120_000);
  await homeIntera(app);
  const page = await home(app);
  const id = 'editor-uscita';
  await chatDellEditor(app, {
    id, ts: new Date(Date.now() - 10 * 86400000).toISOString(),
    messaggi: [{ role: 'user', text: 'Cosa ne pensi del capitolo sui licheni?' }, { role: 'filo', text: 'Va accorciato di metà.' }],
  });
  await page.reload();
  await expect(page.locator('#input')).toBeVisible();
  const riga = page.locator(`#bubbles .dash-riga-app[data-chat="${id}"]`);
  const testa = riga.locator('.dash-riga-app-testa');
  // Il messaggio parte e arriva la risposta: torna la richiesta al modello che portava quella domanda.
  const turno = async (domanda, giri, risposta) => {
    await ripristina(app);
    await modelloFinto(app, giri);
    await chiedi(page, domanda);
    await expect(page.locator('.dash-bubble-filo', { hasText: risposta })).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
    return JSON.stringify((await chiamateAlModello(app)).filter((c) => JSON.stringify(c).includes(domanda)).at(-1) || []);
  };

  await testa.click();
  await expect(riga).toHaveClass(/dash-riga-app-aperta/);
  expect(await turno('riassumimi questa conversazione', [{ text: 'Parlavate dei licheni.' }], 'Parlavate dei licheni.'), 'aperta').toContain(id);
  await testa.click();
  await expect(riga).not.toHaveClass(/dash-riga-app-aperta/);
  expect(await turno('e adesso di cosa parliamo?', [{ text: 'Di niente ancora.' }], 'Di niente ancora.'), 'richiusa').not.toContain(id);

  await testa.click();
  await expect(riga).toHaveClass(/dash-riga-app-aperta/);
  await page.locator('#input').fill('/clear');
  await page.locator('#input').press('Enter');
  await expect(page.locator('#input')).toHaveValue('');
  expect(await turno('parliamo di orche', [{ text: 'Volentieri.' }], 'Volentieri.'), 'dopo /clear').not.toContain(id);

  await testa.click();
  await testa.click();
  await expect(riga).toHaveClass(/dash-riga-app-aperta/);
  expect(await turno('portami alla home', GIA_QUI, 'Sei già qui'), 'riaperta').toContain(id);
  await page.locator('.dash-action-btn', { hasText: 'Chiudi la conversazione' }).last().click();
  await expect(page.locator('.dash-action-btn', { hasText: 'Conversazione chiusa' }).last()).toBeVisible();
  expect(await turno('una domanda nuova sui muschi', [{ text: 'I muschi amano l’ombra.' }], 'I muschi amano'), 'dopo la chiusura').not.toContain(id);
  await ripristina(app);
});

// Il modello ha davanti tutti e soli gli scambi aperti adesso in questa scheda: due insieme, uno richiuso, la ricarica.
test('#974.1 due scambi dell’Editor aperti insieme arrivano tutti e due, e richiuso uno esce solo lui', async ({ app }) => {
  test.setTimeout(120_000);
  await homeIntera(app);
  const page = await home(app);
  const vecchia = Date.now() - 10 * 86400000;
  await chatDellEditor(app, { id: 'editor-licheni', ts: new Date(vecchia).toISOString(), messaggi: [{ role: 'user', text: 'E i licheni?' }, { role: 'filo', text: 'Da accorciare.' }] });
  await chatDellEditor(app, { id: 'editor-muschi', ts: new Date(vecchia + 3600000).toISOString(), soggetto: 'muschi', messaggi: [{ role: 'user', text: 'E i muschi?' }, { role: 'filo', text: 'Reggono.' }] });
  await page.reload();
  await expect(page.locator('#input')).toBeVisible();
  const testa = (id) => page.locator(`#bubbles .dash-riga-app[data-chat="${id}"] .dash-riga-app-testa`);
  const turno = async (domanda, risposta) => {
    await ripristina(app);
    await modelloFinto(app, [{ text: risposta }]);
    await chiedi(page, domanda);
    await expect(page.locator('.dash-bubble-filo', { hasText: risposta })).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
    return JSON.stringify((await chiamateAlModello(app)).filter((c) => JSON.stringify(c).includes(domanda)).at(-1) || []);
  };

  await testa('editor-licheni').click();
  await testa('editor-muschi').click();
  const insieme = await turno('confrontali', 'Uno si accorcia, l’altro regge.');
  expect(insieme, 'aperti tutti e due').toContain('editor-licheni');
  expect(insieme, 'aperti tutti e due').toContain('editor-muschi');

  await testa('editor-licheni').click();
  const richiuso = await turno('e adesso?', 'Restano i muschi.');
  expect(richiuso, 'richiuso esce').not.toContain('editor-licheni');
  expect(richiuso, 'l’altro resta').toContain('editor-muschi');

  await page.reload();
  await expect(page.locator('#input')).toBeVisible();
  const ricaricata = await turno('di cosa parlavamo?', 'Di niente di aperto.');
  expect(ricaricata, 'dopo la ricarica nessuno è aperto').not.toContain('editor-muschi');
  await ripristina(app);
});

test('#869.2 «Copia il testo» di una conversazione nascosta copia il messaggio intero, dalla ricerca e dall’elenco', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  const lungo = ['Vorrei capire come si potano gli ulivi in un giardino piccolo.', ...Array.from({ length: 10 }, (_, k) => `Dettaglio ${k} sulla pianta, sul vento e sulla luce del pomeriggio.`), 'Alla fine chiedo anche della concimazione autunnale.'].join(' ');
  await app.evaluate(async (_e, testo) => {
    await globalThis.SN_FILO_CHATS.append('chat-ulivi', { role: 'user', text: testo });
    await globalThis.SN_FILO_CHATS.append('chat-ulivi', { role: 'filo', text: 'Si potano a fine inverno.' });
  }, lungo);
  expect((await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'TOGLI_CHAT', id: 'chat-ulivi' }))).executed).toBe(true);
  const appunti = () => app.evaluate(({ clipboard }) => clipboard.readText());
  const copia = async (voce) => {
    await app.evaluate(({ clipboard }) => clipboard.writeText(''));
    await voce.click({ button: 'right' });
    await menuDi(page).voce('Copia il testo').click();
    await expect.poll(appunti).toBe(lungo);
  };

  const campo = await campoRicerca(page);
  await campo.fill('concimazione');
  const trovata = page.locator('#cercaRisultati .dash-cerca-nascosta').first();
  await expect(trovata).toBeVisible({ timeout: 10_000 });
  await copia(trovata);

  await campo.fill('');
  await campo.evaluate((el) => {
    (window.SN_VOCI_PAGINA || []).flatMap((f) => f(el) || []).find((x) => x.label === 'Mostra le conversazioni nascoste').onClick();
  });
  const elencata = page.locator('#cercaRisultati .dash-cerca-nascosta').first();
  await expect(page.locator('#cercaRisultati')).toContainText('Una conversazione nascosta', { timeout: 10_000 });
  await copia(elencata);
});

test('#974.1 dopo /home la home mostra le stesse righe che mostra ricaricata', async ({ app }) => {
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
  await page.locator('#input').fill('/home');
  await page.locator('#input').press('Enter');
  await expect(page.locator('#input')).toHaveValue('');
  const dopoHome = await righe();
  await page.reload();
  await expect(page.locator('#input')).toBeVisible();
  await expect(page.locator('#bubbles .dash-bubble-filo', { hasText: 'Ciao, dimmi pure.' })).toBeVisible({ timeout: 10_000 });
  await expect.poll(righe, { timeout: 5_000 }).toEqual(dopoHome);
  await ripristina(app);
});

test('#974.1 uno scambio lungo dell’Editor aperto nella home vuota scorre con una barra sola', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await home(app);
  const id = 'editor-lungo';
  await chatDellEditor(app, {
    id, ts: new Date(Date.now() - 3600000).toISOString(),
    messaggi: Array.from({ length: 30 }, (_, k) => ({ role: k % 2 ? 'filo' : 'user', text: `Messaggio ${k}: ${'parole sul capitolo dei licheni '.repeat(6)}` })),
  });
  const riaperta = await openTab(`filo://dashboard/dashboard.html?chat=${id}`);
  await expect(riaperta.locator('.dash-riga-app-msg').first()).toBeVisible({ timeout: 10_000 });
  // Due barre affiancate vuol dire un riquadro che scorre dentro un altro che scorre: le colonne ai lati scorrono per
  // conto loro quando la finestra è bassa, e non contano.
  const annidati = () => riaperta.evaluate(() => {
    const scorre = (el) => /(auto|scroll)/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 1 && el.offsetParent !== null;
    const tutti = [...document.querySelectorAll('body *')].filter(scorre);
    return tutti.filter((el) => tutti.some((sopra) => sopra !== el && sopra.contains(el))).map((el) => el.id || el.className);
  });
  expect(await riaperta.locator('#bubbles').evaluate((b) => b.scrollHeight > b.clientHeight + 1), 'lo scambio lungo scorre col filo').toBe(true);
  expect(await annidati()).toEqual([]);
  mkdirSync(SHOTS, { recursive: true });
  await riaperta.screenshot({ path: `${SHOTS}/1692-scambio-lungo.png` });
});
