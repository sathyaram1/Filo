// Verifica #2797 giro 1: «riaprimi l'ultima scheda chiusa» detto alla chat nomina la scheda riaperta col suo titolo.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, chiamateAlModello, ripristina } from '../../helpers/chatFinta.mjs';

const PAGINA = '<!doctype html><title>Ricetta della nonna</title><p>uova e farina</p>';

const schede = (shell) => shell.evaluate(async () => (await window.filoShell.tabs.snapshot()));

test('r1 la scheda riaperta dalla chat arriva al modello col suo titolo, non come «Nuova scheda»', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const chat = await home(app);
  const p = await testServer.openReady(openTab, PAGINA);
  const url = p.url();
  await shell.evaluate((x) => window.filoShell.tabs.close(x), (await schede(shell)).tabs.find((t) => t.url === url).id);
  await expect.poll(() => app.evaluate(async (_e, u) => (await globalThis.SN_ARCHIVED_TABS.listMeta()).some((t) => t.url === u), url), { timeout: 10_000 }).toBe(true);
  await modelloFinto(app, [
    { text: '', toolCalls: [{ id: 'u1', name: 'RIAPRI_SCHEDA', arguments: '{}' }] },
    { text: 'Fatto.' },
  ]);
  await chiedi(chat, 'riaprimi l\'ultima scheda chiusa');
  await expect.poll(async () => (await schede(shell)).tabs.filter((t) => t.url === url).length, { timeout: 15_000 }).toBe(1);
  let esito = '';
  await chat.waitForTimeout(4000);
  console.log('CHIAMATE', (await chiamateAlModello(app)).length, 'CHIP', await chat.locator('.dash-activity').last().innerText().catch(() => '-'), 'BOLLA', await chat.locator('.dash-chat-msg').last().innerText().catch(() => '-'));
  await expect.poll(async () => {
    for (const msgs of await chiamateAlModello(app)) {
      const m = msgs.find((x) => x.role === 'tool' && x.tool_call_id === 'u1');
      if (m) { esito = String(m.content); return true; }
    }
    return false;
  }, { timeout: 20_000 }).toBe(true);
  expect(esito, 'il modello sa quale scheda è tornata').toContain('Ricetta della nonna');
  await ripristina(app);
});
