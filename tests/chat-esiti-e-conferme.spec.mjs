// #1685 — la chat della home racconta com'è andata ogni azione e cosa aspetta il sì: riaperta, dopo un riavvio, in
// un'altra conversazione (#1130.2, #1294); dopo l'OK l'esito torna al modello, che continua o chiude muto (#1373); una
// conversazione chiusa in una home non la continua un'altra (#1443.2). Modello finto e nessuna rete.

import { test, expect } from './fixtures/electron.mjs';
import { join } from 'node:path';
import { mkdirSync, writeFileSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { home, modelloFinto, guardianoPassa, chiedi, chiamateAlModello, ripristina } from './helpers/chatFinta.mjs';
import { livelloAutonomia } from './helpers/autonomia.mjs';
import { clickConfirm, scrollConfirmToEnd, fillConfirmInput, CONFIRM_HOST } from './helpers/confirm.mjs';
import { cartellaTemporanea, togliCartella } from './helpers/percorsi.mjs';

test.describe.configure({ timeout: 90_000 });

const chatsDellaHome = (app) => app.evaluate(() => globalThis.SN_FILO_CHATS.list().then((l) => l.filter((c) => !c.app)));
const chatCon = async (app, testo) => (await chatsDellaHome(app)).find((c) => c.messages.some((m) => m.text === testo)) || null;
// Le azioni scritte nella conversazione salvata, col motivo: «fallito:detto no alla conferma».
const esitiDi = async (app, testo) => ((await chatCon(app, testo))?.messages || []).flatMap((m) => m.esiti || [])
  .map((v) => (v.motivo ? `${v.esito}:${v.motivo}` : v.esito));
const NO = 'fallito:detto no alla conferma';
const turnoFinito = (page) => expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
const quanteChiamate = async (app) => (await chiamateAlModello(app)).length;

// Riaperta come dopo un riavvio: la memoria del main non c'è più, al modello resta solo ciò che l'archivio ha scritto.
async function riapri(app, page, testo) {
  const { id } = await chatCon(app, testo);
  await app.evaluate((_e, c) => { globalThis.SN_CONTESTO_FILO.dimentica(c); globalThis.SN_CLOSE_FILO_CHAT(c); }, id);
  await page.goto(`filo://dashboard/dashboard.html?chat=${encodeURIComponent(id)}`);
}
// Il turno di Filo che risponde a un messaggio, come il modello lo riceve: tutto quello che c'è fra quel messaggio e il
// prossimo dell'utente.
function rispostaA(storia, testo) {
  const i = storia.findIndex((m) => m.role === 'user' && typeof m.content === 'string' && m.content.includes(testo));
  const dopo = [];
  for (const m of storia.slice(i + 1)) {
    if (m.role === 'user') break;
    dopo.push(typeof m.content === 'string' ? m.content : JSON.stringify(m.content || ''));
    if (Array.isArray(m.tool_calls)) dopo.push(JSON.stringify(m.tool_calls));
  }
  return dopo.join('\n');
}
const turniVuoti = (storia) => storia.filter((m) => m.role === 'assistant' && !(Array.isArray(m.tool_calls) && m.tool_calls.length)
  && (!String(typeof m.content === 'string' ? m.content : '').trim() || m.content === '(nessun testo)'));
const testoDi = (m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content || ''));
const ultimoMessaggio = (c) => testoDi(c[c.length - 1]);
const senzaIcona = (t) => String(t || '').replace(/^[^A-Za-zÀ-ÿ]+/, '').trim();

// Senza modalità terminale un comando non parte: un'azione che non riesce, col suo perché.
const terminale = (app, enabled) => app.evaluate((_e, si) => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: si } }), enabled);
// Con l'autonomia più prudente ogni comando chiede un OK.
async function comandiDaConfermare(app) {
  await terminale(app, true);
  await livelloAutonomia(app, 'conservativo');
}

const FEEDBACK = { id: 'f1', name: 'INVIA_FEEDBACK', arguments: '{"testo":"Il timer non suona.","titolo":"Timer muto"}' };
// Accendere il terminale chiede la parola «conferma» (#530) e riesce anche senza rete.
const TERMINALE = { id: 'p1', name: 'IMPOSTA_PREFERENZA', arguments: '{"chiave":"modalita_terminale","valore":true}' };
const PULISCI = { id: 'i1', name: 'PULISCI_TAB', arguments: '{}' };
const mkdir = (id, dir, nome) => ({ id, name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando: `mkdir "${join(dir, nome)}"`, spiegazione: `Creo la cartella ${nome}` }) });
const bottoneCartella = (page, nome) => page.locator('.dash-bubble-filo .dash-action-btn', { hasText: `Creo la cartella ${nome}` });

async function confermaScritta(page) {
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  await fillConfirmInput(page, 'conferma');
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'danger');
}
async function okAlBottone(page, bottone, esito = /^✓/) {
  await bottone.click();
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 5_000 });
  if (await page.locator(`${CONFIRM_HOST} input`).count()) await fillConfirmInput(page, 'conferma');
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'ok');
  await expect(bottone).toHaveText(esito, { timeout: 10_000 });
}

test('#1294 riaperta, la chat racconta la cosa fatta e quella non riuscita col perché, e il modello lo legge', async ({ app }) => {
  const page = await home(app);
  await terminale(app, false);
  await modelloFinto(app, [
    { toolCalls: [
      { id: 't1', name: 'TIMER', arguments: '{"secondi":300,"etichetta":"Pasta"}' },
      { id: 'c1', name: 'ESEGUI_COMANDO', arguments: '{"comando":"ls","spiegazione":"Elenco i file"}' },
    ] },
    { text: 'Il timer è partito, il comando no.' },
    { text: 'Ok.' },
  ]);
  await chiedi(page, 'timer di 5 minuti per la pasta e lancia ls');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Il timer è partito' })).toBeVisible({ timeout: 10_000 });
  // Il testo scorre prima che il turno finisca: la memoria si dimentica dopo che il main l'ha scritta.
  await turnoFinito(page);
  await riapri(app, page, 'timer di 5 minuti per la pasta e lancia ls');
  const bolla = page.locator('.dash-bubble-filo', { hasText: 'Il timer è partito' });
  await expect(bolla.locator('.dash-activity-row', { hasText: 'Pasta' })).toHaveText(/Timer avviato · Pasta · 5 min/, { timeout: 8_000 });
  await expect(bolla.locator('.dash-activity-row', { hasText: /Comando non eseguito · la modalità terminale è spenta/ })).toBeVisible();

  await chiedi(page, 'e il comando?');
  await expect.poll(() => quanteChiamate(app), { timeout: 10_000 }).toBe(3);
  const detto = rispostaA((await chiamateAlModello(app))[2], 'timer di 5 minuti per la pasta');
  expect(detto).toMatch(/fatta: Timer avviato · Pasta · 5 min/);
  expect(detto).toMatch(/NON riuscita: .*\(perché: la modalità terminale è spenta\)/);
  await ripristina(app);
});

// Ogni bottone che la risposta lasciava da cliccare torna con la chat riaperta (#1294).
test('#1294 riaperta, la chat ridà il file, l\'appunto e la pagina che la risposta mostrava', async ({ app, shell, testServer }) => {
  const dir = join(await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR), 'Ricevute');
  const file = join(dir, 'ricevuta-assicurazione.pdf');
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, '%PDF-1.4\n');
  const url = testServer.html('<title>Posta</title><h1>Posta</h1>');
  try {
    const page = await home(app);
    await modelloFinto(app, [
      { text: 'Ecco tutto.', toolCalls: [
        { id: 'a1', name: 'SALVA_APPUNTO', arguments: '{"testo":"comprare il latte","contesto":"spesa"}' },
        { id: 'f1', name: 'APRI_FILE', arguments: JSON.stringify({ percorso: file, etichetta: 'La ricevuta' }) },
        { id: 'n1', name: 'NAVIGA', arguments: JSON.stringify({ url, etichetta: 'Posta' }) },
      ] },
      { text: '' },
    ]);
    await guardianoPassa(app);
    await chiedi(page, 'segna il latte, mostrami la ricevuta e apri la posta');
    await expect(shell.locator('.tab')).toHaveCount(2, { timeout: 10_000 });
    await turnoFinito(page);
    await riapri(app, page, 'segna il latte, mostrami la ricevuta e apri la posta');
    const bolla = page.locator('.dash-bubble-filo');
    await expect(bolla.locator('.dash-file-btn')).toHaveAttribute('data-percorso', file, { timeout: 8_000 });
    await expect(bolla.locator('[data-action="openNotes"]')).toHaveCount(1);
    const link = bolla.locator('.dash-action-link-chip');
    await expect(link).toContainText('Posta');
    const attiva = async () => {
      const s = await shell.evaluate(() => window.filoShell.tabs.snapshot());
      return (s.tabs.find((t) => t.id === s.activeId) || {}).url || '';
    };
    await shell.locator('.tab').first().click();
    await expect.poll(attiva, { timeout: 5_000 }).not.toBe(url);
    await link.click();
    await expect.poll(attiva, { timeout: 10_000, message: 'il collegamento porta alla pagina' }).toBe(url);
  } finally {
    await ripristina(app);
    rmSync(dir, { recursive: true, force: true });
  }
});

// Dopo l'OK il modello riparte sempre con l'esito, come negli harness di Anthropic: a lavoro finito chiude muto.
test('#1373 un comando secco confermato: Filo riparte con l\'esito e, a lavoro finito, chiude senza una bolla in più', async ({ app }) => {
  const page = await home(app);
  await terminale(app, false);
  await modelloFinto(app, [{ text: '', toolCalls: [TERMINALE] }, { text: '' }]);
  await chiedi(page, 'accendi il terminale');
  await confermaScritta(page);
  await expect(page.locator('.dash-action-btn', { hasText: /^✓/ })).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => quanteChiamate(app), { timeout: 8_000, message: 'dopo l\'OK l\'esito torna al modello' }).toBe(2);
  const ch = await chiamateAlModello(app);
  const ultima = ch[1][ch[1].length - 1];
  expect(ultima.role).toBe('user');
  expect(String(ultima.content), 'il modello legge com\'è andata, non solo «riprendi»').toMatch(/conferma[\s\S]*fatta: [^\n]*terminale/i);
  await turnoFinito(page);
  await page.waitForTimeout(500);
  await expect(page.locator('.dash-bubble-filo'), 'nessuna bolla vuota né «(vuoto)» dopo il sì').toHaveCount(1);
  await expect(page.locator('.dash-activity-row', { hasText: 'Conferma chiesta' }), 'la domanda ha lasciato il posto all\'esito').toHaveCount(0);
  expect(await esitiDi(app, 'accendi il terminale')).toEqual(['fatto']);
  // Il messaggio dopo non porta al modello un turno vuoto, che alcuni fornitori rifiutano.
  await chiedi(page, 'grazie');
  await expect.poll(() => quanteChiamate(app), { timeout: 10_000 }).toBe(3);
  expect(turniVuoti((await chiamateAlModello(app))[2]), 'nessun turno vuoto va al modello').toEqual([]);
  await ripristina(app);
});

test('un no alla conferma non richiama il modello, e resta un no: nel diario, al messaggio dopo, e riaperta dopo un riavvio', async ({ app }) => {
  const page = await home(app);
  await terminale(app, false);
  await modelloFinto(app, [{ text: '', toolCalls: [TERMINALE] }, { text: 'Va bene.' }]);
  await chiedi(page, 'accendi il terminale');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  await clickConfirm(page, 'cancel');
  const righe = page.locator('.dash-activity .dash-activity-row');
  const delNo = righe.filter({ hasText: 'detto no alla conferma' });
  await expect(delNo, 'in diretta la riga dice il no').toHaveCount(1, { timeout: 8_000 });
  await expect(righe.filter({ hasText: 'Conferma chiesta' }), 'la domanda non resta aperta accanto al no').toHaveCount(0);
  const inDiretta = senzaIcona(await delNo.textContent());
  await page.waitForTimeout(1500);
  expect(await quanteChiamate(app), 'dopo un no Filo aspetta l\'utente').toBe(1);
  await chiedi(page, 'lascia stare, dimmi l\'ora');
  await expect.poll(() => quanteChiamate(app), { timeout: 10_000 }).toBe(2);
  // Il no arriva in coda, nella domanda dopo: il turno della proposta resta com'era (#1562.1).
  const domanda = (await chiamateAlModello(app))[1].filter((m) => m.role === 'user').at(-1);
  expect(testoDi(domanda), 'il modello sa del no').toMatch(/Dopo la tua risposta[\s\S]*detto NO alla conferma[\s\S]*terminale/i);
  await turnoFinito(page);
  expect(await esitiDi(app, 'accendi il terminale')).toEqual([NO]);

  await riapri(app, page, 'accendi il terminale');
  const riaperta = page.locator('.dash-bubble-filo .dash-activity-row');
  await expect(riaperta).toHaveCount(1, { timeout: 8_000 });
  expect(senzaIcona(await riaperta.textContent()), 'riaperta, la stessa riga').toBe(inDiretta);
  await chiedi(page, 'come va?');
  await expect.poll(() => quanteChiamate(app), { timeout: 10_000 }).toBe(3);
  const storia = (await chiamateAlModello(app))[2];
  const risposta = rispostaA(storia, 'accendi il terminale');
  expect(risposta).toMatch(/NON fatta, l'utente ha detto NO alla conferma \(non riproporla da te[^\n]*\): [^\n]*terminale/i);
  expect(risposta).not.toMatch(/non l'aveva ancora data/);
  expect(turniVuoti(storia), 'nessun turno vuoto va al modello').toEqual([]);
  await ripristina(app);
});

test('#1294 la conferma data dopo aver cambiato conversazione resta in quella dove è nato il bottone', async ({ app }) => {
  const page = await home(app);
  await terminale(app, false);
  await modelloFinto(app, [{ text: '', toolCalls: [TERMINALE] }]);
  await chiedi(page, 'accendi il terminale');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  await clickConfirm(page, 'cancel');
  const nata = await chatCon(app, 'accendi il terminale');
  await chiedi(page, '/clear');
  await page.locator('.dash-bubble-filo .dash-action-btn-primary').click();
  await confermaScritta(page);
  await expect(page.locator('.dash-action-btn', { hasText: /^✓/ })).toBeVisible({ timeout: 10_000 });
  await expect.poll(async () => {
    const c = (await chatsDellaHome(app)).find((x) => x.id === nata.id);
    return c.messages.flatMap((m) => m.esiti || []).map((v) => v.esito);
  }, { timeout: 5_000 }).toEqual(['fatto']);
  const altre = (await chatsDellaHome(app)).filter((c) => c.id !== nata.id);
  expect(altre.flatMap((c) => c.messages.flatMap((m) => m.esiti || [])), 'nessuna conversazione nuova con dentro solo la conferma').toEqual([]);
  await page.waitForTimeout(1500);
  expect(await quanteChiamate(app), 'l\'OK della conversazione di prima non fa ripartire il lavoro in quella nuova').toBe(1);
  await ripristina(app);
});

test('#1443.2 chiusa in una home, la conversazione non la continua un\'altra home già aperta su di essa', async ({ app, shell, openTab }) => {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await home(app);
  await modelloFinto(app, [
    { toolCalls: [{ id: 'f1', name: 'COMANDO_FINESTRA', arguments: '{"comando":"home"}' }] },
    { text: 'Sei già qui, nella home.' },
    { text: 'Di niente.' },
  ]);
  await chiedi(page, 'portami alla home');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Sei già qui' })).toBeVisible({ timeout: 10_000 });

  const b = await openTab('filo://newtab/');
  await expect(b.locator('#input')).toBeVisible();
  await expect(b.locator('.dash-bubble-user', { hasText: 'portami alla home' })).toBeVisible({ timeout: 10_000 });
  await shell.locator('.tab').first().click();
  await page.locator('.dash-action-btn', { hasText: 'Chiudi la conversazione' }).click();
  const chiusa = (await chatCon(app, 'portami alla home')).id;
  await expect.poll(async () => (await chatsDellaHome(app)).find((c) => c.id === chiusa)?.finita).toBe(true);
  await shell.locator('.tab').nth(1).click();
  await chiedi(b, 'grazie');
  await expect(b.locator('.dash-bubble-filo', { hasText: 'Di niente.' })).toBeVisible({ timeout: 10_000 });
  const dove = await chatCon(app, 'grazie');
  expect(dove && dove.id, 'il messaggio dopo apre una conversazione nuova').not.toBe(chiusa);
  await ripristina(app);
});

test('#1685 un OK dato mentre Filo risponde a un altro messaggio riprende il lavoro a risposta finita', async ({ app }) => {
  const dir = cartellaTemporanea('esiti-conferme-');
  try {
    const page = await home(app);
    await comandiDaConfermare(app);
    await modelloFinto(app, [
      { text: 'Creo la cartella.', toolCalls: [mkdir('c1', dir, 'tre')] },
      { text: 'Aspetto il tuo OK.' },
      { text: 'Sono le dieci.', ritardoMs: 3000 },
      { text: 'Cartella creata, ho finito.' },
    ]);
    await chiedi(page, 'crea la cartella tre');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Aspetto il tuo OK' })).toBeVisible({ timeout: 10_000 });
    await turnoFinito(page);
    await chiedi(page, 'intanto che ore sono?');
    await expect.poll(() => quanteChiamate(app), { timeout: 5_000 }).toBe(3);
    await okAlBottone(page, bottoneCartella(page, 'tre'));
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Sono le dieci' })).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Cartella creata, ho finito' })).toBeVisible({ timeout: 10_000 });
    expect(ultimoMessaggio((await chiamateAlModello(app))[3])).toMatch(/fatta: Comando eseguito · mkdir[^\n]*tre/);
  } finally {
    await ripristina(app);
    togliCartella(dir);
  }
});

test('#1685 chiusa in una home mentre l\'altra sta rispondendo dentro di essa: domanda e risposta restano una volta sola', async ({ app, shell, openTab }) => {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await home(app);
  await modelloFinto(app, [{ text: 'Ciao a te.' }, { text: 'Bene, grazie.', ritardoMs: 4000 }]);
  await chiedi(page, 'ciao filo');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Ciao a te' })).toBeVisible({ timeout: 10_000 });
  await turnoFinito(page);
  const b = await openTab('filo://newtab/');
  await expect(b.locator('.dash-bubble-user', { hasText: 'ciao filo' })).toBeVisible({ timeout: 10_000 });
  await chiedi(b, 'come stai');
  await b.waitForTimeout(800);
  await shell.locator('.tab').first().click();
  await chiedi(page, '/clear');
  await shell.locator('.tab').nth(1).click();
  await expect(b.locator('.dash-bubble-filo', { hasText: 'Bene, grazie.' }).first()).toBeVisible({ timeout: 10_000 });
  await turnoFinito(b);
  await b.waitForTimeout(1500);
  await expect(b.locator('.dash-bubble-user', { hasText: 'come stai' })).toHaveCount(1);
  await expect(b.locator('.dash-bubble-filo', { hasText: 'Bene, grazie.' })).toHaveCount(1);
  await ripristina(app);
});

// Un sì dato al bottone dopo il turno chiude la domanda nella risposta che l'aveva fatta (#1685).
test('#1685 comando confermato al bottone: riaperta dopo un riavvio, la riga dice fatto e il modello lo sa', async ({ app }) => {
  const dir = cartellaTemporanea('esiti-conferme-');
  try {
    const page = await home(app);
    await comandiDaConfermare(app);
    await modelloFinto(app, [{ text: 'Creo la cartella.', toolCalls: [mkdir('c1', dir, 'nuova')] }, { text: '' }, { text: 'Ok.' }]);
    await chiedi(page, 'crea la cartella nuova');
    await turnoFinito(page);
    await okAlBottone(page, bottoneCartella(page, 'nuova'));
    await expect.poll(() => esitiDi(app, 'crea la cartella nuova'), { timeout: 8_000 }).toEqual(['fatto']);
    // L'esito si scrive prima che Filo riprenda: finita dopo il riavvio finto, la ripresa rimetterebbe il turno in memoria.
    await expect.poll(() => quanteChiamate(app), { timeout: 8_000 }).toBe(2);
    await turnoFinito(page);
    await riapri(app, page, 'crea la cartella nuova');
    const bolla = page.locator('.dash-bubble-filo', { hasText: 'Creo la cartella.' });
    await expect(bolla.locator('.dash-activity-row')).toHaveText(/Comando eseguito.*mkdir.*nuova/, { timeout: 8_000 });
    await expect(bolla).not.toContainText('Conferma chiesta');
    const prima = await quanteChiamate(app);
    await chiedi(page, 'l\'hai creata?');
    await expect.poll(() => quanteChiamate(app), { timeout: 10_000 }).toBeGreaterThan(prima);
    const storia = (await chiamateAlModello(app)).at(-1);
    const risposta = rispostaA(storia, 'crea la cartella nuova');
    expect(risposta, 'dopo un riavvio il modello sa che è fatta').toMatch(/(CONFERMATO e il sistema ha eseguito|fatta: )[\s\S]*nuova/);
    expect(risposta).not.toMatch(/non l'aveva ancora data|azioni di questo turno/);
    expect(turniVuoti(storia)).toEqual([]);
  } finally {
    await ripristina(app);
    togliCartella(dir);
  }
});

// I file .ics che il bottone passa al calendario dell'utente, un evento per file; `esito` è quello che dice il sistema.
async function calendarioFinto(app, esito = '') {
  await app.evaluate(({ shell }, e) => {
    globalThis.__openPathVero = shell.openPath;
    globalThis.__icsAperti = [];
    shell.openPath = async (f) => { globalThis.__icsAperti.push(f); return e; };
  }, esito);
}
const calendarioVero = (app) => app.evaluate(({ shell }) => { if (globalThis.__openPathVero) shell.openPath = globalThis.__openPathVero; });
const eventiAperti = async (app) => (await app.evaluate(() => globalThis.__icsAperti || [])).map((f) => {
  const testo = readFileSync(f, 'utf8').replace(/\r?\n[ \t]/g, '');
  return ['SUMMARY', 'DTSTART', 'DTEND', 'LOCATION', 'DESCRIPTION'].map((k) => (testo.match(new RegExp(`^${k}[^\\r\\n]*`, 'm')) || [''])[0]).filter(Boolean).join(' ');
}).sort();

test('riaperta la chat, «Aggiungi al calendario» manda gli eventi della proposta interi, e poi la chat li dice aggiunti', async ({ app }) => {
  const page = await home(app);
  await calendarioFinto(app);
  const note = `Portare:\n- tessera\n${'Arrivare prima. '.repeat(40)}Fine delle note.`;
  const testo = 'ferie dal 10 al 15 dicembre, riunione il primo alle 10 per due ore, corso il 2 dalle 10 alle 13:30';
  const evento = (id, dati) => ({ id, name: 'EVENTO_CALENDARIO', arguments: JSON.stringify(dati) });
  try {
    await modelloFinto(app, [{ text: 'Ecco gli eventi.', toolCalls: [
      evento('e1', { data: '2026-12-10', data_fine: '2026-12-15', titolo: 'Ferie' }),
      evento('e2', { data: '2026-12-01', ora: '10:00', durata_min: 120, titolo: 'Riunione', dettagli: note }),
      evento('e3', { data: '2026-12-02', ora: '10:00', ora_fine: '13:30', titolo: 'Corso', luogo: 'Ospedale San Paolo\nPadiglione B' }),
    ] }, { text: '' }]);
    await chiedi(page, testo);
    await turnoFinito(page);
    await riapri(app, page, testo);
    const bottoni = page.locator('.dash-bubble-filo .dash-action-btn', { hasText: 'Aggiungi al calendario' });
    await expect(bottoni, 'riaperta, tornano i tre bottoni').toHaveCount(3, { timeout: 8_000 });
    for (let n = 3; n > 0; n--) {
      await bottoni.first().click();
      await expect(bottoni).toHaveCount(n - 1, { timeout: 10_000 });
    }
    // Il bottone sparisce prima che il calendario riceva l'ultimo file: si aspetta che arrivino tutti e tre.
    await expect.poll(() => eventiAperti(app), { timeout: 10_000 }).toEqual([
      'SUMMARY:Corso DTSTART:20261202T100000 DTEND:20261202T133000 LOCATION:Ospedale San Paolo\\nPadiglione B',
      'SUMMARY:Ferie DTSTART;VALUE=DATE:20261210 DTEND;VALUE=DATE:20261216',
      `SUMMARY:Riunione DTSTART:20261201T100000 DTEND:20261201T120000 DESCRIPTION:${note.replaceAll('\n', '\\n')}`,
    ]);
    await expect.poll(() => esitiDi(app, testo), { timeout: 8_000 }).toEqual(['compiuto', 'compiuto', 'compiuto']);
    await riapri(app, page, testo);
    const bolla = page.locator('.dash-bubble-filo', { hasText: 'Ecco gli eventi.' });
    await expect(bolla).toContainText('Evento aggiunto al calendario', { timeout: 8_000 });
    await expect(bolla).not.toContainText('proposto');
  } finally {
    await calendarioVero(app);
    await ripristina(app);
  }
});

test('#1685 un evento che nessun programma apre: il bottone, la chat riaperta e il modello non lo dicono nel calendario', async ({ app }) => {
  const page = await home(app);
  await calendarioFinto(app, 'nessuna applicazione');
  const testo = 'metti il dentista il primo dicembre';
  try {
    await modelloFinto(app, [
      { text: 'Ecco l\'evento.', toolCalls: [{ id: 'e1', name: 'EVENTO_CALENDARIO', arguments: '{"data":"2026-12-01","ora":"10:00","titolo":"Dentista"}' }] },
      { text: 'Ok.' },
    ]);
    await chiedi(page, testo);
    await turnoFinito(page);
    await page.locator('.dash-bubble-filo .dash-action-btn', { hasText: 'Aggiungi al calendario' }).click();
    await expect(page.locator('.dash-bubble-filo .dash-action-btn', { hasText: 'Evento salvato' })).toBeVisible({ timeout: 10_000 });
    await chiedi(page, 'è in calendario?');
    await expect.poll(() => quanteChiamate(app), { timeout: 10_000 }).toBe(2);
    const detto = JSON.stringify((await chiamateAlModello(app))[1]);
    expect(detto, 'la scheda aperta dice al modello quello che dice il bottone').toContain('il calendario non si è aperto');
    expect(detto).not.toContain('Evento aggiunto al calendario');
    await turnoFinito(page);

    await riapri(app, page, testo);
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Ecco l\'evento.' })).toContainText('il calendario non si è aperto', { timeout: 8_000 });
    await chiedi(page, 'sicuro?');
    await expect.poll(() => quanteChiamate(app), { timeout: 10_000 }).toBe(3);
    expect(rispostaA((await chiamateAlModello(app))[2], testo)).toMatch(/fatta: Evento salvato in un file, il calendario non si è aperto/);
  } finally {
    await calendarioVero(app);
    await ripristina(app);
  }
});

// Una cartella sotto un file non nasce su nessun sistema: il comando parte ed esce con errore, ovunque.
test('#1373 un comando che non riesce dopo l\'OK: il modello riceve il perché, e riaperta dopo un riavvio la chat lo dice ancora', async ({ app }) => {
  const dir = cartellaTemporanea('esiti-conferme-');
  writeFileSync(join(dir, 'blocco'), 'un file, non una cartella');
  try {
    const page = await home(app);
    await comandiDaConfermare(app);
    await modelloFinto(app, [{ text: '', toolCalls: [mkdir('c1', dir, join('blocco', 'sotto'))] }, { text: 'NON È ANDATO: lì c\'è un file.' }, { text: 'Ok.' }]);
    await chiedi(page, 'crea la sottocartella');
    await turnoFinito(page);
    await okAlBottone(page, page.locator('.dash-bubble-filo .dash-action-btn', { hasText: 'Creo la cartella' }), /^✗/);
    await expect(page.locator('.dash-bubble-filo', { hasText: 'NON È ANDATO' }), 'il modello dice in chat cosa non è andato').toBeVisible({ timeout: 10_000 });
    const ch = await chiamateAlModello(app);
    expect(ch).toHaveLength(2);
    expect(ultimoMessaggio(ch[1]), 'il modello riceve com\'è andata, col perché').toMatch(/NON riuscita: Creo la cartella [^\n]*\(perché: (?!uscito con codice)[^\n]+\)/);
    await turnoFinito(page);

    await riapri(app, page, 'crea la sottocartella');
    await expect(page.locator('.dash-bubble-filo .dash-activity-row').first()).toHaveText(/Comando non riuscito · (?!uscito con codice)\S/, { timeout: 8_000 });
    await chiedi(page, 'quel comando è partito?');
    await expect.poll(() => quanteChiamate(app), { timeout: 10_000 }).toBe(3);
    expect(rispostaA((await chiamateAlModello(app))[2], 'crea la sottocartella'), 'dopo un riavvio il modello sa perché')
      .toMatch(/NON riuscita: [^\n]*\(perché: (?!uscito con codice)[^\n]+\)/);
  } finally {
    await ripristina(app);
    togliCartella(dir);
  }
});

// Una conferma rimasta senza risposta (#1294 punto 5): riaperta, il bottone c'è ancora e chiede il sì come allora. Un no
// non richiama il modello; dato il sì, il comando parte, la domanda si chiude nella sua risposta e il modello riprende.
test('#1685 un comando proposto e mai confermato: riaperta dopo un riavvio, il modello sa che aspetta, un no non fa partire niente e il sì lo fa partire', async ({ app }) => {
  const dir = cartellaTemporanea('esiti-conferme-');
  try {
    const page = await home(app);
    await comandiDaConfermare(app);
    await modelloFinto(app, [
      { text: 'Creo la cartella.', toolCalls: [mkdir('c1', dir, 'tre')] }, { text: 'Aspetto il tuo OK.' },
      { text: 'Ti aspetto.' }, { text: 'Fatto, ho finito.' },
    ]);
    await chiedi(page, 'crea la cartella tre');
    await expect(bottoneCartella(page, 'tre')).toBeVisible({ timeout: 10_000 });
    await turnoFinito(page);
    await riapri(app, page, 'crea la cartella tre');
    const bottone = bottoneCartella(page, 'tre');
    await expect(bottone, 'riaperta, la conferma ancora da dare ha il suo bottone').toBeVisible({ timeout: 8_000 });
    await expect(page.locator(CONFIRM_HOST), 'riaperta, il popup non si apre da solo').toHaveCount(0);
    await chiedi(page, 'allora?');
    await expect.poll(() => quanteChiamate(app), { timeout: 10_000 }).toBe(3);
    expect(rispostaA((await chiamateAlModello(app))[2], 'crea la cartella tre'), 'il modello sa che la proposta aspetta il sì')
      .toMatch(/NON fatta: chiesta la conferma all'utente, che allora non l'aveva ancora data: Creo la cartella tre/);
    await turnoFinito(page);
    await bottone.click();
    await clickConfirm(page, 'cancel', { timeout: 5_000 });
    await expect.poll(() => esitiDi(app, 'crea la cartella tre'), { timeout: 8_000 }).toEqual([NO]);
    await page.waitForTimeout(1500);
    expect(existsSync(join(dir, 'tre'))).toBe(false);
    expect(await quanteChiamate(app), 'un no non richiama il modello, come in diretta').toBe(3);
    await okAlBottone(page, bottone);
    await expect.poll(() => existsSync(join(dir, 'tre')), { timeout: 10_000 }).toBe(true);
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Fatto, ho finito.' })).toBeVisible({ timeout: 10_000 });
    await expect.poll(() => esitiDi(app, 'crea la cartella tre'), { timeout: 8_000 }).toEqual(['fatto']);
  } finally {
    await ripristina(app);
    togliCartella(dir);
  }
});

// Il riordino e l'eliminazione dall'archivio chiedono col loro pannello: un no o un guasto restano scritti nella
// conversazione come per le altre conferme, e un guasto torna al modello (#1373).
test('#1685 il riordino: un no resta un no, e un riordino che non riesce lo sanno la chat e il modello', async ({ app }) => {
  const page = await home(app);
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    globalThis.__triageVero = win._filoTabs.runAutoTriage;
    win._filoTabs.runAutoTriage = async () => ({ giudizioMancato: true });
  });
  try {
    await livelloAutonomia(app, 'conservativo');
    await modelloFinto(app, [{ toolCalls: [PULISCI] }, { text: 'Valuto le schede.' }, { text: 'NON RIUSCITO, riprova.' }]);
    await chiedi(page, 'riordina le schede');
    const btn = page.locator('.dash-action-btn', { hasText: 'Riordina e archivia' });
    await expect(btn).toBeVisible({ timeout: 10_000 });
    await turnoFinito(page);
    await btn.click();
    await clickConfirm(page, 'cancel', { timeout: 10_000 });
    await expect.poll(() => esitiDi(app, 'riordina le schede'), { timeout: 8_000 }).toEqual([NO]);
    // Nel diario la domanda del pannello diventa il no, poi il guasto: una riga sola per il riordino (#2789).
    const righe = page.locator('.dash-activity .dash-activity-row');
    await expect(righe.filter({ hasText: 'detto no alla conferma' })).toHaveCount(1, { timeout: 5_000 });
    await expect(righe.filter({ hasText: 'Conferma chiesta' })).toHaveCount(0);
    await page.waitForTimeout(800);
    expect(await quanteChiamate(app), 'un no non fa ripartire il lavoro').toBe(2);
    await btn.click();
    await clickConfirm(page, 'ok', { timeout: 10_000 });
    await expect(page.locator('.dash-bubble-filo', { hasText: 'NON RIUSCITO, riprova' }), 'il guasto torna al modello').toHaveCount(1, { timeout: 10_000 });
    await turnoFinito(page);
    // Il modello che riparte legge la domanda del pannello, non il nome interno dell'azione (#2794.2).
    const dopoIlGuasto = ultimoMessaggio((await chiamateAlModello(app))[2]);
    expect(dopoIlGuasto).toMatch(/NON riuscita: Riordinare le schede[^\n]*\(perché: Filo non è riuscito a valutare le schede/);
    expect(dopoIlGuasto).not.toMatch(/PULISCI_TAB/);
    await expect(righe.filter({ hasText: /Filo non è riuscito a valutare le schede/ })).toHaveCount(1);
    await expect(righe.filter({ hasText: 'detto no alla conferma' })).toHaveCount(0);
    await riapri(app, page, 'riordina le schede');
    await expect(page.locator('.dash-bubble-filo .dash-activity-row').first()).toHaveText(/Riordino non riuscito · Filo non è riuscito a valutare le schede/, { timeout: 8_000 });
  } finally {
    await app.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
      if (globalThis.__triageVero) win._filoTabs.runAutoTriage = globalThis.__triageVero;
    });
    await ripristina(app);
  }
});

// Il pannello del riordino è una conferma della stessa risposta come i bottoni: la ripresa aspetta anche lui (#2794.1).
test('riordino e comando nella stessa risposta: Filo riprende solo quando hanno risposto tutti e due, con l\'OK dell\'uno e il no dell\'altro', async ({ app }) => {
  const dir = cartellaTemporanea('esiti-conferme-');
  try {
    const page = await home(app);
    await comandiDaConfermare(app);
    await modelloFinto(app, [{ toolCalls: [PULISCI, mkdir('c1', dir, 'undici')] }, { text: 'Ti chiedo due conferme.' }, { text: 'RIPRESO CON TUTTO' }]);
    await chiedi(page, 'riordina le schede e crea la cartella undici');
    const riordino = page.locator('.dash-action-btn', { hasText: 'Riordina e archivia' });
    await expect(riordino).toBeVisible({ timeout: 10_000 });
    await turnoFinito(page);
    await okAlBottone(page, bottoneCartella(page, 'undici'));
    await page.waitForTimeout(1500);
    expect(await quanteChiamate(app), 'il riordino aspetta ancora la sua risposta').toBe(2);
    await riordino.click();
    await clickConfirm(page, 'cancel', { timeout: 10_000 });
    await expect(page.locator('.dash-bubble-filo', { hasText: 'RIPRESO CON TUTTO' })).toBeVisible({ timeout: 10_000 });
    const ch = await chiamateAlModello(app);
    expect(ch).toHaveLength(3);
    const ultimo = ultimoMessaggio(ch[2]);
    expect(ultimo, 'la ripresa porta l\'OK').toMatch(/fatta: Comando eseguito[^\n]*undici/);
    expect(ultimo, 'e il no, con la domanda del pannello').toMatch(/NON fatta, l'utente ha detto NO alla conferma \(non riproporla da te[^\n]*\): Riordinare le schede/);
    expect(ultimo).not.toMatch(/PULISCI_TAB/);
  } finally {
    await ripristina(app);
    togliCartella(dir);
  }
});

test('#1685 eliminazione dall\'archivio: un no resta un no, e una non riuscita la sanno la chat e il modello', async ({ app }) => {
  const page = await home(app);
  await app.evaluate(async () => {
    const A = globalThis.SN_ARCHIVED_TABS;
    for (const i of [1, 2]) await A.archive({ url: `https://archiviata-${i}.test/`, title: `Archiviata ${i}`, closedAt: new Date().toISOString() });
    globalThis.__removeManyVero = A.removeMany;
  });
  const archiviate = () => app.evaluate(async () => (await globalThis.SN_ARCHIVED_TABS.list()).length);
  try {
    await modelloFinto(app, [{ toolCalls: [{ id: 'a1', name: 'CANCELLA_ARCHIVIO', arguments: '{"tutto":true}' }] }, { text: 'Ecco l\'archivio.' }, { text: 'NON ELIMINATE: riprova.' }]);
    await chiedi(page, 'svuota l\'archivio');
    const elimina = page.locator('.dash-delete-panel .dash-action-btn-danger');
    await expect(elimina).toBeVisible({ timeout: 10_000 });
    await turnoFinito(page);
    await elimina.click();
    await clickConfirm(page, 'cancel', { timeout: 5_000 });
    await expect.poll(() => esitiDi(app, 'svuota l\'archivio'), { timeout: 8_000 }).toEqual([NO]);
    await page.waitForTimeout(800);
    expect(await quanteChiamate(app), 'un no non fa ripartire il lavoro').toBe(2);
    expect(await archiviate(), 'il no non ha eliminato niente').toBe(2);
    await app.evaluate(() => { globalThis.SN_ARCHIVED_TABS.removeMany = async () => { throw new Error('disco pieno'); }; });
    await elimina.click();
    // Cancellare per sempre è costo 4 (#1312): il riquadro vuole la parola «conferma».
    await confermaScritta(page);
    await expect(page.locator('.dash-bubble-filo', { hasText: 'NON ELIMINATE' }), 'il guasto torna al modello').toBeVisible({ timeout: 10_000 });
    const dopoIlGuasto = ultimoMessaggio((await chiamateAlModello(app))[2]);
    expect(dopoIlGuasto, 'la domanda del pannello, non il nome interno (#2794.2)').toMatch(/NON riuscita: Svuotare l'archivio[^\n]*\(perché: l’archivio è rimasto com’era/);
    expect(dopoIlGuasto).not.toMatch(/CANCELLA_ARCHIVIO/);
    await expect.poll(() => esitiDi(app, 'svuota l\'archivio'), { timeout: 8_000 }).toEqual(['fallito:l’archivio è rimasto com’era']);
    expect(await archiviate()).toBe(2);
  } finally {
    await app.evaluate(() => { if (globalThis.__removeManyVero) globalThis.SN_ARCHIVED_TABS.removeMany = globalThis.__removeManyVero; });
    await ripristina(app);
  }
});

test('#1685.3 una conversazione riletta da un\'altra dice che il comando non era partito e perché, e la proposta senza testo', async ({ app }) => {
  const page = await home(app);
  await terminale(app, false);
  await modelloFinto(app, [
    { toolCalls: [{ id: 'c1', name: 'ESEGUI_COMANDO', arguments: '{"comando":"ls","spiegazione":"Elenco i file"}' }] },
    { text: 'Ho elencato i file.' },
    { text: '', toolCalls: [FEEDBACK] },
  ]);
  await chiedi(page, 'elenca i file della cartella');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Ho elencato i file' })).toBeVisible({ timeout: 10_000 });
  await turnoFinito(page);
  await livelloAutonomia(app, 'conservativo');
  await chiedi(page, 'segnala che il timer non suona');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  await clickConfirm(page, 'cancel');
  const vecchia = await chatCon(app, 'elenca i file della cartella');
  await expect.poll(async () => (await esitiDi(app, 'segnala che il timer non suona')).length, { timeout: 8_000 }).toBe(2);
  await chiedi(page, '/clear');
  await modelloFinto(app, [
    { toolCalls: [{ id: 'r1', name: 'CERCA_CHAT', arguments: JSON.stringify({ id: vecchia.id }) }] },
    { text: 'No, non era partito.' },
  ]);
  await chiedi(page, 'quel comando dell\'altra volta era andato?');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'non era partito' })).toBeVisible({ timeout: 10_000 });
  const riletta = (await chiamateAlModello(app))[1].filter((m) => m.role === 'tool').map(testoDi).join('\n');
  expect(riletta).toContain('Filo: Ho elencato i file.');
  expect(riletta, 'il modello legge che il comando non è partito, e perché').toMatch(/NON riuscita: [^\n]*\(perché: la modalità terminale è spenta\)/);
  expect(riletta, 'la risposta fatta della sola proposta c\'è, col suo no').toMatch(/Utente: segnala che il timer non suona\nFilo:\n[^\n]*\n- NON fatta, l'utente ha detto NO alla conferma/);
  await ripristina(app);
});

// Il no di una conferma viaggia con la ripresa anche quando i bottoni li ha ridati una chat riaperta (#1685.4): il modello
// che riparte non lo legge come una conferma «non ancora data».
test('#1685.4 riaperta la chat, OK al primo bottone e no al secondo: una ripresa sola, dopo tutti e due, che sa del no', async ({ app }) => {
  const dir = cartellaTemporanea('esiti-conferme-');
  try {
    const page = await home(app);
    await comandiDaConfermare(app);
    await modelloFinto(app, [
      { text: 'Creo le due cartelle.', toolCalls: [mkdir('c1', dir, 'sei'), mkdir('c2', dir, 'otto')] },
      { text: 'Aspetto i tuoi OK.' },
      { text: 'Fatta la sei, la otto no.' },
    ]);
    await chiedi(page, 'crea le cartelle sei e otto');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Aspetto i tuoi OK' })).toBeVisible({ timeout: 10_000 });
    await turnoFinito(page);
    await riapri(app, page, 'crea le cartelle sei e otto');
    await expect(bottoneCartella(page, ''), 'riaperta, tornano tutti e due i bottoni').toHaveCount(2, { timeout: 8_000 });
    await okAlBottone(page, bottoneCartella(page, 'sei'));
    await page.waitForTimeout(1500);
    expect(await quanteChiamate(app), 'col secondo comando ancora da confermare il modello aspetta').toBe(2);
    await bottoneCartella(page, 'otto').click();
    await clickConfirm(page, 'cancel', { timeout: 5_000 });
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Fatta la sei, la otto no.' })).toBeVisible({ timeout: 10_000 });
    const ch = await chiamateAlModello(app);
    expect(ch, 'una ripresa sola').toHaveLength(3);
    const ultimo = ultimoMessaggio(ch[2]);
    expect(ultimo, 'la ripresa porta l\'OK').toMatch(/fatta: Comando eseguito[^\n]*sei/);
    expect(ultimo, 'e il no').toMatch(/NON fatta, l'utente ha detto NO alla conferma \(non riproporla da te[^\n]*\): [^\n]*otto/);
    expect(ch[2].map(testoDi).join('\n'), 'nessuna conferma «non ancora data» nella storia').not.toMatch(/non l'aveva ancora data/);
    expect(existsSync(join(dir, 'otto'))).toBe(false);
  } finally {
    await ripristina(app);
    togliCartella(dir);
  }
});

test('#1685.3 un no o un sì dato dopo che la conversazione del bottone è stata cancellata non la fa rinascere', async ({ app }) => {
  const page = await home(app);
  await terminale(app, false);
  const acceso = () => app.evaluate(() => globalThis.SN_STORAGE.getSettings().then((s) => !!(s.terminal && s.terminal.enabled)));
  for (const si of [false, true]) {
    await modelloFinto(app, [{ text: '', toolCalls: [TERMINALE] }, { text: 'Va bene.' }]);
    await chiedi(page, 'accendi il terminale');
    await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
    await clickConfirm(page, 'cancel');
    await expect.poll(() => esitiDi(app, 'accendi il terminale'), { timeout: 8_000 }).toEqual([NO]);
    const nata = await chatCon(app, 'accendi il terminale');
    await page.locator('.dash-bubble-filo .dash-action-btn-primary').click();
    await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
    // Mentre il popup aspetta, la conversazione si cancella (dalla Cronologia, o a parole in un'altra scheda).
    await page.evaluate((id) => chrome.runtime.sendMessage({ type: 'filo_chat_delete', id }), nata.id);
    await expect.poll(async () => (await chatsDellaHome(app)).some((c) => c.id === nata.id), { timeout: 5_000 }).toBe(false);
    if (si) await confermaScritta(page); else await clickConfirm(page, 'cancel');
    if (si) await expect.poll(acceso, { timeout: 10_000 }).toBe(true);
    await page.waitForTimeout(1500);
    expect(await acceso()).toBe(si);
    const chats = await chatsDellaHome(app);
    expect(chats.some((c) => c.id === nata.id), 'la conversazione cancellata resta cancellata').toBe(false);
    expect(chats.flatMap((c) => c.messages.flatMap((m) => m.esiti || [])), 'nessuna conversazione con dentro solo la risposta').toEqual([]);
    if (!si) await chiedi(page, '/clear');
  }
  await ripristina(app);
});

// Con più bottoni nella stessa risposta conta l'ultima risposta data a ciascuno, e il lavoro riprende quando ognuno ha la
// sua (#1685, #2794.1).
test('due comandi da confermare: Filo riprende dopo la seconda risposta con gli esiti di tutti e due, e un no superato dall\'OK non arriva al modello', async ({ app }) => {
  const dir = cartellaTemporanea('esiti-conferme-');
  try {
    const page = await home(app);
    await comandiDaConfermare(app);
    await modelloFinto(app, [
      { text: 'Creo le due cartelle.', toolCalls: [mkdir('c1', dir, 'quindici'), mkdir('c2', dir, 'sedici')] },
      { text: 'Aspetto i tuoi OK.' }, { text: 'FATTE TUTTE E DUE' },
    ]);
    await chiedi(page, 'crea le cartelle quindici e sedici');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Aspetto i tuoi OK' })).toBeVisible({ timeout: 10_000 });
    await turnoFinito(page);
    await bottoneCartella(page, 'quindici').click();
    await clickConfirm(page, 'cancel', { timeout: 5_000 });
    await okAlBottone(page, bottoneCartella(page, 'quindici'));
    await page.waitForTimeout(1500);
    expect(await quanteChiamate(app), 'la sedici aspetta ancora la sua risposta').toBe(2);
    await okAlBottone(page, bottoneCartella(page, 'sedici'));
    await expect(page.locator('.dash-bubble-filo', { hasText: 'FATTE TUTTE E DUE' })).toBeVisible({ timeout: 10_000 });
    const ch = await chiamateAlModello(app);
    expect(ch).toHaveLength(3);
    expect(ultimoMessaggio(ch[2])).toMatch(/fatta: Comando eseguito[^\n]*quindici[\s\S]*fatta: Comando eseguito[^\n]*sedici/);
    expect(ultimoMessaggio(ch[2]), 'il no superato dall\'OK non arriva al modello').not.toMatch(/NO alla conferma/);
    expect(existsSync(join(dir, 'quindici'))).toBe(true);
  } finally {
    await ripristina(app);
    togliCartella(dir);
  }
});
