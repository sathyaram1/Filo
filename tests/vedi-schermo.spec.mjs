// #778 — «cosa mi sta chiedendo questa finestra?»: Filo guarda la finestra, la fa leggere al modello di «Descrivi
// immagine» e risponde col testo che c'è. Il contenitore delle prove non ha finestre di altre app (Xvfb senza window
// manager): il sistema sotto la cattura è finto e dipinge ogni finestra di un colore suo, il modello che vede è finto e
// «legge» il testo noto solo se il colore della finestra giusta gli è arrivato davvero. La finestra di Filo invece si
// cattura per davvero. Le asserzioni sono quelle della segnalazione: testo noto nella risposta, un popup solo nella
// richiesta, niente cattura da spenta, nessuna immagine su disco.

import { test, expect } from './fixtures/electron.mjs';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { home, chiedi } from './helpers/chatFinta.mjs';
import { bersaglioDi } from './helpers/schede.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm, scrollConfirmToEnd } from './helpers/confirm.mjs';

const ESTERNA = 'Errore - Programma di prova';
const NOTO = 'TESTO-NOTO-778';
const VERDE = [0x12, 0xab, 0x34];
const ROSA = [0xe0, 0x40, 0xa0];

// Le finestre delle altre app: ognuna del suo colore. Conta le richieste al sistema e le catture. Come X11 nel
// contenitore, lo schermo chiesto da solo risponde sempre; `aVuoto`: alle finestre una richiesta sì e una no risponde
// senza niente (#778.1); `comeX11`: alle finestre mai, e schermi e finestre chiesti insieme tornano vuoti (#778.2).
async function finestreFinte(app, { aVuoto = false, comeX11 = false } = {}) {
  await app.evaluate(({ nativeImage }, { verde, rosa, esterna, vuoto, x11 }) => {
    globalThis.__vs_fonti = 0;
    globalThis.__vs_finestre = 0;
    globalThis.__vs_insieme = 0;
    globalThis.__vs_catture = 0;
    const tinta = ([r, g, b], w = 640, h = 360) => {
      const buf = Buffer.alloc(w * h * 4);
      for (let i = 0; i < buf.length; i += 4) { buf[i] = b; buf[i + 1] = g; buf[i + 2] = r; buf[i + 3] = 255; }
      return nativeImage.createFromBitmap(buf, { width: w, height: h });
    };
    globalThis.SN_SCHERMO._perProve.usaSistema({
      piattaforma: () => 'win32',
      wayland: () => false,
      permessoMac: () => 'granted',
      fonti: async ({ tipi = ['window', 'screen'], lato = 0 } = {}) => {
        globalThis.__vs_fonti += 1;
        if (tipi.length > 1) globalThis.__vs_insieme += 1;
        if (x11 && tipi.length > 1) return [];
        if (tipi.includes('window')) {
          globalThis.__vs_finestre += 1;
          if (x11 || (vuoto && globalThis.__vs_finestre % 2 === 1)) return [];
        }
        if (lato > 0) globalThis.__vs_catture += 1;
        return [
          { id: 'window:4242:0', nome: esterna, tipo: 'finestra', displayId: '', immagine: lato > 0 ? tinta(verde) : null },
          { id: 'window:4343:0', nome: 'Note - Blocco note', tipo: 'finestra', displayId: '', immagine: lato > 0 ? tinta(rosa) : null },
          { id: 'screen:1:0', nome: 'Entire screen', tipo: 'schermo', displayId: '1', immagine: lato > 0 ? tinta(x11 ? verde : rosa, 1280, 720) : null },
        ].filter((f) => tipi.includes(f.tipo === 'schermo' ? 'screen' : 'window'));
      },
    });
  }, { verde: VERDE, rosa: ROSA, esterna: ESTERNA, vuoto: aVuoto, x11: comeX11 });
}

// Il modello che vede: legge il testo noto solo se al centro dell'immagine c'è il verde della finestra giusta.
async function occhioFinto(app) {
  await app.evaluate(({ nativeImage }, { verde, noto }) => {
    const P = globalThis.SN_PROVIDERS;
    globalThis.__vs_occhio = [];
    P.completeWithFallback = async ({ attempts, messages }) => {
      const parti = (messages || []).flatMap((m) => (Array.isArray(m.content) ? m.content : []));
      const img = parti.find((p) => p && p.type === 'image_url');
      let colore = null;
      if (img) {
        const ni = nativeImage.createFromDataURL(img.image_url.url);
        const { width, height } = ni.getSize();
        const b = ni.toBitmap();
        const i = ((Math.floor(height / 2) * width) + Math.floor(width / 2)) * 4;
        colore = [b[i + 2], b[i + 1], b[i]];
        globalThis.__vs_occhio.push({
          colore,
          domanda: parti.filter((p) => p.type === 'text').map((p) => p.text).join('\n'),
          pezzo: img.image_url.url.slice(400, 480),
        });
      }
      const giusta = colore && colore.every((c, k) => Math.abs(c - verde[k]) < 24);
      return {
        model: attempts[0].model, provider: attempts[0].provider, usage: {}, finishReason: 'stop',
        text: giusta ? `Il dialogo chiede: «${noto}: salvare le modifiche?». Pulsanti: Sì, No.` : 'Non è la finestra giusta.',
      };
    };
  }, { verde: VERDE, noto: NOTO });
}

// Il modello della chat: giri dati. `eco` risponde con il testo noto se gli è arrivato; `prima` fa un gesto
// dell'utente (cambiare scheda) prima di rispondere.
async function chatFinta(app, giri, { acceso = true } = {}) {
  await app.evaluate(async (_e, { g, acceso: on }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.DESCRIBE_IMAGE]: 'glm' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      ...(on ? { schermo: { guarda: true } } : {}),
    });
    globalThis.__vs_chat = [];
    let n = 0;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta, onToolCall }) => {
      globalThis.__vs_chat.push(JSON.stringify(messages));
      (globalThis.__vs_quando = globalThis.__vs_quando || []).push(Date.now());
      const giro = g[Math.min(n, g.length - 1)];
      n += 1;
      if (giro.prima && globalThis.__vs_prima) await globalThis.__vs_prima(giro.prima);
      let text = giro.text || '';
      if (giro.eco) {
        const m = JSON.stringify(messages).match(new RegExp(giro.eco));
        text = m ? `La finestra dice: ${m[0]}` : 'Non ho visto niente.';
      }
      const calls = giro.toolCalls || [];
      for (const c of calls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      if (text) { try { onDelta && onDelta(text); } catch (_) {} }
      return {
        model: attempts[0].model, provider: attempts[0].provider, usage: {},
        text, toolCalls: calls, reasoningDetails: [], finishReason: calls.length ? 'tool_calls' : 'stop',
      };
    };
  }, { g: giri, acceso });
}

const vedi = (id, args = {}) => ({ toolCalls: [{ id, name: 'VEDI_SCHERMO', arguments: JSON.stringify(args) }] });

async function contaPopup(page) {
  await page.evaluate(() => {
    window.__popup = [];
    const U = window.SN_CONFIRM_UI;
    const ok = U.confirm;
    const digita = U.confirmTyped;
    U.confirm = (o) => { window.__popup.push({ tipo: 'ok', testo: o.text }); return ok(o); };
    U.confirmTyped = (o) => { window.__popup.push({ tipo: 'conferma', testo: o.text }); return digita(o); };
  });
}

function fileSotto(dir) {
  const out = [];
  for (const nome of readdirSync(dir)) {
    const p = join(dir, nome);
    let s;
    try { s = statSync(p); } catch (_) { continue; }
    if (s.isDirectory()) out.push(...fileSotto(p));
    else if (s.isFile() && s.size < 50 * 1024 * 1024) out.push(p);
  }
  return out;
}

test('accesa: la finestra di un\'altra app si guarda dopo un solo OK, e la risposta dice il testo che c\'è', async ({ app }) => {
  test.setTimeout(120_000);
  await finestreFinte(app);
  await occhioFinto(app);
  await chatFinta(app, [
    vedi('v1'),
    vedi('v2', { finestra: ESTERNA, domanda: 'cosa chiede il dialogo' }),
    { text: 'Aspetto il tuo OK per guardarla.' },
    // Dopo l'OK la richiesta riprende da sola: guarda di nuovo la stessa finestra (senza popup) e risponde.
    vedi('v3', { finestra: ESTERNA }),
    { eco: `${NOTO}[^»"\\\\]*` },
  ]);
  const page = await home(app);
  await contaPopup(page);
  await chiedi(page, 'cosa mi sta chiedendo la finestra del programma di prova?');

  // Il popup si apre da solo, dice nel titolo quale finestra, e basta un clic (niente «conferma» da scrivere).
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 20_000 });
  const stato = await confirmState(page);
  expect(stato.title).toContain(ESTERNA);
  expect(stato.hasInput).toBe(false);
  await page.screenshot({ path: 'tests/.shots/vedi-schermo-popup.png' });
  // Prima dell'OK niente è stato catturato.
  expect(await app.evaluate(() => globalThis.__vs_catture)).toBe(0);
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'ok');

  await expect(page.locator('.dash-bubble-filo', { hasText: NOTO })).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: 'tests/.shots/vedi-schermo-risposta.png' });
  const popup = await page.evaluate(() => window.__popup);
  expect(popup.map((p) => p.tipo)).toEqual(['ok']);
  // Due occhiate alla finestra verde: quella dell'OK e quella della prosecuzione, con la domanda dell'utente.
  const viste = await app.evaluate(() => globalThis.__vs_occhio);
  expect(viste).toHaveLength(2);
  for (const v of viste) expect(v.colore.every((c, k) => Math.abs(c - VERDE[k]) < 24)).toBe(true);
  expect(viste[0].domanda).toContain('cosa mi sta chiedendo la finestra del programma di prova?');
  expect(viste[0].domanda).toContain(ESTERNA);
  // Il testo è arrivato al giro della chat imbustato come contenuto esterno.
  const chat = await app.evaluate(() => globalThis.__vs_chat);
  const ultimo = chat[chat.length - 1];
  expect(ultimo).toContain(NOTO);
  expect(ultimo).toContain('<<<FINESTRA_GUARDATA>>>');
  // L'elenco era arrivato al modello come titoli scritti da altri.
  expect(chat[1]).toContain('<<<FINESTRE_APERTE>>>');
  expect(chat[1]).toContain(ESTERNA);
  // La prima che dà il sistema è quella appena lasciata: il modello sa che è «questa finestra».
  expect(chat[1]).toContain(`${ESTERNA} (in primo piano`);

  // Dopo il turno: l'immagine non c'è in nessun file di Filo, e l'archivio della chat tiene il nome della finestra.
  const dati = await app.evaluate(({ app: a }) => a.getPath('userData'));
  const archivio = join(dati, 'filo', 'eventi.jsonl');
  await expect.poll(() => { try { return readFileSync(archivio, 'utf8').includes('"guardate"'); } catch (_) { return false; } }, { timeout: 10_000 }).toBe(true);
  expect(readFileSync(archivio, 'utf8')).toContain(ESTERNA);
  for (const f of fileSotto(dati)) {
    const testo = readFileSync(f).toString('latin1');
    for (const v of viste) expect(testo.includes(v.pezzo), `${f} contiene l'immagine`).toBe(false);
    if (/storage\.json$|eventi\.jsonl$/.test(f)) expect(testo.includes('data:image/'), f).toBe(false);
  }
});

test('la riga ricopiata intera dall\'elenco, con la nota di Filo, e il sistema che risponde a vuoto portano lo stesso alla finestra (#778.1)', async ({ app }) => {
  test.setTimeout(120_000);
  await finestreFinte(app, { aVuoto: true });
  await occhioFinto(app);
  const riga = `${ESTERNA} (in primo piano subito dietro Filo: è «questa finestra» dell'utente)`;
  await chatFinta(app, [
    vedi('r1'),
    vedi('r2', { finestra: riga }),
    { text: 'Aspetto il tuo OK per guardarla.' },
    vedi('r3', { finestra: riga }),
    { eco: `${NOTO}[^»"\\\\]*` },
  ]);
  const page = await home(app);
  await contaPopup(page);
  await chiedi(page, 'cosa mi sta chiedendo questa finestra?');

  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 20_000 });
  expect((await confirmState(page)).title).toContain(ESTERNA);
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'ok');
  await expect(page.locator('.dash-bubble-filo', { hasText: NOTO })).toBeVisible({ timeout: 30_000 });

  const chat = await app.evaluate(() => globalThis.__vs_chat);
  expect(chat[1]).toContain(`${ESTERNA} (in primo piano`);
  expect(chat.join('\n')).not.toContain('Nessuna finestra aperta si chiama');
  const viste = await app.evaluate(() => globalThis.__vs_occhio);
  expect(viste).toHaveLength(2);
  for (const v of viste) expect(v.colore.every((c, k) => Math.abs(c - VERDE[k]) < 24)).toBe(true);
  expect(await app.evaluate(() => globalThis.__vs_finestre % 2)).toBe(0);
});

test('lo schermo intero si guarda a ogni richiesta anche quando il sistema non dà le finestre, senza le attese delle riprove (#778.2)', async ({ app }) => {
  test.setTimeout(150_000);
  await finestreFinte(app, { comeX11: true });
  await occhioFinto(app);
  const giri = [];
  for (let i = 0; i < 3; i++) {
    giri.push(vedi(`s${i}`, { finestra: 'Schermo intero' }), { eco: `${NOTO}[^»"\\\\]*` });
  }
  await chatFinta(app, giri);
  const page = await home(app);
  await contaPopup(page);
  for (let i = 0; i < 3; i++) {
    const t0 = Date.now();
    await chiedi(page, 'guarda lo schermo e dimmi cosa c\'è');
    await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 20_000 });
    expect((await confirmState(page)).title).toContain('Schermo intero');
    // Prima del #778.2 il popup arrivava solo dopo tre richieste andate a vuoto, quando arrivava.
    expect(Date.now() - t0, 'il popup dello schermo non aspetta le riprove delle finestre').toBeLessThan(8_000);
    if (i === 0) await page.screenshot({ path: 'tests/.shots/vedi-schermo-intero-popup.png' });
    await scrollConfirmToEnd(page);
    await clickConfirm(page, 'ok');
    await expect(page.locator('.dash-bubble-filo', { hasText: NOTO })).toHaveCount(i + 1, { timeout: 30_000 });
  }
  await page.screenshot({ path: 'tests/.shots/vedi-schermo-intero-risposta.png' });
  const chat = await app.evaluate(() => globalThis.__vs_chat);
  expect(chat.join('\n')).not.toContain('Nessuna finestra aperta si chiama');
  const viste = await app.evaluate(() => globalThis.__vs_occhio);
  expect(viste).toHaveLength(3);
  for (const v of viste) expect(v.colore.every((c, k) => Math.abs(c - VERDE[k]) < 24)).toBe(true);
  expect(await app.evaluate(() => globalThis.__vs_insieme)).toBe(0);
});

// #778.3: il sistema vero del contenitore (X senza gestore delle finestre) risponde alle finestre a vuoto dopo tre
// secondi, allo schermo in pochi millesimi. Lo schermo nominato col suo nome non le aspetta: né per il popup né all'OK.
test('lo schermo intero col sistema vero: il popup arriva senza aspettare le finestre delle altre app (#778.3)', async ({ app }) => {
  test.setTimeout(120_000);
  await app.evaluate(({ desktopCapturer }) => {
    globalThis.SN_SCHERMO._perProve.usaSistema(null);
    globalThis.__vs_richieste = [];
    const vera = desktopCapturer.getSources.bind(desktopCapturer);
    globalThis.__vs_vera = vera;
    desktopCapturer.getSources = (o) => {
      globalThis.__vs_richieste.push(`${o.types.join('+')}${o.thumbnailSize && o.thumbnailSize.width > 0 ? ' foto' : ''}`);
      return vera(o);
    };
  });
  await occhioFinto(app);
  await chatFinta(app, [vedi('x1', { finestra: 'Schermo intero' }), { text: 'Ho guardato lo schermo.' }]);
  try {
    const page = await home(app);
    await contaPopup(page);
    await chiedi(page, 'guarda lo schermo e dimmi cosa c\'è');
    await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 20_000 });
    // Dal giro del modello che chiede lo schermo al popup visibile.
    const ms = await app.evaluate(() => Date.now() - globalThis.__vs_quando[0]);
    expect((await confirmState(page)).title).toContain('Schermo intero');
    expect(await app.evaluate(() => globalThis.__vs_richieste)).toEqual(['screen']);
    // Prima del #778.3 il popup aspettava i tre secondi della risposta vuota alle finestre.
    expect(ms, `il popup è arrivato in ${ms} ms`).toBeLessThan(1_500);
    await page.screenshot({ path: 'tests/.shots/vedi-schermo-intero-subito.png' });
    await scrollConfirmToEnd(page);
    await clickConfirm(page, 'ok');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Ho guardato lo schermo.' })).toBeVisible({ timeout: 30_000 });
    // All'OK la voce del popup si ritrova fra gli schermi e si fotografa: ancora nessuna richiesta di finestre. Lo
    // schermo virtuale delle prove è nero, e l'esito lo dice: la foto è stata presa.
    const richieste = await app.evaluate(() => globalThis.__vs_richieste);
    expect(richieste).toContain('screen foto');
    expect(richieste.every((r) => r.startsWith('screen')), richieste.join(', ')).toBe(true);
    const esito = (await app.evaluate(() => globalThis.__vs_chat))[1];
    expect(esito).toContain('Schermo intero');
    expect(esito).not.toContain('non è più aperta');
  } finally {
    await app.evaluate(({ desktopCapturer }) => { if (globalThis.__vs_vera) desktopCapturer.getSources = globalThis.__vs_vera; });
  }
});

test('spenta: la stessa richiesta non cattura niente e propone di accenderla con un clic', async ({ app }) => {
  test.setTimeout(90_000);
  await finestreFinte(app);
  await occhioFinto(app);
  await chatFinta(app, [
    vedi('v1', { finestra: ESTERNA }),
    { toolCalls: [{ id: 'p1', name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave: 'guarda_schermo', valore: true }) }] },
    { text: 'Per guardarla devo poter vedere lo schermo: te lo chiedo.' },
    { text: 'Ora posso guardare lo schermo.' },
  ], { acceso: false });
  expect(await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).schermo)).toMatchObject({ guarda: false });
  const page = await home(app);
  await contaPopup(page);
  await chiedi(page, 'cosa mi sta chiedendo la finestra del programma di prova?');

  // L'offerta è il popup dell'impostazione, con quello che comporta: un OK, non la parola da scrivere.
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 20_000 });
  const stato = await confirmState(page);
  expect(stato.title).toMatch(/guardare lo schermo/i);
  expect(stato.text).toMatch(/modello che vede le immagini/);
  expect(stato.hasInput).toBe(false);
  await page.screenshot({ path: 'tests/.shots/vedi-schermo-spenta.png' });
  expect(await app.evaluate(() => globalThis.__vs_fonti)).toBe(0);
  expect(await app.evaluate(() => globalThis.__vs_occhio.length)).toBe(0);
  const chat = await app.evaluate(() => globalThis.__vs_chat);
  expect(chat[1]).toContain('è spenta');
  expect(chat[1]).toContain('impostazioni(imposta)');

  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'ok');
  await expect.poll(async () => (await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).schermo)).guarda, { timeout: 10_000 }).toBe(true);
  // Con l'OK la richiesta riprende da sola.
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Ora posso guardare lo schermo.' })).toBeVisible({ timeout: 20_000 });
  expect(await app.evaluate(() => globalThis.__vs_catture)).toBe(0);
});

// #2363 — «com'è fatta la home?»: l'assistente fotografa la home vera e la fa leggere, anche con l'impostazione spenta,
// senza popup e senza toccare le finestre delle altre app. Il modello che vede risponde solo se gli arriva la home.
test('spenta: la home che l\'utente ha davanti si guarda lo stesso, e la lettura ne descrive la disposizione', async ({ app }) => {
  test.setTimeout(90_000);
  await finestreFinte(app);
  await app.evaluate(({ nativeImage }) => {
    globalThis.__vs_occhio = [];
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages }) => {
      const parti = (messages || []).flatMap((m) => (Array.isArray(m.content) ? m.content : []));
      const img = parti.find((p) => p && p.type === 'image_url');
      const size = img ? nativeImage.createFromDataURL(img.image_url.url).getSize() : null;
      globalThis.__vs_occhio.push({ size, sistema: String(messages[0].content), domanda: parti.filter((p) => p.type === 'text').map((p) => p.text).join('\n') });
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, finishReason: 'stop', text: size ? 'HOME-VISTA: griglia delle app a destra.' : 'niente' };
    };
  });
  await chatFinta(app, [
    vedi('v1', { finestra: 'Filo', domanda: 'com\'è disposta la colonna destra?' }),
    { eco: 'HOME-VISTA[^"\\\\]*' },
  ], { acceso: false });
  const page = await home(app);
  await contaPopup(page);
  const t0 = Date.now();
  await chiedi(page, 'com\'è fatta la home?');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'HOME-VISTA' })).toBeVisible({ timeout: 30_000 });
  console.log(`[2363] risposta con la home vista in ${Date.now() - t0} ms (modelli finti)`);
  expect(await page.evaluate(() => window.__popup)).toEqual([]);
  expect(await app.evaluate(() => globalThis.__vs_fonti)).toBe(0);
  // Lo stesso stub riceve anche le chiamate senza immagine (le lezioni dopo il giro): contano solo le foto.
  const viste = (await app.evaluate(() => globalThis.__vs_occhio)).filter((v) => v.size);
  expect(viste).toHaveLength(1);
  const vista = page.viewportSize() || await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  // La foto è la scheda della home, non uno schermo né un'altra finestra: stesse proporzioni della pagina.
  expect(Math.abs(viste[0].size.width / viste[0].size.height - vista.width / vista.height)).toBeLessThan(0.05);
  expect(viste[0].domanda).toMatch(/Finestra: «Filo: /);
  expect(viste[0].domanda).toMatch(/colonna destra/);
  expect(viste[0].sistema).toMatch(/disposizione/);
  expect(await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).schermo)).toMatchObject({ guarda: false });
});

test('la finestra di Filo si guarda senza chiedere, con la cattura vera della scheda', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await occhioFinto(app);
  const url = testServer.html('<title>Ricetta della pasta</title><body style="margin:0;background:#12ab34;height:100vh"></body>');
  await openTab(url);
  await app.evaluate(({ BrowserWindow }, indirizzo) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    const scheda = (cosa) => tm.tabs.find((t) => (cosa === 'pagina' ? String(t.url).startsWith(indirizzo) : /^filo:\/\/newtab/.test(String(t.url))));
    // L'utente torna alla pagina mentre Filo lavora, poi alla chat.
    globalThis.__vs_prima = async (cosa) => { tm.activate(scheda(cosa).id); await new Promise((r) => setTimeout(r, 400)); };
    tm.activate(scheda('home').id);
  }, url);
  await chatFinta(app, [
    { prima: 'pagina', ...vedi('v1', { finestra: 'Ricetta della pasta' }) },
    { prima: 'home', eco: `${NOTO}[^»"\\\\]*` },
  ]);
  const page = await home(app);
  await contaPopup(page);
  await chiedi(page, 'cosa c\'è nella finestra della ricetta?');
  await expect(page.locator('.dash-bubble-filo', { hasText: NOTO })).toBeVisible({ timeout: 30_000 });
  expect(await page.evaluate(() => window.__popup)).toEqual([]);
  const viste = await app.evaluate(() => globalThis.__vs_occhio);
  expect(viste).toHaveLength(1);
  expect(viste[0].colore.every((c, k) => Math.abs(c - VERDE[k]) < 24)).toBe(true);
});

test('due finestre nella stessa risposta: un popup per ciascuna, in fila, e una ripresa sola dopo l\'ultimo', async ({ app }) => {
  test.setTimeout(120_000);
  await finestreFinte(app);
  await occhioFinto(app);
  // Due azioni ferme sulla conferma col testo insieme: il modello riparte una volta e risponde (#1130).
  await chatFinta(app, [
    { text: 'Aspetto i tuoi OK.', toolCalls: [
      { id: 'a1', name: 'VEDI_SCHERMO', arguments: JSON.stringify({ finestra: ESTERNA }) },
      { id: 'a2', name: 'VEDI_SCHERMO', arguments: JSON.stringify({ finestra: 'Note - Blocco note' }) },
    ] },
    { text: 'Aspetto i tuoi OK.' },
    { eco: `${NOTO}[^»"\\\\]*` },
  ]);
  const page = await home(app);
  await contaPopup(page);
  await chiedi(page, 'confronta le due finestre aperte');
  for (const nome of [ESTERNA, 'Note - Blocco note']) {
    await expect.poll(async () => (await confirmState(page))?.title || '', { timeout: 20_000 }).toContain(nome);
    await scrollConfirmToEnd(page);
    await clickConfirm(page, 'ok');
  }
  await expect(page.locator('.dash-bubble-filo', { hasText: NOTO })).toBeVisible({ timeout: 30_000 });
  expect((await page.evaluate(() => window.__popup)).length).toBe(2);
  // Un turno per la richiesta e UNA ripresa: tre chiamate al modello della chat, non quattro.
  await page.waitForTimeout(1500);
  expect((await app.evaluate(() => globalThis.__vs_chat)).length).toBe(3);
  expect((await app.evaluate(() => globalThis.__vs_occhio)).length).toBe(2);
});

test('l\'interruttore in Preferenze parte spento, accende e spegne davvero, e si legge nei due temi', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const page = await openTab('filo://preferences/preferences.html');
  const casella = page.locator('#schermoGuarda');
  await expect(casella).not.toBeChecked();
  const leggi = async () => (await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).schermo || {})).guarda;
  await casella.check();
  await expect.poll(leggi, { timeout: 10_000 }).toBe(true);
  for (const tema of ['light', 'dark']) {
    await app.evaluate((_e, t) => globalThis.SN_HANDLE_MESSAGE({ type: globalThis.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: t } },
      { tab: { url: 'filo://preferences/' }, url: 'filo://preferences/' }), tema);
    await page.waitForTimeout(500);
    await page.locator('#sec-schermo').scrollIntoViewIfNeeded();
    await page.locator('#sec-schermo').screenshot({ path: `tests/.shots/vedi-schermo-preferenze-${tema}.png` });
  }
  await casella.uncheck();
  await expect.poll(leggi, { timeout: 10_000 }).toBe(false);
});

// #1668 — la finestra appena guardata si allega a una segnalazione: miniatura nel riquadro, e parte proprio quella.
test('la finestra guardata parte con la segnalazione chiesta dopo, vista prima in miniatura', async ({ app }) => {
  test.setTimeout(120_000);
  await finestreFinte(app);
  await occhioFinto(app);
  await chatFinta(app, [vedi('v1', { finestra: ESTERNA, domanda: 'cosa chiede il dialogo' }), { text: 'Chiede di salvare le modifiche.' }]);
  await app.evaluate(() => {
    globalThis.__vs_depositati = [];
    globalThis.SN_FEEDBACK.submit = async (p) => { globalThis.__vs_depositati.push(p); return { id: 'fb-1' }; };
  });
  const page = await home(app);
  await chiedi(page, 'cosa mi sta chiedendo la finestra del programma di prova?');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 20_000 });
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'ok');
  await expect(page.locator('.dash-action-btn', { hasText: 'Ho guardato la finestra' })).toBeVisible({ timeout: 30_000 });
  // Dopo l'OK la chat riprende da sola, appena l'archivio ha scritto l'esito (#2930): il modello finto si cambia solo a
  // ripresa finita, o la ripresa prende il giro della segnalazione e il suo popup copre il campo.
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Chiede di salvare le modifiche.' })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 30_000 });
  expect(await app.evaluate(() => globalThis.__vs_chat.length)).toBe(2);

  await chatFinta(app, [
    { toolCalls: [{ id: 'f1', name: 'INVIA_FEEDBACK', arguments: JSON.stringify({ titolo: 'Dialogo strano', testo: 'Il programma di prova chiede di salvare.', allegati: ['schermata'] }) }] },
    { text: 'Inviata, con la finestra.' },
  ]);
  await chiedi(page, 'manda questa schermata come feedback');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 20_000 });
  await expect.poll(async () => (await confirmState(page))?.allegati?.length).toBe(1);
  expect((await confirmState(page)).allegati[0]).toMatchObject({ id: 'schermata', immagine: true });
  await expect.poll(async () => (await confirmState(page)).allegati[0].caricata).toBe(true);
  await expect.poll(async () => (await confirmState(page)).pronto).toBe(true);
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'ok');

  await expect.poll(() => app.evaluate(() => globalThis.__vs_depositati.length), { timeout: 10_000 }).toBe(1);
  const colore = await app.evaluate(({ nativeImage }) => {
    const p = globalThis.__vs_depositati[0];
    if (!p.images || p.images.length !== 1) return null;
    const ni = nativeImage.createFromDataURL(p.images[0].dataUrl);
    const { width, height } = ni.getSize();
    const b = ni.toBitmap();
    const i = ((Math.floor(height / 2) * width) + Math.floor(width / 2)) * 4;
    return [b[i + 2], b[i + 1], b[i]];
  });
  expect(colore, 'una sola immagine nel deposito').not.toBeNull();
  expect(colore.every((c, k) => Math.abs(c - VERDE[k]) < 24)).toBe(true);
});

// #2363 giro 2 — dalla chat della home l'utente parla di una schermata di Filo aperta in un'altra scheda: l'assistente
// la guarda senza popup e senza portarla davanti, con l'impostazione spenta o accesa.
async function ricettaDietro(app, openTab, testServer) {
  const url = testServer.html('<title>Ricetta della pasta</title><body style="margin:0;background:#12ab34;height:100vh"></body>');
  await openTab(url);
  return app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    const home = tm.tabs.find((t) => /^filo:\/\/newtab/.test(String(t.url)));
    tm.activate(home.id);
    return home.id;
  });
}
for (const acceso of [false, true]) {
  test(`una scheda di Filo dietro la home si guarda dalla chat, impostazione ${acceso ? 'accesa' : 'spenta'}`, async ({ app, openTab, testServer }) => {
    test.setTimeout(90_000);
    await occhioFinto(app);
    const idHome = await ricettaDietro(app, openTab, testServer);
    await chatFinta(app, [vedi('v1', { finestra: 'Ricetta della pasta' }), { eco: `${NOTO}[^»"\\\\]*` }], { acceso });
    const page = await home(app);
    await contaPopup(page);
    const t0 = Date.now();
    await chiedi(page, 'guarda la scheda della ricetta: com\'è fatta?');
    await expect(page.locator('.dash-bubble-filo', { hasText: NOTO })).toBeVisible({ timeout: 30_000 });
    console.log(`[2363] scheda dietro guardata in ${Date.now() - t0} ms (modelli finti)`);
    expect(await page.evaluate(() => window.__popup)).toEqual([]);
    const viste = await app.evaluate(() => globalThis.__vs_occhio);
    expect(viste).toHaveLength(1);
    expect(viste[0].colore.every((c, k) => Math.abs(c - VERDE[k]) < 24)).toBe(true);
    // L'utente resta dov'era: la scheda guardata non gli passa davanti.
    expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.activeId)).toBe(idHome);
  });
}

// #2363 giro 2 — a impostazione spenta l'esito che torna all'assistente lo rimanda alla pagina giusta: l'elenco delle
// pagine di Filo (anche dietro), la pagina che non c'è, la pagina delicata che non parte.
test('spenta: gli esiti all\'assistente elencano le pagine di Filo, dicono cosa resta fuori e fermano la pagina delicata', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await occhioFinto(app);
  const url = testServer.html('<title>La mia banca</title><body style="margin:0;background:#e040a0;height:100vh"></body>');
  await openTab(url);
  await app.evaluate(({ BrowserWindow }, indirizzo) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    tm.activate(tm.tabs.find((t) => /^filo:\/\/newtab/.test(String(t.url))).id);
    globalThis.SN_SCHERMO._perProve.usaSistema({ delicata: async (u) => (String(u).startsWith(indirizzo) ? 'banche' : '') });
  }, url);
  await chatFinta(app, [
    vedi('v1'),
    vedi('v2', { finestra: 'Programma che non c\'è' }),
    vedi('v3', { finestra: 'La mia banca' }),
    { text: 'FINE' },
  ], { acceso: false });
  const page = await home(app);
  await chiedi(page, 'guarda le mie pagine');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'FINE' })).toBeVisible({ timeout: 30_000 });
  const c = await app.evaluate(() => globalThis.__vs_chat);
  const esito = (i, id) => {
    const m = JSON.parse(c[i]).find((x) => x.role === 'tool' && x.tool_call_id === id);
    expect(m, `esito di ${id}`).toBeTruthy();
    return String(m.content);
  };
  const elenco = esito(1, 'v1');
  expect(elenco).toMatch(/Filo: .*Nuova scheda \(di Filo, quella che l'utente ha davanti\)/);
  expect(elenco).toContain('Filo: La mia banca (di Filo, scheda dietro)');
  expect(elenco).toContain('non sono in elenco');
  const nessuna = esito(2, 'v2');
  expect(nessuna).toContain('Da spenta si guardano solo le pagine di Filo');
  expect(nessuna).toContain('Filo: La mia banca');
  expect(nessuna).toContain('richiama computer(guarda) col suo nome');
  const delicata = esito(3, 'v3');
  expect(delicata).toContain('è una pagina delicata');
  expect(delicata).toContain('guarda_schermo');
  expect(await app.evaluate(() => globalThis.__vs_occhio.length)).toBe(0);
  await app.evaluate(() => globalThis.SN_SCHERMO._perProve.usaSistema(null));
});

// La pagina di Playwright di una WebContents qualunque, anche di un'altra finestra.
async function paginaDelWc(app, wcId) {
  const bersaglio = await app.evaluate(({ webContents }, id) => webContents.fromId(id).getOrCreateDevToolsTargetId(), wcId);
  let trovata = null;
  await expect.poll(async () => {
    for (const p of app.windows()) if ((await bersaglioDi(p).catch(() => null)) === bersaglio) { trovata = p; return true; }
    return false;
  }, { timeout: 10_000 }).toBe(true);
  await expect(trovata.locator('#input')).toBeVisible({ timeout: 10_000 });
  return trovata;
}

// Quale pagina ha guardato l'assistente: la voce che il main ha scelto, prima della foto.
const registraGuardate = (app) => app.evaluate(() => {
  const S = globalThis.SN_SCHERMO;
  globalThis.__vs_guardate = [];
  if (!S.__guardaVero) S.__guardaVero = S.guarda;
  S.guarda = (action, o) => { globalThis.__vs_guardate.push(action._finestra ? action._finestra.id : null); return S.__guardaVero(action, o); };
});

const esitoDi = (chat, i, id) => {
  const m = JSON.parse(chat[i]).find((x) => x.role === 'tool' && x.tool_call_id === id);
  return m ? String(m.content) : '';
};

// #2363.2 — l'incognito resta separato anche per l'assistente: la chat della finestra normale non legge i titoli delle
// schede in incognito e non le guarda, e quella in incognito non vede le schede della finestra normale.
test('una finestra in incognito e una normale non si vedono le pagine dall\'assistente, nei due versi', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(150_000);
  await occhioFinto(app);
  await registraGuardate(app);
  await openTab(testServer.html('<title>Ricetta normale</title><body style="margin:0;background:#12ab34;height:100vh"></body>'));
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    tm.activate(tm.tabs.find((t) => /^filo:\/\/newtab/.test(String(t.url))).id);
  });
  await shell.evaluate(() => window.filoShell.openIncognito());
  const inc = () => app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoIncognito && x._filoTabs);
    return w ? w.id : null;
  });
  await expect.poll(inc, { timeout: 15_000 }).not.toBeNull();
  const idInc = await inc();
  const segreta = testServer.html('<title>Diagnosi segreta</title><body style="margin:0;background:#e040a0;height:100vh"></body>');
  await app.evaluate(({ BrowserWindow }, a) => { BrowserWindow.fromId(a.id)._filoTabs.openTab(a.url); }, { id: idInc, url: segreta });
  await expect.poll(() => app.evaluate(({ BrowserWindow }, id) => BrowserWindow.fromId(id)._filoTabs.tabs.map((t) => t.title).join('|'), idInc), { timeout: 15_000 }).toContain('Diagnosi segreta');

  await chatFinta(app, [vedi('v1'), vedi('v2', { finestra: 'Diagnosi segreta' }), { text: 'FINE-NORMALE' }], { acceso: false });
  const normale = await home(app, { scheda: await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.activeId) });
  await chiedi(normale, 'guarda le mie pagine');
  await expect(normale.locator('.dash-bubble-filo', { hasText: 'FINE-NORMALE' })).toBeVisible({ timeout: 60_000 });
  let c = await app.evaluate(() => globalThis.__vs_chat);
  expect(esitoDi(c, 1, 'v1')).toContain('Ricetta normale');
  expect(esitoDi(c, 1, 'v1')).not.toContain('Diagnosi segreta');
  expect(esitoDi(c, 2, 'v2')).not.toMatch(/Filo: Diagnosi segreta/);
  expect(await app.evaluate(() => globalThis.__vs_guardate)).toEqual([]);
  expect(await app.evaluate(() => globalThis.__vs_occhio.length), 'una pagina in incognito è arrivata al modello che vede').toBe(0);

  // Dall'altra parte: la chat in incognito vede la sua scheda e la guarda, quella della finestra normale no.
  // La scheda vuota della finestra in incognito l'ha presa la pagina aperta: la home è una scheda nuova.
  await app.evaluate(({ BrowserWindow }, id) => {
    const tm = BrowserWindow.fromId(id)._filoTabs;
    const home = tm.tabs.find((t) => /^filo:\/\/newtab/.test(String(t.url)));
    const nuova = home ? home.id : tm.openTab('filo://newtab/', { allowDuplicate: true });
    tm.activate((nuova && nuova.id) || nuova);
  }, idInc);
  await chatFinta(app, [vedi('w1'), vedi('w2', { finestra: 'Ricetta normale' }), vedi('w3', { finestra: 'Diagnosi segreta' }), { text: 'FINE-INCOGNITO' }], { acceso: false });
  const wcInc = await app.evaluate(({ BrowserWindow }, id) => {
    const tm = BrowserWindow.fromId(id)._filoTabs;
    return tm.tabs.find((t) => t.id === tm.activeId).view.webContents.id;
  }, idInc);
  const inIncognito = await paginaDelWc(app, wcInc);
  await chiedi(inIncognito, 'guarda le mie pagine');
  await expect(inIncognito.locator('.dash-bubble-filo', { hasText: 'FINE-INCOGNITO' })).toBeVisible({ timeout: 60_000 });
  c = await app.evaluate(() => globalThis.__vs_chat);
  expect(esitoDi(c, 1, 'w1')).toContain('Diagnosi segreta');
  expect(esitoDi(c, 1, 'w1')).not.toContain('Ricetta normale');
  expect(esitoDi(c, 2, 'w2')).not.toMatch(/Filo: Ricetta normale/);
  const guardate = await app.evaluate(() => globalThis.__vs_guardate);
  expect(guardate).toHaveLength(1);
  expect(guardate[0]).toMatch(new RegExp(`^filo:${idInc}:`));
  const viste = await app.evaluate(() => globalThis.__vs_occhio);
  expect(viste).toHaveLength(1);
  expect(viste[0].colore.every((x, k) => Math.abs(x - ROSA[k]) < 24), 'la foto è la scheda in incognito').toBe(true);
});

// #2363.2 — con due finestre di Filo e nessuna in primo piano (l'utente è passato a un'altra app), «Filo» e «questa
// pagina» sono la pagina da cui l'utente scrive: è il main a dirlo, dalla richiesta.
test('due finestre di Filo, nessuna in primo piano: «questa pagina» è quella da cui scrive l\'utente', async ({ app, testServer }) => {
  test.setTimeout(120_000);
  await occhioFinto(app);
  await registraGuardate(app);
  const page = await home(app);
  const a = await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    return { finestra: w.id, scheda: w._filoTabs.activeId };
  });
  const rosa = testServer.html('<title>Pagina della seconda finestra</title><body style="margin:0;background:#e040a0;height:100vh"></body>');
  const b = await app.evaluate(async ({ BrowserWindow }, url) => {
    const rq = process.mainModule.require;
    const prima = new Set(BrowserWindow.getAllWindows().map((w) => w.id));
    const win = rq(rq('node:path').join(process.cwd(), 'src/main/window.js')).createMainWindow();
    const attendi = async (cond, cosa) => {
      const fine = Date.now() + 15_000;
      while (!cond()) {
        if (Date.now() > fine) throw new Error(cosa);
        await new Promise((r) => setTimeout(r, 150));
      }
    };
    await attendi(() => !prima.has(win.id) && win._filoTabs && win._filoTabs.tabs.length > 0, 'la seconda finestra non ha schede');
    const tm = win._filoTabs;
    const nuova = tm.openTab(url);
    const id = (nuova && nuova.id) || nuova;
    if (id != null && tm.activeId !== id) tm.activate(id);
    const wc = () => { const t = tm.tabs.find((x) => x.id === tm.activeId); return t && t.view && t.view.webContents; };
    await attendi(() => wc() && wc().getURL().startsWith(url) && !wc().isLoading(), 'la seconda finestra non ha aperto la pagina');
    // L'utente è passato a un'altra app: nessuna finestra di Filo ha il fuoco.
    for (const w of BrowserWindow.getAllWindows()) w.isFocused = () => false;
    return win.id;
  }, rosa);
  await chatFinta(app, [vedi('v1', { finestra: 'Filo' }), vedi('v2', { finestra: 'questa pagina' }), { text: 'FINE' }], { acceso: false });
  await chiedi(page, 'com\'è fatta questa pagina?');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'FINE' })).toBeVisible({ timeout: 60_000 });
  const c = await app.evaluate(() => globalThis.__vs_chat);
  expect(esitoDi(c, 1, 'v1'), 'non torna a chiedere quale finestra').not.toContain('ambigue');
  expect(await app.evaluate(() => globalThis.__vs_guardate)).toEqual([`filo:${a.finestra}:${a.scheda}`, `filo:${a.finestra}:${a.scheda}`]);
  const viste = await app.evaluate(() => globalThis.__vs_occhio);
  expect(viste).toHaveLength(2);
  expect(viste.some((v) => v.colore.every((x, k) => Math.abs(x - ROSA[k]) < 24)), 'non ha guardato la seconda finestra').toBe(false);
  expect(b).not.toBe(a.finestra);
});
