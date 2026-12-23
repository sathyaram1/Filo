// #1449 — «Valuta» nel tasto destro di un campo: l'Aiuto riceve il testo intero del campo e la richiesta di giudicarlo,
// risponde il modello della chat con quello che Filo sa dell'utente, e una correzione proposta si scrive nel campo con
// un clic (un altro la toglie). La stessa voce sta sul suggerimento del correttore. Nessuna chiamata esce dalla macchina.
// I contatori (#1586): la richiesta, la risposta con o senza correzioni, le correzioni viste, messe e tolte.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { riquadroDelSegno, segniDi } from './helpers/segniDelCorrettore.mjs';
import { voceOggi } from './helpers/riquadriOggi.mjs';
import { paginaDellAiuto } from './helpers/riquadri.mjs';

const valutaOggi = async (app) => {
  const out = {};
  for (const e of ['chiesta', 'con_correzioni', 'senza_correzioni', 'correzione_mostrata', 'correzione_accettata', 'correzione_tolta']) {
    const v = await voceOggi(app, 'correttore_valuta', e);
    if (v) out[e] = v.n;
  }
  return out;
};

const MODELLO_CHAT = 'deepseek/deepseek-v4-pro';
const MODELLO_AIUTO = 'deepseek/deepseek-v4-flash';

// `risposte`: [[parola, risposta, nome]] scelte sull'ultimo messaggio dell'utente; una col nome aspetta `arriva(nome)`. `senzaFoto`: il modello rifiuta le
// immagini, come uno di solo testo. Con `correttore` risponde anche ai due controlli del correttore.
async function prepara(app, { risposte, senzaFoto = false, correttore = false }) {
  await app.evaluate(async (_e, { risposte, senzaFoto, correttore }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: {
        [C.ACTIONS.HELP]: 'deepseek-flash', [C.ACTIONS.FILO_CHAT]: 'deepseek',
        [C.ACTIONS.SPELLCHECK_SEMANTIC]: 'deepseek-flash', [C.ACTIONS.SPELLCHECK_CONTEXT]: 'deepseek-flash',
      },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      featureFlags: { spellcheck: correttore, spellcheckContext: correttore },
    });
    globalThis.__chiamate = [];
    const finto = async ({ attempts, messages }) => {
      const tutto = JSON.stringify(messages);
      const fine = (text) => ({ model: attempts[0].model, provider: attempts[0].provider, usage: {}, text });
      if (tutto.includes('Sei il controllo rapido di un correttore')) return fine('[][][][nessuno]');
      if (tutto.includes('proponi SUGGERIMENTI')) {
        return fine(tutto.includes('alle 18') ? '[alle 18][][Alle 18 di quale giorno?][suggerimento]' : '[][][][nessuno]');
      }
      const conFoto = tutto.includes('image_url');
      // Si contano solo le chiamate dell'Aiuto: la dashboard della home parte da sola col modello della chat e, se
      // arriva prima, passava per la domanda all'Aiuto (#1903.2).
      const dellAiuto = messages[0] && messages[0].role === 'system'
        && String(messages[0].content).includes('aiuta l\'utente a navigare/usare la pagina');
      if (dellAiuto) globalThis.__chiamate.push({ model: attempts[0].model, messages: JSON.parse(tutto), conFoto });
      if (senzaFoto && conFoto) throw Object.assign(new Error('This model does not support image input'), { status: 400 });
      // La parola si cerca nella richiesta, dopo il contesto del passo: l'outline nomina anche gli altri campi della
      // pagina col loro testo, e una parola presa da lì sceglieva la risposta di un altro campo. Il testo del campo
      // di «Valuta» sta nel turno dell'utente in cronologia, subito prima del passo (#1717.1).
      const testo = (m) => (!m ? '' : typeof m.content === 'string' ? m.content : m.content.map((p) => p.text || '').join('\n'));
      const ultimo = testo(messages[messages.length - 1]);
      const finePasso = globalThis.SN_CONST.PROMPTS.helpPasso({}).trim().split('\n').pop();
      const turno = messages[messages.length - 2]?.role === 'user' ? testo(messages[messages.length - 2]) : '';
      const richiesta = `${turno}\n${ultimo.includes(finePasso) ? ultimo.slice(ultimo.lastIndexOf(finePasso) + finePasso.length) : ultimo}`;
      const scelta = risposte.find(([parola]) => richiesta.includes(parola)) || risposte[risposte.length - 1];
      if (scelta[2]) await new Promise((via) => { (globalThis.__trattenute ||= {})[scelta[2]] = via; });
      return fine(scelta[1]);
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  }, { risposte, senzaFoto, correttore });
}

const chiamate = (app) => app.evaluate(() => globalThis.__chiamate);
async function arriva(app, nome) {
  await expect.poll(() => app.evaluate((_e, n) => !!globalThis.__trattenute?.[n], nome), { timeout: 20_000 }).toBe(true);
  await app.evaluate((_e, n) => { globalThis.__trattenute[n](); delete globalThis.__trattenute[n]; }, nome);
}
const testoDi = (m) => (typeof m.content === 'string' ? m.content : m.content.map((p) => p.text || '').join('\n'));
// Il turno dell'utente col testo del campo sta in cronologia, prima del passo che apre l'ultimo messaggio (#1717.1):
// lì non c'è l'outline della pagina, che nomina anche i campi col loro testo.
const turnoDellUtente = (chiamata) => testoDi(chiamata.messages[chiamata.messages.length - 2]);

const PAGINA = `<!doctype html><meta charset="utf-8"><title>Messaggio</title>
<body style="margin:0;padding:20px;font:16px sans-serif">
  <textarea id="ta" style="display:block;width:520px;height:90px;font:16px sans-serif"></textarea>
  <div id="ce" contenteditable="true" style="width:520px;min-height:60px;border:1px solid #999;margin-top:12px"><div>Prima riga con un erore.</div><div>Seconda riga.</div></div>
  <textarea id="vuoto" style="display:block;width:300px;height:40px;margin-top:12px"></textarea>
</body>`;
// Una password su un sito locale lo fa avvisare come sospetto, e l'avviso copre la scheda e l'Aiuto sopra di lei: la
// si mette solo dove serve.
const CON_PASSWORD = PAGINA.replace('</body>', '<input id="pw" type="password" style="margin-top:12px"></body>');

const TESTO = 'Ieri sono andato al mare con i mei amici. L\'acqua era calda.';
const PARERE = JSON.stringify({
  text: 'Si legge bene. C\'è un refuso.',
  correzioni: [{ prima: 'i mei amici', dopo: 'i miei amici', perche: 'refuso' }],
  status: 'done',
});

async function apri(app, openTab, testServer, opz, html = PAGINA) {
  await prepara(app, opz);
  const page = await testServer.openReady(openTab, html);
  await page.fill('#ta', TESTO);
  return page;
}

async function valutaSu(page, selettore, foto = '') {
  await page.locator(selettore).click({ button: 'right' });
  const menu = menuDi(page);
  await expect(menu.voce('Valuta')).toHaveCount(1, { timeout: 5000 });
  if (foto) await menu.superficie.screenshot({ path: foto }).catch(() => {});
  await menu.scegli('Valuta');
}

test('«Valuta» apre l’Aiuto col testo del campo, col modello della chat, e la correzione si scrive nel campo e si toglie', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const page = await apri(app, openTab, testServer, { risposte: [['', PARERE]] });
  await app.evaluate(() => globalThis.SN_FILO_MEMORY.setMemory({ PROFILO: 'Scrive ai clienti tedeschi della sua azienda.', PREFERENZE: '' }));

  await valutaSu(page, '#ta', 'tests/.shots/1449-menu-campo.png');
  const A = await paginaDellAiuto(app, page);
  await expect(A.locator('.sn-sidebar')).toBeVisible({ timeout: 8000 });
  await expect(page.locator('.sn-sidebar'), 'su un sito l’Aiuto sta sopra la pagina, non nel suo documento').toHaveCount(0);
  await expect(A.locator('.sn-sidebar-msg-user')).toContainText('Valuta «Ieri sono andato al mare');
  await expect(A.locator('.sn-sidebar-msg-assistant')).toContainText('C\'è un refuso.', { timeout: 20_000 });

  const [prima] = await chiamate(app);
  expect(prima.model, 'risponde il modello della chat, non quello dell’Aiuto').toBe(MODELLO_CHAT);
  expect(testoDi(prima.messages[0])).toContain('# Valutare il testo di un campo');
  expect(testoDi(prima.messages[0]), 'il contesto dell’utente arriva al modello').toContain('Scrive ai clienti tedeschi');
  expect(turnoDellUtente(prima), 'il testo intero del campo arriva al modello').toContain(TESTO);

  const correzione = A.locator('.sn-sidebar-correzione');
  await expect(correzione).toHaveCount(1);
  await expect(correzione).toContainText('i miei amici');
  await correzione.click();
  await expect(page.locator('#ta')).toHaveValue('Ieri sono andato al mare con i miei amici. L\'acqua era calda.');
  await expect(correzione).toHaveClass(/sn-sidebar-correzione-fatta/);
  await A.screenshot({ path: 'tests/.shots/1449-valuta-chiaro.png' }).catch(() => {});

  await correzione.click();
  await expect(page.locator('#ta')).toHaveValue(TESTO);
  await expect(correzione).not.toHaveClass(/sn-sidebar-correzione-fatta/);
  await expect.poll(() => valutaOggi(app), { timeout: 5000 }).toEqual({
    chiesta: 1, con_correzioni: 1, correzione_mostrata: 1, correzione_accettata: 1, correzione_tolta: 1,
  });
  const disco = await app.evaluate(async () => JSON.stringify(await globalThis.SN_CONTATORI_MAIN.letto()));
  for (const x of ['mei amici', 'miei', 'refuso']) expect(disco, 'il testo valutato non esce').not.toContain(x);
});

test('dopo aver cambiato il campo, la domanda nell’Aiuto porta il testo com’è adesso, sempre col modello della chat', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const page = await apri(app, openTab, testServer, {
    risposte: [['adesso', JSON.stringify({ text: 'Ora va bene.', status: 'done' })], ['', PARERE]],
  });
  await valutaSu(page, '#ta');
  const A = await paginaDellAiuto(app, page);
  await A.locator('.sn-sidebar-correzione').click();
  await expect(page.locator('#ta')).toHaveValue(/i miei amici/);

  await A.fill('.sn-sidebar-input textarea', 'e adesso?');
  await A.press('.sn-sidebar-input textarea', 'Enter');
  await expect(A.locator('.sn-sidebar-msg-assistant', { hasText: 'Ora va bene.' })).toBeVisible({ timeout: 20_000 });
  const tutte = await chiamate(app);
  const seconda = tutte[tutte.length - 1];
  expect(seconda.model).toBe(MODELLO_CHAT);
  const domanda = turnoDellUtente(seconda);
  expect(domanda).toContain('e adesso?');
  expect(domanda).toContain('i miei amici. L\'acqua era calda.');
  // Il testo di prima resta nella cronologia, una volta: il modello vede da dove è partito.
  const storia = seconda.messages.slice(1, -2).map(testoDi).join('\n');
  expect(storia.split(TESTO).length - 1).toBe(1);
});

test('in un campo modificabile su più righe il modello vede le righe e la correzione cade sulla parola giusta', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const page = await apri(app, openTab, testServer, {
    risposte: [['', JSON.stringify({
      text: 'Un refuso.', correzioni: [{ prima: 'un erore', dopo: 'un errore', perche: 'doppia r' }], status: 'done',
    })]],
  });
  await valutaSu(page, '#ce');
  const A = await paginaDellAiuto(app, page);
  await expect(A.locator('.sn-sidebar-correzione')).toHaveCount(1, { timeout: 20_000 });
  const [prima] = await chiamate(app);
  expect(turnoDellUtente(prima)).toContain('Prima riga con un erore.\nSeconda riga.');
  await A.locator('.sn-sidebar-correzione').click();
  await expect(page.locator('#ce')).toHaveText(/Prima riga con un errore\.\s*Seconda riga\./);
});

// #1449.3
test('una correzione che toglie un pezzo senza scrivere niente: il secondo clic lo rimette, anche se il campo è cambiato altrove', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const TA = 'Ieri sono proprio andato al mare con i miei amici.';
  const togli = (prima, perche) => JSON.stringify({ text: 'Una parte è di troppo.', correzioni: [{ prima, dopo: '', perche }], status: 'done' });
  const page = await apri(app, openTab, testServer, { risposte: [['erore', togli(' con un erore', 'superfluo')], ['', togli(' proprio', 'di troppo')]] });
  await page.fill('#ta', TA);

  await valutaSu(page, '#ta');
  const A = await paginaDellAiuto(app, page);
  const correzione = A.locator('.sn-sidebar-correzione', { hasText: 'proprio' });
  await expect(correzione).toHaveCount(1, { timeout: 20_000 });
  await correzione.click();
  await expect(page.locator('#ta')).toHaveValue('Ieri sono andato al mare con i miei amici.');
  await expect(correzione).toHaveClass(/sn-sidebar-correzione-fatta/);
  // Chi scrive aggiunge qualcosa in testa: il pezzo torna lo stesso dov'era.
  await page.locator('#ta').evaluate((el) => { el.value = `Sì. ${el.value}`; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await correzione.click();
  await expect(page.locator('#ta')).toHaveValue(`Sì. ${TA}`);
  await expect(correzione).not.toHaveClass(/sn-sidebar-correzione-fatta/);
  await expect(A.locator('.sn-sidebar-log-intera')).toHaveCount(0);
  // E si toglie di nuovo.
  await correzione.click();
  await expect(page.locator('#ta')).toHaveValue('Sì. Ieri sono andato al mare con i miei amici.');
  await correzione.click();
  await expect(page.locator('#ta')).toHaveValue(`Sì. ${TA}`);
  await expect.poll(() => valutaOggi(app), { timeout: 5000 }).toMatchObject({ correzione_accettata: 2, correzione_tolta: 2 });

  // In un campo modificabile su più righe il pezzo torna nella sua riga, e le righe restano due.
  await valutaSu(page, '#ce');
  const riga = A.locator('.sn-sidebar-correzione', { hasText: 'erore' });
  await expect(riga).toHaveCount(1, { timeout: 20_000 });
  await riga.click();
  await expect(page.locator('#ce')).toHaveText(/^Prima riga\.\s*Seconda riga\.$/);
  await riga.click();
  await expect(page.locator('#ce')).toHaveText(/^Prima riga con un erore\.\s*Seconda riga\.$/);
  expect(await page.locator('#ce > div').count()).toBe(2);
  await expect(A.locator('.sn-sidebar-log-intera')).toHaveCount(0);
});

// #1690: un pezzo tolto senza niente accanto da riscrivere, cioè da solo sulla sua riga o tutto il campo.
test('una correzione che toglie una riga intera di un editor ricco, o tutto il testo, si rimette col secondo clic', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const togli = (...pezzi) => JSON.stringify({ text: 'Di troppo.', correzioni: pezzi.map((prima) => ({ prima, dopo: '', perche: 'di troppo' })), status: 'done' });
  const page = await apri(app, openTab, testServer, { risposte: [['Seconda riga', togli('Seconda riga.', 'Prima riga con un erore.')], ['', togli(TESTO)]] });
  const ce = page.locator('#ce');
  const com0 = await ce.innerHTML();

  await valutaSu(page, '#ce');
  const A = await paginaDellAiuto(app, page);
  for (const riga of ['Seconda riga.', 'Prima riga con un erore.']) {
    const b = A.locator('.sn-sidebar-correzione', { hasText: riga });
    await expect(b).toHaveCount(1, { timeout: 20_000 });
    await b.click();
    await expect(b).toHaveClass(/sn-sidebar-correzione-fatta/);
    await expect(ce).not.toContainText(riga);
    await b.click();
    await expect(b).not.toHaveClass(/sn-sidebar-correzione-fatta/);
    await expect(ce, 'la riga torna al suo posto, e le righe restano due').toHaveText(/^Prima riga con un erore\.\s*Seconda riga\.$/);
    expect(await ce.locator(':scope > div').allInnerTexts()).toEqual(['Prima riga con un erore.', 'Seconda riga.']);
  }
  expect(await ce.innerHTML()).toBe(com0);

  await valutaSu(page, '#ta');
  const tutto = A.locator('.sn-sidebar-correzione', { hasText: 'Ieri sono andato' });
  await expect(tutto).toHaveCount(1, { timeout: 20_000 });
  await tutto.click();
  await expect(page.locator('#ta')).toHaveValue('');
  await tutto.click();
  await expect(page.locator('#ta')).toHaveValue(TESTO);
  await expect(tutto).not.toHaveClass(/sn-sidebar-correzione-fatta/);
  await expect(A.locator('.sn-sidebar-log-intera')).toHaveCount(0);
});

test('un modello della chat che non vede le immagini risponde lo stesso, senza la foto della pagina', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const page = await apri(app, openTab, testServer, { risposte: [['', PARERE]], senzaFoto: true });
  await valutaSu(page, '#ta');
  const A = await paginaDellAiuto(app, page);
  await expect(A.locator('.sn-sidebar-msg-assistant')).toContainText('C\'è un refuso.', { timeout: 20_000 });
  const tutte = await chiamate(app);
  expect(tutte[tutte.length - 1].conFoto).toBe(false);
  expect(tutte[tutte.length - 1].model).toBe(MODELLO_CHAT);
});

test('«Valuta» non c’è in un campo vuoto né in una password; dall’Aiuto normale risponde il suo modello', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const page = await apri(app, openTab, testServer, { risposte: [['', JSON.stringify({ text: 'Ciao.', status: 'done' })]] }, CON_PASSWORD);
  await page.fill('#pw', 'Gatto.Rosso.77');
  for (const sel of ['#vuoto', '#pw']) {
    await page.locator(sel).click({ button: 'right' });
    const menu = menuDi(page);
    await expect(menu.pannelli.first()).toBeVisible({ timeout: 5000 });
    await expect(menu.voce('Valuta')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(menu.pannelli).toHaveCount(0);
  }
  // Senza «Valuta» la voce dell'Aiuto apre la chat della home accanto alla pagina (#2259), e non è una valutazione.
  await page.mouse.click(700, 500, { button: 'right' });
  await menuDi(page).voce('Chiedi a Filo').click();
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.chatAccanto.aperta), { timeout: 8000 }).toBe(true);
  expect(await valutaOggi(app), 'aprire l’Aiuto non è una valutazione').toEqual({});
});

test('sul suggerimento del correttore «Valuta» c’è una volta sola e apre l’Aiuto col testo del campo', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await prepara(app, { risposte: [['', PARERE]], correttore: true });
  const page = await testServer.openReady(openTab, PAGINA, { pubblico: true });
  await page.locator('#ta').click();
  await page.keyboard.type('Ci vediamo alle 18. ');
  const segno = segniDi(page, '.sn-spell-overlay .sn-suggerimento', { hasText: 'alle 18' });
  await expect(segno).toHaveCount(1, { timeout: 10_000 });
  const b = await riquadroDelSegno(segno);
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { button: 'right' });
  const menu = menuDi(page);
  await expect(menu.locator('.sn-menu-segno')).toContainText('Alle 18 di quale giorno?', { timeout: 5000 });
  await expect(menu.voce('Valuta')).toHaveCount(1);
  await menu.superficie.screenshot({ path: 'tests/.shots/1449-menu-suggerimento.png' }).catch(() => {});
  await menu.voce('Valuta').click();
  const A = await paginaDellAiuto(app, page);
  await expect(A.locator('.sn-sidebar-msg-user')).toContainText('Valuta «Ci vediamo alle 18.', { timeout: 8000 });
  await expect(A.locator('.sn-sidebar-msg-assistant')).toContainText('C\'è un refuso.', { timeout: 20_000 });
});

test('in un editor dentro un riquadro dello stesso sito «Valuta» apre l’Aiuto della pagina e la correzione si scrive nel riquadro', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await prepara(app, { risposte: [['', PARERE]] });
  const dentro = '<textarea id=ta style=width:500px;height:60px></textarea><div id=ce contenteditable=true style=width:500px;min-height:40px><div>Vado con i mei amici.</div></div>';
  const page = await testServer.openReady(openTab,
    `<!doctype html><meta charset="utf-8"><body style="margin:0;padding:20px"><iframe id="ed" width="620" height="220" srcdoc="${dentro}"></iframe></body>`);
  const fr = page.frameLocator('#ed');
  await fr.locator('#ta').fill(TESTO);
  for (const [i, [sel, atteso]] of [['#ta', /i miei amici\. L'acqua era calda\./], ['#ce', /Vado con i miei amici\./]].entries()) {
    await fr.locator(sel).click({ button: 'right' });
    const menu = menuDi(fr);
    await expect(menu.voce('Valuta')).toHaveCount(1, { timeout: 5000 });
    await menu.scegli('Valuta');
    const A = await paginaDellAiuto(app, page);
    const ultima = A.locator('.sn-sidebar-correzione').last();
    await expect(A.locator('.sn-sidebar-msg-user').last()).toContainText(sel === '#ta' ? 'Ieri sono andato' : 'Vado con i mei', { timeout: 8000 });
    await expect(A.locator('.sn-sidebar-correzione')).toHaveCount(i + 1, { timeout: 20_000 });
    await expect(ultima).toContainText('i miei amici');
    await ultima.click();
    if (sel === '#ta') await expect(fr.locator(sel)).toHaveValue(atteso);
    else await expect(fr.locator(sel)).toHaveText(atteso);
    expect((await chiamate(app)).at(-1).model).toBe(MODELLO_CHAT);
  }
  // Dal riquadro la stessa misura che dalla pagina.
  await expect.poll(() => valutaOggi(app), { timeout: 5000 }).toEqual({
    chiesta: 2, con_correzioni: 2, correzione_mostrata: 2, correzione_accettata: 2,
  });
});

test('in un riquadro di un altro sito «Valuta» non c’è', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  await prepara(app, { risposte: [['', PARERE]] });
  const dentro = testServer.html('<!doctype html><meta charset="utf-8"><textarea id="ta">Testo scritto qui.</textarea>').replace('127.0.0.1', 'blocked.test');
  const page = await testServer.openReady(openTab, `<!doctype html><body><iframe id="ed" src="${dentro}" width="600" height="200"></iframe></body>`);
  const fr = page.frameLocator('#ed');
  await fr.locator('#ta').click({ button: 'right' });
  const menu = menuDi(fr);
  await expect(menu.pannelli.first()).toBeVisible({ timeout: 5000 });
  await expect(menu.voce('Valuta')).toHaveCount(0);
});

test('di un testo oltre il tetto l’Aiuto dice fin dove arriva la valutazione', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const page = await apri(app, openTab, testServer, { risposte: [['', PARERE]] });
  await page.fill('#ta', 'parola '.repeat(15000));
  await valutaSu(page, '#ta');
  const A = await paginaDellAiuto(app, page);
  await expect(A.locator('.sn-sidebar-log', { hasText: 'primi 100.000 caratteri' })).toBeVisible({ timeout: 8000 });
  await expect(A.locator('.sn-sidebar-msg-assistant')).toContainText('C\'è un refuso.', { timeout: 20_000 });
});

test('aspetto delle correzioni col tema scuro', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  await app.evaluate(async () => { await globalThis.SN_STORAGE.updateSettings({ theme: 'dark' }); });
  const page = await apri(app, openTab, testServer, {
    risposte: [['', JSON.stringify({
      text: 'Il tono va bene per un amico. Due cose:',
      correzioni: [
        { prima: 'i mei amici', dopo: 'i miei amici', perche: 'refuso' },
        { prima: 'L\'acqua era calda.', dopo: 'L\'acqua era caldissima, perfetta per nuotare.', perche: 'più vivo' },
      ],
      status: 'done',
    })]],
  });
  await valutaSu(page, '#ta');
  const A = await paginaDellAiuto(app, page);
  await expect(A.locator('.sn-sidebar-correzione')).toHaveCount(2, { timeout: 20_000 });
  await A.locator('.sn-sidebar-correzione').first().click();
  await A.locator('.sn-sidebar-correzione').nth(1).hover();
  await A.screenshot({ path: 'tests/.shots/1449-valuta-scuro.png' }).catch(() => {});
});
