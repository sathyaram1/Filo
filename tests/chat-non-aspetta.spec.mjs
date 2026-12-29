// #3271 — la chat non aspetta dati che non servono al messaggio, e si prepara mentre si scrive. Modelli, vettori, uso
// della settimana e lettore del computer sono finti e lenti; la logica pura sta in tests/unit/{bozzaChat,comandoSubito,
// domandeTurno,ricordoPerVicinanza,letturaComputer}.test.mjs.

import { test, expect } from './fixtures/electron.mjs';
import { home } from './helpers/chatFinta.mjs';
import { semina } from './helpers/filoSeminato.mjs';

const VECCHIE = ['la strada per Geber', 'una lista di dizionari', 'la bolletta della luce', 'il compleanno di mia sorella',
  'i treni per Torino', 'la scheda della palestra', 'la partita di domenica', 'un romanzo da leggere', 'il corso di chitarra', 'la gomma della bici']
  .map((s, i) => ({ id: `vecchia-${i}`, oreFa: (6 + i) * 24, scambi: [[`parliamo di ${s}`, 'Certo.']] }));

// La corsia finta decide leggendo il messaggio, come quella vera: ogni bozza ha la sua risposta.
const TEMA = { se: '^tema scuro$', intenzione: 'tema_scuro' };
const TIMER = { se: '^timer 10 minuti$', intenzione: 'timer' };

// `giri`: le risposte del modello della chat. `corsia`: { ms, regole: [{ se, intenzione, ricordi }] }, o null per spenta.
async function prepara(app, { giri = [{ text: 'ok' }], corsia = { ms: 0, regole: [] } } = {}) {
  await app.evaluate(async (_e, { giri, corsia }) => {
    const A = globalThis.SN_CONST.ACTIONS;
    await globalThis.SN_STORAGE.updateSettings({
      theme: 'light', useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [A.FILO_CHAT]: 'deepseek-flash', [A.FILO_CHAT_TRIAGE]: 'deepseek-flash', [A.FILO_CHAT_CORSIA]: corsia ? 'jev' : '' },
      modelRegistry: { ...globalThis.SN_TEST_MODELS.registry, jev: { label: 'Jev', provider: 'openrouter', model: 'typesafe/jev-1.14' } },
    });
    // Il thread dei dati privati si scalda all'avvio (#3078): nessuno scrive un messaggio nel primo secondo di Filo.
    await process.mainModule.require(`${_e.app.getAppPath()}/src/main/services/pavimentoIsolato`).prepara();
    const attesa = (ms) => new Promise((r) => setTimeout(r, ms));
    const P = globalThis.__prova = { chat: [], corsia: [], vettori: [], vettoriMs: 0, blocchiMs: 0 };
    const O = globalThis.SN_PROVIDER_OPENROUTER;
    const TEMI = [/ricett/i, /\bsito\b/i, /timer/i, /pizza/i, /mangiare|trattoria/i];
    O.embed = async ({ texts }) => {
      const blocco = texts.some((t) => t.includes('\n'));
      P.vettori.push({ testi: texts.slice(), blocco, alle: Date.now() });
      await attesa(blocco ? P.blocchiMs : P.vettoriMs);
      return { vectors: texts.map((t) => [...TEMI.map((r) => (r.test(t) ? 1 : 0)), 0.05]) };
    };
    O.decisions = async ({ model, questions, state }) => {
      const testo = String((state && state.messaggio) || '');
      const voce = { testo, alle: Date.now(), fatta: false };
      P.corsia.push(voce);
      const r = corsia.regole.find((x) => new RegExp(x.se, 'i').test(testo)) || {};
      if (corsia.ms) await attesa(corsia.ms);
      voce.fatta = true;
      const answers = {};
      for (const nome of Object.keys(questions || {})) {
        let p = 0.02;
        if (nome === 'i_nessuna') p = r.intenzione ? 0.02 : 0.95;
        else if (nome === `i_${r.intenzione}`) p = 0.98;
        else if (nome === 'r_ricordi') p = r.ricordi ?? 0.04;
        answers[nome] = { type: 'noul', noul: p };
      }
      return { answers, model, servedBy: 'TypeSafe', usage: { promptTokens: 300, completionTokens: 0, costUsd: 0.00001 } };
    };
    const testoDi = (m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content));
    let n = 0;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages, onDelta }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [], toolCalls: [], finishReason: 'stop' };
      if (!testoDi(messages[0] || {}).startsWith(globalThis.SN_CONST.PROMPTS.filoChatStatic())) return { ...base, text: '{}' };
      P.chat.push({ alle: Date.now(), testo: messages.map(testoDi).join('\n') });
      const giro = giri[Math.min(n, giri.length - 1)];
      n += 1;
      if (giro.ms) await attesa(giro.ms);
      // `ripeti`: il modello riporta la riga letta con lo strumento, come farebbe rispondendo.
      const letto = giro.ripeti ? (testoDi(messages[messages.length - 1]).match(new RegExp(giro.ripeti)) || ['niente'])[0] : '';
      const text = giro.ripeti ? `Risposta: ${letto}` : giro.text || '';
      if (text) { try { onDelta && onDelta(text); } catch (_) {} }
      const toolCalls = giro.toolCalls || [];
      return { ...base, text, toolCalls, finishReason: toolCalls.length ? 'tool_calls' : 'stop' };
    };
  }, { giri, corsia });
}

const prova = (app) => app.evaluate(() => globalThis.__prova);
const metti = (app, cambi) => app.evaluate((_e, c) => { Object.assign(globalThis.__prova, c); }, cambi);
const impostazioni = (app, partial) => app.evaluate((_e, p) => globalThis.SN_STORAGE.updateSettings(p), partial);
const chiama = (id, name, args) => ({ id, name, arguments: JSON.stringify(args) });
const finito = (page) => expect(page.locator('.dash-activity').last()).toHaveAttribute('data-phase', 'done', { timeout: 15_000 });
// Un turno senza strumenti né ricordi non ha un blocco di attività: la fine è la sua risposta, e il tasto che torna invio.
async function risposto(page, testo) {
  await expect(page.locator('.dash-bubble-filo', { hasText: testo })).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
}
const DUE = [{ text: 'Prima risposta.' }, { text: 'Seconda risposta.' }];
const bozze = async (app) => (await prova(app)).corsia.map((c) => c.testo);
const pronta = (app, testo) => expect.poll(async () => (await prova(app)).corsia.some((c) => c.testo === testo && c.fatta), { timeout: 8_000 }).toBe(true);
// Più della pausa dopo cui la bozza parte: se doveva partire, è partita.
const pausa = (page) => page.waitForTimeout(1_200);

// L'invio col suo istante, preso nella pagina: il tempo del pilota non conta.
async function manda(page, testo = null) {
  if (testo != null) await page.locator('#input').fill(testo);
  await page.evaluate(() => {
    window.__inviato = 0;
    document.getElementById('sendBtn').addEventListener('click', () => { window.__inviato = Date.now(); }, { capture: true, once: true });
  });
  await page.locator('#sendBtn').click();
  return page.evaluate(() => window.__inviato);
}
async function chiamataAlle(app, n = 0) {
  await expect.poll(async () => (await prova(app)).chat.length, { timeout: 20_000 }).toBeGreaterThan(n);
  return (await prova(app)).chat[n];
}
// I vettori degli scambi vecchi già fatti, come dopo una risposta di prima. Su un Filo senza il giro in sottofondo non c'è.
const indicizza = (app) => app.evaluate(() => globalThis.SN_RICORDI_FILO.completa?.());
const conRicordi = (t) => t.includes('RICORDI DAL FILO (ripescati');
const tratti = (t) => t.slice(t.indexOf('RICORDI DAL FILO (ripescati')).split('Da Filo:')[0];

test('saldo, computer, vettori e cambi muti per cinque secondi:il modello della chat viene chiamato entro 300 ms dall\'invio', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await semina(app, VECCHIE);
  await prepara(app, { giri: DUE, corsia: { ms: 100, regole: [] } });
  await indicizza(app);
  // Un messaggio prima: il primo di una sessione apre anche i file, e non è il caso di questa prova.
  await manda(page, 'ciao');
  await risposto(page, 'Prima risposta.');
  await app.evaluate(() => {
    const muto = () => new Promise((r) => setTimeout(() => r(null), 5_000));
    globalThis.SN_LIMITE_MAIN.leggi = muto;
    globalThis.SN_FX.get = muto;
    globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(muto);
    globalThis.SN_SISTEMA_MAIN._perProve.invecchia(5 * 60 * 1000);
    globalThis.__prova.vettoriMs = 5_000;
  });
  const t0 = await manda(page, 'raccontami una barzelletta su un elefante in ascensore');
  const chiamata = await chiamataAlle(app, 1);
  console.log(`[non aspetta] modello chiamato ${chiamata.alle - t0} ms dopo l'invio`);
  expect(chiamata.alle - t0).toBeLessThan(300);
  await risposto(page, 'Seconda risposta.');
});

test('«quanta batteria ho?» riceve il valore di adesso, non quello di prima', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await prepara(app, { giri: [{ toolCalls: [chiama('b1', 'computer', { azione: 'stato', cosa: 'batteria' })] }, { ripeti: 'Batteria: \\d+%' }] });
  await app.evaluate(async () => {
    const computer = (livello) => ({ batteria: { livello, inCarica: false, collegata: false }, rete: { online: true, tipo: 'cavo' }, bluetooth: null });
    const S = globalThis.SN_SISTEMA_MAIN._perProve;
    await S.usaLettore(async () => computer(80));
    await S.leggiOra();
    S.usaLettore(async () => { await new Promise((r) => setTimeout(r, 1_500)); return computer(31); });
  });
  await manda(page, 'quanta batteria ho?');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Risposta: Batteria: 31%' })).toBeVisible({ timeout: 15_000 });
  const { chat } = await prova(app);
  expect(chat[0].testo, 'il messaggio parte con l\'ultima lettura, e la sua ora').toMatch(/letto dal computer \d\d\/\d\d \d\d:\d\d[\s\S]*Batteria: 80%/);
  await page.locator('.dash-activity .dash-activity-head').click();
  await expect(page.locator('.dash-activity')).toContainText('Letto lo stato di adesso');
  await page.screenshot({ path: 'tests/.shots/chat-non-aspetta-batteria.png' });
});

test('bozza ferma e risposta pronta: all\'invio il tema cambia entro 300 ms; con una parola in più il comando della bozza non parte', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await prepara(app, { giri: [{ text: 'dal modello' }], corsia: { ms: 900, regole: [TEMA, TIMER] } });
  const tema = () => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).theme);
  await page.locator('#input').fill('tema scuro');
  await pronta(app, 'tema scuro');
  await pausa(page);
  // Prima dell'invio niente si esegue, si scrive in chat o si archivia.
  expect(await tema()).toBe('light');
  await expect(page.locator('.dash-bubble-user')).toHaveCount(0);
  const archiviate = () => app.evaluate(async () => (await globalThis.SN_HISTORY.list())
    .filter((h) => h.action === globalThis.SN_CONST.ACTIONS.FILO_CHAT_CORSIA).length);
  expect(await archiviate()).toBe(0);

  const cambiato = app.evaluate(async () => {
    for (let i = 0; i < 2_000; i += 1) {
      if ((await globalThis.SN_STORAGE.getSettings()).theme === 'dark') return Date.now();
      await new Promise((r) => setTimeout(r, 5));
    }
    return Infinity;
  });
  const t0 = await manda(page);
  const ms = (await cambiato) - t0;
  console.log(`[bozza] tema scuro ${ms} ms dopo l'invio (corsia finta a 900 ms)`);
  expect(ms).toBeLessThan(300);
  await finito(page);
  expect(await bozze(app), 'la risposta della bozza è bastata').toEqual(['tema scuro']);
  await expect.poll(archiviate).toBe(1);

  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  await page.locator('#input').fill('timer 10 minuti');
  await pronta(app, 'timer 10 minuti');
  await manda(page, 'timer 10 minuti, anzi 20');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'dal modello' })).toBeVisible({ timeout: 15_000 });
  expect(await app.evaluate(async () => (await globalThis.SN_FILO_MEMORY.listTimers()).length)).toBe(0);
  expect((await bozze(app)).at(-1)).toBe('timer 10 minuti, anzi 20');
});

test('con «Chiedi sempre», spenta, con una password o con testo incollato nessuna richiesta parte prima dell\'invio', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await prepara(app);
  const scrivi = async (testo) => { await page.locator('#input').fill(''); await page.locator('#input').fill(testo); await pausa(page); };
  await scrivi('che tempo farà domani');
  expect(await bozze(app), 'di serie la bozza si prepara').toEqual(['che tempo farà domani']);
  const casi = [
    ['Chiedi sempre', { security: { privacy: { livello: 'sempre' } } }, 'una domanda qualunque'],
    ['interruttore spento', { security: { privacy: { livello: 'anticipo' } }, corsiaVeloce: { bozza: false } }, 'una domanda diversa'],
    ['password', { corsiaVeloce: { bozza: true } }, 'la password del wifi è girasole'],
    ['numero di carta', {}, 'paga con 4111 1111 1111 1111'],
  ];
  for (const [nome, partial, testo] of casi) {
    await impostazioni(app, partial);
    await scrivi(testo);
    expect((await prova(app)).corsia.length, nome).toBe(1);
  }
  await page.locator('#input').fill('');
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.setData('text/plain', 'un testo copiato da un sito');
    const input = document.getElementById('input');
    input.focus();
    input.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    if (!input.value) { input.value = 'un testo copiato da un sito'; input.dispatchEvent(new InputEvent('input', { inputType: 'insertFromPaste', bubbles: true })); }
  });
  await expect(page.locator('#input')).toHaveValue(/copiato da un sito/);
  await pausa(page);
  const p = await prova(app);
  expect(p.corsia.length, 'testo incollato').toBe(1);
  expect(p.vettori.length, 'nemmeno verso i vettori').toBe(0);
});

test('la bozza scritta mentre Filo sta ancora rispondendo è pronta per quando ha finito', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await prepara(app, { giri: [{ text: 'Eccomi.', ms: 3_000 }], corsia: { ms: 0, regole: [TEMA] } });
  await manda(page, 'ciao');
  await chiamataAlle(app);
  await page.locator('#input').fill('tema scuro');
  await pronta(app, 'tema scuro');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Eccomi.' }), 'il primo turno è ancora in corso').toHaveCount(0);
  await risposto(page, 'Eccomi.');
  expect(await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).theme)).toBe('light');
  await manda(page);
  await finito(page);
  expect(await bozze(app), 'la risposta della bozza è bastata').toEqual(['ciao', 'tema scuro']);
});

test('comandi, allegati, citazioni e testi scritti da altri aspettano l\'invio; tolto l\'allegato la bozza parte da sé', async ({ app }) => {
  test.setTimeout(120_000);
  const page = await home(app);
  await prepara(app, { giri: [{ text: 'Il treno parte alle 9.' }] });
  await manda(page, 'a che ora parte il treno?');
  await risposto(page, 'Il treno parte alle 9.');
  const input = page.locator('#input');
  const partite = async () => (await bozze(app)).slice(1);
  // Il tasto in più dopo ogni gesto: chi continua a scrivere accanto a un testo di altri non lo fa diventare suo.
  const aspetta = async (nome, attese = []) => {
    await input.focus();
    await page.keyboard.press('End');
    await page.keyboard.type(' ok');
    await pausa(page);
    expect(await partite(), nome).toEqual(attese);
  };
  const daCapo = async () => { await input.fill(''); await pausa(page); };

  await input.fill('/ricorda che il gatto si chiama Micio');
  await aspetta('comando con la barra');
  await input.fill('cerca nel filo la bolletta');
  await aspetta('ricerca nel filo');
  await daCapo();

  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.setData('text/plain', 'una frase presa da un sito');
    document.getElementById('input').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  });
  await expect(input).toHaveValue(/presa da un sito/);
  await aspetta('testo trascinato');
  await daCapo();

  await page.evaluate(() => richiestaNelCampo('spiegami i crediti di Filo')); // eslint-disable-line no-undef
  await expect(input).toHaveValue('spiegami i crediti di Filo');
  await aspetta('suggerimento del modello');
  await daCapo();

  await page.evaluate(() => document.getElementById('input')._snGettoni.aggiungi({ id: 'x1', titolo: 'Orari dei treni', url: 'https://esempio.it/orari' }));
  await expect(input).toHaveValue(/Orari dei treni/);
  await aspetta('scheda nel campo');
  await daCapo();

  // Con un oggetto accanto il testo è dell'utente: tolto quello, la bozza parte senza un altro tasto.
  await page.evaluate(() => addPendingFile('/tmp/bolletta.pdf')); // eslint-disable-line no-undef
  await input.fill('riassumi il documento');
  await aspetta('file allegato');
  await page.locator('#imgPreviews .dash-file-chip-togli').click();
  await pronta(app, 'riassumi il documento ok');

  await daCapo();
  await page.evaluate(() => aggiungiRiferimento({ titolo: 'Meteo', testo: 'Domani piove.' })); // eslint-disable-line no-undef
  await input.fill('devo prendere l\'ombrello?');
  await aspetta('carta trascinata', ['riassumi il documento ok']);
  await page.locator('#imgPreviews .dash-file-chip-togli').click();
  await pronta(app, 'devo prendere l\'ombrello? ok');

  await daCapo();
  const risposta = page.locator('#bubbles > .dash-bubble-filo', { hasText: 'Il treno parte alle 9.' });
  await risposta.hover();
  await risposta.locator('.dash-msg-azioni').getByRole('button', { name: 'Rispondi' }).click();
  await expect(page.locator('#citazione')).toBeVisible();
  await input.fill('e quello dopo?');
  await aspetta('citazione', ['riassumi il documento ok', 'devo prendere l\'ombrello? ok']);
  await page.locator('#citazione .dash-citazione-togli').click();
  await pronta(app, 'e quello dopo? ok');
});

test.describe('profilo nuovo', () => {
  test.use({ accoglienzaFatta: false });
  test('nell\'intervista di benvenuto quello che si scrive aspetta l\'invio', async ({ app }) => {
    test.setTimeout(60_000);
    const page = await home(app);
    await prepara(app);
    await page.reload();
    await expect(page.locator('body')).toHaveAttribute('data-state', 'thread', { timeout: 15_000 });
    await page.locator('#input').fill('mi chiamo Giulia e insegno musica');
    await pausa(page);
    expect(await bozze(app)).toEqual([]);
  });
});

test('in incognito niente parte prima dell\'invio, finché non si allarga il suo livello', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await home(app);
  await prepara(app);
  await shell.evaluate(() => window.filoShell.openIncognito());
  let page = null;
  await expect.poll(async () => {
    await app.evaluate(async ({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoIncognito && x._filoTabs);
      const t = w && w._filoTabs.tabs.find((x) => String(x.url).startsWith('filo://newtab'));
      try { await t.view.webContents.executeJavaScript('window.__homeIncognito = 1'); } catch (_) {}
    });
    for (const w of app.windows()) {
      try { if (await w.evaluate(() => window.__homeIncognito === 1)) { page = w; return true; } } catch (_) {}
    }
    return false;
  }, { timeout: 15_000 }).toBe(true);
  await page.locator('#input').fill('che tempo farà domani');
  await pausa(page);
  expect(await bozze(app)).toEqual([]);
  await impostazioni(app, { security: { privacy: { incognito: 'anticipo' } } });
  await page.locator('#input').fill('che tempo farà dopodomani');
  await pronta(app, 'che tempo farà dopodomani');
});

const RICETTE = [
  { id: 'consiglio', titolo: 'Un sito di ricette', oreFa: 9 * 24, scambi: [['mi consigli un sito di ricette?', 'Prova Cucina di Nonna Pina, è semplice.']] },
  { id: 'comune', titolo: 'Il sito del comune', oreFa: 8 * 24, scambi: [['il sito del comune è giù', 'Riprova più tardi.']] },
  { id: 'pane', titolo: 'La ricetta del pane', oreFa: 7 * 24, scambi: [['la ricetta del pane', 'Farina, acqua, lievito.']] },
  { id: 'timer', titolo: 'Timer della pizza', oreFa: 5 * 24, scambi: [['metti il timer della pizza a 10 minuti', 'Fatto, dieci minuti.']] },
];
const CHIEDE_RICORDO = { se: 'mi avevi consigliato|avevamo detto', ricordi: 0.95 };

test('un timer non si porta dietro il vecchio timer; «che sito di ricette mi avevi consigliato?» porta un ricordo solo, quello giusto', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await semina(app, [...VECCHIE, ...RICETTE]);
  // 0,3: un dubbio, che prima bastava a far entrare i ricordi.
  await prepara(app, { giri: DUE, corsia: { ms: 50, regole: [{ se: 'timer', ricordi: 0.3 }, CHIEDE_RICORDO] } });
  await indicizza(app);
  await manda(page, 'timer 10 minuti per la pizza');
  await risposto(page, 'Prima risposta.');
  expect(conRicordi((await chiamataAlle(app)).testo)).toBe(false);

  await manda(page, 'che sito di ricette mi avevi consigliato?');
  const { testo } = await chiamataAlle(app, 1);
  expect(conRicordi(testo)).toBe(true);
  expect(tratti(testo)).toContain('Cucina di Nonna Pina');
  expect(testo).not.toMatch(/Farina, acqua, lievito|Riprova più tardi/);
  await risposto(page, 'Seconda risposta.');
  await page.locator('.dash-activity .dash-activity-head').last().click();
  await expect(page.locator('.dash-activity-row', { hasText: 'Ricordato dal filo' })).toHaveCount(1);
});

test('la sicurezza scelta per cercare un ricordo decide se lo stesso messaggio lo porta', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await semina(app, [...VECCHIE, ...RICETTE]);
  await prepara(app, { giri: DUE, corsia: { ms: 50, regole: [{ se: 'consigliato', ricordi: 0.5 }] } });
  await indicizza(app);
  const DOMANDA = 'che sito di ricette mi avevi consigliato?';
  await manda(page, DOMANDA);
  await risposto(page, 'Prima risposta.');
  expect(conRicordi((await chiamataAlle(app)).testo), 'di serie un dubbio non basta').toBe(false);
  await impostazioni(app, { ricordi: { soglia: 0.4 } });
  await manda(page, DOMANDA);
  const { testo } = await chiamataAlle(app, 1);
  expect(conRicordi(testo)).toBe(true);
  expect(tratti(testo)).toContain('Cucina di Nonna Pina');
});

test('modello di decisione spento: nessun ricordo da solo, e il modello della chat lo cerca da sé', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await semina(app, [...VECCHIE, ...RICETTE]);
  await prepara(app, {
    corsia: null,
    giri: [{ toolCalls: [chiama('c1', 'filo', { azione: 'cerca', query: 'sito di ricette' })] }, { ripeti: 'mi consigli un sito di ricette' }],
  });
  await manda(page, 'che sito di ricette mi avevi consigliato?');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Risposta: mi consigli un sito di ricette' })).toBeVisible({ timeout: 15_000 });
  const p = await prova(app);
  expect(p.corsia).toHaveLength(0);
  expect(conRicordi(p.chat[0].testo)).toBe(false);
  expect(p.chat[0].testo).not.toContain('Cucina di Nonna Pina');
});

test('scambi vecchi senza vettore: la risposta non li aspetta, e al messaggio dopo il vettore c\'è', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await semina(app, [...VECCHIE, { id: 'beppe', titolo: 'La cena', oreFa: 9 * 24, scambi: [['prenotiamo la trattoria di Beppe', 'Va bene, sabato alle otto.']] }]);
  await prepara(app, { giri: DUE, corsia: { ms: 50, regole: [CHIEDE_RICORDO] } });
  await metti(app, { blocchiMs: 3_000 });
  // Le parole non bastano a trovarlo: solo il vettore sa che «mangiare» e la trattoria stanno vicini.
  const DOMANDA = 'dove avevamo detto di mangiare?';
  const t0 = await manda(page, DOMANDA);
  const prima = await chiamataAlle(app);
  console.log(`[vettori] modello chiamato ${prima.alle - t0} ms dopo l'invio, coi vettori vecchi a 3 s`);
  expect(prima.alle - t0).toBeLessThan(1_000);
  expect(prima.testo).not.toContain('Beppe');
  await risposto(page, 'Prima risposta.');
  await expect.poll(async () => (await prova(app)).vettori.some((v) => v.blocco && Date.now() - v.alle > 3_200), { timeout: 15_000 }).toBe(true);

  await manda(page, DOMANDA);
  const dopo = await chiamataAlle(app, 1);
  expect(conRicordi(dopo.testo)).toBe(true);
  expect(tratti(dopo.testo)).toContain('trattoria di Beppe');
});

const PPLX = 'perplexity/pplx-decider-v1.2';
// OpenRouter elenca i modelli di decisione, col loro prezzo, solo a chi chiede quella lista.
async function listinoDecisioni(app) {
  await app.evaluate((_e, pplx) => {
    const vero = globalThis.fetch;
    const testo = [{ id: 'deepseek/deepseek-v4-flash', pricing: { prompt: '0.00000009', completion: '0.00000018' } }];
    const decisioni = [{ id: pplx, pricing: { prompt: '0.00000002', completion: '0' } }, { id: 'typesafe/jev-1.14', pricing: { prompt: '0.000000042', completion: '0' } }];
    globalThis.fetch = async (input, init) => {
      const url = String((input && input.url) || input);
      if (!url.startsWith('https://openrouter.ai/api/v1/models')) return vero(input, init);
      const data = url.includes('output_modalities=decisions') ? decisioni : (url.includes('output_modalities') ? [] : testo);
      return new Response(JSON.stringify({ data }), { status: 200, headers: { 'content-type': 'application/json' } });
    };
  }, PPLX);
}

test('le pagine sulla privacy e sui modelli, e la chat che le legge, dicono a quale modello va la bozza', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await home(app);
  await prepara(app);
  const letto = (doc) => app.evaluate(async (_e, d) => {
    const { LEGGI_TRASPARENZA } = process.mainModule.require(`${_e.app.getAppPath()}/src/main/services/azioni/impostazioni`);
    return (await LEGGI_TRASPARENZA({ doc: d })).output.text;
  }, doc);
  const modelli = await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).models);
  for (const doc of ['privacy', 'privacy-completa', 'models']) {
    await impostazioni(app, { models: { ...modelli, filo_chat_corsia: 'jev' } });
    const pagina = await openTab(`filo://transparency/transparency.html?doc=${doc}`);
    const nomi = pagina.locator('#doc-body [data-modello="filo_chat_corsia"]');
    await expect(nomi.first()).toHaveText('typesafe/jev-1.14');
    // La politica sui modelli elenca pplx-decider fra gli ammessi, qualunque sia quello in uso (#3273).
    await expect(pagina.locator('#doc-body')).not.toContainText(doc === 'models' ? 'pplx-decider di Perplexity' : 'pplx-decider');
    expect(await letto(doc)).toContain('typesafe/jev-1.14');

    await impostazioni(app, { models: { ...modelli, filo_chat_corsia: PPLX } });
    await pagina.reload();
    await expect(nomi.first()).toContainText('pplx-decider di Perplexity');
    expect(await letto(doc)).toContain('pplx-decider di Perplexity');
    await nomi.last().scrollIntoViewIfNeeded();
    await pagina.screenshot({ path: `tests/.shots/chat-non-aspetta-${doc}.png` });
  }
});

test('la preparazione mentre si scrive e i ricordi automatici si cambiano nelle Preferenze, col costo accanto', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await listinoDecisioni(app);
  await prepara(app);
  const pref = await openTab('filo://preferences/preferences.html');
  await pref.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
  const bozza = pref.locator('#corsiaBozza');
  await expect(bozza).toBeChecked();
  // La cifra è del modello in uso: cambiato quello, cambia lei, a pagina aperta.
  const stima = pref.locator('#corsiaBozzaStima');
  await expect(stima).toHaveText('(circa 0,72 $ al mese, circa 0,14 $ da spenta; risposte circa 0,3 s prima)');
  const models = { ...(await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).models)), filo_chat_corsia: PPLX };
  await page.evaluate((s) => window.filo.message({ type: 'update_settings', settings: s }), { models });
  await expect(stima).toHaveText('(circa 0,34 $ al mese, circa 0,068 $ da spenta; risposte circa 0,3 s prima)');
  await pref.locator('#sec-corsia').scrollIntoViewIfNeeded();
  await pref.screenshot({ path: 'tests/.shots/chat-non-aspetta-preferenze-corsia.png' });
  await bozza.uncheck();
  await pref.locator('#ricordiMassimo').fill('3');
  await pref.locator('#ricordiMassimo').blur();
  await pref.locator('#ricordiSoglia').fill('50');
  await pref.locator('#ricordiSoglia').blur();
  await expect.poll(() => app.evaluate(async () => { const s = await globalThis.SN_STORAGE.getSettings(); return [s.corsiaVeloce, s.ricordi]; }))
    .toEqual([{ soglia: null, bozza: false }, { soglia: 0.5, massimo: 3 }]);
  await pref.locator('#ricordiSoglia').scrollIntoViewIfNeeded();
  await pref.screenshot({ path: 'tests/.shots/chat-non-aspetta-preferenze-ricordi.png' });
  await impostazioni(app, { theme: 'dark' });
  await pref.reload();
  await expect(pref.locator('html')).toHaveAttribute('data-sn-theme', 'dark', { timeout: 5_000 });
  await pref.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
  await expect(bozza).not.toBeChecked();
  await expect(pref.locator('#ricordiMassimo')).toHaveValue('3');
  await pref.locator('#sec-corsia').scrollIntoViewIfNeeded();
  await pref.screenshot({ path: 'tests/.shots/chat-non-aspetta-preferenze-scuro.png' });

  await page.locator('#input').fill('che tempo farà domani');
  await pausa(page);
  expect(await bozze(app)).toEqual([]);
});
