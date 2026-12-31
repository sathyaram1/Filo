// #592.5 (D101) — quando Filo si scrive da solo una memoria riassumendo la conversazione, in chat compare «Ho imparato: …»
// con la × che la toglie subito dalla memoria. Dalla fase 6 (#1565) non c'è più l'agente delle lezioni dopo ogni turno:
// la riga la scrive la compattazione, e le righe che il riordino di prima aveva unito ad altro (#1835) restano da
// togliere con la stessa ×, anche nelle chat riaperte.

import { test, expect } from './fixtures/electron.mjs';
import { clickConfirm } from './helpers/confirm.mjs';

const QUADERNO = 'filo://quaderno/quaderno.html';
const LEZIONE = 'L’utente è vegetariano.';

async function newtabPage(app) {
  let w = null;
  await expect.poll(() => Boolean(w = app.windows().find((x) => x.url().startsWith('filo://newtab'))), { timeout: 10_000 }).toBe(true);
  await w.waitForLoadState('domcontentloaded');
  return w;
}

// Chat, compattazione e riordino finti: chi compatta trova «vegetariano», «alcol» e «Fido» nelle righe dell'utente e ne
// fa una memoria che cita quella riga; il riordino sposta quello che la prova gli mette in __riordino. I prompt della
// chat restano da leggere.
async function configura(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.FILO_CHAT_TRIAGE]: 'deepseek-flash', [C.ACTIONS.FILO_DASHBOARD]: 'deepseek-flash', [C.ACTIONS.GUARDIANO]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__chat = [];
    const MEMORIE = [[/vegetarian/i, 'L’utente è vegetariano.'], [/alcol/i, 'L’utente non beve alcol.'], [/Fido/, 'L’utente ha un cane, Fido.']];
    const rispondi = async ({ attempts, messages }) => {
      const joined = messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
      if (joined.startsWith('Sei il guardiano di Filo')) return { ...base, text: '{"esito":"passa","motivo":""}' };
      if (joined.includes('Tieni il diario di quello che')) {
        const righe = [...joined.matchAll(/^\[(\d+)\] (.*)$/gm)].map((m) => ({ n: Number(m[1]), testo: m[2] }));
        const memorie = [];
        for (const r of righe.filter((x) => / Utente: /.test(x.testo))) {
          for (const [re, testo] of MEMORIE) if (re.test(r.testo)) memorie.push({ testo, righe: [r.n] });
        }
        return { ...base, text: JSON.stringify({ ore: [{ testo: '10:00 parlato di cibo', righe: righe.map((x) => x.n) }], memorie }) };
      }
      if (joined.includes('Tieni in ordine la memoria')) return { ...base, text: JSON.stringify(globalThis.__riordino || { sposta: [] }) };
      if (joined.includes('Classifichi le conversazioni')) return { ...base, text: JSON.stringify({ tipo: 'conversazione', titolo: 'Cibo' }) };
      if (joined.includes('Sei il controllo rapido degli errori')) return { ...base, text: '' };
      if (joined.includes('proponi SUGGERIMENTI')) return { ...base, text: '[][][][nessuno]' };
      globalThis.__chat.push(joined);
      return { ...base, text: `Ne terrò conto. (${globalThis.__chat.length})` };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = rispondi;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = rispondi;
  });
}

const memoria = (app) => app.evaluate(() => globalThis.SN_FILO_MEMORY.getMemory());
const memoriaNelPrompt = (prompt) => [...String(prompt).matchAll(/<<<MEMORIA_FILO>>>([\s\S]*?)<<<FINE_MEMORIA_FILO>>>/g)].map((m) => m[1]).join('\n');
// Tutto il pezzo di conversazione ancora grezzo diventa diario, e le memorie che ci trova si scrivono con «Ho imparato»
// quando il guardiano le ha guardate.
const compatta = (app) => app.evaluate(async () => {
  const r = await globalThis.SN_COMPATTAZIONE.compatta({ forza: true, grezzo: { ore: 0, turni: 0 } });
  await r.esame;
  return r.fatto;
});

async function scrivi(page, testo) {
  const prima = await page.locator('.dash-bubble-filo').count();
  await page.locator('#input').fill(testo);
  await page.locator('#sendBtn').click();
  await expect(page.locator('.dash-bubble-filo')).toHaveCount(prima + 1, { timeout: 20_000 });
  return Date.now();
}

// Le righe come le lasciava il riordino di prima della fase 6: ognuna unisce le memorie (`da`, per testo) coi loro segni.
const righeDiPrima = (app, righe) => app.evaluate(async (_e, lista) => {
  const M = globalThis.SN_FILO_MEMORY;
  const Q = globalThis.SN_QUADERNO;
  const meta = await M.getFonti();
  const tutte = Object.values(meta.righe).flat();
  const nuove = lista.map(({ testo, da }) => {
    const origini = da.map((t) => tutte.find((r) => r.testo === t));
    return {
      testo, fonti: Q.unisci(...origini.map((o) => o.fonti)), nata: origini[0].nata,
      lezioni: Q.unisci(...origini.map((o) => o.lezioni)), pezzi: Object.assign({}, ...origini.map((o) => o.pezzi)),
    };
  });
  meta.righe = { PREFERENZE: nuove };
  await M.setMemory({ PROFILO: '', PREFERENZE: nuove.map((r) => r.testo).join('\n') });
  await globalThis.chrome.storage.local.set({ [globalThis.SN_CONST.STORAGE_KEYS.FILO_MEMORY_FONTI]: meta });
}, righe);

test('riassumendo la conversazione «Ho imparato: …» compare sotto la risposta, e la × la toglie dalla memoria e dal prompt dopo', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await configura(app);
  await scrivi(page, 'Ti dico una cosa: sono vegetariano');
  const inizio = Date.now();
  expect(await compatta(app)).toEqual({ fatto: true, scritte: 1 });
  const riga = page.locator('.dash-bubble-filo').last().locator('.dash-imparato');
  await expect(riga).toContainText(`Ho imparato: ${LEZIONE}`, { timeout: 15_000 });
  console.log(`[lezioni-imparate] riga visibile ${Date.now() - inizio} ms dopo la compattazione`);
  expect((await memoria(app)).PREFERENZE).toBe(LEZIONE);
  await page.screenshot({ path: 'tests/.shots/lezione-imparata.png' });

  const x = riga.getByRole('button', { name: 'Annulla' });
  await x.hover();
  await page.screenshot({ path: 'tests/.shots/lezione-imparata-x.png' });
  await x.click();
  await expect(riga).toContainText(`Non lo ricordo più: ${LEZIONE}`);
  await expect(x).toBeHidden();
  // Al posto della × c'è «Rimetti», col fuoco sopra (#1835.1).
  await expect(riga.getByRole('button', { name: 'Rimetti' })).toBeFocused();
  expect((await memoria(app)).PREFERENZE).toBe('');

  // Il quaderno la ha fra le nascoste, da dove si rimette.
  const q = await openTab(QUADERNO);
  await expect(q.locator('.qd-gruppo[data-gruppo="nascoste"]')).toContainText('Nascoste', { timeout: 8_000 });
  await q.close();

  // Il messaggio dopo non la porta al modello, né dalla memoria né dalla storia della chat.
  await page.bringToFront();
  await scrivi(page, 'cosa mi consigli per cena?');
  const ultimo = await app.evaluate(() => globalThis.__chat[globalThis.__chat.length - 1]);
  expect(memoriaNelPrompt(ultimo)).not.toContain('vegetarian');
  // Il filo gli dice soltanto che l'utente l'ha tolta, perché non la riproponga.
  const accaduti = [...ultimo.matchAll(/<<<FILO_ACCADUTI>>>([\s\S]*?)<<<FINE_FILO_ACCADUTI>>>/g)].map((m) => m[1]).join('\n');
  expect(accaduti).toMatch(/l'utente: DIMENTICA[^\n]*L’utente è vegetariano/);
  expect(ultimo.replace(/<<<FILO_ACCADUTI>>>[\s\S]*?<<<FINE_FILO_ACCADUTI>>>/g, '')).not.toContain(LEZIONE);

  // Riaperta dall'archivio, la riga dice com'è finita, senza una × da ripremere ma col suo «Rimetti».
  const chat = await app.evaluate(() => globalThis.SN_FILO_CHATS.list().then((l) => (l.find((c) => c.messages.some((m) => (m.esiti || []).some((v) => v.type === 'LEZIONE_IMPARATA'))) || {}).id || ''));
  expect(chat).not.toBe('');
  await page.goto(`filo://dashboard/dashboard.html?chat=${encodeURIComponent(chat)}`);
  const riaperta = page.locator('.dash-imparato');
  await expect(riaperta).toHaveCount(1, { timeout: 15_000 });
  await expect(riaperta).toContainText(`Non lo ricordo più: ${LEZIONE}`);
  await expect(riaperta.getByRole('button', { name: 'Annulla' })).toBeHidden();
  await expect(riaperta.getByRole('button', { name: 'Rimetti' })).toBeVisible();
  // Ed è sotto la risposta del turno che l'ha insegnata, non dopo il messaggio seguente.
  await expect(page.locator('.dash-bubble-filo', { has: riaperta })).toContainText('Ne terrò conto.');
  expect(await page.locator('.dash-bubble-filo').filter({ has: page.locator('.dash-imparato') }).count()).toBe(1);
});

test('la × toglie la memoria anche dopo che il riordino l’ha spostata in una memoria per argomento', async ({ app, shell }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await configura(app);
  await scrivi(page, 'sono vegetariano');
  await compatta(app);
  const riga = page.locator('.dash-imparato');
  await expect(riga).toContainText(`Ho imparato: ${LEZIONE}`, { timeout: 15_000 });
  await app.evaluate(() => { globalThis.__riordino = { sposta: [{ riga: 'R1', argomento: 'Cibo' }] }; });
  expect(await app.evaluate(() => globalThis.__filoHandlers.riordinaMemoria({ forza: true }))).toMatchObject({ spostate: 1 });
  expect(await memoria(app)).toMatchObject({ PREFERENZE: '', Cibo: LEZIONE });
  await riga.getByRole('button', { name: 'Annulla' }).click();
  await expect(riga).toContainText(`Non lo ricordo più: ${LEZIONE}`);
  await expect.poll(async () => (await memoria(app)).Cibo, { timeout: 10_000 }).toBe('');
});

test('tolta prima dal quaderno, la × in chat dice che non la ricorda più, non che è ancora nel profilo', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await configura(app);
  await scrivi(page, 'sono vegetariano');
  await compatta(app);
  const riga = page.locator('.dash-imparato');
  await expect(riga).toContainText(`Ho imparato: ${LEZIONE}`, { timeout: 15_000 });
  const q = await openTab(QUADERNO);
  expect(await q.evaluate((t) => chrome.runtime.sendMessage({ type: 'filo_memory_forget', modulo: 'PREFERENZE', riga: t }), LEZIONE)).toMatchObject({ ok: true, tolta: true });
  await q.close();
  await page.bringToFront();
  await riga.getByRole('button', { name: 'Annulla' }).click();
  await expect(riga).toContainText(`Non lo ricordo più: ${LEZIONE}`);
  await expect(riga).not.toContainText('nel tuo profilo');
});

test('#1835.1 unita dal riordino di prima a un’altra cosa imparata, la × toglie solo lei e «Rimetti» la riporta', async ({ app, shell }) => {
  test.setTimeout(150_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await configura(app);
  await scrivi(page, 'non bevo alcol');
  await compatta(app);
  await expect(page.locator('.dash-imparato', { hasText: 'alcol' })).toContainText('Ho imparato: L’utente non beve alcol.', { timeout: 15_000 });
  await scrivi(page, 'sono vegetariano');
  await compatta(app);
  const veg = page.locator('.dash-imparato', { hasText: 'vegetariano' });
  await expect(veg).toContainText(`Ho imparato: ${LEZIONE}`, { timeout: 15_000 });
  await righeDiPrima(app, [{ testo: 'È vegetariano e non beve alcol', da: ['L’utente non beve alcol.', LEZIONE] }]);

  const inizio = Date.now();
  await veg.getByRole('button', { name: 'Annulla' }).click();
  await expect(veg).toContainText(`Non lo ricordo più: ${LEZIONE}`);
  console.log(`[lezioni-imparate] × sulla riga unita: ${Date.now() - inizio} ms`);
  await expect(veg).not.toContainText('quaderno', { useInnerText: true });
  const resto = (await memoria(app)).PREFERENZE;
  expect(resto).toMatch(/alcol/);
  expect(resto).not.toMatch(/vegetarian/i);
  await page.screenshot({ path: 'tests/.shots/lezione-unita-tolta.png' });

  // Il messaggio dopo porta al modello l'altra cosa imparata, e non più la tolta.
  await scrivi(page, 'cosa mangio stasera?');
  const ultimo = await app.evaluate(() => globalThis.__chat[globalThis.__chat.length - 1]);
  expect(memoriaNelPrompt(ultimo)).toMatch(/alcol/);
  expect(memoriaNelPrompt(ultimo)).not.toMatch(/vegetarian/i);

  // Un clic sbagliato sulla × si rimedia da lì: «Rimetti» la riporta in memoria e la riga torna com'era.
  await veg.getByRole('button', { name: 'Rimetti' }).click();
  await expect(veg).toContainText(`Ho imparato: ${LEZIONE}`);
  await expect(veg.getByRole('button', { name: 'Annulla' })).toBeFocused();
  expect((await memoria(app)).PREFERENZE.split('\n')).toContain(LEZIONE);
  await expect.poll(() => app.evaluate(() => globalThis.SN_FILO_MEMORY.getFonti().then((m) => m.nascoste.length))).toBe(0);
});

test('#1835.1 con il messaggio dopo mandato subito, la riga sta sotto la risposta che l’ha insegnata, aperta e riaperta', async ({ app, shell }) => {
  test.setTimeout(150_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await configura(app);
  await scrivi(page, 'sono vegetariano');
  const prima = (await page.locator('.dash-bubble-filo').last().innerText()).match(/\(\d+\)/)[0];
  await scrivi(page, 'e tu cosa mangi?');
  const seconda = (await page.locator('.dash-bubble-filo').last().innerText()).match(/\(\d+\)/)[0];
  expect(seconda).not.toBe(prima);
  expect(await page.locator('.dash-imparato').count(), 'la memoria arriva dopo la seconda risposta').toBe(0);
  await compatta(app);
  const riga = page.locator('.dash-imparato');
  await expect(riga).toContainText(`Ho imparato: ${LEZIONE}`, { timeout: 20_000 });
  await expect(page.locator('.dash-bubble-filo', { has: riga })).toContainText(prima);
  await expect(page.locator('.dash-bubble-filo', { has: riga })).not.toContainText(seconda);

  const chat = await app.evaluate(() => globalThis.SN_FILO_CHATS.list().then((l) => (l.find((c) => c.messages.some((m) => (m.esiti || []).some((v) => v.type === 'LEZIONE_IMPARATA'))) || {}).id || ''));
  await page.goto(`filo://dashboard/dashboard.html?chat=${encodeURIComponent(chat)}`);
  await expect(page.locator('.dash-imparato')).toHaveCount(1, { timeout: 15_000 });
  await expect(page.locator('.dash-bubble-filo', { has: page.locator('.dash-imparato') })).toContainText(prima);
});

test('#1835.1 una memoria del cane scritta dal riassunto compare con «Ho imparato» e la sua × la toglie', async ({ app, shell }) => {
  test.setTimeout(150_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await configura(app);
  await scrivi(page, 'ho un cane che si chiama Fido');
  const risposta = (await page.locator('.dash-bubble-filo').last().innerText()).match(/\(\d+\)/)[0];
  expect(await compatta(app)).toMatchObject({ fatto: true, scritte: 1 });
  const riga = page.locator('.dash-imparato', { hasText: 'Fido' });
  await expect(riga).toContainText('Ho imparato: L’utente ha un cane, Fido.', { timeout: 15_000 });
  await expect(page.locator('.dash-bubble-filo', { has: riga })).toContainText(risposta);
  await riga.getByRole('button', { name: 'Annulla' }).click();
  await expect(riga).toContainText('Non lo ricordo più: L’utente ha un cane, Fido.');
  expect((await memoria(app)).PREFERENZE).not.toContain('Fido');
});

// «non bevo alcol», «sono vegetariano», ognuna con la sua «Ho imparato»; poi le righe come le aveva unite il riordino di
// prima (`righe`). Torna la riga di «vegetariano».
async function dueMemorieUnite(app, page, righe) {
  await configura(app);
  await scrivi(page, 'non bevo alcol');
  await compatta(app);
  await expect(page.locator('.dash-imparato', { hasText: 'alcol' })).toContainText('Ho imparato', { timeout: 15_000 });
  await scrivi(page, 'sono vegetariano');
  await compatta(app);
  const veg = page.locator('.dash-imparato', { hasText: 'vegetariano' });
  await expect(veg).toContainText(`Ho imparato: ${LEZIONE}`, { timeout: 15_000 });
  await righeDiPrima(app, righe);
  return veg;
}
const ALCOL = 'L’utente non beve alcol.';

test('#1835.2 riga sua e riga unita: ×, «Rimetti», di nuovo ×, e la memoria non arriva più al modello', async ({ app, shell }) => {
  test.setTimeout(150_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  const veg = await dueMemorieUnite(app, page, [
    { testo: 'È vegetariano', da: [LEZIONE] }, { testo: 'Non mangia carne e non beve alcol', da: [ALCOL, LEZIONE] },
  ]);
  const x = veg.getByRole('button', { name: 'Annulla' });
  await x.click();
  await expect(veg).toContainText(`Non lo ricordo più: ${LEZIONE}`);
  await veg.getByRole('button', { name: 'Rimetti' }).click();
  await expect(veg).toContainText(`Ho imparato: ${LEZIONE}`);

  // Ripensamento: la × di nuovo. La riga dice che non la ricorda più, e il messaggio dopo non la porta al modello.
  await x.click();
  await expect(veg).toContainText(`Non lo ricordo più: ${LEZIONE}`);
  const resta = (await memoria(app)).PREFERENZE;
  expect(resta).not.toMatch(/vegetarian/i);
  expect(resta).toMatch(/alcol/);
  await scrivi(page, 'cosa mangio stasera?');
  const ultimo = await app.evaluate(() => globalThis.__chat[globalThis.__chat.length - 1]);
  expect(memoriaNelPrompt(ultimo)).toMatch(/alcol/);
  expect(memoriaNelPrompt(ultimo)).not.toMatch(/vegetarian/i);
});

test('#1835.2 unita ad altro prima dei pezzi: la riga lo dice e «Apri il quaderno» apre il quaderno', async ({ app, shell }) => {
  test.setTimeout(150_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  const veg = await dueMemorieUnite(app, page, [{ testo: 'È vegetariano e non beve alcol', da: [ALCOL, LEZIONE] }]);
  // Una riga unita da un riordino di prima: sa da quali lezioni viene, non il testo di ognuna.
  await app.evaluate(async () => {
    const meta = await globalThis.SN_FILO_MEMORY.getFonti();
    for (const l of Object.values(meta.righe)) for (const r of l) delete r.pezzi;
    await globalThis.chrome.storage.local.set({ [globalThis.SN_CONST.STORAGE_KEYS.FILO_MEMORY_FONTI]: meta });
  });
  await veg.getByRole('button', { name: 'Annulla' }).click();
  await expect(veg).toContainText('L\'ho già unito ad altro che so di te, si toglie dal quaderno delle memorie');
  await expect(veg.getByRole('button', { name: 'Rimetti' })).toBeHidden();
  expect((await memoria(app)).PREFERENZE).toBe('È vegetariano e non beve alcol');

  await veg.getByRole('button', { name: 'Apri il quaderno' }).click();
  await expect(shell.locator('.tab')).toHaveCount(2, { timeout: 8_000 });
  await expect.poll(() => shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).tabs.map((t) => t.url)), { timeout: 10_000 })
    .toContainEqual(expect.stringContaining('filo://quaderno/'));
});

test('#1835.2 cancellata per sempre dal quaderno, «Rimetti» non la promette e la memoria resta senza', async ({ app, shell }) => {
  test.setTimeout(150_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  const veg = await dueMemorieUnite(app, page, [{ testo: 'È vegetariano', da: [LEZIONE] }, { testo: 'Non beve alcol', da: [ALCOL] }]);
  await veg.getByRole('button', { name: 'Annulla' }).click();
  await expect(veg).toContainText(`Non lo ricordo più: ${LEZIONE}`);
  const rimetti = veg.getByRole('button', { name: 'Rimetti' });
  await expect(rimetti).toBeVisible();

  // Intanto la cancella per sempre, con il messaggio del quaderno.
  const ids = await app.evaluate(() => globalThis.SN_FILO_MEMORY.getFonti().then((m) => m.nascoste.map((n) => n.id)));
  expect(ids.length).toBe(1);
  expect(await page.evaluate((id) => chrome.runtime.sendMessage({ type: 'filo_memory_forever', id }), ids[0])).toMatchObject({ ok: true });

  await rimetti.click();
  await expect(veg).toContainText(`Non lo ricordo più: ${LEZIONE}`);
  await expect(veg).not.toContainText('Ho imparato');
  await expect(rimetti).toBeHidden();
  await expect(veg.getByRole('button', { name: 'Annulla' })).toBeHidden();
  expect((await memoria(app)).PREFERENZE).not.toMatch(/vegetarian/i);
});

// #1835.3 — la memoria sta in due posti (la sua riga e la riga unita), la × della chat li toglie tutti e due e il
// quaderno ne mostra due nascoste. Qui l'utente ne tocca una dal quaderno prima del «Rimetti» della chat.
const rigaQ = (q, testo) => q.locator('.qd-riga').filter({ has: q.locator('.qd-testo', { hasText: new RegExp(`^${testo}$`) }) });

// Una volta sola per prova: il quaderno riaperto dopo un `close()` non torna una pagina che la prova ritrova.
async function nelQuaderno(openTab, fai) {
  const q = await openTab(QUADERNO);
  await expect(q.locator('.qd-gruppo').first()).toBeVisible({ timeout: 8_000 });
  await q.locator('.qd-nascoste').evaluateAll((ds) => { for (const d of ds) d.open = true; });
  await fai(q);
}

async function tolta(app, page) {
  const veg = await dueMemorieUnite(app, page, [
    { testo: 'È vegetariano', da: [LEZIONE] }, { testo: 'Non mangia carne e non beve alcol', da: [ALCOL, LEZIONE] },
  ]);
  await veg.getByRole('button', { name: 'Annulla' }).click();
  await expect(veg).toContainText(`Non lo ricordo più: ${LEZIONE}`);
  expect(await app.evaluate(() => globalThis.SN_FILO_MEMORY.getFonti().then((m) => m.nascoste.length)), 'due posti tolti').toBe(2);
  return veg;
}

async function ricordataAlMessaggioDopo(app, page, veg) {
  await expect(veg).toContainText(`Ho imparato: ${LEZIONE}`);
  await expect(veg.getByRole('button', { name: 'Annulla' })).toBeVisible();
  await expect(veg.getByRole('button', { name: 'Rimetti' })).toBeHidden();
  await scrivi(page, 'cosa mangio stasera?');
  const ultimo = await app.evaluate(() => globalThis.__chat[globalThis.__chat.length - 1]);
  expect(memoriaNelPrompt(ultimo)).toMatch(/vegetarian/i);
}

test('#1835.3 un posto cancellato per sempre dal quaderno, «Rimetti» riporta l’altro: la riga lo dice e la × la ritoglie', async ({ app, shell, openTab }) => {
  test.setTimeout(150_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  const veg = await tolta(app, page);
  await nelQuaderno(openTab, async (q) => {
    const r = rigaQ(q, 'È vegetariano');
    await r.hover();
    await r.locator('.qd-tasto[title="Cancella per sempre"]').click();
    await clickConfirm(q, 'ok');
    await expect(r).toHaveCount(0, { timeout: 5_000 });
  });
  await page.bringToFront();
  const inizio = Date.now();
  await veg.getByRole('button', { name: 'Rimetti' }).click();
  await expect(veg).toContainText(`Ho imparato: ${LEZIONE}`);
  console.log(`[lezioni-imparate] «Rimetti» con un posto cancellato per sempre: ${Date.now() - inizio} ms`);
  await expect(veg.getByRole('button', { name: 'Annulla' })).toBeFocused();
  await ricordataAlMessaggioDopo(app, page, veg);

  // La × torna a fare il suo lavoro: toglie quello che era tornato.
  await veg.getByRole('button', { name: 'Annulla' }).click();
  await expect(veg).toContainText(`Non lo ricordo più: ${LEZIONE}`);
  await expect(veg.getByRole('button', { name: 'Rimetti' })).toBeVisible();
  expect((await memoria(app)).PREFERENZE).not.toMatch(/vegetarian/i);
});

test('#1835.3 un posto rimesso dal quaderno, poi «Rimetti» in chat: tornano tutti e due e la riga dice «Ho imparato»', async ({ app, shell, openTab }) => {
  test.setTimeout(150_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  const veg = await tolta(app, page);
  await nelQuaderno(openTab, async (q) => {
    const r = rigaQ(q, 'È vegetariano');
    await r.hover();
    await r.locator('.qd-tasto[title="Rimetti in memoria"]').click();
    await expect(q.locator('.qd-gruppo', { hasText: 'Cosa preferisci' }).locator(rigaQ(q, 'È vegetariano'))).toHaveCount(1, { timeout: 5_000 });
  });
  await page.bringToFront();
  await veg.getByRole('button', { name: 'Rimetti' }).click();
  await expect(veg).toContainText(`Ho imparato: ${LEZIONE}`);
  const pref = (await memoria(app)).PREFERENZE.split('\n');
  expect(pref).toContain('È vegetariano');
  expect(pref).toContain(LEZIONE);
  expect(await app.evaluate(() => globalThis.SN_FILO_MEMORY.getFonti().then((m) => m.nascoste.length)), 'niente cancellato per sempre').toBe(0);
  await ricordataAlMessaggioDopo(app, page, veg);
});
