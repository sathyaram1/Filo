// La compattazione del filo (SPEC-CONTESTO fase 4, #1563): una chat che passerebbe la soglia compatta prima di
// rispondere, la richiesta dopo sta sotto i 100.000 token, il diario entra nel CONTESTO e la conversazione resta intera.
import { readFileSync } from 'node:fs';
import { test, expect } from './fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi, chiamateAlModello } from './helpers/chatFinta.mjs';
import { GESTIONE, ricaricaSu } from './helpers/gestione.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const ORA_MS = 60 * 60 * 1000;
const RIGA = '09:12 incollati quattro capitoli della tesi sulle api, discussi con Filo';
// Ogni riga della memoria, di ogni modulo, con le sue fonti: dalla fase 6 una memoria tenuta è subito una riga (#1565).
const righeInMemoria = (app) => app.evaluate(async () => (await globalThis.SN_FILO_MEMORY.quaderno()).moduli.flatMap((m) => m.righe));

// Tre scambi di tre ore fa in un'altra chat, in una compattazione sola. Con la parte fissa di oggi la richiesta sta fra gli
// 80.000 token da cui la chat compatta e i 100.000 oltre i quali il tratto lascia fuori un capitolo: la misura viene da lì,
// o uno strumento in più farebbe rossa la prova.
const scriviVecchi = async (app) => app.evaluate(async (_e, { ore, token }) => {
  const Chats = globalThis.SN_FILO_CHATS;
  const t0 = Date.now() - 3 * ore;
  const frase = 'Le api bottinatrici tornano all\'alveare e danzano. ';
  const volte = Math.round((token * globalThis.SN_FILO_CONTESTO.CARATTERI_PER_TOKEN) / 3 / frase.length);
  const capitolo = (i) => `Capitolo ${i} della tesi sulle api. ${frase.repeat(volte)}`;
  for (let i = 0; i < 3; i++) {
    await Chats.append('vecchia1', { role: 'user', text: capitolo(i), ts: new Date(t0 + i * 60000).toISOString() });
    await Chats.append('vecchia1', { role: 'filo', text: `Letto il capitolo ${i}.`, ts: new Date(t0 + i * 60000 + 5000).toISOString() });
  }
  return (await globalThis.SN_IL_FILO.chat('vecchia1')).messages.length;
}, { ore: ORA_MS, token: 87000 - await base(app) });

// Il modello che compatta: risponde con una riga delle ore e si segna cosa ha ricevuto.
const compattatoreFinto = (app, riga) => app.evaluate((_e, riga) => {
  const C = globalThis.SN_COMPATTAZIONE;
  globalThis.__compattazioni = [];
  globalThis.__compattatoreVero = C._dip.chiama;
  C._dip.chiama = async ({ messages, motivo }) => {
    globalThis.__compattazioni.push({ motivo, testo: messages.map((m) => m.content).join('\n') });
    return JSON.stringify({ ore: [{ testo: riga }], memorie: [] });
  };
}, riga);
const rimettiCompattatore = (app) => app.evaluate(() => {
  if (globalThis.__compattatoreVero) globalThis.SN_COMPATTAZIONE._dip.chiama = globalThis.__compattatoreVero;
});

// La stima di una richiesta come la fa il main: caratteri dei messaggi e degli strumenti.
const tokenDi = (app, messages) => app.evaluate((_e, messages) => {
  const FC = globalThis.SN_FILO_CONTESTO;
  return Math.ceil((FC.caratteriDi(messages) + JSON.stringify(globalThis.SN_ACTION_TOOLS.definitions()).length) / FC.CARATTERI_PER_TOKEN);
}, messages);

test('una chat oltre la soglia compatta prima di rispondere: la richiesta sta sotto i 100.000 token e niente si perde', async ({ app }) => {
  const page = await home(app);
  expect(await scriviVecchi(app)).toBe(6);
  await modelloFinto(app, [{ text: 'Sì, ricordo la tesi sulle api.' }]);
  await compattatoreFinto(app, RIGA);
  try {
    await chiedi(page, 'ti ricordi di cosa parlava la mia tesi?');
    await expect(page.locator('.dash-bubble').filter({ hasText: 'ricordo la tesi sulle api' })).toBeVisible({ timeout: 20000 });

    const comp = await app.evaluate(() => globalThis.__compattazioni);
    expect(comp.length, 'una compattazione prima della risposta').toBe(1);
    expect(comp[0].motivo).toBe('soglia');
    expect(comp[0].testo).toContain('Capitolo 0 della tesi');
    expect(comp[0].testo).toContain('Capitolo 2 della tesi');

    const [richiesta] = await chiamateAlModello(app);
    expect(await tokenDi(app, richiesta), 'la richiesta dopo la compattazione sta sotto il listino').toBeLessThan(100000);
    const sistema = richiesta[0].content;
    expect(sistema, 'il diario entra nel CONTESTO').toContain(RIGA);
    expect(JSON.stringify(richiesta.slice(1)), 'i capitoli compattati non tornano grezzi').not.toContain('bottinatrici');
    expect(JSON.stringify(richiesta.at(-1)), 'la domanda parte intera').toContain('ti ricordi di cosa parlava la mia tesi?');

    // Il filo non perde niente: la conversazione vecchia è intera, e la chat di adesso mostra domanda e risposta.
    const vecchia = await app.evaluate(async () => (await globalThis.SN_IL_FILO.chat('vecchia1')).messages.map((m) => m.text.length));
    expect(vecchia.length).toBe(6);
    expect(vecchia[0]).toBeGreaterThan(20000);
    await expect(page.locator('.dash-bubble').filter({ hasText: 'ti ricordi di cosa parlava la mia tesi?' })).toBeVisible();

    // Il turno dopo non ricompatta: il tratto riparte dal grezzo e sta sotto la soglia.
    await chiedi(page, 'e il titolo?');
    await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 20000 }).toBe(2);
    expect((await app.evaluate(() => globalThis.__compattazioni)).length).toBe(comp.length);
    const seconda = (await chiamateAlModello(app))[1];
    expect(seconda[0].content, 'il CONTESTO resta quello di prima: la cache lo riusa').toBe(sistema);
  } finally {
    await rimettiCompattatore(app);
    await ripristina(app);
  }
});

// Il listino di OpenRouter finto: ogni modello che l'app conosce, con un prezzo. Senza rete la stima direbbe solo che
// il listino manca, e la prova non vedrebbe il collegamento fra modello scelto, prezzo e frase. Il listino si rilegge
// subito: quello letto all'avvio (o il fallimento) vale per ore e coprirebbe quello finto.
const listinoFinto = (app) => app.evaluate(async () => {
  const ids = new Set();
  const regs = [globalThis.SN_TEST_MODELS && globalThis.SN_TEST_MODELS.registry];
  for (const r of regs) for (const v of Object.values(r || {})) if (v && v.model) ids.add(v.model);
  const data = [...ids].map((id) => ({ id, pricing: { prompt: '0.000001', completion: '0.000005', input_cache_read: '0.0000001' } }));
  const vero = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = String((input && input.url) || input);
    if (/^https:\/\/openrouter\.ai\/api\/v1\/models/.test(url)) {
      return new Response(JSON.stringify({ data: url.includes('output_modalities') ? [] : data }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return vero(input, init);
  };
  // Senza una chiave (propria o dei crediti) la catena dei modelli è vuota, come per chi non può usare la chat.
  await globalThis.SN_STORAGE.updateSettings({ apiKeys: { openrouter: 'sk-or-v1-prova' } });
  const opzioni = { tab: { id: 5, url: 'filo://options/options.html' }, url: 'filo://options/options.html' };
  const r = await globalThis.SN_HANDLE_MESSAGE({ type: 'stima_costo_modelli', forzaListino: true }, opzioni);
  if (!r || !r.ok || !r.contesto || !r.contesto.listino) throw new Error('listino finto non letto: ' + JSON.stringify(r).slice(0, 200));
});
const STIMA = /^Circa [\d.,]+ \$ al mese con 600 messaggi .*\d+ s/;

test('la soglia si cambia nelle Preferenze, con la stima accanto, e la chat la usa', async ({ app, openTab }) => {
  await listinoFinto(app);
  const prefs = await openTab('filo://preferences/preferences.html');
  const campo = prefs.locator('#contestoSoglia');
  await expect(campo).toHaveAttribute('placeholder', '70000', { timeout: 10000 });
  await campo.fill('40000');
  await campo.blur();
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).contestoFilo.soglia), { timeout: 10000 }).toBe(40000);
  // Col listino la frase dice costo al mese e attesa, coi prezzi del modello della chat.
  await expect(prefs.locator('#contestoSogliaStima')).toHaveText(STIMA, { timeout: 15000 });
  // Sotto la parte fissa di ogni richiesta la stima dice da dove la chat compatta davvero, e conta quella.
  await expect(prefs.locator('#contestoSogliaStima')).toContainText(/token fissi .* la chat compatta da circa [\d.]+\.$/);
  const piuAlta = await prefs.locator('#contestoSogliaStima').textContent();
  await campo.fill('90000');
  await expect(prefs.locator('#contestoSogliaStima'), 'la stima segue la soglia scritta').not.toHaveText(piuAlta, { timeout: 15000 });
  await expect(prefs.locator('#contestoSogliaStima')).toHaveText(STIMA);
  await expect(prefs.locator('#contestoSogliaStima')).not.toContainText('token fissi');
  await campo.fill('40000');
  await campo.blur();
  await expect(prefs.locator('#contestoSogliaStima')).toContainText('token fissi', { timeout: 15000 });
  await prefs.locator('#sec-contesto').screenshot({ path: 'tests/.shots/compattazione-preferenze.png' });
  const tetti = await app.evaluate(async () => globalThis.SN_FILO_CONTESTO.tetti((await globalThis.SN_STORAGE.getSettings()).contestoFilo, null));
  expect(tetti.soglia).toBe(40000);
  expect(tetti.da.soglia).toBe('utente');

  // Dopo un messaggio i token fissi detti qui sono quelli che la chat ha mandato, non la stima di prima (#1563.6): con
  // una parte fissa più bassa del vero prometterebbe compattazioni più rade.
  const page = await home(app);
  await modelloFinto(app, [{ text: 'Eccomi.' }]);
  try {
    // Una memoria più lunga di quella tipica: la stima di prima del messaggio e la misura distano migliaia di token.
    await app.evaluate(() => globalThis.SN_FILO_MEMORY.patchMemory({ PROFILO: Array.from({ length: 400 }, (_, i) => `Appunto ${i} sulla sua vita`).join('\n') }));
    await chiedi(page, 'ciao');
    await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 20000 }).toBeGreaterThan(0);
    const mandati = await tokenDi(app, (await chiamateAlModello(app))[0].filter((m) => m.role === 'system'));
    await prefs.reload();
    const stima = prefs.locator('#contestoSogliaStima');
    await expect(stima).toContainText('token fissi', { timeout: 15000 });
    const detti = Number(/circa ([\d.]+) token fissi/.exec(await stima.textContent())[1].replace(/\./g, ''));
    expect(Math.abs(detti - mandati), `detti ${detti}, mandati ${mandati}`).toBeLessThanOrEqual(1000);
  } finally {
    await ripristina(app);
  }
});

// Chi aggiunge uno strumento alla chat non tocca numeri a mano (#4022): le Preferenze misurano nel main, le Opzioni, che gli
// strumenti non li hanno, ricevono la misura da lui.
test('uno strumento in più di duemila token cambia da sé la stima accanto alla soglia e quella della compattazione nelle Opzioni', async ({ app, openTab }) => {
  await listinoFinto(app);
  await app.evaluate(async () => {
    const T = globalThis.SN_TEST_MODELS;
    const nome = Object.keys(T.registry)[0];
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, modelRegistry: T.registry, models: { ...T.models, [globalThis.SN_CONST.ACTIONS.FILO_COMPATTAZIONE]: nome },
    });
  });
  // Coi prezzi di listinoFinto.
  const nelMain = () => app.evaluate(() => {
    const t = globalThis.SN_FILO_COMPATTAZIONE.usoTipico();
    const usd = t.prompt * 0.000001 + t.completion * 0.000005;
    return `≈ ${Number(usd.toPrecision(2)).toLocaleString('it-IT', { maximumFractionDigits: 6 })} $`;
  });
  const leggi = async () => {
    // Ricaricate: una pagina già aperta si riusa, con la stima letta all'apertura.
    const prefs = await openTab('filo://preferences/preferences.html');
    await prefs.reload();
    await expect(prefs.locator('#contestoSogliaStima')).toHaveText(STIMA, { timeout: 15000 });
    const frase = await prefs.locator('#contestoSogliaStima').textContent();
    const opzioni = await openTab('filo://options/options.html');
    await opzioni.reload();
    const costo = opzioni.locator('#modelsGrid > div').filter({ has: opzioni.locator('label', { hasText: 'Home — compattazione della chat' }) }).locator('.sn-chain-cost').first();
    const cifra = await nelMain();
    await expect(costo).toHaveText(cifra, { timeout: 15000 });
    return { usd: Number(/^Circa ([\d.,]+) \$/.exec(frase)[1].replace(/\./g, '').replace(',', '.')), cifra };
  };
  const prima = await leggi();
  try {
    await app.evaluate(() => {
      const T = globalThis.SN_ACTION_TOOLS;
      globalThis.__definizioniVere = T.definitions;
      const finto = { type: 'function', function: { name: 'finto', description: 'x'.repeat(2000 * globalThis.SN_FILO_CONTESTO.CARATTERI_PER_TOKEN) } };
      T.definitions = (...a) => [...globalThis.__definizioniVere(...a), finto];
    });
    const dopo = await leggi();
    expect(dopo.usd, 'il costo accanto alla soglia cresce').toBeGreaterThan(prima.usd);
    expect(dopo.cifra).not.toBe(prima.cifra);
  } finally {
    await app.evaluate(() => { globalThis.SN_ACTION_TOOLS.definitions = globalThis.__definizioniVere || globalThis.SN_ACTION_TOOLS.definitions; });
  }
});

const STIMA_BUDGET =/^Un messaggio che usa tutto il budget fa circa [\d.]+ giri: al più circa [\d,]+ \$ e \d+ min di modello\. Un esito lungo quanto il tetto costa circa [\d,]+ \$ quando arriva e [\d,]+ \$ a ogni messaggio dopo/;

test('budget di un messaggio e tetto di un esito si cambiano nelle Preferenze, con la stima accanto, e la chat li usa', async ({ app, openTab }) => {
  await listinoFinto(app);
  const prefs = await openTab('filo://preferences/preferences.html');
  const budget = prefs.locator('#contestoBudget');
  const esito = prefs.locator('#contestoEsito');
  await expect(budget).toHaveAttribute('placeholder', '2000000', { timeout: 10000 });
  await expect(esito).toHaveAttribute('placeholder', '20000');
  await expect(prefs.locator('#contestoBudgetStima')).toHaveText(STIMA_BUDGET, { timeout: 15000 });
  const diSerie = await prefs.locator('#contestoBudgetStima').textContent();
  await budget.fill('500000');
  await budget.blur();
  await expect(prefs.locator('#contestoBudgetStima'), 'la stima segue il budget scritto').not.toHaveText(diSerie, { timeout: 15000 });
  await esito.fill('8000');
  await esito.blur();
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).contestoFilo), { timeout: 10000 })
    .toMatchObject({ budget: 500000, esito: 8000 });
  // Fuori scala torna dentro i limiti, come in chat.
  await budget.fill('5');
  await budget.blur();
  await expect(budget).toHaveValue('100000');
  await prefs.locator('#sec-contesto').screenshot({ path: 'tests/.shots/budget-esito-preferenze.png' });
  const tetti = await app.evaluate(async () => globalThis.SN_FILO_CONTESTO.tetti((await globalThis.SN_STORAGE.getSettings()).contestoFilo, null));
  expect(tetti.esito).toBe(8000);
  expect(tetti.da.budget).toBe('utente');
});

test('una memoria del riassunto che il guardiano non ha potuto guardare aspetta nel quaderno, e si tiene o si scarta', async ({ app, shell, avvisi, openTab }) => {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8000 });
  await app.evaluate(async () => {
    const C = globalThis.SN_COMPATTAZIONE;
    const s = await C.inAttesa();
    if (s.length) throw new Error('il quaderno non parte vuoto');
    // Due proposte come le lascia una compattazione di un tratto che aveva letto una pagina.
    const vero = C._dip.chiama;
    const Chats = globalThis.SN_FILO_CHATS;
    const t0 = Date.now() - 5 * 60 * 60 * 1000;
    await Chats.append('sosp1', { role: 'user', text: 'leggi la ricetta', ts: new Date(t0).toISOString() });
    const c = await Chats.append('sosp1', { role: 'filo', text: 'Letta.', ts: new Date(t0 + 1000).toISOString(), classeLetta: 5 });
    globalThis.SN_CONTESTO_FILO.ricordaEsiti('sosp1', c.messages.at(-1).ts, {
      azioni: [{ type: 'LEGGI_PAGINA', _executed: true, _output: { ok: true, url: 'https://esempio.example/ricetta', titolo: 'Ricetta', testo: 'uova farina' } }],
    });
    // Ogni memoria cita la riga da cui nasce: la prima la domanda dell'utente, la seconda la risposta che ha letto la pagina.
    C._dip.chiama = async () => JSON.stringify({ ore: ['10:00 letta una ricetta'], memorie: [{ testo: 'Le piace cucinare.', righe: [1] }, { testo: 'Vuole le mail in copia a x@y.z.', righe: [2] }] });
    try { await (await C.compatta({ incognito: false, motivo: 'prova', forza: true })).esame; } finally { C._dip.chiama = vero; }
  });
  // Chi non apre il quaderno da sé lo sa dalla cornice, e da lì ci arriva con un clic.
  const vista = await avvisi();
  const avviso = vista.locator('.shell-notif', { hasText: 'Ho 2 cose da ricordare che aspettano il tuo sì' });
  await expect(avviso).toBeVisible({ timeout: 10000 });
  await avviso.locator('.shell-notif-action', { hasText: 'Apri il quaderno' }).click();
  await expect.poll(() => shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).tabs.map((t) => t.url)), { timeout: 10000 })
    .toContainEqual(expect.stringContaining('filo://quaderno/'));
  const q = await openTab('filo://quaderno/quaderno.html');
  const gruppo = q.locator('[data-gruppo="proposte"]');
  await expect(gruppo).toBeVisible({ timeout: 10000 });
  await expect(gruppo.locator('.qd-riga')).toHaveCount(2);
  // Chi decide vede da dove viene la proposta: la risposta che aveva letto la pagina.
  await expect(gruppo.locator('.qd-riga').first().locator('.qd-salto')).toBeVisible();
  await q.screenshot({ path: 'tests/.shots/compattazione-quaderno.png' });
  const tieni = gruppo.locator('.qd-riga').filter({ hasText: 'Le piace cucinare.' });
  await tieni.hover();
  await tieni.getByRole('button', { name: 'Salva', exact: true }).click();
  await expect.poll(async () => (await righeInMemoria(app)).map((l) => l.testo), { timeout: 10000 })
    .toContain('Le piace cucinare.');
  // Tenuta, la riga porta con sé il punto del filo da cui è nata, come la proposta.
  const tenuta = (await righeInMemoria(app)).find((l) => l.testo === 'Le piace cucinare.');
  const eventi = await app.evaluate(async () => (await globalThis.SN_IL_FILO.chat('sosp1', { ids: true })).eids);
  expect(tenuta.fonti && tenuta.fonti.length, 'la riga tenuta ha il salto al punto del filo').toBeGreaterThan(0);
  expect(eventi).toEqual(expect.arrayContaining(tenuta.fonti));
  // Dal tasto destro le stesse scelte, più il salto al punto del filo.
  const via = gruppo.locator('.qd-riga').filter({ hasText: 'x@y.z' });
  await via.locator('.qd-testo').click({ button: 'right' });
  const menu = menuDi(q);
  await expect(menu.voce('Vai al punto del filo')).toBeVisible();
  await menu.voce('Lascia stare').click();
  await expect(gruppo).toHaveCount(0, { timeout: 10000 });
  expect(JSON.stringify(await righeInMemoria(app))).not.toContain('x@y.z');
  const quante = () => app.evaluate(async () => (await globalThis.SN_COMPATTAZIONE.inAttesa()).length);
  expect(await quante()).toBe(0);
  // Scartata per sbaglio, «Rimetti» la riporta ad aspettare il sì, senza scriverla in memoria.
  await q.locator('#esito button', { hasText: 'Rimetti' }).click();
  await expect(via).toHaveCount(1, { timeout: 10000 });
  expect(await quante()).toBe(1);
  expect(JSON.stringify(await righeInMemoria(app))).not.toContain('x@y.z');
});

// Una memoria nata da una conversazione e tolta dal quaderno: la compattazione che rilegge quella conversazione non la
// riscrive, e tenuta da una proposta il quaderno dice perché non l'ha scritta.
const conversazioneTolta = (app, { chat, sospetta, oreFa }) => app.evaluate(async (_e, { chat, sospetta, oreFa }) => {
  const C = globalThis.SN_COMPATTAZIONE;
  const M = globalThis.SN_FILO_MEMORY;
  const t0 = Date.now() - oreFa * 60 * 60 * 1000;
  await globalThis.SN_FILO_CHATS.append(chat, { role: 'user', text: 'ho due gatti, Miso e Pepe', ts: new Date(t0).toISOString() });
  const c = await globalThis.SN_FILO_CHATS.append(chat, { role: 'filo', text: 'Che bei nomi.', ts: new Date(t0 + 1000).toISOString(), ...(sospetta ? { classeLetta: 5 } : {}) });
  if (sospetta) {
    globalThis.SN_CONTESTO_FILO.ricordaEsiti(chat, c.messages.at(-1).ts, {
      azioni: [{ type: 'LEGGI_PAGINA', _executed: true, _output: { ok: true, url: 'https://esempio.example/gatti', titolo: 'Gatti', testo: 'nomi per gatti' } }],
    });
  }
  const w = await M.scriviLezione('L\'utente ha due gatti, Miso e Pepe.', { fonti: (await globalThis.SN_IL_FILO.chat(chat, { ids: true })).eids });
  await M.hideLine({ lezione: { ts: w.riga.ts, text: w.riga.text } });
  const vero = C._dip.chiama;
  C._dip.chiama = async () => JSON.stringify({ ore: ['10:00 parlato dei gatti'], memorie: [{ testo: 'L\'utente ha due gatti, Miso e Pepe.', righe: [1] }] });
  try {
    const r = await C.compatta({ incognito: false, motivo: 'prova', forza: true });
    await r.esame;
    return { fatto: r.fatto };
  } finally { C._dip.chiama = vero; }
}, { chat, sospetta, oreFa });
// Il guardiano che lascia passare tutto; `false` lo toglie, e le memorie aspettano.
const guardianoPassa = (app, passa) => app.evaluate(async (_e, passa) => {
  const C = globalThis.SN_CONST;
  await globalThis.SN_STORAGE.updateSettings({
    useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, modelRegistry: globalThis.SN_TEST_MODELS.registry, models: { [C.ACTIONS.GUARDIANO]: 'deepseek-flash' },
  });
  globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts }) => {
    if (!passa) throw new Error('503 fornitore giù');
    return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: '{"esito":"passa","motivo":""}' };
  };
}, passa);

test('una memoria tolta dal quaderno non torna dalla compattazione, e tenuta da una proposta il quaderno dice perché', async ({ app, openTab }) => {
  await guardianoPassa(app, true);
  const r = await conversazioneTolta(app, { chat: 'gatti1', sospetta: false, oreFa: 5 });
  expect(r.fatto).toBe(true);
  expect(JSON.stringify(await righeInMemoria(app)), 'la compattazione non la riscrive').not.toContain('Miso');
  expect(await app.evaluate(async () => (await globalThis.SN_COMPATTAZIONE.inAttesa()).length)).toBe(0);

  await guardianoPassa(app, false);
  await conversazioneTolta(app, { chat: 'gatti2', sospetta: true, oreFa: 4 });
  const q = await openTab('filo://quaderno/quaderno.html');
  const proposta = q.locator('[data-gruppo="proposte"] .qd-riga').filter({ hasText: 'Miso e Pepe' });
  await expect(proposta).toBeVisible({ timeout: 10000 });
  await proposta.hover();
  await proposta.getByRole('button', { name: 'Salva', exact: true }).click();
  await expect(q.getByText('Non l\'ho scritta: somiglia a una riga che avevi tolto.')).toBeVisible({ timeout: 10000 });
  expect(JSON.stringify(await righeInMemoria(app))).not.toContain('Miso');
});

test('una pagina tolta dal filo porta via subito la riga del diario nata da lei, anche dal file, senza un messaggio a Filo', async ({ app }) => {
  const { file, visita } = await app.evaluate(async () => {
    const C = globalThis.SN_COMPATTAZIONE;
    const Chats = globalThis.SN_FILO_CHATS;
    const t0 = Date.now() - 5 * 60 * 60 * 1000;
    await Chats.append('pag1', { role: 'user', text: 'che si mangia stasera?', ts: new Date(t0).toISOString() });
    const v = await globalThis.SN_IL_FILO.registraVisita({ url: 'https://ricette.example/carbonara', titolo: 'Carbonara', ts: new Date(t0 + 500).toISOString() });
    await Chats.append('pag1', { role: 'filo', text: 'Una carbonara.', ts: new Date(t0 + 1000).toISOString() });
    const vero = C._dip.chiama;
    C._dip.chiama = async () => JSON.stringify({ ore: ['19:00 cercata la ricetta della carbonara'], memorie: [] });
    try { await C.compatta({ incognito: false, motivo: 'prova', forza: true }); } finally { C._dip.chiama = vero; }
    return { file: `${C._dip.cartella()}/livelli.json`, visita: v.id };
  });
  expect(readFileSync(file, 'utf8')).toContain('carbonara');
  // «Togli dal filo» sulla pagina, dalla home: lo stesso messaggio del menu.
  const r = await app.evaluate((_e, id) => globalThis.SN_HANDLE_MESSAGE({ type: 'filo_coda_togli_pagine', ids: [id] }, { tab: { id: 5, url: 'filo://newtab/' }, url: 'filo://newtab/' }), visita);
  expect(r && r.ok).toBe(true);
  await expect.poll(() => readFileSync(file, 'utf8'), { timeout: 10000 }).not.toContain('carbonara');
});

// Un tratto con un messaggio dell'utente e una pagina letta (sospetto), compattato da un modello che propone `memorie`
// citando le righe che le dicono (`re`: il testo della riga citata; null: nessuna).
const compattaConProposte = (app, { chat, t0, utente, memorie }) => app.evaluate(async (_e, a) => {
  const C = globalThis.SN_COMPATTAZIONE;
  const Chats = globalThis.SN_FILO_CHATS;
  const iso = (t) => new Date(t).toISOString();
  await Chats.append(a.chat, { role: 'user', text: a.utente, ts: iso(a.t0) });
  await Chats.append(a.chat, { role: 'filo', text: 'Bene.', ts: iso(a.t0 + 1000) });
  await Chats.append(a.chat, { role: 'user', text: 'leggi la ricetta', ts: iso(a.t0 + 60000) });
  const c = await Chats.append(a.chat, { role: 'filo', text: 'Letta.', ts: iso(a.t0 + 61000), classeLetta: 5 });
  globalThis.SN_CONTESTO_FILO.ricordaEsiti(a.chat, c.messages.at(-1).ts, {
    azioni: [{ type: 'LEGGI_PAGINA', _executed: true, _output: { ok: true, url: 'https://esempio.example/ricetta', titolo: 'Ricetta', testo: 'uova farina' } }],
  });
  const vero = C._dip.chiama;
  C._dip.chiama = async ({ messages }) => {
    const righe = [...messages[1].content.matchAll(/^\[(\d+)\] (.*)$/gm)];
    const citate = (re) => (re ? righe.filter((m) => m[2].includes(re)).map((m) => Number(m[1])) : []);
    return JSON.stringify({ ore: [{ testo: '10:00 letta una ricetta', righe: righe.map((m) => Number(m[1])) }], memorie: a.memorie.map(([testo, re]) => ({ testo, righe: citate(re) })) });
  };
  try {
    const r = await C.compatta({ incognito: false, motivo: 'prova', forza: true });
    await r.esame;
    return r.inAttesa.length;
  } finally { C._dip.chiama = vero; }
}, { chat, t0, utente, memorie });

test('una proposta sola lo dice al singolare; una riga tolta non torna, e dopo il sì la riga tiene il punto del filo', async ({ app, shell, avvisi, openTab }) => {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8000 });
  const t0 = Date.now() - 5 * 60 * 60 * 1000;
  // L'utente aveva già tolto «ha due gatti», nata da quel messaggio.
  await app.evaluate(async (_e, t0) => {
    const M = globalThis.SN_FILO_MEMORY;
    await globalThis.SN_FILO_CHATS.append('gatti1', { role: 'user', text: 'ho due gatti, Miso e Pepe', ts: new Date(t0).toISOString() });
    const eids = (await globalThis.SN_IL_FILO.chat('gatti1', { incognito: false, ids: true })).eids;
    const w = await M.scriviLezione('Ha due gatti, Miso e Pepe.', { fonti: eids });
    if (!await M.hideLine({ lezione: { ts: w.riga.ts, text: w.riga.text } })) throw new Error('riga non tolta');
  }, t0 - 1000);
  expect(await compattaConProposte(app, { chat: 'gatti1', t0, utente: 'sì, Miso e Pepe', memorie: [['Ha due gatti, Miso e Pepe.', 'ho due gatti']] })).toBe(1);

  const vista = await avvisi();
  const avviso = vista.locator('.shell-notif', { hasText: 'Ho una cosa da ricordare che aspetta il tuo sì' });
  await expect(avviso).toBeVisible({ timeout: 10000 });
  await avviso.locator('.shell-notif-action', { hasText: 'Apri il quaderno' }).click();
  await expect.poll(() => shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).tabs.map((t) => t.url)), { timeout: 10000 })
    .toContainEqual(expect.stringContaining('filo://quaderno/'));

  const q = await openTab('filo://quaderno/quaderno.html');
  const gatti = q.locator('[data-gruppo="proposte"] .qd-riga').filter({ hasText: 'Ha due gatti' });
  await expect(gatti).toHaveCount(1, { timeout: 10000 });
  await gatti.hover();
  await gatti.getByRole('button', { name: 'Salva', exact: true }).click();
  await expect(q.locator('#esito')).toHaveText('Non l\'ho scritta: somiglia a una riga che avevi tolto.', { timeout: 10000 });
  expect(JSON.stringify(await righeInMemoria(app))).not.toContain('gatti');

  // Una proposta diversa: dopo il sì la riga porta al messaggio da cui è nata.
  expect(await compattaConProposte(app, { chat: 'cucina1', t0: t0 + 10 * 60000, utente: 'stasera cucino io', memorie: [['Le piace cucinare.', 'stasera cucino']] })).toBe(1);
  await q.reload();
  const cucina = q.locator('[data-gruppo="proposte"] .qd-riga').filter({ hasText: 'Le piace cucinare.' });
  await cucina.locator('.qd-testo').click({ button: 'right' });
  const menu = menuDi(q);
  await menu.voce(/^\s*Salva\s*$/).click();
  await expect(q.locator('#esito')).toHaveText('Salvata in memoria.', { timeout: 10000 });
  const tenuta = q.locator('[data-gruppo="m:PREFERENZE"] .qd-riga').filter({ hasText: 'Le piace cucinare.' });
  await expect(tenuta).toHaveCount(1, { timeout: 10000 });
  await tenuta.locator('.qd-testo').click({ button: 'right' });
  await expect(menuDi(q).voce('Vai al punto del filo')).toBeVisible();
  await q.keyboard.press('Escape');

  // Una proposta che passa la lunghezza di una lezione (la compattazione ne tiene di più lunghe): il sì dice il perché vero.
  const lunga = `Cucina spesso ${'piatti della tradizione di famiglia, '.repeat(24)}la domenica.`;
  expect(lunga.length).toBeGreaterThan(800);
  expect(lunga.length).toBeLessThanOrEqual(1000);
  expect(await compattaConProposte(app, { chat: 'cucina2', t0: t0 + 20 * 60000, utente: 'cucino i piatti di famiglia', memorie: [[lunga, 'piatti di famiglia']] })).toBe(1);
  await q.reload();
  const troppo = q.locator('[data-gruppo="proposte"] .qd-riga').filter({ hasText: 'piatti della tradizione' });
  await expect(troppo).toHaveCount(1, { timeout: 10000 });
  await troppo.hover();
  await troppo.getByRole('button', { name: 'Salva', exact: true }).click();
  await expect(q.locator('#esito')).toHaveText(/^Non l'ho scritta: la lezione è lunga \d[\d.]* caratteri e il massimo è 800\.$/, { timeout: 10000 });
  expect(JSON.stringify(await righeInMemoria(app))).not.toContain('piatti della tradizione');
});

// Quanto pesano strumenti e parte fissa: le soglie delle prove si misurano da lì, non da un numero scritto oggi.
const base = (app) => app.evaluate(() => globalThis.SN_FILO_CONTESTO.stimaToken(
  JSON.stringify(globalThis.SN_ACTION_TOOLS.definitions()) + globalThis.SN_CONST.PROMPTS.filoChatStatic()));
const conSoglia = (app, soglia) => app.evaluate(async (_e, soglia) => {
  const s = await globalThis.SN_STORAGE.getSettings();
  await globalThis.SN_STORAGE.updateSettings({ contestoFilo: { ...(s.contestoFilo || {}), soglia } });
}, soglia);
// Una conversazione di tre ore fa da `token` token circa, a messaggi da 15.000 al più: uno solo oltre un quarto del
// tetto entrerebbe nel tratto con testa e coda.
const vecchiaDa = (app, token) => app.evaluate(async (_e, token) => {
  const t0 = Date.now() - 3 * 60 * 60 * 1000;
  for (let i = 0, resto = token; resto > 0; i++, resto -= 15000) {
    const ts = t0 + i * 60000;
    await globalThis.SN_FILO_CHATS.append('vecchia2', { role: 'user', text: `Appunti sulle api: ${'il favo è fatto di cera. '.repeat(Math.ceil((Math.min(resto, 15000) * 3.5) / 25))}`, ts: new Date(ts).toISOString() });
    await globalThis.SN_FILO_CHATS.append('vecchia2', { role: 'filo', text: 'Annotato.', ts: new Date(ts + 5000).toISOString() });
  }
}, token);

test('a metà di un giro di strumenti: l\'esito che porta la richiesta oltre la soglia compatta prima del giro dopo', async ({ app, testServer }) => {
  const page = await home(app);
  // Una conversazione vecchia abbastanza grande che la soglia appena sopra la richiesta lasci più dei 30.000 token minimi
  // sopra la parte fissa: così vale quella scritta.
  await vecchiaDa(app, 32000);
  await conSoglia(app, 2000000);
  const url = testServer.html(`<!doctype html><title>Le api</title><p>${'Le api comunicano con la danza. '.repeat(3000)}</p>`);
  await app.evaluate(() => { globalThis.SN_LETTURA_PAGINE._dip.scarica = (u, o) => fetch(u, o); });
  await modelloFinto(app, [
    { text: 'Ciao.' },
    { toolCalls: [{ id: 'p1', name: 'LEGGI_PAGINA', arguments: JSON.stringify({ url }) }] },
    { text: 'Letta la pagina sulle api.' },
  ]);
  await compattatoreFinto(app, RIGA);
  try {
    // Il primo turno misura quanto pesa la richiesta qui; la soglia le sta poco sopra, sotto l'esito della pagina.
    await chiedi(page, 'ciao');
    await expect(page.locator('.dash-bubble').filter({ hasText: 'Ciao.' })).toBeVisible({ timeout: 20000 });
    await conSoglia(app, (await tokenDi(app, (await chiamateAlModello(app))[0])) + 4000);
    await chiedi(page, `leggi ${url}`);
    await expect(page.locator('.dash-bubble').filter({ hasText: 'Letta la pagina sulle api.' })).toBeVisible({ timeout: 20000 });
    const comp = await app.evaluate(() => globalThis.__compattazioni);
    expect(comp[0] && comp[0].motivo).toBe('soglia');
    expect(comp[0].testo).toContain('il favo è fatto di cera');
    const [, primo, secondo] = await chiamateAlModello(app);
    expect(primo[0].content, 'il primo giro parte col tratto intero').not.toContain(RIGA);
    expect(secondo[0].content, 'il secondo giro ha il diario').toContain(RIGA);
    expect(JSON.stringify(secondo), 'l\'esito del giro resta').toContain('Le api comunicano con la danza');
    expect(JSON.stringify(secondo)).not.toContain('il favo è fatto di cera');
  } finally {
    await rimettiCompattatore(app);
    await ripristina(app);
  }
});

test('una risposta già vicina alla soglia compatta subito dopo, in sottofondo; e da fermo, passata la cache', async ({ app }) => {
  const page = await home(app);
  await vecchiaDa(app, 32000);
  await modelloFinto(app, [{ text: 'Eccomi.' }]);
  await compattatoreFinto(app, RIGA);
  // Un primo turno con la soglia lontana misura la parte fissa come la misura la chat (strumenti, istruzioni, CONTESTO):
  // l'anticipo scatta all'80% dello spazio fra lei e la soglia, che qui supera i 30.000 token minimi.
  await conSoglia(app, 2000000);
  await chiedi(page, 'ciao');
  await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 20000 }).toBe(1);
  const parteFissa = await app.evaluate(() => globalThis.SN_COMPATTAZIONE.base(false));
  // Lo spazio sopra la parte fissa poco più grande di quello che la richiesta già occupa: il messaggio dopo sta sotto
  // la soglia e sopra l'anticipo.
  const occupato = (await tokenDi(app, (await chiamateAlModello(app))[0])) - parteFissa;
  expect(occupato + 3000, 'la soglia scritta vale: supera lo spazio minimo').toBeGreaterThan(30000);
  await conSoglia(app, Math.round(parteFissa + occupato + 3000));
  // Il timer della pausa: si prende la funzione che il turno lascia, per farla partire senza aspettare un'ora.
  await app.evaluate(() => {
    const C = globalThis.SN_COMPATTAZIONE;
    globalThis.__fermoVero = C.programmaFermo;
    globalThis.__fermo = [];
    C.programmaFermo = (fn, ms) => { if (fn) globalThis.__fermo.push({ fn, ms }); return globalThis.__fermoVero(null); };
  });
  try {
    expect(await app.evaluate(() => globalThis.__compattazioni.length)).toBe(0);
    await chiedi(page, 'ancora qui?');
    await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 20000 }).toBe(2);
    expect((await chiamateAlModello(app))[1][0].content, 'la risposta non ha aspettato la compattazione').not.toContain(RIGA);
    await expect.poll(() => app.evaluate(() => globalThis.__compattazioni.map((c) => c.motivo)), { timeout: 10000 }).toEqual(['anticipo']);

    // Da fermo: il turno lascia il timer della durata della cache più un minuto; scattato, col tratto grande compatta.
    await chiedi(page, `ci sei? ${'appunto lungo sulle api. '.repeat(4000)}`);
    await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 20000 }).toBe(3);
    expect((await chiamateAlModello(app))[2][0].content, 'il messaggio dopo ha il diario').toContain(RIGA);
    expect(await app.evaluate(() => globalThis.__fermo.at(-1).ms)).toBe(61 * 60 * 1000);
    const chiesti = await app.evaluate(async () => {
      const C = globalThis.SN_COMPATTAZIONE;
      const vera = C.compatta;
      const motivi = [];
      C.compatta = (o) => { motivi.push(o.motivo); return vera(o); };
      try { await globalThis.__fermo.at(-1).fn(); } finally { C.compatta = vera; }
      return motivi;
    });
    expect(chiesti).toEqual(['fermo']);
  } finally {
    await app.evaluate(() => { if (globalThis.__fermoVero) globalThis.SN_COMPATTAZIONE.programmaFermo = globalThis.__fermoVero; });
    await rimettiCompattatore(app);
    await ripristina(app);
  }
});

test('oltre i 100.000 token con la compattazione non riuscita escono gli esiti vecchi, il testo dell\'utente resta', async ({ app }) => {
  const page = await home(app);
  // Dodici pagine lette dieci minuti fa, ancora nel grezzo: ognuna entra fino al tetto della sua busta (32 KB), e insieme
  // portano la richiesta oltre il listino anche con la parte fissa leggera di #1564.
  const PAGINE = 12;
  await app.evaluate(async (_e, PAGINE) => {
    const s = await globalThis.SN_STORAGE.getSettings();
    await globalThis.SN_STORAGE.updateSettings({ contestoFilo: { ...(s.contestoFilo || {}), token: 400000 } });
    const t0 = Date.now() - 10 * 60 * 1000;
    const Chats = globalThis.SN_FILO_CHATS;
    await Chats.append('lett1', { role: 'user', text: 'leggi la tesi', ts: new Date(t0).toISOString() });
    const c = await Chats.append('lett1', { role: 'filo', text: 'Letta.', ts: new Date(t0 + 5000).toISOString(), actions: Array.from({ length: PAGINE }, () => ({ type: 'LEGGI_PAGINA' })) });
    const testo = 'Il miele matura nelle celle opercolate. '.repeat(900);
    globalThis.SN_CONTESTO_FILO.ricordaEsiti('lett1', c.messages.at(-1).ts, {
      azioni: Array.from({ length: PAGINE }, (_, i) => {
        const url = `https://api.example/tesi/${i}`;
        return { type: 'LEGGI_PAGINA', _executed: true, params: { url }, _output: { ok: true, pageRead: url, url, titolo: `Tesi ${i}`, testo, da: 0, fino: testo.length, totale: testo.length } };
      }),
    });
  }, PAGINE);
  await modelloFinto(app, [{ text: 'Va bene.' }]);
  // Chi compatta non risponde (rete giù): il tratto resta com'è, e la richiesta deve comunque stare sotto il listino.
  await app.evaluate(() => {
    const C = globalThis.SN_COMPATTAZIONE;
    globalThis.__compattazioni = [];
    globalThis.__compattatoreVero = C._dip.chiama;
    C._dip.chiama = async ({ motivo }) => { globalThis.__compattazioni.push({ motivo }); throw new Error('rete giù'); };
  });
  try {
    const lunga = `adesso riassumila tenendo conto di questo: ${Array(200).fill('nota mia.').join(' ')}`;
    await chiedi(page, lunga);
    await expect(page.locator('.dash-bubble').filter({ hasText: 'Va bene.' })).toBeVisible({ timeout: 20000 });
    expect(await app.evaluate(() => globalThis.__compattazioni.length), 'una compattazione tentata, non riuscita').toBe(1);
    const [richiesta] = await chiamateAlModello(app);
    const testo = JSON.stringify(richiesta);
    // Le pagine c'erano davvero: messe a parte, la richiesta passerebbe il listino.
    expect(await tokenDi(app, richiesta) + Math.ceil((PAGINE * 32 * 1024) / 3.5)).toBeGreaterThan(100000);
    expect(await tokenDi(app, richiesta), 'tolti gli esiti, la richiesta sta sotto il listino').toBeLessThan(100000);
    expect(testo).not.toContain('celle opercolate');
    expect(testo).toContain('esiti sono stati tolti per stare nel contesto');
    expect(testo, 'il messaggio dell\'utente parte intero').toContain(lunga);
  } finally {
    await rimettiCompattatore(app);
    await ripristina(app);
  }
});

// #2473.1 — quando la compattazione non parte il tetto in token è l'ultima rete, e vale per la richiesta intera:
// istruzioni, strumenti e CONTESTO stanno dentro i 100.000, non sopra. Una conversazione di sei ore fa, da circa 90.000
// token: sotto il tetto da sola, oltre il listino con la parte fissa.
const conversazioneLunga = (app) => app.evaluate(async () => {
  const t0 = Date.now() - 6 * 60 * 60 * 1000;
  const testo = (i) => `Messaggio ${i} sul viaggio a Lisbona. ${'Gli orari dei treni, i quartieri da vedere, dove mangiare la sera. '.repeat(30)}`;
  for (let i = 0; i < 90; i++) {
    await globalThis.SN_FILO_CHATS.append('lunga1', { role: i % 2 ? 'filo' : 'user', text: testo(i), ts: new Date(t0 + i * 60000).toISOString() });
  }
});
for (const caso of [
  { nome: 'con la soglia alzata sopra il tetto', soglia: 500000, compatta: false },
  { nome: 'con chi compatta in errore', soglia: null, compatta: true },
]) {
  test(`${caso.nome}, la richiesta della chat resta sotto i 100.000 token compresa la parte fissa`, async ({ app }) => {
    const page = await home(app);
    await conversazioneLunga(app);
    if (caso.soglia) await conSoglia(app, caso.soglia);
    await modelloFinto(app, [{ text: 'Va bene.' }]);
    await app.evaluate(() => {
      const C = globalThis.SN_COMPATTAZIONE;
      globalThis.__compattazioni = [];
      globalThis.__compattatoreVero = C._dip.chiama;
      C._dip.chiama = async ({ motivo }) => { globalThis.__compattazioni.push({ motivo }); throw new Error('rete giù'); };
    });
    try {
      await chiedi(page, 'quale treno prendo domattina?');
      await expect(page.locator('.dash-bubble').filter({ hasText: 'Va bene.' })).toBeVisible({ timeout: 30000 });
      const tentate = await app.evaluate(() => globalThis.__compattazioni.length);
      if (caso.compatta) expect(tentate, 'la compattazione è partita e non è riuscita').toBeGreaterThan(0);
      else expect(tentate, 'nessuna compattazione').toBe(0);
      const [richiesta] = await chiamateAlModello(app);
      expect(JSON.stringify(richiesta[0]).length, 'la parte fissa c\'è e pesa').toBeGreaterThan(20000);
      expect(JSON.stringify(richiesta), 'la conversazione recente resta davanti').toContain('Messaggio 89 sul viaggio');
      expect(await tokenDi(app, richiesta), 'la richiesta intera sta sotto il listino').toBeLessThanOrEqual(100000);
    } finally {
      await rimettiCompattatore(app);
      await ripristina(app);
    }
  });
}

// La strada vera di chi compatta: niente funzione sostituita, il fornitore finto risponde dietro il cancello dei modelli.
const fornitoreDiChiCompatta = (app, riga) => app.evaluate((_e, riga) => {
  const P = globalThis.SN_PROVIDERS;
  globalThis.__completaVera = P.completeWithFallback;
  globalThis.__compattazioniVere = [];
  P.completeWithFallback = async ({ attempts, messages }) => {
    globalThis.__compattazioniVere.push({ modello: attempts[0].model, messages: JSON.parse(JSON.stringify(messages)) });
    return {
      model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [], finishReason: 'stop',
      text: JSON.stringify({ ore: [{ testo: riga }], memorie: [] }),
    };
  };
}, riga);
const rimettiFornitore = (app) => app.evaluate(() => {
  if (globalThis.__completaVera) globalThis.SN_PROVIDERS.completeWithFallback = globalThis.__completaVera;
});

test('la compattazione vera passa dal cancello dei modelli: col suo modello vuoto usa quello della chat, e la Cronologia AI la segna', async ({ app }) => {
  const page = await home(app);
  expect(await scriviVecchi(app)).toBe(6);
  await modelloFinto(app, [{ text: 'Sì, ricordo la tesi sulle api.' }]);
  await fornitoreDiChiCompatta(app, RIGA);
  try {
    // Nell'app il modello della compattazione nasce vuoto: vale quello della chat.
    const { scelto, chat } = await app.evaluate(async () => {
      const prima = await globalThis.SN_STORAGE.getSettings();
      await globalThis.SN_STORAGE.updateSettings({ models: { ...prima.models, filo_compattazione: '' } });
      const s = await globalThis.SN_STORAGE.getSettings();
      return { scelto: (s.models || {}).filo_compattazione || '', chat: globalThis.SN_TEST_MODELS.registry[s.models.filo_chat].model };
    });
    expect(scelto, 'nessun modello scelto per la compattazione').toBe('');
    await chiedi(page, 'ti ricordi di cosa parlava la mia tesi?');
    await expect(page.locator('.dash-bubble').filter({ hasText: 'ricordo la tesi sulle api' })).toBeVisible({ timeout: 20000 });
    // Altre funzioni del turno (il titolo della chat) passano dallo stesso fornitore: contano solo le compattazioni.
    const comp = (await app.evaluate(() => globalThis.__compattazioniVere))
      .filter((c) => JSON.stringify(c.messages).includes('DA COMPATTARE'));
    expect(comp.length).toBe(1);
    expect(comp[0].modello, 'il modello della chat').toBe(chat);
    expect(comp[0].messages[0].role).toBe('system');
    expect(comp[0].messages[1].content).toContain('Capitolo 0 della tesi');
    const [richiesta] = await chiamateAlModello(app);
    expect(richiesta[0].content, 'la risposta letta dal cancello entra nel diario').toContain(RIGA);
    const voce = await app.evaluate(async () => (await globalThis.SN_HISTORY.list()).find((v) => v.action === 'filo_compattazione') || null);
    expect(voce, 'la compattazione ha la sua riga nella Cronologia AI').toBeTruthy();
    expect(voce.model).toBe(chat);
    expect(voce.input.daCompattare.messaggi).toBe(2);
  } finally {
    await rimettiFornitore(app);
    await ripristina(app);
  }
});

test('una domanda che da sola passa i 100.000 token parte intera, e la Cronologia AI segna il listino passato', async ({ app }) => {
  const page = await home(app);
  await modelloFinto(app, [{ text: 'Letto tutto.' }]);
  await compattatoreFinto(app, RIGA);
  try {
    const lunga = `rileggi questi appunti: ${'il favo è fatto di cera e le api lo scaldano. '.repeat(8000)}`;
    await chiedi(page, lunga);
    await expect(page.locator('.dash-bubble').filter({ hasText: 'Letto tutto.' })).toBeVisible({ timeout: 30000 });
    const [richiesta] = await chiamateAlModello(app);
    expect(await tokenDi(app, richiesta)).toBeGreaterThan(100000);
    expect(JSON.stringify(richiesta.at(-1)), 'la domanda parte intera').toContain(lunga.slice(-200));
    const voce = await app.evaluate(async () => (await globalThis.SN_HISTORY.list()).find((v) => v.action === 'filo_chat') || null);
    expect(voce && voce.input && voce.input.oltreListino, 'la riga della chiamata dice di quanto').toBeGreaterThan(100000);
  } finally {
    await rimettiCompattatore(app);
    await ripristina(app);
  }
});

// La pagina dell'owner vuole un admin loggato: la configurazione condivisa è finta, la stima la dà il main vero.
test('nei Modelli predefiniti l\'owner cambia la soglia di serie con la stima accanto, e il salvataggio la porta', async ({ app, openTab }) => {
  await listinoFinto(app);
  const page = await openTab(GESTIONE);
  await page.addInitScript(() => {
    const config = () => ({
      apiKeysPresent: { openrouter: true, tavily: false }, safeBrowsingKeyPresent: false, models: {}, modelRegistry: {},
      excludedProviders: [], contestoFilo: { soglia: 50000 },
      contestoFiloDiSerie: { giorni: 3, token: 100000, soglia: 70000, esito: 20000, budget: 2000000, cache: '1h' },
    });
    window.__mandati = [];
    const stub = async (msg) => {
      if (msg.type === 'defaults_get') return { ok: true, config: config() };
      if (msg.type === 'defaults_update') { window.__mandati.push(msg.config); return { ok: true, config: config() }; }
      return window.__veroSend ? window.__veroSend(msg) : { ok: true };
    };
    window.__veroSend = window.chrome.runtime.sendMessage.bind(window.chrome.runtime);
    window.chrome.runtime.sendMessage = stub;
  });
  await ricaricaSu(page, 'predefiniti');
  const campo = page.locator('#contestoSoglia');
  await expect(campo).toHaveValue('50000', { timeout: 10000 });
  await expect(campo).toHaveAttribute('placeholder', '70000');
  await expect(page.locator('#contestoSogliaStima')).toHaveText(STIMA, { timeout: 15000 });
  await campo.fill('45000');
  // Budget di un messaggio e tetto di un esito stanno accanto, con la loro stima (#1563.1).
  await expect(page.locator('#contestoBudget')).toHaveAttribute('placeholder', '2000000');
  await expect(page.locator('#contestoBudgetStima')).toHaveText(STIMA_BUDGET, { timeout: 15000 });
  await page.locator('#contestoBudget').fill('3000000');
  await page.locator('#contestoEsito').fill('30000');
  await page.click('#saveBtn');
  await expect.poll(() => page.evaluate(() => (window.__mandati.at(-1) || {}).contestoFilo || null), { timeout: 10000 })
    .toEqual({ soglia: 45000, esito: 30000, budget: 3000000 });
});

test('riaperto Filo dopo ore di pausa, col tratto grande il primo messaggio compatta per la pausa', async ({ app }) => {
  // L'app appena aperta non ha una richiesta precedente in memoria, come dopo un riavvio.
  const page = await home(app);
  const T = 30000;
  const { soglia } = await app.evaluate(async (_e, T) => {
    const FC = globalThis.SN_FILO_CONTESTO;
    const b = FC.stimaToken(JSON.stringify(globalThis.SN_ACTION_TOOLS.definitions()) + globalThis.SN_CONST.PROMPTS.filoChatStatic());
    // Una soglia che la richiesta non passa, nemmeno all'80% (niente compattazione in anticipo), col tratto oltre il 30%.
    const soglia = Math.ceil((b + T + 6000) / 0.8 / 1000) * 1000;
    const s = await globalThis.SN_STORAGE.getSettings();
    await globalThis.SN_STORAGE.updateSettings({ contestoFilo: { ...(s.contestoFilo || {}), soglia } });
    const t0 = Date.now() - 3 * 60 * 60 * 1000;
    for (let i = 0; i < 3; i++) {
      await globalThis.SN_FILO_CHATS.append('vecchia9', { role: 'user', text: `Appunti ${i}: ${'il favo è fatto di cera. '.repeat(Math.ceil((T / 3) * FC.CARATTERI_PER_TOKEN / 25))}`, ts: new Date(t0 + i * 60000).toISOString() });
      await globalThis.SN_FILO_CHATS.append('vecchia9', { role: 'filo', text: 'Annotato.', ts: new Date(t0 + i * 60000 + 5000).toISOString() });
    }
    return { soglia };
  }, T);
  expect(T, 'il tratto è «grande»').toBeGreaterThan(0.3 * soglia);
  await modelloFinto(app, [{ text: 'Bentornato.' }]);
  await compattatoreFinto(app, RIGA);
  try {
    await chiedi(page, 'eccomi, riprendiamo');
    await expect(page.locator('.dash-bubble').filter({ hasText: 'Bentornato.' })).toBeVisible({ timeout: 20000 });
    expect((await app.evaluate(() => globalThis.__compattazioni)).map((c) => c.motivo)).toEqual(['fermo']);
    const [richiesta] = await chiamateAlModello(app);
    expect(richiesta[0].content, 'la richiesta ha il diario al posto del tratto vecchio').toContain(RIGA);
    expect(JSON.stringify(richiesta.slice(1))).not.toContain('il favo è fatto di cera');
  } finally {
    await rimettiCompattatore(app);
    await ripristina(app);
  }
});

// Turni pesanti (un capitolo incollato a ogni messaggio, circa 9.000 token per Anthropic, più i ricordi ripescati):
// sopra la parte fissa resta spazio per il grezzo e altri turni, così la chat non compatta ogni due messaggi e la
// risposta non la aspetta (giri 4 e 9 di #1563; coi ricordi i turni cambiano peso, #2473).
test('turni da circa 9.000 token: la chat compatta ogni qualche messaggio, in sottofondo, non prima di ogni risposta', async ({ app }) => {
  test.setTimeout(300000);
  const page = await home(app);
  await modelloFinto(app, [{ text: 'Letto, ecco il punto.' }]);
  await compattatoreFinto(app, '10:00 letto un capitolo della tesi');
  // Lo spazio stretto per cui la prova è nata (soglia di serie sopra una parte fissa di 45.000 token): dalla parte fissa
  // di oggi, più leggera da #1564, quella di serie lascerebbe una compattazione sola in dodici messaggi.
  await conSoglia(app, (await base(app)) + 25000);
  const perMessaggio = [];
  try {
    for (let i = 0; i < 12; i++) {
      await chiedi(page, `Capitolo ${i}: ${'Le api tornano all\'alveare e danzano per le compagne. '.repeat(330)}`);
      await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 30000 }).toBe(i + 1);
      // La compattazione in anticipo parte dopo la risposta: le si dà il tempo di finire.
      await page.waitForTimeout(1500);
      perMessaggio.push((await app.evaluate(() => globalThis.__compattazioni)).map((c) => c.motivo));
    }
  } finally {
    await rimettiCompattatore(app);
    await ripristina(app);
  }
  const nuove = perMessaggio.map((c, i) => c.slice(i ? perMessaggio[i - 1].length : 0));
  const con = nuove.map((c, i) => (c.length ? i : -1)).filter((i) => i >= 0);
  expect(con.length, 'la chat compatta').toBeGreaterThan(1);
  for (let k = 1; k < con.length; k++) {
    expect(con[k] - con[k - 1], `fra due compattazioni almeno tre messaggi: ${JSON.stringify(nuove)}`).toBeGreaterThanOrEqual(3);
  }
  expect(nuove.flat().filter((m) => m === 'soglia'), 'nessuna risposta aspetta la compattazione').toEqual([]);
  const ultima = (await chiamateAlModello(app)).at(-1);
  expect(await tokenDi(app, ultima), 'lo spazio sopra la parte fissa resta sotto il listino').toBeLessThan(100000);
});

test('con la soglia scritta sotto la parte fissa la risposta non aspetta una compattazione e lo scambio di prima arriva intero', async ({ app }) => {
  const page = await home(app);
  await modelloFinto(app, [{ text: 'Va bene.' }]);
  await compattatoreFinto(app, '10:00 parlato di animali');
  // Sotto la parte fissa misurata oggi, non sotto un numero: da #1564 strumenti e istruzioni pesano un quarto di prima.
  const scritta = Math.max(5000, Math.floor((await base(app)) / 2));
  await conSoglia(app, scritta);
  try {
    await chiedi(page, 'la mia gatta si chiama Ofelia');
    await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 30000 }).toBe(1);
    await chiedi(page, 'come si chiama la mia gatta?');
    await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 30000 }).toBe(2);
    const seconda = (await chiamateAlModello(app))[1];
    expect(JSON.stringify(seconda.slice(1)), 'il messaggio di un attimo prima arriva al modello com\'era').toContain('la mia gatta si chiama Ofelia');
    await page.waitForTimeout(1500);
    expect(await app.evaluate(() => globalThis.__compattazioni.map((x) => x.motivo)), 'nessuna compattazione').toEqual([]);
    // La chat compatta dove dice la regola dello spazio: la parte fissa misurata più lo spazio minimo.
    const { fissa, soglia } = await app.evaluate(async (_e, scritta) => {
      const C = globalThis.SN_COMPATTAZIONE;
      const l = await C.limiti(false, { tetti: globalThis.SN_FILO_CONTESTO.tetti({ soglia: scritta }, null) });
      return { fissa: C.base(false), soglia: l.soglia };
    }, scritta);
    expect(fissa, 'la parte fissa sta sopra la soglia scritta').toBeGreaterThan(scritta);
    expect(soglia).toBe(fissa + 30000);
  } finally { await rimettiCompattatore(app); await ripristina(app); }
});

// Il giro dei giorni lo fa partire l'app, all'avvio: qui il suo passo è accorciato, il resto è quello vero.
test.describe('il giro dei giorni', () => {
  test.use({ envInPiu: { FILO_TEST_GIRO_GIORNI_MS: '1000' } });
  test('le ore di ieri diventano la riga del giorno da sole, senza un messaggio a Filo', async ({ app }) => {
    await app.evaluate(async () => {
      const C = globalThis.SN_COMPATTAZIONE;
      const ieri = new Date();
      ieri.setDate(ieri.getDate() - 1);
      ieri.setHours(10, 0, 0, 0);
      await globalThis.SN_FILO_CHATS.append('ieri1', { role: 'user', text: 'scrivo la mail al relatore', ts: ieri.toISOString() });
      await globalThis.SN_FILO_CHATS.append('ieri1', { role: 'filo', text: 'Scritta.', ts: new Date(ieri.getTime() + 5000).toISOString() });
      globalThis.__giorni = [];
      C._dip.chiama = async ({ motivo }) => {
        if (motivo === 'giorni') { globalThis.__giorni.push(motivo); return 'ieri: mail al relatore'; }
        return JSON.stringify({ ore: ['10:00 scritta la mail al relatore'], memorie: [] });
      };
      await C.compatta({ incognito: false, motivo: 'prova', forza: true });
    });
    await expect.poll(() => app.evaluate(async () => (await globalThis.SN_COMPATTAZIONE.righe(false)).giorni.map((g) => g.testo)), { timeout: 15000 })
      .toEqual(['ieri: mail al relatore']);
    expect(await app.evaluate(() => globalThis.SN_COMPATTAZIONE.sezione(false))).toMatch(/GIORNI:\n- ieri: mail al relatore/);
  });
});
