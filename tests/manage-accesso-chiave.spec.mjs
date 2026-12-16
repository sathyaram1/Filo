// Gestione dell'owner: l'accesso dal riquadro di sola lettura dice com'è andato (#1352) e la Filo installata carica
// una volta la chiave privata dei feedback (#1042). Firestore e accesso Google sono finti NEL MAIN, le buste vere
// (chiave generata qui), la pagina e il main quelli veri; la finestra di scelta del file e il portachiavi sono finti.

import { test, expect } from './fixtures/electron.mjs';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chiavi, sigillatore } from './helpers/busteFinte.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';

const URL = 'filo://manage/manage.html';

// La chiave dello sviluppo vincerebbe sul file: senza, è la Filo installata.
const ENV_SVILUPPO = join('tests', 'agent', '.env');
const conChiaveDiSviluppo = existsSync(ENV_SVILUPPO) && /^FILO_FEEDBACK_PRIVKEY\s*=/m.test(readFileSync(ENV_SVILUPPO, 'utf8'));

// Dodici segnalazioni cifrate e due vecchie in chiaro: senza chiave le due bastavano a disegnare schede mescolate.
function documenti(cifra) {
  const stati = [...Array(6).fill('todo'), ...Array(4).fill('archived'), ...Array(2).fill('unlabeled')];
  const docs = stati.map((s, i) => ({
    _id: `c${i}`, _updateTime: 't1', updatedAt: '2026-09-01T10:00:00.000Z', seq: 100 + i, subSeq: 0,
    createdAt: new Date(Date.UTC(2026, 8, 1) + i * 60_000).toISOString(), statusPublic: s === 'archived' ? 'closed' : 'open',
    name: cifra(`Segnalazione ${i}`), text: cifra(`Testo ${i}`), status: cifra(s), clientId: cifra('tester@example.com'),
  }));
  for (const i of [0, 1]) {
    docs.push({
      _id: `v${i}`, _updateTime: 't1', updatedAt: '2026-01-01T10:00:00.000Z', seq: 10 + i, subSeq: 0,
      createdAt: `2026-01-0${i + 1}T10:00:00.000Z`, statusPublic: 'closed',
      name: `Vecchia ${i}`, text: 'in chiaro', status: 'archived', clientId: 'vecchio@example.com',
    });
  }
  return docs;
}

// Il main senza chiave (né ambiente né .env), con un portachiavi che cifra davvero e l'owner dentro.
async function fingi(app, { docs, pub, admin = true }) {
  await app.evaluate(async ({ safeStorage }, { docs, pub, admin }) => {
    delete process.env.FILO_FEEDBACK_PRIVKEY;
    globalThis.SN_FEEDBACK_PUBKEY = pub;
    const rovescia = (s) => String(s).split('').reverse().join('');
    safeStorage.isEncryptionAvailable = () => true;
    safeStorage.getSelectedStorageBackend = () => 'gnome_libsecret';
    safeStorage.encryptString = (s) => Buffer.from(rovescia(s), 'utf8');
    safeStorage.decryptString = (b) => rovescia(Buffer.from(b).toString('utf8'));
    const auth = globalThis.__filoAuth;
    globalThis.__admin = admin;
    auth.isAdmin = () => globalThis.__admin;
    auth.isSignedIn = () => globalThis.__admin;
    auth.getIdToken = async () => 'token-finto';
    auth.getTokenClaims = () => ({ email: 'owner@example.com' });
    globalThis.__docs = docs;
    const FB = globalThis.SN_FEEDBACK;
    const copia = (d) => JSON.parse(JSON.stringify(d));
    FB.listAllPaged = async () => ({ rows: globalThis.__docs.map(copia), complete: true, readTime: new Date().toISOString() });
    FB.listChangedSince = async () => ({ rows: [], complete: true, readTime: new Date().toISOString() });
    FB.countAll = async () => globalThis.__docs.length;
    FB.controlloLeggero = async () => ({ count: globalThis.__docs.length, ultimo: null });
    FB.versionsOf = async (ids) => globalThis.__docs.filter((d) => ids.includes(d._id)).map((d) => ({ _id: d._id, _updateTime: d._updateTime }));
    FB.getMany = async (ids) => globalThis.__docs.filter((d) => ids.includes(d._id)).map(copia);
    FB.submissionCount = async () => 1000;
    FB.getManyPublic = async () => [];
    FB.listAllPublic = async () => [];
    FB.listPublicChangedSince = async () => ({ rows: [], complete: true });
    FB.listResolved = async () => [];
    FB.publishPublicCard = async () => {};
    FB.unpublishPublicCard = async () => {};
    FB.maxSeq = async () => null;
    FB.ensureSeqCounter = async () => {};
    globalThis.__filoDefaults.getWorkerLog = async () => [];
  }, { docs, pub, admin });
}

// Tutto quello che il main manda alla pagina: risposte e annunci.
async function spia(app, page) {
  await app.evaluate(({ webContents }) => {
    globalThis.__versoPagina = [];
    for (const wc of webContents.getAllWebContents()) {
      if (!String(wc.getURL()).startsWith('filo://manage') || wc.__spiaChiave) continue;
      wc.__spiaChiave = true;
      const send = wc.send.bind(wc);
      wc.send = (canale, ...a) => { try { globalThis.__versoPagina.push(JSON.stringify(a)); } catch (_) {} return send(canale, ...a); };
    }
  });
  await page.evaluate(() => {
    window.__risposte = [];
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (m) => { const r = await orig(m); try { window.__risposte.push(JSON.stringify(r)); } catch (_) {} return r; };
  });
}

const testoScheda = async (page, tab) => (await page.locator(`.mg-tab[data-tab="${tab}"]`).innerText()).trim().replace(/\s+/g, ' ');

test('#1042 — senza chiave la Gestione lo dice; caricata da file gli stati si leggono e le schede si dividono', async ({ app, openTab }) => {
  test.skip(conChiaveDiSviluppo, 'su questo computer c’è la chiave dello sviluppo: non è la Filo installata');
  test.setTimeout(120_000);
  const { pub, priv } = chiavi();
  await fingi(app, { docs: documenti(sigillatore(pub)), pub });
  const userData = await app.evaluate(({ app: a }) => a.getPath('userData'));
  const dir = cartellaTemporanea('filo-chiave-');
  const file = join(dir, 'filo.env');
  writeFileSync(file, `ALTRO=1\nFILO_FEEDBACK_PRIVKEY=${priv}\n`);

  const page = await openTab(URL);
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady);
  await page.evaluate(() => window.__mgTest.whenReady());
  await spia(app, page);
  await expect.poll(() => page.locator('.mg-item').count(), { timeout: 30_000 }).toBe(14);

  // 1. L'avviso, col tasto: niente schede mescolate.
  const avviso = page.locator('#mgNoSections');
  await expect(avviso).toBeVisible();
  await expect(avviso).toContainText('manca la chiave privata dei feedback');
  for (const tab of ['inbox', 'queue', 'archived']) await expect(page.locator(`.mg-tab[data-tab="${tab}"]`)).toBeHidden();
  mkdirSync('tests/.shots', { recursive: true });
  await page.screenshot({ path: 'tests/.shots/manage-chiave-avviso.png' });

  // 2. Annullare la finestra non cambia niente e non dice niente.
  await app.evaluate(({ dialog }) => { dialog.showOpenDialog = async () => ({ canceled: true, filePaths: [] }); });
  await page.locator('#mgChiaveCarica').click();
  await expect(page.locator('#mgChiaveEsito')).toHaveCount(0);
  await expect(avviso).toBeVisible();

  // 3. Un file che non è la chiave: il perché, e si riprova.
  const sbagliato = join(dir, 'lista.txt');
  writeFileSync(sbagliato, 'latte, pane, uova');
  await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, sbagliato);
  await page.locator('#mgChiaveCarica').click();
  await expect(page.locator('#mgChiaveEsito')).toContainText('non c’è una chiave privata dei feedback');
  await expect(page.locator('#mgChiaveEsito')).toHaveAttribute('data-kind', 'err');

  // 4. Il file giusto: gli stati si leggono e ogni segnalazione va nella sua scheda.
  await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, file);
  const t0 = Date.now();
  await page.locator('#mgChiaveCarica').click();
  await expect(avviso).toBeHidden({ timeout: 20_000 });
  const ms = Date.now() - t0;
  test.info().annotations.push({ type: 'misura', description: `chiave caricata e lista riletta in ${ms} ms` });
  expect(await testoScheda(page, 'inbox')).toBe('Ricevuti (2)');
  expect(await testoScheda(page, 'queue')).toBe('Fila (6)');
  expect(await testoScheda(page, 'archived')).toBe('Archiviati (6)');
  await page.screenshot({ path: 'tests/.shots/manage-chiave-caricata.png' });

  // 5. La chiave sta solo cifrata nel suo file: non in storage.json, non in nessun messaggio verso la pagina.
  const custodita = readFileSync(join(userData, 'chiave-feedback.bin'), 'utf8');
  expect(custodita).not.toContain(priv.slice(20, 80));
  const storage = await app.evaluate(async () => {
    await require('node:fs/promises').stat('.').catch(() => {});
    return JSON.stringify(await globalThis.chrome.storage.local.get(null));
  }).catch(() => '');
  expect(storage).not.toContain(priv.slice(20, 80));
  const suDisco = join(process.env.FILO_USER_DATA || userData, 'storage.json');
  if (existsSync(suDisco)) expect(readFileSync(suDisco, 'utf8')).not.toContain(priv.slice(20, 80));
  const verso = await app.evaluate(() => globalThis.__versoPagina.join('\n'));
  const risposte = (await page.evaluate(() => window.__risposte)).join('\n');
  for (const pezzo of [priv.slice(0, 40), priv.slice(40, 80), priv.slice(-40)]) {
    expect(verso).not.toContain(pezzo);
    expect(risposte).not.toContain(pezzo);
  }
  expect(risposte).toContain('"fonte":"file"');

  // 6. Al riavvio la ritrova: lo stato dice che c'è, dal file.
  const stato = await page.evaluate(() => window.filo.message({ type: 'feedback_chiave_stato' }));
  expect(stato).toEqual({ ok: true, presente: true, fonte: 'file', salvabile: true, motivo: '' });
});

test('#1042 — senza portachiavi di sistema la chiave non si salva, e l’avviso dice perché invece del tasto', async ({ app, openTab }) => {
  test.skip(conChiaveDiSviluppo, 'su questo computer c’è la chiave dello sviluppo: non è la Filo installata');
  const { pub } = chiavi();
  await fingi(app, { docs: documenti(sigillatore(pub)), pub });
  await app.evaluate(({ safeStorage }) => { safeStorage.getSelectedStorageBackend = () => 'basic_text'; });
  const page = await openTab(URL);
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady);
  await page.evaluate(() => window.__mgTest.whenReady());
  const avviso = page.locator('#mgNoSections');
  await expect(avviso).toContainText('portachiavi', { timeout: 30_000 });
  await expect(page.locator('#mgChiaveCarica')).toHaveCount(0);
  const r = await page.evaluate(() => window.filo.message({ type: 'feedback_chiave_carica' }));
  expect(r.ok).toBe(false);
  expect(r.error).toMatch(/portachiavi/);
  await page.screenshot({ path: 'tests/.shots/manage-chiave-senza-portachiavi.png' });
});

test('#1352 — «Accedi» dal riquadro di sola lettura: un accesso non riuscito dice perché e si riprova', async ({ app, openTab }) => {
  const { pub } = chiavi();
  await fingi(app, { docs: [], pub, admin: false });
  await app.evaluate(() => {
    const auth = globalThis.__filoAuth;
    globalThis.__accessi = 0;
    auth.signIn = async () => {
      globalThis.__accessi++;
      if (globalThis.__accessi === 1) throw Object.assign(new Error('fetch failed'), { code: 'rete' });
      globalThis.__admin = true;
      return { email: 'owner@example.com', name: 'Owner', picture: '' };
    };
    auth.isRemembered = () => true;
  });
  const page = await openTab(URL);
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady);
  await page.evaluate(() => window.__mgTest.whenReady());
  const banner = page.locator('#mgBanner');
  const accedi = page.locator('#mgSignIn');
  await expect(banner).toBeVisible();
  await expect(accedi).toHaveText('Accedi');

  await accedi.click();
  await expect(banner).toContainText('manca la connessione');
  await expect(banner).toHaveClass(/mg-banner-ko/);
  await expect(accedi).toHaveText('Riprova');
  await page.screenshot({ path: 'tests/.shots/manage-accesso-fallito.png' });

  await accedi.click();
  await expect(banner).toBeHidden({ timeout: 15_000 });
  expect(await app.evaluate(() => globalThis.__accessi)).toBe(2);
});
