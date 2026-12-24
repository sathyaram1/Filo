// #1742 giro 1: il ritiro dice «ritirata» solo se è vero (r2), e «Ritira» compare solo dove può riuscire (r3).
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const BACHECA = 'filo://board/board.html';
const MAIN = resolve('src/main/main.js');

let server;
let visti;
let rispondi;

const json = (res, stato, corpo) => {
  res.writeHead(stato, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(corpo));
};

test.beforeAll(async () => {
  server = createServer((req, res) => {
    let grezzo = '';
    req.on('data', (c) => { grezzo += c; });
    req.on('end', () => {
      const url = req.url.split('?')[0];
      if (url === '/accounts:signUp') return json(res, 200, { idToken: 'anon-id-token', refreshToken: 'r', expiresIn: '3600', localId: 'anon-uid-1' });
      if (url === '/token') return json(res, 200, { id_token: 'anon-id-token', refresh_token: 'r', expires_in: '3600', user_id: 'anon-uid-1' });
      const nome = url.slice(1);
      if (!rispondi[nome]) return json(res, 404, { error: { message: 'non qui' } });
      const data = JSON.parse(grezzo || '{}').data || {};
      visti.push({ nome, data });
      const r = rispondi[nome](data);
      if (r === 'persa') { res.destroy(); return; }
      json(res, 200, { result: r });
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  process.env.FILO_FUNCTIONS_BASE = base;
  process.env.FILO_IDENTITY_ENDPOINT = `${base}/accounts:signUp`;
  process.env.FILO_SECURE_TOKEN_ENDPOINT = `${base}/token`;
});

test.afterAll(async () => {
  for (const k of ['FILO_FUNCTIONS_BASE', 'FILO_IDENTITY_ENDPOINT', 'FILO_SECURE_TOKEN_ENDPOINT']) delete process.env[k];
  await new Promise((r) => server.close(r));
});

test.beforeEach(() => { visti = []; });

const riga = (page) => page.locator('#bdMie .bd-mia').first();

async function manda(page, testo) {
  await expect.poll(() => page.evaluate(() => typeof window.SN_FEEDBACK_UI?.open)).toBe('function');
  await page.evaluate(() => window.SN_FEEDBACK_UI.open());
  await page.locator('.sn-fb-text').fill(testo);
  await page.locator('.sn-fb-send').click();
  await expect(page.locator('.sn-fb-modal')).toHaveCount(0, { timeout: 8_000 });
}

async function ritira(page) {
  await riga(page).locator('.bd-mia-testa').click();
  await riga(page).locator('.bd-mia-ritira').click();
  await riga(page).locator('.bd-mia-ritira').click();
}

test('r2 arrivata con la risposta persa e server irraggiungibile al ritiro: la riga non dice «ritirata»', async ({ openTab }) => {
  const sulServer = new Set();
  rispondi = {
    feedbackSubmit: (d) => { sulServer.add(d.id); return 'persa'; },
    feedbackRitira: () => 'persa',
  };
  const bacheca = await openTab(BACHECA);
  await manda(bacheca, 'Arrivata, ma la risposta si è persa');
  await expect.poll(() => sulServer.size, { timeout: 20_000 }).toBe(1);
  await expect(riga(bacheca).locator('.bd-mia-stato')).toHaveText('in partenza');
  await ritira(bacheca);
  await expect.poll(() => visti.filter((v) => v.nome === 'feedbackRitira').length, { timeout: 20_000 }).toBeGreaterThan(0);
  // Il server ce l'ha ancora: o si dice che non è riuscito, o si riprova da sé finché il ritiro arriva.
  rispondi.feedbackRitira = (d) => { sulServer.delete(d.id); return { ok: true, stato: 'ritirata' }; };
  const stato = riga(bacheca).locator('.bd-mia-stato');
  await expect.poll(async () => (await stato.textContent()) !== 'ritirata' || sulServer.size === 0,
    { timeout: 45_000, message: 'l’elenco dice «ritirata» e il server ce l’ha ancora, al lavoro' }).toBe(true);
});

test('r2 arrivata, e al ritiro il server non riconosce più questa copia: non si legge «non è partita»', async ({ app, openTab }) => {
  rispondi = { feedbackSubmit: (d) => ({ ok: true, stato: 'in_coda', id: d.id, num: 12 }) };
  const bacheca = await openTab(BACHECA);
  await manda(bacheca, 'Arrivata, poi l’identità si perde');
  await expect(riga(bacheca).locator('.bd-mia-stato')).toHaveText('in coda', { timeout: 20_000 });
  await app.evaluate(() => {
    globalThis.SN_WALLET_MAIN.chiama = async () => { throw Object.assign(new Error('identità persa'), { code: 'identity_lost' }); };
  });
  await ritira(bacheca);
  const esito = riga(bacheca).locator('.bd-mia-esito');
  await expect(esito).toBeVisible();
  await expect(esito).not.toContainText('non è partita');
});

test('r3 sulla copia dell\'owner una segnalazione arrivata non offre «Ritira», che risponderebbe sempre di no', async ({ app, openTab }) => {
  rispondi = { feedbackRitira: () => ({ ok: false, reason: 'non_tuo' }) };
  await app.evaluate(async (_e, main) => {
    const req = process.getBuiltinModule('module').createRequire(main);
    const cfg = req('./auth/config');
    req('./auth/token-store').save({ refreshToken: 'rt-finto', email: cfg.adminEmails[0], name: 'Owner' });
    req('./auth/google-auth').restore();
    await globalThis.SN_SEGNALAZIONI_MIE.registra({
      id: 'a1b2c3d4-0000-4000-8000-000000000001', feedbackId: 'a1b2c3d4-0000-4000-8000-000000000001',
      testo: 'Mandata con la firma dell’owner', stato: 'inviata', num: '#10',
    });
  }, MAIN);
  const bacheca = await openTab(BACHECA);
  await expect(riga(bacheca)).toBeVisible();
  await riga(bacheca).locator('.bd-mia-testa').click();
  await expect(riga(bacheca).locator('.bd-mia-testo')).toBeVisible();
  const bottone = riga(bacheca).locator('.bd-mia-ritira');
  await expect.soft(bottone, 'il pulsante nella riga').toBeHidden();
  await riga(bacheca).locator('.bd-mia-titolo').click({ button: 'right' });
  await expect.poll(() => menuDi(bacheca).haVoce('Copia il testo'), { timeout: 10_000 }).toBe(true);
  expect(await menuDi(bacheca).haVoce('Ritira'), 'la voce del tasto destro').toBe(false);
});
