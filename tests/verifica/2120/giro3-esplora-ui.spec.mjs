// #2120, giro 3: esplorazione della Gestione e della home, da togliere prima della critica.
import { createServer } from 'node:http';
import { mkdirSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';
import { apriScheda } from '../../helpers/gestione.mjs';
import { home as homeDi, modelloFinto, chiedi } from '../../helpers/chatFinta.mjs';
import { clickConfirm, confirmText, scrollConfirmToEnd } from '../../helpers/confirm.mjs';

const SHOTS = 'tests/.shots';
const OWNER = 'owner@prova.test';
const PROGETTO = 'projects/filo-prova/databases/(default)/documents';
const b64url = (s) => Buffer.from(s).toString('base64url');
const jwt = (d) => `${b64url('{"alg":"none"}')}.${b64url(JSON.stringify(d))}.firma`;
let server;
const stato = { ritirate: [], pubblicate: [], scritture: 0, lento: 0 };

test.beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', async () => {
      const json = (s, b) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(b)); };
      const url = decodeURIComponent(req.url.split('?')[0]);
      if (url === '/accounts:signUp') return json(200, { idToken: jwt({ sub: 'a' }), refreshToken: 'rt-a', expiresIn: '3600', localId: 'a' });
      if (url === '/token') return json(200, { id_token: jwt({ sub: 'owner-1', user_id: 'owner-1', email: OWNER }), refresh_token: 'rt-owner', expires_in: '3600', user_id: 'owner-1' });
      if (url.endsWith('/config/versioniRitirate')) return json(200, { fields: { versioni: { arrayValue: { values: stato.ritirate.map((stringValue) => ({ stringValue })) } } } });
      if (url.endsWith('/ancoreRilascio')) return json(200, { documents: stato.pubblicate.map((v) => ({ name: `${PROGETTO}/ancoreRilascio/v${v}` })) });
      if (url.endsWith(':commit')) {
        const w = JSON.parse(raw).writes[0];
        if (!String(w.update.name).endsWith('/config/versioniRitirate')) return json(200, { writeResults: [{}] });
        await new Promise((r) => setTimeout(r, stato.lento));
        stato.scritture += 1;
        const t = w.updateTransforms.find((x) => x.fieldPath === 'versioni');
        const v = (t.appendMissingElements || t.removeAllFromArray).values[0].stringValue;
        const altre = stato.ritirate.filter((x) => x !== v);
        stato.ritirate = t.appendMissingElements ? [...altre, v] : altre;
        return json(200, { writeResults: [{}] });
      }
      return json(404, {});
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  Object.assign(process.env, { FILO_FIRESTORE_BASE: `${base}/v1/${PROGETTO}`, FILO_IDENTITY_ENDPOINT: `${base}/accounts:signUp`, FILO_SECURE_TOKEN_ENDPOINT: `${base}/token`, FILO_ADMIN_EMAILS: OWNER });
  mkdirSync(SHOTS, { recursive: true });
});
test.afterAll(async () => { await new Promise((r) => server.close(r)); });

const entra = (app) => app.evaluate(async (_e, o) => {
  const path = process.getBuiltinModule('path');
  const req = process.getBuiltinModule('module').createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'));
  req('./auth/config').secureTokenEndpoint = o.token;
  req('./auth/token-store').save({ refreshToken: 'rt-owner', email: o.owner, name: 'Prova', picture: '' });
  const ga = req('./auth/google-auth');
  ga.restore();
  await ga.getIdToken();
  return ga.isAdmin();
}, { token: process.env.FILO_SECURE_TOKEN_ENDPOINT, owner: OWNER });

test('Gestione sotto stress', async ({ app, openTab }) => {
  Object.assign(stato, { ritirate: [], pubblicate: Array.from({ length: 48 }, (_, i) => `0.3.${i + 1}`), scritture: 0, lento: 300 });
  expect(await entra(app)).toBe(true);
  const mg = await openTab('filo://manage/manage.html');
  await apriScheda(mg, 'stats');
  const campo = mg.locator('#mgVrNumero');
  const msg = mg.locator('#mgVrMsg');
  await expect(msg).toHaveText('Nessuna versione ritirata.');
  for (const t of ['🙂🙂', 'x'.repeat(5000), '<img src=x onerror=alert(1)>', '0.3.12; 0.3.13', '0.3.12-beta', '99999999.1.1', '0.3.12 ']) {
    await campo.fill(t);
    await campo.press('Enter');
    await expect(msg).not.toHaveText('Salvo…');
    console.log('##', JSON.stringify(t.slice(0, 30)), '→', await msg.textContent(), '| campo:', (await campo.inputValue()).length);
  }
  await campo.fill('0.3.48');
  await campo.press('Enter');
  await campo.press('Enter');
  await campo.press('Enter');
  await expect(msg).toContainText('è ritirata');
  console.log('## tre Invio:', stato.scritture, stato.ritirate, await msg.textContent());
  const riga = mg.locator('.mg-vr-riga[data-versione="0.3.48"] button');
  await riga.dblclick();
  await mg.waitForTimeout(1200);
  console.log('## doppio clic su Rimetti:', stato.scritture, stato.ritirate, await msg.textContent(), await riga.textContent());
  // Molte ritirate.
  stato.ritirate = Array.from({ length: 40 }, (_, i) => `0.3.${i + 1}`);
  await apriScheda(mg, 'routines').catch(() => {});
  await apriScheda(mg, 'stats');
  await mg.waitForTimeout(800);
  await mg.locator('#mgVrBlocco').screenshot({ path: `${SHOTS}/g3-molte.png` });
  console.log('## righe:', await mg.locator('.mg-vr-riga').count());
  // Senza elenco delle uscite.
  Object.assign(stato, { pubblicate: [], ritirate: [] });
  await campo.fill('0.9.99');
  await campo.press('Enter');
  await expect(msg).toContainText('0.9.99');
  console.log('## senza àncore, 0.9.99:', await msg.textContent());
});

test('in chat: ritira, annulla, numero sbagliato', async ({ app }) => {
  test.setTimeout(120_000);
  Object.assign(stato, { ritirate: ['0.3.9'], pubblicate: ['0.3.9', '0.3.12', '0.3.13'], scritture: 0, lento: 0 });
  const chat = await homeDi(app);
  expect(await entra(app)).toBe(true);
  const imposta = (valore, id) => ({ toolCalls: [{ id, name: 'impostazioni', arguments: JSON.stringify({ azione: 'gestione_imposta', chiave: 'versioni ritirate', valore }) }] });
  await modelloFinto(app, [
    imposta('ritira la 0.3.13', 'v1'), { text: 'Ritirata uno.' },
    { toolCalls: [{ id: 'v2', name: 'impostazioni', arguments: JSON.stringify({ azione: 'gestione_annulla' }) }] }, { text: 'Annullato due.' },
  ]);
  await chiedi(chat, 'ritira la 0.3.13');
  await expect.poll(() => confirmText(chat), { timeout: 15_000 }).toContain('0.3.13');
  console.log('## riquadro:', await confirmText(chat));
  await scrollConfirmToEnd(chat);
  await clickConfirm(chat, 'ok');
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'Ritirata uno.' })).toBeVisible({ timeout: 15_000 });
  console.log('## dopo il sì:', stato.ritirate);
  await chat.screenshot({ path: `${SHOTS}/g3-chat.png` });
});

test('home: la correzione è pronta e la carta della ritirata', async ({ app }) => {
  const page = await homeDi(app);
  await app.evaluate(async () => {
    const U = globalThis.__filoUpdater;
    const { finto } = U.perProva({ piattaforma: 'win32', versione: '0.3.12', ritirate: ['0.3.12'], avvisoVero: false });
    await U.aggiornaRitirate();
    finto.emit('update-available', { version: '0.3.13', tag: 'v0.3.13', files: [{ url: 'Filo.exe', sha512: 'x' }], sha512: 'x' });
    finto.emit('update-downloaded', { version: '0.3.13', downloadedFile: '/tmp/x/Filo.exe', files: [{ url: 'Filo.exe', sha512: 'x' }], sha512: 'x' });
  });
  await page.waitForTimeout(2500);
  console.log('## carte:', JSON.stringify(await page.locator('#accade .dash-carta').allTextContents()));
  await page.screenshot({ path: `${SHOTS}/g3-home.png` });
});
