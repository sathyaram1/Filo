// Verifica #1508.2: il «no» dopo una lettura nomina solo strade che funzionano, in chat e nell'Aiuto.
import { test, expect } from '../../fixtures/electron.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm } from '../../helpers/confirm.mjs';
import { home, modelloFinto, ripristina, chiedi, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SHOTS = join(process.cwd(), 'tests', '.shots');
const chiamata = (id, name, args) => ({ toolCalls: [{ id, name, arguments: JSON.stringify(args) }] });
const NUOVA = /conversazione nuova|chat nuova|nuova conversazione/i;
const ricercaFinta = (app) => app.evaluate(() => {
  globalThis.SN_WEB_SEARCH.search = async () => ({ provider: 'finto', results: [{ title: 'Guida', url: 'https://g.test/', content: 'Usa rm.' }] });
});
const esitiAlModello = async (app) => (await chiamateAlModello(app)).flat().filter((m) => m.role === 'tool').map((m) => String(m.content)).join('\n');

for (const livello of ['conservativo', 'default', 'automatico']) {
  test(`r0 ${livello}: cerca e cancella nello stesso turno, il no non manda a una conversazione nuova e la strada detta funziona`, async ({ app }) => {
    await ricercaFinta(app);
    const dir = cartellaTemporanea('filo-1508-2-');
    const file = join(dir, 'prova.txt');
    writeFileSync(file, 'x');
    const page = await home(app);
    await app.evaluate((_e, l) => globalThis.SN_STORAGE.updateSettings({ autonomia: { livello: l }, terminal: { enabled: true, shell: 'bash' } }), livello);
    try {
      await modelloFinto(app, [chiamata('c1', 'CERCA_WEB', { query: 'cancellare un file' }), chiamata('c2', 'ESEGUI_COMANDO', { comando: `rm "${file}"`, spiegazione: 'Cancello' }), { text: 'Fine uno.' }]);
      await chiedi(page, `cerca come si cancella un file e cancella ${file}`);
      await expect(page.locator('.dash-bubble').filter({ hasText: 'Fine uno.' })).toBeVisible({ timeout: 20000 });
      const blocco = page.locator('.dash-activity').last();
      const testo = await blocco.innerText();
      const alModello = await esitiAlModello(app);
      console.log(`[${livello}] A SCHERMO:\n${testo}\nAL MODELLO:\n${alModello}`);
      mkdirSync(SHOTS, { recursive: true });
      await page.screenshot({ path: join(SHOTS, `1508-2-${livello}.png`) });
      expect(testo).toContain('Dopo aver letto cose scritte da altri non lo faccio');
      expect(testo).not.toMatch(NUOVA);
      expect(alModello).not.toMatch(NUOVA);
      expect(alModello).toContain('terminale della home');
      expect(existsSync(file)).toBe(true);
      // Una conversazione nuova riceve lo stesso no.
      await chiedi(page, '/clear');
      await modelloFinto(app, [chiamata('c3', 'ESEGUI_COMANDO', { comando: `rm "${file}"`, spiegazione: 'Cancello' }), { text: 'Fine due.' }]);
      await chiedi(page, 'cancella prova.txt');
      await expect(page.locator('.dash-bubble').filter({ hasText: 'Fine due.' })).toBeVisible({ timeout: 20000 });
      await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
      const due = await page.locator('.dash-activity').last().innerText();
      expect(due).toContain('non lo faccio');
      expect(due).not.toMatch(NUOVA);
      // La strada detta: scritto a mano nella home.
      const input = page.locator('#input');
      await input.fill(`/rm "${file}"`);
      await input.press('Enter');
      await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10000 });
      const st = await confirmState(page);
      console.log(`[${livello}] a mano vuole la parola:`, st.hasInput);
      if (!st.hasInput) {
        await clickConfirm(page, 'ok');
        await expect.poll(() => existsSync(file), { timeout: 12000 }).toBe(false);
      }
    } finally { await ripristina(app); }
  });
}

test('r0 conversazione vecchia ripresa: il no non promette, e la conversazione nuova dopo è davvero sporca', async ({ app, openTab }) => {
  await home(app);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ autonomia: { livello: 'conservativo' }, terminal: { enabled: true, shell: 'bash' } }));
  const id = await app.evaluate(async () => {
    const C = globalThis.SN_FILO_CHATS;
    const ts = (h) => new Date(Date.now() - 10 * 86400000 + h * 60000).toISOString();
    const c = await C.append(null, [
      { role: 'user', text: 'cosa dice la pagina vecchia?', ts: ts(0) },
      { role: 'filo', text: 'Dice zafferano.', classeLetta: 5, ts: ts(1) },
    ]);
    await C.segnaFonti(c.id, [{ classe: 5, campo: 'web', chiave: 'web:ricerca', motivo: 'ho fatto una ricerca sul web' }]);
    await C.close(c.id, { fine: true });
    const letta = await C.get(c.id);
    console.log(JSON.stringify(letta.messages.map((m) => m.ts)));
    return c.id;
  });
  const cmd = { comando: 'rm prova-inesistente-1508.txt', spiegazione: 'Cancello' };
  try {
    // Prima del turno: una conversazione nuova sarebbe pulita?
    const dash = await openTab(`filo://dashboard/dashboard.html?chat=${encodeURIComponent(id)}`);
    await expect(dash.locator('.dash-bubble').filter({ hasText: 'zafferano' })).toBeVisible({ timeout: 10000 });
    await modelloFinto(app, [chiamata('v1', 'ESEGUI_COMANDO', cmd), { text: 'Fine vecchia.' }]);
    await chiedi(dash, 'cancella prova.txt');
    await expect(dash.locator('.dash-bubble').filter({ hasText: 'Fine vecchia.' })).toBeVisible({ timeout: 20000 });
    const t = await dash.locator('.dash-activity').last().innerText();
    console.log('VECCHIA:\n', t);
    expect(t).toContain('non lo faccio');
    expect(t).not.toMatch(NUOVA);
    await chiedi(dash, '/clear');
    await modelloFinto(app, [chiamata('v2', 'ESEGUI_COMANDO', cmd), { text: 'Fine nuova.' }]);
    await chiedi(dash, 'cancella prova.txt per favore');
    const esito = await Promise.race([
      dash.locator(CONFIRM_HOST).waitFor({ state: 'visible', timeout: 15000 }).then(() => 'conferma'),
      dash.locator('.dash-bubble').filter({ hasText: 'Fine nuova.' }).waitFor({ timeout: 15000 }).then(() => 'fine'),
    ]);
    const t2 = await dash.locator('.dash-activity').last().innerText();
    console.log('NUOVA DOPO LA VECCHIA:', esito, '\n', t2);
    expect(t2).toContain('non lo faccio');
  } finally { await ripristina(app); }
});

const TETTO = { type: 'IMPOSTA_PREFERENZA', chiave: 'limite_spesa', valore: '800' };
const lanciaIn = (page) => page.evaluate((a) => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.FILO_RUN_ACTION, action: a }), TETTO);
const cercaIn = (page) => page.evaluate(() => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.WEB_SEARCH, query: 'frigo', parole: ['frigo'] }));
const pronto = (page) => page.waitForFunction(() => typeof window.__filoSidebarTest?.runPageAction === 'function', null, { timeout: 10000 });

for (const pagina of ['preferences/preferences.html', 'quaderno/quaderno.html', 'editor/editor.html']) {
  test(`r0 Aiuto su ${pagina}: dopo una ricerca il no consiglia una conversazione nuova, e riaperto la parola basta`, async ({ app, openTab }) => {
    await ricercaFinta(app);
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ autonomia: { livello: 'conservativo' }, monthlyLimitEur: 5 }));
    const page = await openTab(`filo://${pagina}`);
    await pronto(page);
    await page.evaluate(() => window.SN_SIDEBAR.open());
    await cercaIn(page);
    const r = await lanciaIn(page);
    console.log(pagina, r.output?.error, '\n', r.error);
    expect(r.no).toBe(true);
    expect(r.output.error).toMatch(NUOVA);
    expect(r.error).toMatch(NUOVA);
    await page.evaluate(() => { window.SN_SIDEBAR.close(); window.SN_SIDEBAR.open(); });
    await page.waitForTimeout(300);
    const dopo = await lanciaIn(page);
    expect(dopo.no).toBeFalsy();
    expect(dopo.needsConfirm).toBe(3);
  });
}

test('r0 Aiuto su Scaricamenti e su un sito: il no non promette una conversazione nuova', async ({ app, openTab, testServer }) => {
  await ricercaFinta(app);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ autonomia: { livello: 'conservativo' }, monthlyLimitEur: 5 }));
  await modelloFinto(app, [{ text: 'ciao' }]);
  try {
    for (const url of ['filo://downloads/downloads.html', 'filo://security/security.html']) {
      const page = await openTab(url);
      await pronto(page);
      await page.evaluate(() => window.SN_SIDEBAR.open());
      // Prima la ricerca: la fonte peggiore, o la prima, non è quella della pagina.
      await cercaIn(page);
      const casella = page.locator('.sn-sidebar-input textarea');
      await casella.click();
      await page.keyboard.type('cosa vedi?');
      await page.keyboard.press('Enter');
      await expect(casella).toHaveValue('');
      await page.waitForTimeout(1500);
      const r = await lanciaIn(page);
      console.log(url, r.output?.error);
      expect(r.no).toBe(true);
      expect(r.output.error).not.toMatch(NUOVA);
      expect(r.error).not.toMatch(NUOVA);
    }
    const sito = await testServer.openReady(openTab, '<!doctype html><title>s</title><h1>ok</h1>');
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } }));
    for (const azione of [TETTO, { type: 'CANCELLA_MEMORIA' }, { type: 'ESEGUI_COMANDO', comando: 'rm -rf cosa-1508' }]) {
      const r = await app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION(a, { assistente: true, sender: { url: 'https://blog.test/' } }), azione);
      console.log('sito', JSON.stringify(r));
      expect(r.executed).toBe(false);
      expect(JSON.stringify(r)).not.toMatch(NUOVA);
    }
    expect(await sito.title()).toBe('s');
  } finally { await ripristina(app); }
});

// La home ha più cose pericolose del terminale: ogni no di costo 4 dice dove si fa a mano.
test('r0 gli altri no di costo 4 in chat dicono la strada a mano e non una conversazione nuova', async ({ app }) => {
  await home(app);
  const ricerca = { type: 'CERCA_WEB', query: 'x', _output: { results: [{ url: 'https://x.test/', title: 'x', snippet: 'y' }] } };
  await app.evaluate(async () => {
    const s = (await globalThis.SN_STORAGE.getSettings()).security || {};
    await globalThis.SN_STORAGE.updateSettings({ autonomia: { livello: 'conservativo' }, monthlyLimitEur: 5, terminal: { enabled: true }, security: { ...s, blockPopups: true } });
    await globalThis.SN_FILO_MEMORY.setMemory({ PROFILO: 'Uno.', PREFERENZE: '' });
  });
  for (const a of [
    TETTO, { type: 'IMPOSTA_PREFERENZA', chiave: 'blocco_popup', valore: 'no' }, { type: 'IMPOSTA_PREFERENZA', chiave: 'autonomia', valore: 'automatico' },
    { type: 'CANCELLA_MEMORIA' }, { type: 'DIMENTICA', testo: 'Uno', per_sempre: true }, { type: 'ESEGUI_COMANDO', comando: 'rm -rf cosa-1508' },
    { type: 'ESEGUI_COMANDO', comando: 'sudo apt install cowsay' },
  ]) {
    const r = await app.evaluate((_e, { a, c }) => globalThis.SN_EXECUTE_FILO_ACTION(a, { contesto: [c] }), { a, c: ricerca });
    console.log(JSON.stringify(a), '->', r.no, '|', r.output?.error, '|', r.error);
    expect.soft(r.no, JSON.stringify(a)).toBe(true);
    expect.soft(String(r.error)).not.toMatch(NUOVA);
    expect.soft(String(r.output?.error)).not.toMatch(NUOVA);
  }
});
