// Verifica #1881 giro 1: ripristino e annullo dalla chat e dalla pagina, colore delle schede, chat cancellata per sempre.

import { test, expect, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { clickConfirm, confirmState, scrollConfirmToEnd, CONFIRM_HOST } from '../../helpers/confirm.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { readdirSync, readFileSync, statSync, rmSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RADICE = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const lancia = (userData) => electron.launch({
  args: [...argomentiScala, '.'], cwd: RADICE, env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test' },
});

const PROXY_DC = 'http://mario:Pw0rdSegret4@gate.esempio.it:8080';
const PROXY_RES = 'res.esempio.it:7000:luigi:Altr4Pass';
const CHIAVE_SB = 'AIzaChiaveDiProva1881';

async function trovaPagina(app, prova, timeout = 10_000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const p = app.windows().find((w) => { try { return prova(w.url()); } catch (_) { return false; } });
    if (p) { await p.waitForLoadState('domcontentloaded'); return p; }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('pagina non trovata');
}
const homeDi = (app) => trovaPagina(app, (u) => u.startsWith('filo://newtab') && !u.includes('incognito') && !u.includes('accoglienza'));

async function configura(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
  });
}
async function modelloFinto(app, giri) {
  await app.evaluate(async (_e, g) => {
    globalThis.__pp_tool = [];
    let n = 0;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta, onToolCall }) => {
      const giro = g[Math.min(n, g.length - 1)];
      n += 1;
      const ultimo = [...messages].reverse().find((m) => m.role === 'tool');
      if (ultimo) globalThis.__pp_tool.push(String(ultimo.content || ''));
      const calls = giro.toolCalls || [];
      for (const c of calls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      if (giro.text) { try { onDelta && onDelta(giro.text); } catch (_) {} }
      return {
        model: attempts[0].model, provider: attempts[0].provider, usage: {},
        text: giro.text || '', toolCalls: calls, reasoningDetails: [], finishReason: calls.length ? 'tool_calls' : 'stop',
      };
    };
  }, giri);
}
const premi = (pulsante, id = 'p1') => ({ text: '', toolCalls: [{ id, name: 'PULSANTE_PREFERENZE', arguments: JSON.stringify({ pulsante }) }] });
const annulla = (id = 'u1') => ({ text: '', toolCalls: [{ id, name: 'ANNULLA_CAMBIO', arguments: '{}' }] });
const impostazioni = (app) => app.evaluate(async () => globalThis.SN_STORAGE.getSettings());
const segreti = async (app) => {
  const s = await impostazioni(app);
  return { dc: s.proxy.datacenter, res: s.proxy.residential, sb: s.security.safeBrowse.safeBrowsingKey };
};
async function scrivi(page, testo) {
  await page.bringToFront();
  await page.locator('#input').fill(testo);
  await page.locator('#sendBtn').click();
}
async function conSegreti(app) {
  await app.evaluate(async (_e, v) => globalThis.SN_STORAGE.updateSettings({
    theme: 'dark', proxy: { datacenter: v.dc, residential: v.res }, security: { safeBrowse: { safeBrowsingKey: v.sb } },
  }), { dc: PROXY_DC, res: PROXY_RES, sb: CHIAVE_SB });
  expect(await segreti(app)).toEqual({ dc: PROXY_DC, res: PROXY_RES, sb: CHIAVE_SB });
}

test('dalla chat: ripristino con proxy e chiave, poi «annulla» a parole: il bottone dice il cambio, i segreti restano', async ({ app, shell }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const chat = await homeDi(app);
  await configura(app);
  await conSegreti(app);

  await modelloFinto(app, [premi('ripristina_tutto'), { text: 'Ti chiedo conferma.' }]);
  await scrivi(chat, 'rimetti tutte le impostazioni di serie');
  await expect.poll(async () => (await confirmState(chat))?.text || '', { timeout: 10_000 }).toContain('tema: scuro');
  const riquadro = (await confirmState(chat)).text;
  for (const s of ['Pw0rdSegret4', 'Altr4Pass', CHIAVE_SB]) expect(riquadro, 'nessun segreto nel riquadro').not.toContain(s);
  await scrollConfirmToEnd(chat);
  await clickConfirm(chat, 'ok');
  await expect.poll(async () => (await impostazioni(app)).theme, { timeout: 8_000 }).toBe('system');
  expect(await segreti(app), 'proxy e chiave restano al loro posto').toEqual({ dc: PROXY_DC, res: PROXY_RES, sb: CHIAVE_SB });

  await modelloFinto(app, [annulla(), { text: 'Te lo rimetto.' }]);
  await scrivi(chat, 'annulla, rimetti com\'era');
  const bottone = chat.locator('.dash-action-btn-primary').last();
  await expect(bottone).toBeVisible({ timeout: 15_000 });
  const etichetta = (await bottone.innerText()).trim();
  await chat.screenshot({ path: 'tests/.shots/verifica-1881-bottone-annullo.png' });
  expect(etichetta, 'il bottone dice cosa rimette').toMatch(/tema/i);
  expect(etichetta).not.toMatch(/:\s*$/);
  await bottone.click();
  await expect(chat.locator(CONFIRM_HOST)).toBeVisible({ timeout: 8_000 });
  await scrollConfirmToEnd(chat);
  if ((await confirmState(chat)).hasInput) await chat.evaluate(() => window.SN_CONFIRM_UI._test.fill('conferma'));
  expect(await chat.evaluate(() => window.SN_CONFIRM_UI._test.click('danger') || window.SN_CONFIRM_UI._test.click('ok'))).toBe(true);
  await expect.poll(async () => (await impostazioni(app)).theme, { timeout: 8_000 }).toBe('dark');
  expect(await segreti(app), 'dopo l\'annullo ci sono ancora').toEqual({ dc: PROXY_DC, res: PROXY_RES, sb: CHIAVE_SB });
  const html = await chat.evaluate(() => document.body.innerText);
  for (const s of ['Pw0rdSegret4', 'Altr4Pass', CHIAVE_SB]) expect(html, 'nessun segreto in chat').not.toContain(s);
});

test('dalla pagina Preferenze: ripristino e annullo dalla home, poi un riavvio: proxy e chiave ci sono ancora', async () => {
  test.setTimeout(150_000);
  const userData = cartellaTemporanea('filo-1881-riavvio-');
  let app;
  try {
    app = await lancia(userData);
    const shell = await primaFinestra(app);
    await conSegreti(app);
    await shell.evaluate(() => window.filoShell.tabs.open('filo://preferences/preferences.html'));
    const prefs = await trovaPagina(app, (u) => u.startsWith('filo://preferences/'), 15_000);
    await prefs.locator('#resetAllSettings').click();
    await expect.poll(async () => (await confirmState(prefs))?.text || '', { timeout: 5_000 }).toContain('proxy');
    await scrollConfirmToEnd(prefs);
    await clickConfirm(prefs, 'ok');
    await expect.poll(async () => (await impostazioni(app)).theme, { timeout: 8_000 }).toBe('system');
    expect(await segreti(app)).toEqual({ dc: PROXY_DC, res: PROXY_RES, sb: CHIAVE_SB });
    await shell.evaluate(() => window.filoShell.tabs.open('filo://newtab/'));
    const home = await homeDi(app);
    const riga = home.locator('.dash-cambio', { hasText: 'dalle Preferenze' }).last();
    await expect(riga).toBeVisible({ timeout: 10_000 });
    await riga.locator('.dash-cambio-annulla').click();
    await expect.poll(async () => (await impostazioni(app)).theme, { timeout: 8_000 }).toBe('dark');
    expect(await segreti(app)).toEqual({ dc: PROXY_DC, res: PROXY_RES, sb: CHIAVE_SB });

    await new Promise((r) => setTimeout(r, 1500));
    await chiudiApp(app);
    app = await lancia(userData);
    await primaFinestra(app);
    expect(await segreti(app), 'dopo il riavvio').toEqual({ dc: PROXY_DC, res: PROXY_RES, sb: CHIAVE_SB });
    expect((await impostazioni(app)).theme).toBe('dark');
  } finally {
    if (app) await chiudiApp(app).catch(() => {});
    rmSync(userData, { recursive: true, force: true });
  }
});

test('«rimetti l\'aspetto di serie» col solo colore delle schede cambiato: lo rimette, la pagina aperta lo segue, il segno lo riporta', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const chat = await homeDi(app);
  await configura(app);
  const def = await app.evaluate(() => globalThis.SN_TAB_COLOR.defaultParams());
  await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ tabColor: { saturazione_tab: 0.2, opacita_tab: 0.95 } }));
  const cambiato = (await impostazioni(app)).tabColor;
  expect(cambiato.opacita_tab).toBe(0.95);
  const prefs = await openTab('filo://preferences/preferences.html');
  await expect.poll(() => prefs.evaluate(() => document.querySelector('#tabcol-opacita_tab')?.value), { timeout: 8_000 }).toBe('0.95');

  await modelloFinto(app, [premi('ripristina_aspetto'), { text: 'Rimesso.' }]);
  await scrivi(chat, 'rimetti tutti i colori di serie');
  await expect.poll(async () => (await impostazioni(app)).tabColor, { timeout: 8_000 }).toEqual(def);
  const esito = (await app.evaluate(() => globalThis.__pp_tool)).join('\n');
  expect(esito).not.toMatch(/già tutto/);
  await expect.poll(() => prefs.evaluate(() => document.querySelector('#tabcol-opacita_tab')?.value), { timeout: 8_000 }).toBe(String(def.opacita_tab));

  // Già di serie: adesso sì.
  await modelloFinto(app, [premi('ripristina_aspetto', 'p2'), { text: 'Già così.' }]);
  await scrivi(chat, 'rimetti tutti i colori di serie');
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'Già così.' })).toBeVisible({ timeout: 10_000 });
  expect((await app.evaluate(() => globalThis.__pp_tool)).join('\n')).toMatch(/già tutto/);

  await chat.bringToFront();
  const bolla = chat.locator('.dash-bubble-user', { hasText: 'rimetti tutti i colori di serie' }).first();
  const segno = bolla.locator('.dash-cambi-segno');
  await expect(segno).toBeVisible({ timeout: 5_000 });
  await segno.hover();
  await bolla.locator('.dash-cambi-pop .dash-cambi-annulla').click();
  await expect.poll(async () => (await impostazioni(app)).tabColor.opacita_tab, { timeout: 8_000 }).toBe(0.95);
  expect((await impostazioni(app)).tabColor.saturazione_tab).toBe(0.2);
});

// La parola cercata nei file della cartella dati, in UTF-8 o UTF-16.
function fileCon(cartella, parola) {
  const aghi = [Buffer.from(parola, 'utf8'), Buffer.from(parola, 'utf16le')];
  const out = [];
  const giro = (d) => {
    let voci = [];
    try { voci = readdirSync(d, { withFileTypes: true }); } catch (_) { return; }
    for (const v of voci) {
      const p = join(d, v.name);
      if (v.isDirectory()) { giro(p); continue; }
      try {
        if (statSync(p).size > 64 * 1024 * 1024) continue;
        if (aghi.some((a) => readFileSync(p).includes(a))) out.push(p.slice(cartella.length + 1));
      } catch (_) {}
    }
  };
  giro(cartella);
  return out;
}

test('una chat nascosta e poi cancellata per sempre dalla home non resta sul disco, l\'altra resta intera anche dopo un riavvio', async () => {
  test.setTimeout(150_000);
  const userData = cartellaTemporanea('filo-1881-filo-');
  let app;
  try {
    app = await lancia(userData);
    await primaFinestra(app);
    await app.evaluate(async () => {
      const F = globalThis.SN_FILO_CHATS;
      await F.append('c-altra', { role: 'user', text: 'Il cane si chiama Ornitorincoviola' });
      await F.append('c-altra', { role: 'assistant', text: 'Bel nome.' });
      await F.append('c-via', { role: 'user', text: 'Il conto segreto è Zebrafantasma' });
      await F.append('c-via', { role: 'assistant', text: 'Va bene.' });
      await F.append('c-altra', { role: 'user', text: 'E il gatto Pinguinoarancio' });
    });
    await expect.poll(() => fileCon(userData, 'Zebrafantasma').length).toBeGreaterThan(0);
    await app.evaluate(async () => globalThis.SN_FILO_CHATS.nascondi('c-via', true));
    const home = await homeDi(app);
    const r = await home.evaluate(() => chrome.runtime.sendMessage({ type: 'filo_chat_delete', id: 'c-via' }));
    expect(r && r.ok).toBe(true);
    await expect.poll(() => fileCon(userData, 'Zebrafantasma'), { timeout: 15_000 }).toEqual([]);
    // L'altra chat c'è ancora intera, nell'ordine.
    const altra = await app.evaluate(async () => (await globalThis.SN_FILO_CHATS.get('c-altra'))?.messages.map((m) => m.text));
    expect(altra).toEqual(['Il cane si chiama Ornitorincoviola', 'Bel nome.', 'E il gatto Pinguinoarancio']);

    await app.evaluate(async () => globalThis.SN_FILO_CHATS.append('c-dopo', { role: 'user', text: 'Una chat nuova dopo' }));
    await new Promise((r2) => setTimeout(r2, 1500));
    await chiudiApp(app);
    app = await lancia(userData);
    await primaFinestra(app);
    const dopo = await app.evaluate(async () => ({
      altra: (await globalThis.SN_FILO_CHATS.get('c-altra'))?.messages.map((m) => m.text),
      via: await globalThis.SN_FILO_CHATS.get('c-via'),
      nuova: (await globalThis.SN_FILO_CHATS.get('c-dopo'))?.messages.length,
    }));
    expect(dopo.altra).toEqual(['Il cane si chiama Ornitorincoviola', 'Bel nome.', 'E il gatto Pinguinoarancio']);
    expect(dopo.via).toBeFalsy();
    expect(dopo.nuova).toBe(1);
    await new Promise((r2) => setTimeout(r2, 2000));
    expect(fileCon(userData, 'Zebrafantasma'), 'dopo il riavvio').toEqual([]);
  } finally {
    if (app) await chiudiApp(app).catch(() => {});
    rmSync(userData, { recursive: true, force: true });
  }
});
