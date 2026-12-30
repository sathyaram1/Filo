// #595 — il feedback dell'owner parte dall'app col suo token e la prova del
// mittente; quello di chiunque altro parte anonimo come prima. Il token si
// chiede alla spedizione e non finisce mai nel file della coda.
// Finti: la sessione admin (un token vero in uno spec non esiste) e la rete.

import { test, expect } from './fixtures/electron.mjs';

const SITO = { tab: { id: 1, url: 'https://esempio.it/pagina' }, url: 'https://esempio.it/pagina' };
const TOKEN = 'tok-owner-di-prova';

async function banco(app, { admin }) {
  await app.evaluate(async (_e, { admin, TOKEN }) => {
    const Module = process.getBuiltinModule('module');
    const path = process.getBuiltinModule('path');
    const req = Module.createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'));
    const ga = req('./auth/google-auth');
    globalThis.__banco = { inviati: [], tokenChiesti: 0, rete: false };
    ga.isAdmin = () => admin;
    ga.getIdToken = async () => { globalThis.__banco.tokenChiesti += 1; return TOKEN; };
    globalThis.SN_FEEDBACK.submit = async (payload, opts) => {
      globalThis.__banco.inviati.push({ clientId: payload.clientId, opts: opts || null });
      if (!globalThis.__banco.rete) throw new Error('timeout — rete assente (spec)');
      return { id: 'doc-spec', seq: 1, failed: [], ...(opts && opts.idToken ? { senderProof: 'admin' } : {}) };
    };
    // Dal riquadro dentro un sito il segno dell'installazione lo mette il main, non la pagina (#589.1).
    await globalThis.SN_STORAGE.setRaw('sn_feedback_client_id', 'abc123');
  }, { admin, TOKEN });
}

// `da`: il riquadro nello strato di Filo sopra un sito, lo stesso disegnato nel documento del sito, una pagina di Filo.
async function invia(app, submissionId, da = 'strato', text = 'Il pulsante non risponde') {
  return app.evaluate(async (_e, { submissionId, mittente, da, text }) => {
    const MSG = globalThis.SN_MSG.MSG;
    const wc = { _filoGestoUiAlle: Date.now() }; // il clic su «Invia»
    return globalThis.SN_HANDLE_MESSAGE({
      type: MSG.SUBMIT_FEEDBACK,
      payload: { submissionId, text: 'Il pulsante non risponde', images: [] },
    }, { ...mittente, wc, ...(da === 'strato' ? { strato: wc } : {}) });
  }, { submissionId, mittente: da === 'filo' ? { url: 'filo://newtab/' } : SITO, da });
}

const banco$ = (app) => app.evaluate(() => globalThis.__banco);

test('l’owner spedisce col token fresco e la coda su disco non lo contiene mai', async ({ app, shell }) => {
  void shell;
  await banco(app, { admin: true });
  const r = await invia(app, 'spec-owner-1');
  expect(r.ok, JSON.stringify(r)).toBe(true);

  // Primo tentativo senza rete: la voce resta in coda, persistita.
  await expect.poll(async () => (await banco$(app)).inviati.length, { timeout: 20_000 }).toBeGreaterThanOrEqual(1);
  const suDisco = await app.evaluate(async () => {
    const fs = process.getBuiltinModule('fs');
    const path = process.getBuiltinModule('path');
    // Il file si legge a scritture ferme: dopo un tempo fisso, sotto carico, poteva non esserci ancora (#1212).
    await globalThis.__filoStorage.whenSettled();
    const coda = await globalThis.SN_STORAGE.getRaw(globalThis.SN_CONST.STORAGE_KEYS.FEEDBACK_OUTBOX, []);
    const file = path.join(process.env.FILO_USER_DATA, 'storage.json');
    return { coda: JSON.stringify(coda), file: fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '' };
  });
  expect(suDisco.coda).toContain('spec-owner-1');
  expect(suDisco.coda).not.toContain('tok-owner');
  expect(suDisco.file).toContain('spec-owner-1');
  expect(suDisco.file).not.toContain('tok-owner');

  // Torna la rete: il ritentativo chiede un token nuovo e parte autenticato.
  await app.evaluate(() => { globalThis.__banco.rete = true; });
  await expect.poll(async () => (await banco$(app)).inviati.length, { timeout: 20_000 }).toBeGreaterThanOrEqual(2);
  const b = await banco$(app);
  const ultimo = b.inviati[b.inviati.length - 1];
  expect(ultimo.clientId).toBe('owner:abc123');
  // #912: con la prova o niente, mai il ripiego anonimo.
  expect(ultimo.opts).toEqual({ idToken: TOKEN, soloAdmin: true });
  expect(b.tokenChiesti).toBeGreaterThanOrEqual(2);
});

// #3790: una pagina che controlla il proprio processo può fingere il riquadro disegnato nel suo documento.
test('un invio partito dal documento di un sito non è mai firmato dall’owner; dallo strato e da una pagina di Filo sì', async ({ app, shell }) => {
  void shell;
  await banco(app, { admin: true });
  await app.evaluate(() => { globalThis.__banco.rete = true; });
  const attesi = { sito: 'abc123', strato: 'owner:abc123', filo: 'owner:abc123' };
  let n = 0;
  for (const [da, clientId] of Object.entries(attesi)) {
    const r = await invia(app, `spec-da-${da}`, da);
    expect(r.ok, `${da}: ${JSON.stringify(r)}`).toBe(true);
    n += 1;
    await expect.poll(async () => (await banco$(app)).inviati.length, { timeout: 20_000 }).toBe(n);
    expect((await banco$(app)).inviati[n - 1].clientId, da).toBe(clientId);
  }
});

// #3790: il titolo va in bacheca. L'email non arriva al modello che lo scrive, e se il modello la riporta non parte.
test('un’email scritta nel feedback non finisce nel titolo generato', async ({ app, shell }) => {
  void shell;
  await banco(app, { admin: false });
  await app.evaluate(() => {
    const path = process.getBuiltinModule('path');
    const req = process.getBuiltinModule('module').createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'));
    const { Gate } = req('./services/impostazioniEffettive');
    const orig = Gate.text.bind(Gate);
    Gate.text = async (a) => {
      if (a.action !== globalThis.SN_CONST.ACTIONS.FEEDBACK_TITLE) return orig(a);
      globalThis.__banco.chiesto = JSON.stringify(a.messages);
      return 'Non parte la posta a mario.bianchi@esempio.it';
    };
    const invia = globalThis.SN_FEEDBACK.submit;
    globalThis.SN_FEEDBACK.submit = (p, o) => { globalThis.__banco.titolo = p.name; return invia(p, o); };
    globalThis.__banco.rete = true;
  });
  const r = await invia(app, 'spec-titolo', 'strato', 'Non riesco a scrivere a mario.bianchi@esempio.it');
  expect(r.ok, JSON.stringify(r)).toBe(true);
  await expect.poll(async () => (await banco$(app)).titolo || '', { timeout: 20_000 }).toMatch(/^Non parte la posta a /);
  const b = await banco$(app);
  expect(b.titolo).not.toContain('bianchi');
  expect(b.chiesto).toContain('Non riesco a scrivere a');
  expect(b.chiesto).not.toContain('bianchi');
});

test('chi non è l’owner spedisce anonimo come prima, senza che si chieda un token', async ({ app, shell }) => {
  void shell;
  await banco(app, { admin: false });
  await app.evaluate(() => { globalThis.__banco.rete = true; });
  const r = await invia(app, 'spec-utente-1');
  expect(r.ok, JSON.stringify(r)).toBe(true);
  await expect.poll(async () => (await banco$(app)).inviati.length, { timeout: 20_000 }).toBe(1);
  const b = await banco$(app);
  expect(b.inviati[0].clientId).toBe('abc123');
  expect(b.inviati[0].opts).toBeNull();
  expect(b.tokenChiesti).toBe(0);
});

// #912: senza accesso valido la voce dell'owner non parte da anonima: aspetta, la cornice lo dice, e parte con la prova
// quando l'owner rientra, dall'accesso vero col solo dialogo di Google finto (#1212: non al giro del backoff).
test('l’owner senza accesso aspetta invece di partire da utente, e parte con la prova quando l’accesso torna', async ({ app, shell, avvisi }) => {
  // Si manda da una finestra già aperta, come fa l'owner: con la cornice ancora in caricamento l'avviso aspettava il
  // giro dopo del backoff, e con la macchina carica non arrivava in tempo (#1212).
  await shell.waitForLoadState('load');
  await banco(app, { admin: true });
  await app.evaluate(() => {
    const Module = process.getBuiltinModule('module');
    const path = process.getBuiltinModule('path');
    const ga = Module.createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'))('./auth/google-auth');
    globalThis.__banco.rete = true;
    globalThis.__banco.token = '';
    ga.getIdToken = async () => { globalThis.__banco.tokenChiesti += 1; return globalThis.__banco.token; };
  });
  const r = await invia(app, 'spec-owner-attesa');
  expect(r.ok, JSON.stringify(r)).toBe(true);
  await expect.poll(async () => (await banco$(app)).tokenChiesti, { timeout: 20_000 }).toBeGreaterThanOrEqual(1);
  const vista = await avvisi();
  // La vista degli avvisi nasce, carica e disegna quando la macchina glielo lascia fare: la ferma il tetto del test.
  await expect(vista.locator('.shell-notif-msg', { hasText: 'aspetta il tuo accesso' }).first()).toBeVisible({ timeout: 0 });
  expect((await banco$(app)).inviati).toEqual([]);

  const rientro = await app.evaluate(async (_e, t) => {
    const Module = process.getBuiltinModule('module');
    const path = process.getBuiltinModule('path');
    const ga = Module.createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'))('./auth/google-auth');
    ga.signIn = async () => { globalThis.__banco.token = t; return { email: 'owner@example.invalid', name: 'Owner' }; };
    return globalThis.SN_HANDLE_MESSAGE({ type: globalThis.SN_MSG.MSG.AUTH_SIGNIN }, { url: 'filo://newtab/' });
  }, TOKEN);
  expect(rientro.ok, JSON.stringify(rientro)).toBe(true);
  await expect.poll(async () => (await banco$(app)).inviati.length).toBe(1);
  const b = await banco$(app);
  expect(b.inviati[0].clientId).toBe('owner:abc123');
  expect(b.inviati[0].opts).toEqual({ idToken: TOKEN, soloAdmin: true });
});
