// #2371 — le funzioni che la chat della home spiegava invece di farle (scheda dopo, riapri l'ultima, salva per dopo,
// cerca un'immagine) ora le fa, senza segnalazioni; un'azione secca non chiude il turno su una domanda; l'assistente vede
// la segnalazione automatica partita a nome dell'utente, intera e col suo autore, e ne parte una sola per voce.
import { test, expect } from './fixtures/electron.mjs';
import { home, modelloFinto, chiedi, chiamateAlModello } from './helpers/chatFinta.mjs';
import { clickConfirm, confirmText, CONFIRM_HOST } from './helpers/confirm.mjs';
import { DOPO_UNA_RICERCA, livelloAutonomia } from './helpers/autonomia.mjs';

const schede = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w.isDestroyed())._filoTabs;
  return tm.tabs.map((t) => ({ id: t.id, url: String(t.url || ''), attiva: t.id === tm.activeId }));
});
const attiva = async (app) => (await schede(app)).find((t) => t.attiva);
const portaDavanti = (shell, id) => shell.evaluate((i) => window.filoShell.tabs.activate(i), id);
const chiama = (id, name, args = {}) => ({ toolCalls: [{ id, name, arguments: JSON.stringify(args) }] });

// Nessuna segnalazione, né proposta in chat né invio anonimo: la funzione l'ha fatta.
async function spiaSegnalazioni(app) {
  await app.evaluate(() => {
    globalThis.__inviate = [];
    globalThis.SN_FEEDBACK.submit = async (voce) => { globalThis.__inviate.push(voce); return { id: `fb-${globalThis.__inviate.length}` }; };
  });
}
const inviate = (app) => app.evaluate(() => globalThis.__inviate);
async function nessunaSegnalazione(app, page) {
  await page.waitForTimeout(1_000);
  await expect(page.locator('.dash-bubble-filo', { hasText: /segnalazione|feedback/i })).toHaveCount(0);
  expect(await inviate(app)).toEqual([]);
}

test('«passa alla scheda dopo» e «riapri l\'ultima scheda chiusa» li fa la chat, senza segnalazioni', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const prima = await home(app);
  const homeId = (await attiva(app)).id;
  const a = testServer.html('<title>Pagina A</title><h1>A</h1>');
  const b = testServer.html('<title>Pagina B</title><h1>B</h1>');
  await openTab(a);
  await openTab(b);
  await portaDavanti(shell, homeId);
  await spiaSegnalazioni(app);

  await modelloFinto(app, [chiama('m1', 'MOSTRA_SCHEDA', { verso: 'dopo' })]);
  await chiedi(prima, 'passa alla scheda dopo');
  const elenco = await schede(app);
  const dopo = elenco[elenco.findIndex((t) => t.id === homeId) + 1];
  await expect.poll(async () => (await attiva(app)).id, { timeout: 10_000, message: 'la chat non è passata alla scheda dopo' }).toBe(dopo.id);
  await nessunaSegnalazione(app, prima);

  // La scheda B si chiude, e «riapri l'ultima» la riporta in un passo, com'era.
  const idB = (await schede(app)).find((t) => t.url === b).id;
  await shell.evaluate((i) => window.filoShell.tabs.close(i), idB);
  await expect.poll(async () => (await schede(app)).some((t) => t.url === b)).toBe(false);
  await portaDavanti(shell, homeId);
  await modelloFinto(app, [chiama('r1', 'RIAPRI_SCHEDA', {}), { text: 'Riaperta.' }]);
  await chiedi(prima, 'riapri l\'ultima scheda chiusa');
  await expect.poll(async () => (await schede(app)).some((t) => t.url === b), { timeout: 10_000, message: 'l\'ultima chiusa non è tornata' }).toBe(true);
  expect(JSON.stringify((await chiamateAlModello(app)).at(-1))).toContain('Pagina B');
  await nessunaSegnalazione(app, prima);
});

test('«salvala per dopo» e «cerca questa immagine» li fa la chat sulla pagina davanti', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const chat = await home(app);
  const homeId = (await attiva(app)).id;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const img = testServer.asset(png, 'image/png');
  // La più grande è fuori vista: la chat cerca quella che cercherebbe l'Aiuto, non quella che si vede.
  const grande = testServer.asset(png, 'image/png');
  const pagina = testServer.html(`<title>Ricetta del pane</title><img src="${img}" style="width:400px;height:300px">`
    + `<div style="height:3000px"></div><img src="${grande}" style="width:600px;height:500px">`);
  await openTab(pagina);
  await portaDavanti(shell, homeId);
  await spiaSegnalazioni(app);
  // L'apertura di Google Lens resta qui: la si registra senza andare in rete.
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    globalThis.__aperte = [];
    const vera = tm.openTab.bind(tm);
    tm.openTab = (url, opts) => {
      if (/^https:\/\/lens\.google\.com\//.test(String(url))) { globalThis.__aperte.push({ url: String(url), invio: !!(opts && opts.invio) }); return 'scheda-lens'; }
      return vera(url, opts);
    };
  });

  await modelloFinto(app, [chiama('l1', 'CERCA_IMMAGINE', {}), { text: 'Ecco la ricerca.' }]);
  await chiedi(chat, 'cerca questa immagine');
  // L'immagine va a Google: la chat chiede prima l'OK, e il bottone dice dove va.
  const bottone = chat.locator('button.dash-action-btn', { hasText: 'Google Lens' });
  await expect(chat.locator(CONFIRM_HOST).or(bottone)).toBeVisible({ timeout: 15_000 });
  if (await bottone.isVisible()) await bottone.click();
  await expect.poll(() => confirmText(chat), { timeout: 8_000 }).toContain('Google Lens');
  await clickConfirm(chat, 'ok');
  await expect.poll(() => app.evaluate(() => globalThis.__aperte), { timeout: 10_000, message: 'Google Lens non si è aperto' })
    .toEqual([{ url: `https://lens.google.com/uploadbyurl?url=${encodeURIComponent(grande)}`, invio: false }]);
  await nessunaSegnalazione(app, chat);

  await modelloFinto(app, [chiama('s1', 'SALVA_PER_DOPO', {}), { text: 'Salvata.' }]);
  await chiedi(chat, 'salvala per dopo');
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_SAVED_PAGES.list()).map((p) => p.url)), { timeout: 10_000, message: 'la pagina non è in «Aperti per dopo»' })
    .toContain(pagina);
  await expect.poll(async () => (await schede(app)).some((t) => t.url === pagina), { message: 'la scheda salvata è rimasta aperta' }).toBe(false);
  await nessunaSegnalazione(app, chat);
});

test('«cerca questa immagine» su una foto incollata in chat: va a Google Lens coi suoi byte, dopo l\'OK', async ({ app }) => {
  test.setTimeout(60_000);
  const chat = await home(app);
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    globalThis.__aperte = [];
    const vera = tm.openTab.bind(tm);
    tm.openTab = (url, opts) => {
      if (!/^https:\/\/lens\.google\.com\//.test(String(url))) return vera(url, opts);
      const corpo = opts && opts.invio && opts.invio.data ? Buffer.concat(opts.invio.data.map((d) => Buffer.from(d.bytes))) : Buffer.alloc(0);
      globalThis.__aperte.push({ url: String(url), byte: corpo.length, png: corpo.includes(Buffer.from([0x89, 0x50, 0x4e, 0x47])) });
      return 'scheda-lens';
    };
  });
  await chat.evaluate(async () => {
    const dt = new DataTransfer();
    const cv = new OffscreenCanvas(48, 32);
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#c0392b';
    ctx.fillRect(0, 0, 48, 32);
    dt.items.add(new File([await cv.convertToBlob({ type: 'image/png' })], 'foto.png', { type: 'image/png' }));
    document.getElementById('inputForm').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await expect(chat.locator('#imgPreviews .dash-img-preview img')).toHaveCount(1, { timeout: 5000 });
  await modelloFinto(app, [chiama('l1', 'CERCA_IMMAGINE', { immagine: 1 }), { text: 'Ecco.' }]);
  await chiedi(chat, 'cerca questa immagine');
  const bottone = chat.locator('button.dash-action-btn', { hasText: 'immagine 1 di questa chat' });
  await expect(chat.locator(CONFIRM_HOST).or(bottone)).toBeVisible({ timeout: 15_000 });
  if (await bottone.isVisible()) await bottone.click();
  await expect.poll(() => confirmText(chat), { timeout: 8_000 }).toContain('Google Lens');
  await clickConfirm(chat, 'ok');
  await expect.poll(() => app.evaluate(() => globalThis.__aperte), { timeout: 10_000 }).toHaveLength(1);
  const [aperta] = await app.evaluate(() => globalThis.__aperte);
  expect(aperta.url).toMatch(/^https:\/\/lens\.google\.com\/v3\/upload\?/);
  expect(aperta.png, 'i byte della foto non partono').toBe(true);
});

test('«metti il tema scuro» con una domanda: il tema cambia e la domanda ha la sua risposta (#2349)', async ({ app }) => {
  test.setTimeout(60_000);
  const chat = await home(app);
  await modelloFinto(app, [
    chiama('t1', 'IMPOSTA_PREFERENZA', { chiave: 'tema', valore: 'scuro' }),
    { text: 'Quella era una segnalazione proposta in automatico, non scritta da me.' },
  ]);
  await chiedi(chat, 'metti il tema scuro. E quel feedback che mi hai proposto, cos\'era?');
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'proposta in automatico' })).toBeVisible({ timeout: 15_000 });
  expect((await chiamateAlModello(app)).length, 'dopo il tema il modello non è stato richiamato per la domanda').toBe(2);
  expect((await app.evaluate(() => globalThis.SN_STORAGE.getSettings())).theme).toBe('dark');
});

test('un\'altra richiesta a parole nella stessa frase del comando ha la sua risposta; il seguito del comando non costa una chiamata (#2371.2)', async ({ app }) => {
  test.setTimeout(90_000);
  const chat = await home(app);
  const tema = () => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).theme);
  let n = 0;
  for (const frase of ['metti il tema scuro e spiega il feedback di prima', 'metti il tema scuro e consigliami un film',
    'metti il tema scuro e fammi una lista di film', 'metti il tema scuro e la ricetta della carbonara',
    'metti il tema scuro e in breve spiega il feedback', 'modalità notte e racconta una barzelletta', 'meti il tema scuro e crea un quiz']) {
    n += 1;
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ theme: 'light' }));
    await modelloFinto(app, [chiama(`t${n}`, 'IMPOSTA_PREFERENZA', { chiave: 'tema', valore: 'scuro' }), { text: `Risposta numero ${n}.` }]);
    await chiedi(chat, frase);
    await expect(chat.locator('.dash-bubble-filo', { hasText: `Risposta numero ${n}` }), frase).toBeVisible({ timeout: 15_000 });
    expect(await tema(), frase).toBe('dark');
  }
  // Due comandi serviti nello stesso giro, e uno solo con la cortesia in mezzo: niente da aggiungere, una chiamata (#3760).
  const scuro = chiama('t9', 'IMPOSTA_PREFERENZA', { chiave: 'tema', valore: 'scuro' }).toolCalls[0];
  const timer = chiama('t10', 'TIMER', { secondi: 600, etichetta: 'Pasta' }).toolCalls[0];
  for (const [frase, toolCalls] of [['metti il tema scuro e un timer di 10 minuti', [scuro, timer]],['mi metti, se riesci, il tema scuro?', [scuro]]]) {
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ theme: 'light' }));
    await modelloFinto(app, [{ toolCalls }, { text: 'Di troppo.' }]);
    await chiedi(chat, frase);
    await expect.poll(tema, { timeout: 15_000, message: frase }).toBe('dark');
    await chat.waitForTimeout(1_500);
    expect((await chiamateAlModello(app)).length, `una chiamata in più per «${frase}»`).toBe(1);
  }
});

test('la segnalazione automatica: una sola per voce, e il turno dopo l\'assistente la legge intera col suo autore', async ({ app, avvisi }) => {
  test.setTimeout(90_000);
  const chat = await home(app);
  await spiaSegnalazioni(app);
  // Solo l'invio anonimo: la proposta in chat ha la sua prova qui sotto.
  await app.evaluate(() => { globalThis.SN_AUTO_FEEDBACK.composeProposal = () => null; });
  const SPIEGA = 'Per aprire una finestra in incognito premi Ctrl+Shift+N oppure clicca l\'icona Nuova finestra '
    + 'incognito nella barra laterale: lì quello che visiti non resta.';
  await modelloFinto(app, [{ text: SPIEGA }, { text: SPIEGA }, { text: 'Era la segnalazione automatica.' }]);
  await chiedi(chat, 'aprimi una finestra in incognito');
  const vista = await avvisi();
  const toast = vista.locator('.shell-notif.show', { hasText: 'segnalato a chi sviluppa Filo' });
  await expect(toast).toHaveCount(1, { timeout: 20_000 });
  await toast.locator('.shell-notif-close').click();
  await expect.poll(() => inviate(app), { timeout: 10_000 }).toHaveLength(1);
  const voce = (await inviate(app))[0];
  expect(voce.text).toContain('«Finestra in incognito» (incognito, Navigazione e schede)');

  // La stessa richiesta di nuovo: nessun secondo invio per la stessa voce.
  await chiedi(chat, 'dai, aprimi una finestra in incognito');
  await expect(chat.locator('.dash-bubble-filo')).toHaveCount(2, { timeout: 15_000 });
  await chat.waitForTimeout(2_000);
  await expect(toast).toHaveCount(0);
  expect(await inviate(app)).toHaveLength(1);

  await chiedi(chat, 'cos\'era quella segnalazione?');
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'Era la segnalazione automatica.' })).toBeVisible({ timeout: 15_000 });
  const visto = JSON.stringify((await chiamateAlModello(app)).at(-1));
  expect(visto).toContain('la segnalazione automatica di Filo (non l\'assistente): INVIA_FEEDBACK');
  expect(visto).toContain(JSON.stringify(voce.text).slice(1, -1));
});

test('la proposta in chat: l\'assistente la legge intera e sa che non l\'ha scritta lui (#2348)', async ({ app, avvisi }) => {
  test.setTimeout(60_000);
  const chat = await home(app);
  await spiaSegnalazioni(app);
  const SPIEGA = 'Per aprire una finestra in incognito premi Ctrl+Shift+N oppure clicca l\'icona Nuova finestra '
    + 'incognito nella barra laterale: lì quello che visiti non resta.';
  await modelloFinto(app, [{ text: SPIEGA }, { text: 'Quella proposta l\'ha scritta la segnalazione automatica.' }, { text: SPIEGA }]);
  await chiedi(chat, 'aprimi una finestra in incognito');
  // La proposta si apre da sola col testo intero; l'utente non capisce e dice no, poi chiede.
  await expect.poll(() => confirmText(chat), { timeout: 15_000 }).toContain('Finestra in incognito');
  await clickConfirm(chat, 'cancel');
  await expect(chat.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  await chiedi(chat, 'chi ha scritto quella proposta?');
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'segnalazione automatica.' })).toBeVisible({ timeout: 15_000 });
  const visto = JSON.stringify((await chiamateAlModello(app)).at(-1));
  expect(visto).toContain('la segnalazione automatica di Filo (non l\'assistente): INVIA_FEEDBACK');
  expect(visto).toContain('Filo sa fare «Finestra in incognito», ma l\'assistente non ha uno strumento per farlo');
  expect(visto).toContain('Mi piacerebbe poterlo chiedere all\'assistente e basta.');

  // La stessa funzione non si ripropone, e il no alla proposta vale anche per l'invio anonimo.
  await chiedi(chat, 'riaprimi una finestra in incognito');
  await expect(chat.locator('.dash-bubble-filo')).toHaveCount(3, { timeout: 15_000 });
  await chat.waitForTimeout(3_000);
  expect(await confirmText(chat)).toBe('');
  await expect(chat.locator('.dash-bubble-filo').last().locator('.dash-action-btn', { hasText: /feedback/i })).toHaveCount(0);
  await expect((await avvisi()).locator('.shell-notif.show', { hasText: 'segnalato a chi sviluppa Filo' }),
    'detto no alla proposta, la stessa segnalazione è partita in forma anonima').toHaveCount(0);
  expect(await inviate(app)).toEqual([]);
});

test('la proposta confermata: l\'assistente legge che l\'ha mandata l\'utente col pulsante, e non ne parte un\'altra', async ({ app, avvisi }) => {
  test.setTimeout(60_000);
  const chat = await home(app);
  await spiaSegnalazioni(app);
  const SPIEGA = 'Per aprire una finestra in incognito premi Ctrl+Shift+N oppure clicca l\'icona Nuova finestra '
    + 'incognito nella barra laterale: lì quello che visiti non resta.';
  await modelloFinto(app, [{ text: SPIEGA }]);
  await chiedi(chat, 'aprimi una finestra in incognito');
  await expect.poll(() => confirmText(chat), { timeout: 15_000 }).toContain('Finestra in incognito');
  await clickConfirm(chat, 'ok');
  await expect.poll(() => inviate(app), { timeout: 10_000 }).toHaveLength(1);
  await expect(chat.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });

  // Di nuovo la stessa richiesta e la stessa spiegazione: la segnalazione è già partita, non ne parte un'altra.
  await modelloFinto(app, [{ text: SPIEGA }]);
  await chiedi(chat, 'aprimi una finestra in incognito');
  await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 15_000 }).toBe(1);
  await expect(chat.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  await chat.waitForTimeout(3_000);
  expect(await confirmText(chat)).toBe('');
  await expect((await avvisi()).locator('.shell-notif.show', { hasText: 'segnalato a chi sviluppa Filo' })).toHaveCount(0);
  expect(await inviate(app)).toHaveLength(1);

  await modelloFinto(app, [{ text: 'L\'hai mandata tu.' }]);
  await chiedi(chat, 'chi l\'ha mandata quella segnalazione?');
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'L\'hai mandata tu.' }).last()).toBeVisible({ timeout: 15_000 });
  const visto = JSON.stringify((await chiamateAlModello(app)).at(-1));
  expect(visto).toContain('l\'utente, col pulsante di conferma: INVIA_FEEDBACK');
});

// #2371.1 — le strade dei comandi nuovi che non avevano una prova.
test('«passa alla scheda prima» dalla chat porta davvero alla scheda prima', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const chat = await home(app);
  const homeId = (await attiva(app)).id;
  await openTab(testServer.html('<title>Pagina A</title><h1>A</h1>'));
  await openTab(testServer.html('<title>Pagina B</title><h1>B</h1>'));
  await portaDavanti(shell, homeId);
  // Con tre schede «prima» e «dopo» sono due schede diverse.
  const elenco = await schede(app);
  const i = elenco.findIndex((t) => t.id === homeId);
  const prima = elenco[(i - 1 + elenco.length) % elenco.length];
  expect(elenco.length).toBeGreaterThanOrEqual(3);
  await modelloFinto(app, [chiama('m1', 'MOSTRA_SCHEDA', { verso: 'prima' })]);
  await chiedi(chat, 'passa alla scheda prima');
  await expect.poll(async () => (await attiva(app)).id, { timeout: 10_000, message: 'la chat non è passata alla scheda prima' }).toBe(prima.id);
});

test('«riapri l\'ultima scheda chiusa» senza niente da riaprire: il modello lo sa, e non si apre niente', async ({ app }) => {
  test.setTimeout(60_000);
  const chat = await home(app);
  const quante = (await schede(app)).length;
  await modelloFinto(app, [chiama('r1', 'RIAPRI_SCHEDA', {}), { text: 'Non hai schede chiuse da riaprire.' }]);
  await chiedi(chat, 'riapri l\'ultima scheda chiusa');
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'Non hai schede chiuse da riaprire.' })).toBeVisible({ timeout: 15_000 });
  expect(JSON.stringify((await chiamateAlModello(app)).at(-1))).toContain('nessuna scheda chiusa da riaprire');
  expect(await schede(app)).toHaveLength(quante);
});

test('salva per dopo e cerca immagine sulla scheda indicata col numero, non su quella davanti', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const chat = await home(app);
  const homeId = (await attiva(app)).id;
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const foto = { a: testServer.asset(png, 'image/png'), b: testServer.asset(png, 'image/png') };
  const pagina = (nome, img) => testServer.html(`<title>${nome}</title><img src="${img}" style="width:400px;height:300px">`);
  const a = pagina('Pagina indicata', foto.a);
  const b = pagina('Pagina guardata per ultima', foto.b);
  await openTab(a);
  await openTab(b);
  await portaDavanti(shell, homeId);
  const numero = (await schede(app)).findIndex((t) => t.url === a) + 1;
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    globalThis.__aperte = [];
    const vera = tm.openTab.bind(tm);
    tm.openTab = (url, opts) => {
      if (!/^https:\/\/lens\.google\.com\//.test(String(url))) return vera(url, opts);
      globalThis.__aperte.push(String(url));
      return 'scheda-lens';
    };
  });

  await modelloFinto(app, [chiama('l1', 'CERCA_IMMAGINE', { scheda: numero }), { text: 'Ecco la ricerca.' }]);
  await chiedi(chat, `cerca l'immagine della scheda ${numero}`);
  const bottone = chat.locator('button.dash-action-btn', { hasText: 'Google Lens' });
  await expect(chat.locator(CONFIRM_HOST).or(bottone)).toBeVisible({ timeout: 15_000 });
  if (await bottone.isVisible()) await bottone.click();
  await expect.poll(() => confirmText(chat), { timeout: 8_000 }).toContain('Google Lens');
  await clickConfirm(chat, 'ok');
  await expect.poll(() => app.evaluate(() => globalThis.__aperte), { timeout: 10_000 })
    .toEqual([`https://lens.google.com/uploadbyurl?url=${encodeURIComponent(foto.a)}`]);
  await expect(chat.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });

  await modelloFinto(app, [chiama('s1', 'SALVA_PER_DOPO', { scheda: numero }), { text: 'Salvata.' }]);
  await chiedi(chat, `salva per dopo la scheda ${numero}`);
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_SAVED_PAGES.list()).map((p) => p.url)), { timeout: 10_000 }).toEqual([a]);
  await expect.poll(async () => (await schede(app)).map((t) => t.url).filter((u) => u === a || u === b)).toEqual([b]);
});

// La pagina nominata nella conferma è quella salvata e chiusa, anche se intanto davanti ce n'è un'altra.
test('«salvala per dopo» con la conferma: si salva la pagina nominata, e se è stata chiusa non se ne tocca un\'altra', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await home(app);
  const homeId = (await attiva(app)).id;
  const a = testServer.html('<title>Pagina nominata</title><h1>A</h1>');
  const b = testServer.html('<title>Arrivata dopo</title><h1>B</h1>');
  await openTab(a);
  const esegui = (azione, opz) => app.evaluate(({ BrowserWindow }, { azione, opz, homeId }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    const t = tm.tabs.find((x) => x.id === homeId);
    const sender = { url: t.view.webContents.getURL(), tab: { id: t.id }, wc: t.view.webContents };
    return globalThis.SN_EXECUTE_FILO_ACTION(azione, { ...opz, sender }).then((r) => ({ r: JSON.parse(JSON.stringify(r)), azione }));
  }, { azione, opz, homeId });
  const chiesta = await esegui({ type: 'SALVA_PER_DOPO' }, { ...DOPO_UNA_RICERCA,parole: 'salvala per dopo' });
  expect(chiesta.azione._titolo).toBe('Pagina nominata');
  expect(chiesta.azione._targetIds).toHaveLength(1);
  // Intanto l'utente ne apre un'altra, che ora è quella davanti.
  await openTab(b);
  const url = (r) => r.map((p) => p.url);
  const fatta = await esegui(chiesta.azione, { confirmed: true, parole: 'salvala per dopo' });
  expect(fatta.r.executed, JSON.stringify(fatta.r)).toBe(true);
  expect(url(await app.evaluate(() => globalThis.SN_SAVED_PAGES.list()))).toEqual([a]);
  await expect.poll(async () => (await schede(app)).some((t) => t.url === a)).toBe(false);
  const ancora = await esegui(chiesta.azione, { confirmed: true, parole: 'salvala per dopo' });
  expect(ancora.r.executed).toBeFalsy();
  expect((await schede(app)).some((t) => t.url === b), 'chiusa un\'altra pagina').toBe(true);
  expect(url(await app.evaluate(() => globalThis.SN_SAVED_PAGES.list()))).toEqual([a]);
});

test('«riapri l\'ultima» con la conferma: nomina quella che riapre, e se intanto l\'ultima è un\'altra non ne apre nessuna', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  await home(app);
  const homeId = (await attiva(app)).id;
  const a = testServer.html('<title>Chiusa per prima</title><h1>A</h1>');
  const b = testServer.html('<title>Chiusa dopo</title><h1>B</h1>');
  await openTab(a);
  await openTab(b);
  const chiudi = async (u) => {
    const id = (await schede(app)).find((t) => t.url === u).id;
    await shell.evaluate((i) => window.filoShell.tabs.close(i), id);
    await expect.poll(async () => (await schede(app)).some((t) => t.url === u)).toBe(false);
  };
  const esegui = (azione, opz) => app.evaluate(({ BrowserWindow }, { azione, opz, homeId }) => {
    const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => x.id === homeId);
    const sender = { url: t.view.webContents.getURL(), tab: { id: t.id }, wc: t.view.webContents };
    return globalThis.SN_EXECUTE_FILO_ACTION(azione, { ...opz, sender }).then((r) => ({ r: JSON.parse(JSON.stringify(r)), azione }));
  }, { azione, opz, homeId });
  await livelloAutonomia(app, 'conservativo');
  await chiudi(a);
  const chiesta = await esegui({ type: 'RIAPRI_SCHEDA' }, { ...DOPO_UNA_RICERCA,parole: 'riapri l\'ultima' });
  expect(chiesta.r.executed, JSON.stringify(chiesta.r)).toBeFalsy();
  expect(chiesta.azione._titolo).toBe('Chiusa per prima');
  await chiudi(b);
  const cambiata = await esegui({ ...chiesta.azione }, { confirmed: true, parole: 'riapri l\'ultima' });
  expect(cambiata.r.executed).toBeFalsy();
  expect(cambiata.r.output.error).toContain('è diventata un\'altra');
  expect((await schede(app)).filter((t) => t.url === a || t.url === b)).toEqual([]);
  const nuova = await esegui({ type: 'RIAPRI_SCHEDA' }, { ...DOPO_UNA_RICERCA,parole: 'riapri l\'ultima' });
  expect(nuova.azione._titolo).toBe('Chiusa dopo');
  expect((await esegui(nuova.azione, { confirmed: true, parole: 'riapri l\'ultima' })).r.executed).toBe(true);
  expect((await schede(app)).map((t) => t.url).filter((u) => u === a || u === b)).toEqual([b]);
});

test('una domanda di discussione non fa nascere la proposta; il segno del modello decide e non si vede mai', async ({ app }) => {
  test.setTimeout(90_000);
  const chat = await home(app);
  await spiaSegnalazioni(app);
  const NON_SI_PUO = 'È una convenzione dei primi browser. Al momento non è possibile spostarle in Filo, ma è un\'idea interessante.';
  await modelloFinto(app, [{ text: NON_SI_PUO }, { text: `${NON_SI_PUO} [[discusso]]` }, { text: `${NON_SI_PUO} [[chiesto]]` }]);
  await chiedi(chat, 'perché tutti i browser hanno ancora le schede in alto?');
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'idea interessante' })).toHaveCount(1, { timeout: 15_000 });
  await nessunaSegnalazione(app, chat);
  // Le parole sembrano un comando, ma il modello che ha letto la conversazione dice che si ragionava.
  await chiedi(chat, 'metti le schede in basso in un browser nuovo, per dire');
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'idea interessante' })).toHaveCount(2, { timeout: 15_000 });
  await nessunaSegnalazione(app, chat);
  // E al contrario: senza un verbo di comando, ma lo voleva.
  await chiedi(chat, 'le schede starebbero bene in basso');
  await expect.poll(() => confirmText(chat), { timeout: 15_000, message: 'il modello ha detto che era una richiesta, e la proposta non nasce' }).toContain('le schede starebbero bene in basso');
  await clickConfirm(chat, 'cancel');
  expect(await chat.locator('body').innerText()).not.toMatch(/\[\[/);
});

// Come lavora un modello vero (#2371.3): legge il manifesto, poi dice che non può con parole sue, e chiude col segno.
test('«mi apri una finestra anonima?», spiegata a mano dopo aver letto il manifesto, fa nascere la proposta', async ({ app }) => {
  test.setTimeout(60_000);
  const chat = await home(app);
  await spiaSegnalazioni(app);
  await modelloFinto(app, [chiama('c1', 'CAPACITA_DETTAGLIO', { ids: ['incognito'] }),
    { text: 'Non c\'è ancora un comando diretto dalla chat per aprirla, ma puoi farlo tu: barra laterale, Nuova finestra incognito. [[chiesto]]' }]);
  await chiedi(chat, 'mi apri una finestra anonima?');
  await expect.poll(() => confirmText(chat), { timeout: 15_000 }).toContain('«Finestra in incognito»');
  await clickConfirm(chat, 'cancel');
});

test('«metti il tema scuro. ho letto più volte quel feedback senza capirlo»: il tema cambia e la risposta arriva', async ({ app }) => {
  test.setTimeout(60_000);
  const chat = await home(app);
  await modelloFinto(app, [
    chiama('t1', 'IMPOSTA_PREFERENZA', { chiave: 'tema', valore: 'scuro' }),
    { text: 'Quel feedback diceva che manca una funzione.' },
  ]);
  await chiedi(chat, 'metti il tema scuro. ho letto più volte quel feedback senza capirlo');
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'manca una funzione' })).toBeVisible({ timeout: 15_000 });
  expect((await app.evaluate(() => globalThis.SN_STORAGE.getSettings())).theme).toBe('dark');
});

test('una riflessione senza richieste non fa nascere nessuna segnalazione (#2348)', async ({ app }) => {
  test.setTimeout(60_000);
  const chat = await home(app);
  await spiaSegnalazioni(app);
  await modelloFinto(app, [{ text: 'Hai ragione: ereditare un default è una scelta per omissione. Le convenzioni restano '
    + 'perché nessuno le rimette in discussione; in Filo colori e animazioni li trovi in Preferenze, nella sezione Aspetto.' }]);
  await chiedi(chat, 'che sia ereditato non significa che non sia una scelta. i colori della selezione, le animazioni '
    + 'dello scorrimento: Apple li ha decisi decenni fa e tutti li tengono per inerzia');
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'scelta per omissione' })).toBeVisible({ timeout: 15_000 });
  await nessunaSegnalazione(app, chat);
});
