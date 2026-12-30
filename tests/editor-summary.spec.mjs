// #379.5 — riassunto per file, mantenuto aggiornato, come contesto per Filo.
//
// Verifica il COMPORTAMENTO (non un messaggio):
//  1) scrivendo abbastanza testo in un documento, Filo genera da solo un
//     RIASSUNTO e lo SALVA nel file (meta.summary): è ciò che poi entra nel
//     contesto di Filo al posto del testo integrale;
//  2) il riassunto si RIGENERA quando il file cambia in modo significativo
//     (a differenza del titolo, una-tantum);
//  3) il tasto destro sul titolo espone "Rigenera riassunto" e rigenerarlo
//     aggiorna il riassunto salvato;
//  4) la chat del documento (l'Aiuto, #1433), titolo e riassunto leggono il documento intero (#1475).
//
// L'AI è stubbata sovrascrivendo chrome.runtime.sendMessage nella pagina (lo
// shim è writable): AI_REQUEST torna un riassunto canonico, FILO_GET_MEMORY una
// memoria vuota — nessuna chiave modello richiesta.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { mkdirSync } from 'node:fs';
import { apriAiuto, chiediAllAiuto } from './helpers/strumentiEditor.mjs';

const COLLECTION_KEY = 'filo.editor.collection';

async function stubAI(page, initialSummary) {
  await page.evaluate((summary) => {
    window.__summaryReply = summary;
    const MSG = (window.SN_MSG && window.SN_MSG.MSG) || {};
    const orig = window.chrome.runtime.sendMessage.bind(window.chrome.runtime);
    window.__aiCalls = [];
    window.chrome.runtime.sendMessage = (msg, cb) => {
      let r = null;
      if (msg && msg.type === MSG.AI_REQUEST) {
        window.__aiCalls.push(msg);
        r = window.__summaryFail || { ok: true, text: window.__summaryReply };
      } else if (msg && msg.type === MSG.FILO_GET_MEMORY) {
        r = { ok: true, memory: { PROFILO: '', PREFERENZE: '' } };
      }
      if (r) {
        if (typeof cb === 'function') { cb(r); return undefined; }
        return Promise.resolve(r);
      }
      return orig(msg, cb);
    };
  }, initialSummary);
}

function longText(words, marker) {
  const base = ['il', 'progetto', 'di', 'ricerca', 'analizza', 'i', 'dati', 'raccolti', 'sul', 'campo'];
  const out = [];
  for (let i = 0; i < words; i++) out.push(marker ? `${marker}${i}` : base[i % base.length]);
  return out.join(' ');
}

function activeSummary(page) {
  return page.evaluate((key) => {
    try {
      const c = JSON.parse(localStorage.getItem(key));
      const f = c.files.find((x) => x.id === c.activeId);
      return (f && f.meta && f.meta.summary) || null;
    } catch (_) { return null; }
  }, COLLECTION_KEY);
}

test('scrivendo abbastanza testo Filo genera e SALVA un riassunto del file', async ({ openTab }) => {
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await stubAI(page, 'Un progetto di ricerca sui dati raccolti sul campo.');

  // Precondizione: nessun riassunto salvato.
  expect(await activeSummary(page)).toBeNull();

  // Scrive abbastanza testo e notifica l'editor (evento input): scatta il tiro
  // automatico (con debounce), che chiama l'AI e salva il riassunto.
  await page.evaluate((txt) => {
    const doc = document.getElementById('doc');
    doc.innerHTML = '<p>' + txt + '</p>';
    doc.dispatchEvent(new Event('input', { bubbles: true }));
  }, longText(90));

  // Il riassunto proposto dall'AI viene salvato nel file (contesto per Filo).
  await page.waitForFunction((key) => {
    try {
      const c = JSON.parse(localStorage.getItem(key));
      const f = c.files.find((x) => x.id === c.activeId);
      return !!(f && f.meta && f.meta.summary);
    } catch (_) { return false; }
  }, COLLECTION_KEY, { timeout: 15000 });
  expect(await activeSummary(page)).toBe('Un progetto di ricerca sui dati raccolti sul campo.');
});

test('il riassunto si rigenera quando il file cambia in modo significativo', async ({ openTab }) => {
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await stubAI(page, 'Primo riassunto.');

  await page.evaluate((txt) => {
    const doc = document.getElementById('doc');
    doc.innerHTML = '<p>' + txt + '</p>';
    doc.dispatchEvent(new Event('input', { bubbles: true }));
  }, longText(90, 'x'));
  await page.waitForFunction((key) => {
    try {
      const c = JSON.parse(localStorage.getItem(key));
      const f = c.files.find((x) => x.id === c.activeId);
      return f && f.meta && f.meta.summary === 'Primo riassunto.';
    } catch (_) { return false; }
  }, COLLECTION_KEY, { timeout: 15000 });
  const firstCalls = await page.evaluate(() => window.__aiCalls.length);

  // Cambia molto il contenuto (molte parole in più): supera la soglia di
  // "cambiamento significativo" e il riassunto si rigenera.
  await page.evaluate(() => { window.__summaryReply = 'Secondo riassunto aggiornato.'; });
  await page.evaluate((txt) => {
    const doc = document.getElementById('doc');
    doc.innerHTML = '<p>' + txt + '</p>';
    doc.dispatchEvent(new Event('input', { bubbles: true }));
  }, longText(200, 'y'));
  await page.waitForFunction((key) => {
    try {
      const c = JSON.parse(localStorage.getItem(key));
      const f = c.files.find((x) => x.id === c.activeId);
      return f && f.meta && f.meta.summary === 'Secondo riassunto aggiornato.';
    } catch (_) { return false; }
  }, COLLECTION_KEY, { timeout: 15000 });
  expect(await page.evaluate(() => window.__aiCalls.length)).toBeGreaterThan(firstCalls);
});

test('un riassunto automatico fermato dal tetto si dice una volta e non si richiede a ogni pausa (#1302)', async ({ openTab }) => {
  test.setTimeout(60_000);
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await stubAI(page, null);
  await page.evaluate(() => {
    window.__summaryFail = {
      ok: false, code: 'RISPOSTA_TAGLIATA', finishReason: 'length',
      error: 'La risposta del modello ha raggiunto la lunghezza massima prima di finire.',
    };
  });
  const scrivi = (txt) => page.evaluate((t) => {
    const doc = document.getElementById('doc');
    doc.innerHTML = '<p>' + t + '</p>';
    doc.dispatchEvent(new Event('input', { bubbles: true }));
  }, txt);
  const chiamate = () => page.evaluate(() => window.__aiCalls.filter((m) => m.action === 'editor_summary').length);

  await scrivi(longText(90));
  await expect.poll(chiamate, { timeout: 15_000 }).toBe(1);
  await expect(page.locator('.ed-toast', { hasText: 'riassunto automatico' })).toContainText('lunghezza massima');
  expect(await activeSummary(page)).toBeNull();

  // Qualche parola in più e un'altra pausa: lo stesso testo col tetto di prima si fermerebbe uguale, e si pagherebbe.
  await scrivi(`${longText(90)} ancora due parole`);
  await page.waitForTimeout(9_000);
  expect(await chiamate(), 'nessuna richiesta nuova senza un cambio vero').toBe(1);

  // Un cambio vero merita un riassunto nuovo.
  await page.evaluate(() => { window.__summaryFail = null; window.__summaryReply = 'Riassunto dopo il cambio.'; });
  await scrivi(longText(200, 'z'));
  await expect.poll(() => activeSummary(page), { timeout: 15_000 }).toBe('Riassunto dopo il cambio.');
});

test('un riassunto automatico tornato vuoto non si richiede a ogni pausa, ma dopo un cambio vero sì (#1697.4)', async ({ openTab }) => {
  test.setTimeout(90_000);
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await stubAI(page, '');
  const scrivi = (txt) => page.evaluate((t) => {
    const doc = document.getElementById('doc');
    doc.innerHTML = '<p>' + t + '</p>';
    doc.dispatchEvent(new Event('input', { bubbles: true }));
  }, txt);
  const chiamate = () => page.evaluate(() => window.__aiCalls.filter((m) => m.action === 'editor_summary').length);

  await scrivi(longText(90));
  await expect.poll(chiamate, { timeout: 15_000 }).toBe(1);
  for (const parola of ['ancora', 'un', 'ritocco']) {
    await scrivi(`${longText(90)} ${parola}`);
    await page.waitForTimeout(8_500);
  }
  expect(await chiamate(), 'chiamate dopo tre ritocchi').toBe(1);

  await page.evaluate(() => { window.__summaryReply = 'Riassunto dopo il cambio.'; });
  await scrivi(longText(200, 'z'));
  await expect.poll(() => activeSummary(page), { timeout: 15_000 }).toBe('Riassunto dopo il cambio.');
});

test('il tasto destro sul titolo espone "Rigenera riassunto" e rigenerarlo aggiorna il riassunto', async ({ openTab }) => {
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#docSwitch');
  await stubAI(page, 'Riassunto rigenerato a mano.');

  await page.click('#docSwitch', { button: 'right' });
  // A icone (#2555): «Rigenera riassunto» è la variante dell'icona «Rigenera titolo», nel suo menu.
  const menu = menuDi(page);
  const rigenera = menu.icona('reload');
  await expect(rigenera).toHaveAttribute('aria-label', 'Rigenera titolo');
  await rigenera.click({ button: 'right' });
  const voce = menu.sottomenu.locator('.sn-menu-item', { hasText: 'Rigenera riassunto' });
  await expect(voce).toHaveCount(1);

  // Scrive un po' di testo, poi rigenera il riassunto dal menu (nessuna soglia).
  await page.evaluate(() => {
    const doc = document.getElementById('doc');
    doc.innerHTML = '<p>una breve nota di prova sul progetto di ricerca</p>';
    doc.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await voce.click();

  await page.waitForFunction((key) => {
    try {
      const c = JSON.parse(localStorage.getItem(key));
      const f = c.files.find((x) => x.id === c.activeId);
      return f && f.meta && f.meta.summary === 'Riassunto rigenerato a mano.';
    } catch (_) { return false; }
  }, COLLECTION_KEY, { timeout: 8000 });
  expect(await activeSummary(page)).toBe('Riassunto rigenerato a mano.');
});

// #1475 — chat del documento, titolo e riassunto leggono il documento intero (prima i primi 6000 caratteri, in silenzio);
// oltre il tetto largo il taglio si dice, a chi scrive e al modello. La chat è l'Aiuto, che nell'Editor riceve il
// documento (#1433). Qui l'AI è finta nel main: la pagina resta com'è.
const SHOTS = 'tests/.shots';
const FONDO = 'La chiave del magazzino sta sotto il vaso di gerani.';
const RIEMPIMENTO = 'Il bilancio del trimestre segue le stesse voci del precedente, con qualche spesa in più per la manutenzione. ';

// Il modello finto risponde solo da quello che gli arriva: trova la frase in fondo se il documento gli arriva intero.
async function prepara(app) {
  await app.evaluate(async (_electron, { fondo }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: {
        ...globalThis.SN_TEST_MODELS.models,
        [C.ACTIONS.HELP]: 'deepseek-flash', [C.ACTIONS.EDITOR_TITLE]: 'deepseek-flash',
        [C.ACTIONS.EDITOR_SUMMARY]: 'deepseek-flash',
      },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__richieste = [];
    const P = globalThis.SN_PROVIDERS;
    // Il documento dell'Aiuto viaggia nel contesto del passo, in testa all'ultimo messaggio e accanto allo screenshot
    // (#1098): il modello finto legge il testo di tutti i messaggi, parti comprese.
    const testo = (m) => (!m ? '' : typeof m.content === 'string' ? m.content
      : (Array.isArray(m.content) ? m.content.filter((p) => p && p.type === 'text').map((p) => p.text).join('\n') : ''));
    const risposta = ({ attempts, messages }) => {
      const fatto = (text) => ({ text, finishReason: 'stop', model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [] });
      const sistema = testo(messages.find((m) => m.role === 'system'));
      const utente = testo(messages.find((m) => m.role === 'user'));
      const visto = messages.map(testo).join('\n');
      const vede = visto.includes(fondo);
      if (sistema.includes('# Protocollo di risposta')) {
        globalThis.__richieste.push({ tipo: 'chat', visto });
        return fatto(JSON.stringify({ text: vede ? 'Sotto il vaso di gerani.' : 'Nel documento non lo trovo.' }));
      }
      if (sistema.includes('Genera un TITOLO')) {
        globalThis.__richieste.push({ tipo: 'titolo', utente });
        return fatto(vede ? 'Gerani e magazzino' : 'Bilancio del trimestre');
      }
      if (sistema.includes('Scrivi un RIASSUNTO')) {
        globalThis.__richieste.push({ tipo: 'riassunto', utente });
        return fatto(vede ? 'Il bilancio e dove sta la chiave del magazzino.' : 'Il bilancio del trimestre.');
      }
      return fatto('{}');
    };
    P.completeWithFallback = async (o) => risposta(o);
    P.streamCompleteWithFallback = async (o) => {
      const r = risposta(o);
      try { o.onDelta && o.onDelta(r.text); } catch (_) {}
      return r;
    };
  }, { fondo: FONDO });
}

// Il documento come lo lascia chi incolla un testo lungo: tanti paragrafi, e la frase che conta nell'ultimo.
async function scriviDocumento(editor, caratteri) {
  return editor.evaluate(({ caratteri, riempimento, fondo }) => {
    const per = riempimento.repeat(10);
    const n = Math.ceil(caratteri / per.length);
    const d = document.getElementById('doc');
    d.innerHTML = Array.from({ length: n }, () => `<p>${per}</p>`).join('') + `<p>${fondo}</p>`;
    d.dispatchEvent(new Event('input', { bubbles: true }));
    // Ogni paragrafo chiude con un a capo: i caratteri che il documento ha davvero.
    return n * (per.length + 1) + fondo.length;
  }, { caratteri, riempimento: RIEMPIMENTO, fondo: FONDO });
}

async function chiediAllaChat(app, editor, domanda) {
  await apriAiuto(app, editor);
  await chiediAllAiuto(editor, domanda);
  return editor.locator('.sn-sidebar');
}
// La riga sotto la risposta che dice quanto del documento è arrivato al modello.
const notaTaglio = (chat) => chat.locator('.sn-sidebar-log', { hasText: 'Il documento è lungo' });

async function dalMenuDelTitolo(editor, voce) {
  await editor.locator('#docTitle').click({ button: 'right' });
  await menuDi(editor).scegli(voce);
}

const richieste = (app, tipo) => app.evaluate((_electron, t) => globalThis.__richieste.filter((r) => r.tipo === t), tipo);

test('un documento lungo arriva intero: la chat trova la frase in fondo, titolo e riassunto lo leggono tutto', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await prepara(app);
  const editor = await openTab('filo://editor/editor.html');
  await editor.waitForSelector('#doc');
  // Dieci volte il vecchio tetto.
  await scriviDocumento(editor, 60_000);

  const chat = await chiediAllaChat(app, editor, 'Dove sta la chiave del magazzino?');
  await expect(chat.locator('.sn-sidebar-msg-assistant').last()).toHaveText('Sotto il vaso di gerani.', { timeout: 15_000 });
  await expect(notaTaglio(chat)).toHaveCount(0);

  // Il titolo automatico, partito dall'input, ha già letto il documento fino in fondo; quello rifatto a mano anche.
  await expect(editor.locator('#docTitle')).toHaveText('Gerani e magazzino', { timeout: 15_000 });
  // A documento identico la richiesta identica la servirebbe la cache delle risposte: si rifà dopo un ritocco in cima.
  await editor.evaluate(() => {
    const d = document.getElementById('doc');
    d.insertAdjacentHTML('afterbegin', '<p>Bozza aggiornata a marzo.</p>');
    d.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await dalMenuDelTitolo(editor, 'Rigenera titolo');
  await expect.poll(async () => (await richieste(app, 'titolo')).length, { timeout: 15_000 }).toBe(2);
  expect((await richieste(app, 'titolo')).every((r) => r.utente.includes(FONDO))).toBe(true);
  await expect(editor.locator('#docTitle')).toHaveText('Gerani e magazzino');

  await dalMenuDelTitolo(editor, 'Rigenera riassunto');
  await expect.poll(async () => (await richieste(app, 'riassunto')).some((r) => r.utente.includes(FONDO)), { timeout: 15_000 }).toBe(true);
  await expect(editor.locator('.ed-toast')).toHaveCount(0);
});

test('oltre il tetto il taglio si dice: sotto la risposta, nell\'avviso del titolo e al modello', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await prepara(app);
  const editor = await openTab('filo://editor/editor.html');
  await editor.waitForSelector('#doc');
  const totale = await scriviDocumento(editor, 400_000);
  const nota = `Il documento è lungo: ho letto i primi 350.000 caratteri su ${totale.toLocaleString('it-IT')}.`;

  const chat = await chiediAllaChat(app, editor, 'Dove sta la chiave del magazzino?');
  await expect(chat.locator('.sn-sidebar-msg-assistant').last()).toHaveText('Nel documento non lo trovo.', { timeout: 15_000 });
  await expect(notaTaglio(chat)).toContainText(nota);
  const [domanda] = await richieste(app, 'chat');
  expect(domanda.visto).toContain('Il resto non lo vedi');
  mkdirSync(SHOTS, { recursive: true });
  await chat.screenshot({ path: `${SHOTS}/1475-editor-taglio-chiaro.png` });
  await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ theme: 'dark' }));
  await expect(editor.locator('html')).toHaveAttribute('data-sn-theme', 'dark', { timeout: 5_000 });
  await chat.screenshot({ path: `${SHOTS}/1475-editor-taglio-scuro.png` });

  await dalMenuDelTitolo(editor, 'Rigenera titolo');
  await expect(editor.locator('.ed-toast', { hasText: 'per il titolo ho letto i primi 350.000 caratteri' })).toBeVisible({ timeout: 15_000 });
  const titoli = await richieste(app, 'titolo');
  expect(titoli[titoli.length - 1].utente).toContain('Il resto non lo vedi');

  await dalMenuDelTitolo(editor, 'Rigenera riassunto');
  await expect(editor.locator('.ed-toast', { hasText: 'per il riassunto ho letto i primi 350.000 caratteri' })).toBeVisible({ timeout: 15_000 });
});

// Un modello dalla finestra più stretta del tetto rifiuta il documento intero: chat e titolo lo rileggono più corto,
// misurato sul rifiuto, e il taglio si dice come oltre il tetto. Prima arrivava un errore che dava la colpa al modello.
test('con un modello da 32.000 token il documento lungo si rilegge dentro la finestra, col taglio detto', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const INIZIO = 'Il verbale si apre con la nomina di Giulia come segretaria.';
  await app.evaluate(async (_electron, { inizio }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { ...globalThis.SN_TEST_MODELS.models, [C.ACTIONS.HELP]: 'deepseek-flash', [C.ACTIONS.EDITOR_TITLE]: 'deepseek-flash', [C.ACTIONS.EDITOR_SUMMARY]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__rifiuti = 0;
    const P = globalThis.SN_PROVIDERS;
    // Il documento dell'Aiuto sta in un messaggio fatto di parti, accanto allo screenshot (#1098): si conta il testo.
    const testo = (m) => (typeof m.content === 'string' ? m.content
      : (Array.isArray(m.content) ? m.content.filter((p) => p && p.type === 'text').map((p) => p.text).join('\n') : ''));
    const risposta = ({ attempts, messages }) => {
      const tutto = messages.map(testo).join('\n');
      if (tutto.length > 100_000) {
        globalThis.__rifiuti += 1;
        const chiesti = Math.round(tutto.length / 3);
        const e = new Error(`OpenRouter 400: {"error":{"message":"This endpoint's maximum context length is 32768 tokens. However, you requested about ${chiesti + 1000} tokens (${chiesti} of text input, 1000 in the output).","code":400}}`);
        e.status = 400;
        throw e;
      }
      const sistema = String(messages[0].content || '');
      const vede = tutto.includes(inizio);
      const risposta = vede ? 'Giulia fa la segretaria.' : 'Non lo trovo.';
      const text = sistema.includes('Genera un TITOLO') ? (vede ? 'Nomina della segretaria' : 'Senza inizio')
        : sistema.includes('# Protocollo di risposta') ? JSON.stringify({ text: risposta }) : risposta;
      return { text, finishReason: 'stop', model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [] };
    };
    P.completeWithFallback = async (o) => risposta(o);
    P.streamCompleteWithFallback = async (o) => { const r = risposta(o); try { o.onDelta && o.onDelta(r.text); } catch (_) {} return r; };
  }, { inizio: INIZIO });
  const editor = await openTab('filo://editor/editor.html');
  await editor.waitForSelector('#doc');
  await editor.evaluate(({ inizio, riempimento }) => {
    const d = document.getElementById('doc');
    d.innerHTML = `<p>${inizio}</p>` + Array.from({ length: 200 }, () => `<p>${riempimento.repeat(10)}</p>`).join('');
    d.dispatchEvent(new Event('input', { bubbles: true }));
  }, { inizio: INIZIO, riempimento: RIEMPIMENTO });

  const chat = await chiediAllaChat(app, editor, 'Chi fa la segretaria?');
  await expect(chat.locator('.sn-sidebar-msg-assistant').last()).toHaveText('Giulia fa la segretaria.', { timeout: 15_000 });
  await expect(notaTaglio(chat)).toContainText('ho letto i primi');

  await dalMenuDelTitolo(editor, 'Rigenera titolo');
  await expect(editor.locator('#docTitle')).toHaveText('Nomina della segretaria', { timeout: 15_000 });
  await expect(editor.locator('.ed-toast', { hasText: 'per il titolo ho letto i primi' })).toBeVisible({ timeout: 15_000 });
  expect(await app.evaluate(() => globalThis.__rifiuti)).toBeGreaterThan(0);
});
