// Verifica #1926 giro 4, r1: «Segna fidati tutti» dice per ognuno quello che il server ha risposto, come il tasto
// della scheda: chi resta non fidato (radice che nessun timbro toglie) e chi dai Ricevuti è andato nella Fila.

import { test, expect } from '../../fixtures/electron.mjs';
import { test as testNode } from '@playwright/test';
import { apriScheda } from '../../helpers/gestione.mjs';
import { MANAGE, fb, mainFinto, aspettaAvvio } from '../../helpers/gestioneMainFinto.mjs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

testNode('r1 il main passa alla pagina la fiducia che il server ha deciso per ognuno', async () => {
  const server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const d = (JSON.parse(raw || '{}').data) || {};
      const result = d.feedbackId === 'fb-1' ? { ok: true, fiducia: 'non_fidato' } : { ok: true, fiducia: 'fidato', inCoda: true };
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ result }));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  process.env.FILO_FUNCTIONS_BASE = `http://127.0.0.1:${server.address().port}`;
  try {
    const authPath = require.resolve(join(ROOT, 'src', 'main', 'auth', 'google-auth.js'));
    require.cache[authPath] = {
      id: authPath, filename: authPath, loaded: true,
      exports: {
        isSignedIn: () => true, isAdmin: () => true, getIdToken: async () => 'token-di-prova',
        getProfile: () => ({ email: 'owner@esempio' }), getUid: async () => 'uid-owner', getAccessToken: async () => '',
        onChange: () => () => {},
      },
    };
    for (const f of ['constants.js', 'messages.js', 'feedback.js', 'routineChiavi.js', 'routineChiusura.js', 'feedbackAttese.js', 'manutentoreOrdine.js', 'storicoGiri.js']) {
      require(join(ROOT, 'src', 'shared', f));
    }
    const MSG = globalThis.SN_MSG.MSG;
    const handlers = new Map();
    require(join(ROOT, 'src', 'main', 'services', 'handlers', 'auth.js'))((t, fn) => handlers.set(t, fn),
      { MSG, broadcastToTabs() {}, broadcastToFiloPages() {}, broadcastLiveUpdate() {} });
    const r = await handlers.get(MSG.FIDUCIA_SEGNA_BLOCCO)({ type: MSG.FIDUCIA_SEGNA_BLOCCO, feedbackIds: ['fb-1', 'fb-2'] },
      { isShell: true }, 'filo://manage/manage.html');
    expect(r.ok).toBe(true);
    expect(r.esiti.find((e) => e.feedbackId === 'fb-1').fiducia).toBe('non_fidato');
    expect(r.esiti.find((e) => e.feedbackId === 'fb-2').inCoda).toBe(true);
  } finally {
    delete process.env.FILO_FUNCTIONS_BASE;
    await new Promise((r) => server.close(r));
  }
});

test('r1 in Ricevuti il blocco non conta fidato chi il server lascia non fidato, e dice chi è andato nella Fila', async ({ app, openTab }) => {
  await mainFinto(app, { feedbacks: [
    fb({ seq: 971, status: 'unlabeled', name: 'Con una radice che nessun timbro toglie' }),
    fb({ seq: 972, status: 'unlabeled', name: 'Normale' }),
  ], riferimenti: {}, domande: [] });
  await app.evaluate(({ ipcMain }) => {
    const sotto = ipcMain._invokeHandlers.get('filo:message');
    ipcMain.removeHandler('filo:message');
    ipcMain.handle('filo:message', async (event, msg) => {
      if (msg && msg.type === 'fiducia_segna_blocco') {
        return { ok: true, esiti: [
          { feedbackId: 'fb-971', ok: true, fiducia: 'non_fidato' },
          { feedbackId: 'fb-972', ok: true, fiducia: 'fidato', inCoda: true },
        ] };
      }
      return sotto(event, msg);
    });
  });
  const page = await openTab(MANAGE);
  await aspettaAvvio(page);
  await apriScheda(page, 'inbox');
  await page.locator('#mgFiduciaFiltro').click();
  const tasto = page.locator('#mgFidatiBtn');
  await expect(tasto).toHaveText('Segna fidati tutti (2)');
  await tasto.click();
  await tasto.click();
  const msg = page.locator('#mgFidatiMsg');
  await expect(msg).not.toHaveText('');
  await expect(msg).not.toContainText('2 segnati fidati');
  await expect(msg).toContainText('Fila');
  await expect(msg).toContainText(/non fidat/);
  // Quello rimasto non fidato resta nella lista filtrata.
  await expect(page.locator('#mgList .mg-item[data-id="fb-971"]')).toBeVisible();
});
