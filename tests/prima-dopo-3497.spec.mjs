// Usa e getta: fotografa le schermate toccate da #3497 sul ramo e su main. Si toglie prima della consegna.
import { createServer } from 'node:http';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from './fixtures/electron.mjs';
import { home, chiedi } from './helpers/chatFinta.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots');
let server;
test.beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true });
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const json = (code, corpo) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(corpo)); };
      const url = req.url.split('?')[0];
      if (url === '/api/v1/images') return json(502, { error: { code: 502, message: 'x' } });
      if (url !== '/api/v1/chat/completions') return json(200, { data: [] });
      const body = JSON.parse(raw || '{}');
      if (body.stream !== true) return json(200, { id: 'g', choices: [{ message: { content: '{}' }, finish_reason: 'stop' }], usage: { cost: 0 } });
      const m = body.messages || [];
      const ultimo = JSON.stringify((m[m.length - 1] || {}).content || '');
      const delta = /Immagine NON creata|immagin.*non/i.test(ultimo)
        ? { content: 'Non sono riuscito a disegnarla.' }
        : { tool_calls: [{ index: 0, id: 'c1', type: 'function', function: { name: 'web', arguments: JSON.stringify({ azione: 'disegna', descrizione: 'un gatto' }) } }] };
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.write(`data: ${JSON.stringify({ id: 'g', choices: [{ delta }] })}\n\n`);
      res.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: delta.tool_calls ? 'tool_calls' : 'stop' }], usage: { cost: 0 } })}\n\n`);
      res.end('data: [DONE]\n\n');
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
});
test.afterAll(async () => { await new Promise((r) => server.close(r)); });

test('chat', async ({ app }) => {
  await app.evaluate(async (_e, base) => {
    const vero = globalThis.fetch;
    globalThis.fetch = (url, init) => vero(String((url && url.url) || url).replace(/^https:\/\/openrouter\.ai/, base), init);
    await globalThis.SN_STORAGE.updateSettings({ apiKeys: { openrouter: 'sk-or-v1-test-prova' } });
  }, `http://127.0.0.1:${server.address().port}`);
  const h = await home(app);
  await chiedi(h, 'disegnami un gatto');
  await expect(h.locator('.dash-bubble-filo').last()).toContainText('Non sono riuscito', { timeout: 30_000 }).catch(() => {});
  await h.screenshot({ path: join(SHOTS, 'pd-chat.png') });
});
test('preferenze', async ({ openTab }) => {
  const p = await openTab('filo://preferences/preferences.html');
  const casella = p.getByText('Prepara i link prima del clic', { exact: false }).first();
  await casella.scrollIntoViewIfNeeded();
  await p.screenshot({ path: join(SHOTS, 'pd-preferenze.png') });
});
test('opzioni', async ({ openTab }) => {
  const o = await openTab('filo://options/options.html');
  await expect(o.locator('#aggiungiScelta')).toBeVisible({ timeout: 20_000 });
  await o.locator('#aggiungiScelta').selectOption('image_gen');
  await o.waitForTimeout(2000);
  await o.screenshot({ path: join(SHOTS, 'pd-opzioni.png') });
});
