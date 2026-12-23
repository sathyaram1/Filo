// #2363.1, giro 1: la richiesta rifatta coi passi dell'utente, guardando i pixel che arrivano al modello della chat.
// Il modello finto apre l'immagine come farebbe uno vero: la foto deve essere quella della pagina chiesta.
import { test, expect } from '../../fixtures/electron.mjs';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { home, chiedi } from '../../helpers/chatFinta.mjs';

const vedi = (id, finestra) => ({ toolCalls: [{ id, name: 'VEDI_SCHERMO', arguments: JSON.stringify({ finestra }) }] });
const VIOLA = [0x7a, 0x1f, 0xc4];

async function modelli(app, giri, { errore = null, chat = 'gemma' } = {}) {
  await app.evaluate(async ({ nativeImage }, { giri: g, errore: err, chat: nick }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: nick, [C.ACTIONS.DESCRIBE_IMAGE]: 'glm' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const urls = (ms) => (ms || []).flatMap((m) => (Array.isArray(m.content) ? m.content : [])).filter((p) => p && p.type === 'image_url').map((p) => p.image_url.url);
    const guarda = (u) => {
      const ni = nativeImage.createFromDataURL(u);
      const { width, height } = ni.getSize();
      const b = ni.toBitmap();
      const i = ((Math.floor(height / 2) * width) + 20) * 4;
      return { width, height, bordo: [b[i + 2], b[i + 1], b[i]] };
    };
    globalThis.__v = { chat: [], descritte: [], rifiuti: 0 };
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages }) => {
      const f = urls(messages);
      if (f.length) globalThis.__v.descritte.push(f[0]);
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, finishReason: 'stop', text: f.length ? 'DESCRITTA-X' : '{}' };
    };
    let n = 0;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta, onToolCall }) => {
      const f = urls(messages);
      if (err && f.length) {
        globalThis.__v.rifiuti += 1;
        throw Object.assign(new Error(err.testo), { status: err.status, model: attempts[0].model });
      }
      globalThis.__v.chat.push({ url: f, viste: f.map(guarda), json: JSON.stringify(messages).replace(/data:image[^"]+/g, 'IMG') });
      const giro = g[Math.min(n, g.length - 1)];
      n += 1;
      const calls = giro.toolCalls || [];
      for (const c of calls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      if (giro.text) { try { onDelta && onDelta(giro.text); } catch (_) {} }
      return {
        model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: giro.text || '', toolCalls: calls,
        reasoningDetails: [], finishReason: calls.length ? 'tool_calls' : 'stop',
      };
    };
  }, { giri, errore, chat });
}
const visto = (app) => app.evaluate(() => globalThis.__v);
const risposta = (page, t) => expect(page.locator('.dash-bubble-filo', { hasText: t })).toBeVisible({ timeout: 30_000 });
const vicino = (a, b) => a.every((c, k) => Math.abs(c - b[k]) < 24);
const tuttiIFile = (d) => readdirSync(d).flatMap((n) => {
  const p = join(d, n);
  try { const s = statSync(p); return s.isDirectory() ? tuttiIFile(p) : (s.isFile() ? [p] : []); } catch (_) { return []; }
});
const suHome = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  tm.activate(tm.tabs.find((t) => /^filo:\/\/newtab/.test(String(t.url))).id);
});

test('la foto che arriva al modello della chat è la home com\'è adesso, col suo colore', async ({ app }) => {
  test.setTimeout(120_000);
  const page = await home(app);
  await page.evaluate((c) => {
    const d = document.createElement('div');
    d.style.cssText = `position:fixed;left:0;top:0;bottom:0;width:80px;background:rgb(${c});z-index:999999`;
    document.body.appendChild(d);
  }, VIOLA.join());
  await modelli(app, [vedi('a', 'Filo'), { text: 'PARERE-A' }]);
  await chiedi(page, 'ti piace la home?');
  await risposta(page, 'PARERE-A');
  const r = await visto(app);
  expect(r.chat[1].viste).toHaveLength(1);
  console.log('[giro1]', JSON.stringify(r.chat[1].viste));
  expect(vicino(r.chat[1].viste[0].bordo, VIOLA)).toBe(true);
  expect(r.chat[1].json).toContain('DESCRITTA-X');
});

test('una pagina di Filo in una scheda dietro arriva in foto; guardata insieme a un sito, del sito resta la descrizione', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const pref = await openTab('filo://preferences/preferences.html');
  await expect(pref.locator('#sec-schermo')).toBeAttached();
  await openTab(testServer.html('<title>Sito di prova</title><body style="background:#12ab34;height:100vh">x</body>'));
  await suHome(app);
  await modelli(app, [
    { toolCalls: [...vedi('a', 'Preferenze').toolCalls, ...vedi('b', 'Sito di prova').toolCalls] }, { text: 'PARERE-B' },
  ]);
  const page = await home(app);
  await chiedi(page, 'confronta le preferenze col sito di prova');
  await risposta(page, 'PARERE-B');
  const r = await visto(app);
  expect(r.descritte).toHaveLength(2);
  expect(r.chat[1].url).toHaveLength(1);
  expect(vicino(r.chat[1].viste[0].bordo, [0x12, 0xab, 0x34])).toBe(false);
  expect(r.chat[1].json).toMatch(/la foto di «[^»]*Preferenze/);
});

for (const [nome, errore] of [
  ['400 del fornitore', { status: 400, testo: 'OpenRouter 400: {"error":{"message":"Provider returned error","metadata":{"raw":"this model is not a multimodal model"}}}' }],
  ['413', { status: 413, testo: 'OpenRouter 413: Request Entity Too Large' }],
]) {
  test(`un rifiuto dell'immagine (${nome}) non lascia l'utente senza risposta, e la foto non finisce su disco`, async ({ app }) => {
    test.setTimeout(120_000);
    await modelli(app, [vedi('a', 'Filo'), { text: 'PARERE-C' }], { errore });
    const page = await home(app);
    await chiedi(page, 'com\'è la home?');
    await risposta(page, 'PARERE-C');
    const r = await visto(app);
    expect(r.rifiuti).toBe(1);
    expect(r.chat[1].json).toContain('DESCRITTA-X');
    await page.waitForTimeout(1500);
    const dir = await app.evaluate(({ app: a }) => a.getPath('userData'));
    const pezzo = r.descritte[0].slice(600, 700);
    const conLaFoto = tuttiIFile(dir).filter((f) => { try { return readFileSync(f).toString('latin1').includes(pezzo); } catch (_) { return false; } });
    expect(conLaFoto).toEqual([]);
  });
}

test('un errore che non c\'entra con l\'immagine a foto partita: l\'utente lo vede, e la foto non finisce su disco', async ({ app }) => {
  test.setTimeout(120_000);
  await modelli(app, [vedi('a', 'Filo'), { text: 'MAI' }], { errore: { status: 402, testo: 'OpenRouter 402: Insufficient credits' } });
  const page = await home(app);
  await chiedi(page, 'com\'è la home?');
  await expect.poll(async () => (await visto(app)).rifiuti, { timeout: 30_000 }).toBeGreaterThan(0);
  await page.waitForTimeout(3000);
  const r = await visto(app);
  const dir = await app.evaluate(({ app: a }) => a.getPath('userData'));
  const pezzo = r.descritte[0].slice(600, 700);
  const conLaFoto = tuttiIFile(dir).filter((f) => { try { return readFileSync(f).toString('latin1').includes(pezzo); } catch (_) { return false; } });
  expect(conLaFoto).toEqual([]);
});
