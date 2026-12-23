// SPEC-CONTESTO § Le memorie, fase 6 (#1565): il modello scrive una memoria sotto un argomento con memoria(scrivi), il
// quaderno la mostra in quel gruppo e la si corregge; a ogni messaggio la chat ha davanti solo l'indice (titolo e prima
// frase) e il resto lo legge con memoria(leggi); dopo un turno nessun agente delle lezioni chiama un modello; le lezioni
// di prima dell'aggiornamento diventano preferenze all'avvio, tutte.

import { test, expect, argomentiScala, chiudiApp } from './fixtures/electron.mjs';
import { test as testSenzaFixture } from '@playwright/test';
import { electron } from './helpers/electronAlTurno.mjs';
import { primaFinestra } from './helpers/primaFinestra.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const QUADERNO = 'filo://quaderno/quaderno.html';
const esatto = (t) => new RegExp(`^${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
const riga = (page, testo) => page.locator('.qd-riga').filter({ has: page.locator('.qd-testo', { hasText: esatto(testo) }) });
const gruppo = (page, titolo) => page.locator('.qd-gruppo').filter({ has: page.locator('h2', { hasText: titolo }) });
const memoria = (app) => app.evaluate(() => globalThis.SN_FILO_MEMORY.getMemory());
// La memoria che il modello ha davanti, ognuna nella sua busta: quella del CONTESTO e le righe arrivate dopo.
const memoriaNelPrompt = (p) => [...String(p).matchAll(/<<<MEMORIA_FILO>>>([\s\S]*?)<<<FINE_MEMORIA_FILO>>>/g)].map((m) => m[1]).join('\n');

// La chat finta: un giro per volta da __m_giri; ogni chiamata a un modello, di chiunque, resta in __m_chiamate. Le
// chiavi `filo_lesson` e `filo_compact` sono quelle dell'agente delle lezioni e del suo compattatore di prima: con un
// modello impostato, prima dell'aggiornamento partivano dopo ogni turno.
async function configura(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: {
        [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.FILO_CHAT_TRIAGE]: 'deepseek-flash', [C.ACTIONS.FILO_DASHBOARD]: 'deepseek-flash',
        filo_lesson: 'deepseek-flash', filo_compact: 'deepseek-flash',
      },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__m_chiamate = [];
    globalThis.__m_chat = [];
    const rispondi = async ({ attempts, messages }) => {
      const joined = messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');
      globalThis.__m_chiamate.push(joined);
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
      if (joined.includes('analizzare l\'ultima interazione')) return { ...base, text: 'LEZIONE: L\'utente ha due gatti.' };
      if (joined.includes('Classifichi le conversazioni')) return { ...base, text: JSON.stringify({ tipo: 'conversazione', titolo: 'Gatti' }) };
      if (!joined.includes('═══ CONTENUTO ESTERNO ═══')) return { ...base, text: '' };
      globalThis.__m_chat.push(joined);
      const giro = (globalThis.__m_giri || []).shift() || { text: 'Va bene.' };
      if (giro.toolCalls) return { ...base, text: '', toolCalls: giro.toolCalls, finishReason: 'tool_calls' };
      return { ...base, text: giro.text };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = rispondi;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = rispondi;
  });
}
const giri = (app, g) => app.evaluate((_e, x) => { globalThis.__m_giri = x; }, g);
const chiama = (id, args) => ({ id, name: 'memoria', arguments: JSON.stringify(args) });
const turno = (app, chatId, userMessage) => app.evaluate(
  (_e, a) => globalThis.SN_HANDLE_FILO_CHAT({ userMessage: a.userMessage, threadHistory: [], chatId: a.chatId }),
  { chatId, userMessage },
);
// Il sì nel riquadro col testo esatto, per ogni memoria che il turno ha lasciato da confermare: la strada della chat.
const confermaLeMemorie = (app, risposta, chatId) => app.evaluate(async (_e, { azioni, chatId: chat }) => {
  for (const a of azioni) await globalThis.SN_HANDLE_MESSAGE({ type: globalThis.SN_MSG.MSG.FILO_CONFIRM_ACTION, action: a, chatId: chat }, { url: 'filo://newtab/' });
  return azioni.length;
}, { azioni: ((risposta && risposta.actions) || []).filter((a) => a && a._confirm && a.type === 'SALVA_LEZIONE'), chatId });

test('memoria per argomento confermata in chat: gruppo nel quaderno, testo modificabile, indice nel messaggio seguente e memoria(leggi)',async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await configura(app);
  await app.evaluate(() => globalThis.SN_FILO_MEMORY.setMemory({ PROFILO: 'Si chiama Marta', PREFERENZE: 'Risposte brevi' }));

  await giri(app, [
    { toolCalls: [
      chiama('m1', { azione: 'scrivi', testo: 'Ha due gatti, Miso e Pepe.', argomento: 'Animali' }),
      chiama('m2', { azione: 'scrivi', testo: 'Miso mangia solo crocchette al salmone.', argomento: 'animali' }),
    ] },
    { text: 'Che bei nomi!' },
  ]);
  const inizio = Date.now();
  const risposta = await turno(app, 'chat-gatti', 'ho due gatti, Miso e Pepe, e Miso mangia solo crocchette al salmone');
  expect((await memoria(app)).Animali, 'prima del sì nel riquadro la memoria non c’è').toBeUndefined();
  expect(await confermaLeMemorie(app, risposta, 'chat-gatti')).toBe(2);
  await expect.poll(async () => (await memoria(app)).Animali, { timeout: 10_000 })
    .toBe('Ha due gatti, Miso e Pepe.\nMiso mangia solo crocchette al salmone.');
  expect((await memoria(app)).PREFERENZE, 'un argomento detto con altre maiuscole è la stessa memoria').toBe('Risposte brevi');
  const durata = Date.now() - inizio;
  console.log(`[memorie] turno con due memoria(scrivi): ${durata} ms`);

  // Dopo il turno nessun modello rilegge lo scambio per scegliere lezioni: un secondo e mezzo basta all'agente di prima.
  await app.evaluate(() => new Promise((r) => setTimeout(r, 1500)));
  const lezioni = await app.evaluate(() => globalThis.__m_chiamate.filter((c) => c.includes('analizzare l\'ultima interazione')).length);
  expect(lezioni, 'una chiamata all\'agente delle lezioni dopo il turno').toBe(0);

  const page = await openTab(QUADERNO);
  const animali = gruppo(page, 'Animali');
  await expect(animali.locator('.qd-riga')).toHaveCount(2, { timeout: 8_000 });
  await expect(animali.locator(riga(page, 'Ha due gatti, Miso e Pepe.')).locator('.qd-salto')).toHaveCount(1);
  await page.screenshot({ path: 'tests/.shots/memorie-per-argomento.png' });
  await riga(page, 'Ha due gatti, Miso e Pepe.').locator('.qd-testo').dblclick();
  await page.locator('.qd-campo').fill('Ha tre gatti: Miso, Pepe e Nina.');
  await page.locator('.qd-campo').press('Enter');
  await expect(page.locator('#esito')).toContainText('Corretta');
  await expect(animali.locator(riga(page, 'Ha tre gatti: Miso, Pepe e Nina.'))).toHaveCount(1, { timeout: 5_000 });
  expect((await memoria(app)).Animali).toBe('Ha tre gatti: Miso, Pepe e Nina.\nMiso mangia solo crocchette al salmone.');

  // Il messaggio dopo: chi è e preferenze interi, dell'argomento il titolo e la prima frase; il resto con memoria(leggi).
  await giri(app, [{ toolCalls: [chiama('l1', { azione: 'leggi', argomento: 'ANIMALI' })] }, { text: 'Miso mangia crocchette.' }]);
  await app.evaluate(() => { globalThis.__m_chat = []; });
  await turno(app, 'chat-cena', 'cosa compro per i gatti?');
  const [primo, secondo] = await app.evaluate(() => globalThis.__m_chat);
  const davanti = memoriaNelPrompt(primo);
  expect(davanti).toContain('Si chiama Marta');
  expect(davanti).toContain('Risposte brevi');
  expect(davanti).toContain('- Animali: Ha tre gatti: Miso, Pepe e Nina.');
  expect(davanti).not.toContain('crocchette');
  expect(memoriaNelPrompt(secondo)).toContain('Miso mangia solo crocchette al salmone.');
  expect(secondo).toMatch(/La memoria «Animali», letta con memoria\(leggi\)/);
});

// Il listino di OpenRouter finto, come in compattazione.spec.mjs: la stima accanto ai tetti ha i suoi prezzi.
const listinoFinto = (app) => app.evaluate(async () => {
  const ids = new Set();
  for (const v of Object.values((globalThis.SN_TEST_MODELS && globalThis.SN_TEST_MODELS.registry) || {})) if (v && v.model) ids.add(v.model);
  const data = [...ids].map((id) => ({ id, pricing: { prompt: '0.000001', completion: '0.000005', input_cache_read: '0.0000001' } }));
  const vero = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = String((input && input.url) || input);
    if (/^https:\/\/openrouter\.ai\/api\/v1\/models/.test(url)) {
      return new Response(JSON.stringify({ data: url.includes('output_modalities') ? [] : data }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return vero(input, init);
  };
  const opzioni = { tab: { id: 5, url: 'filo://options/options.html' }, url: 'filo://options/options.html' };
  const r = await globalThis.SN_HANDLE_MESSAGE({ type: 'stima_costo_modelli', forzaListino: true }, opzioni);
  if (!r || !r.ok || !r.contesto || !r.contesto.listino) throw new Error('listino finto non letto: ' + JSON.stringify(r).slice(0, 200));
});

test('i tetti di chi sei e dell’indice si cambiano in Preferenze, con la stima accanto, e la chat li usa', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await configura(app);
  await listinoFinto(app);
  const argomenti = ['Viaggi', 'Cucina', 'Animali', 'Lavoro', 'Sport', 'Musica', 'Casa', 'Salute'];
  await app.evaluate((_e, nomi) => globalThis.SN_FILO_MEMORY.setMemory({
    PROFILO: 'Si chiama Marta', PREFERENZE: 'Risposte brevi',
    ...Object.fromEntries(nomi.map((n) => [n, `Di ${n.toLowerCase()} ha raccontato parecchio: una frase lunga abbastanza da pesare nell'indice delle memorie.`])),
  }), argomenti);

  const prefs = await openTab('filo://preferences/preferences.html');
  const memoriaCampo = prefs.locator('#contestoMemoria');
  const indiceCampo = prefs.locator('#contestoIndice');
  const stima = prefs.locator('#contestoMemoriaStima');
  await expect(memoriaCampo).toHaveAttribute('placeholder', '3000', { timeout: 10_000 });
  await expect(indiceCampo).toHaveAttribute('placeholder', '2000');
  await expect(stima).toHaveText(/^Al tetto, chi sei, preferenze e indice delle memorie pesano circa 5\.000 token in ogni richiesta: circa [\d,]+ \$ al mese con 600 messaggi, e [\d,]+ s in più quando la cache è fredda\.$/, { timeout: 15_000 });
  await indiceCampo.fill('200');
  await indiceCampo.blur();
  await expect(stima, 'la stima segue il tetto scritto').toContainText('circa 3.200 token', { timeout: 15_000 });
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).contestoFilo.indice), { timeout: 10_000 }).toBe(200);
  await prefs.locator('#sec-contesto').screenshot({ path: 'tests/.shots/memorie-tetti-preferenze.png' });

  // Col tetto stretto l'indice tiene i titoli, senza le frasi.
  await giri(app, [{ text: 'Ciao Marta.' }]);
  await turno(app, 'chat-tetti', 'ciao');
  const davanti = memoriaNelPrompt(await app.evaluate(() => globalThis.__m_chat.at(-1)));
  expect(davanti).toContain('Si chiama Marta');
  for (const n of argomenti) expect(davanti).toContain(`- ${n}`);
  expect(davanti).not.toContain('ha raccontato parecchio');
  expect(davanti).toContain('solo i titoli');
});

test('un argomento che non c’è: memoria(leggi) lo dice e nomina quelli che ci sono', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await configura(app);
  await app.evaluate(() => globalThis.SN_FILO_MEMORY.setMemory({ PROFILO: '', PREFERENZE: '', Viaggi: 'Ama i treni notturni' }));
  await giri(app, [{ toolCalls: [chiama('l1', { azione: 'leggi', argomento: 'Cucina' })] }, { text: 'Non ne so niente.' }]);
  await turno(app, 'chat-cucina', 'cosa sai della mia cucina?');
  const ultimo = await app.evaluate(() => globalThis.__m_chat.at(-1));
  expect(ultimo).toContain('memoria(leggi) su «Cucina»: nessuna memoria con questo titolo. Gli argomenti sono: «Viaggi».');
});

testSenzaFixture('dopo l’aggiornamento le lezioni di prima sono memorie: fra le preferenze del quaderno, tutte, e il buffer è vuoto', async () => {
  testSenzaFixture.setTimeout(90_000);
  const userData = cartellaTemporanea('filo-lezioni-in-memoria-');
  const lezioni = [
    { ts: '2026-11-01T10:00:00.000Z', text: 'L’utente vuole risposte brevi.', fonti: [] },
    { ts: '2026-11-02T10:00:00.000Z', text: 'Rivolgiti a lei al femminile.' },
    { ts: '2026-11-03T10:00:00.000Z', text: 'Non proporgli ricette con la carne.', corretta: '2026-11-04T10:00:00.000Z' },
  ];
  writeFileSync(join(userData, 'storage.json'), JSON.stringify({
    filo_memory: { PROFILO: 'Si chiama Anna', PREFERENZE: 'Ama il tè' },
    filo_lessons_buffer: lezioni,
  }), 'utf8');
  const app = await electron.launch({
    args: [...argomentiScala, '.'],
    cwd: APP_ROOT,
    env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test', FILO_TEST_ACCOLTO: '1' },
  });
  try {
    await expect.poll(() => app.evaluate(() => globalThis.SN_FILO_MEMORY.getMemory()), { timeout: 20_000 })
      .toEqual({ PROFILO: 'Si chiama Anna', PREFERENZE: 'Ama il tè\nL’utente vuole risposte brevi.\nRivolgiti a lei al femminile.\nNon proporgli ricette con la carne.' });
    await app.evaluate(() => globalThis.__filoStorage.whenSettled());
    expect(JSON.parse(readFileSync(join(userData, 'storage.json'), 'utf8')).filo_lessons_buffer).toEqual([]);

    const shell = await primaFinestra(app);
    await shell.evaluate((u) => window.filoShell.tabs.open(u), QUADERNO);
    let page = null;
    await expect.poll(() => { page = app.windows().find((w) => w.url().startsWith(QUADERNO)); return !!page; }, { timeout: 15_000 }).toBe(true);
    const pref = gruppo(page, 'Cosa preferisci');
    for (const l of lezioni) await expect(pref.locator(riga(page, l.text))).toHaveCount(1, { timeout: 10_000 });
    await expect(page.locator('.qd-gruppo', { hasText: 'Imparato da poco' })).toHaveCount(0);
    await expect(riga(page, 'Non proporgli ricette con la carne.').locator('.qd-meta')).toContainText('corretta da te');
    await page.screenshot({ path: 'tests/.shots/memorie-lezioni-di-prima.png' });
  } finally {
    await chiudiApp(app);
    rmSync(userData, { recursive: true, force: true });
  }
});
