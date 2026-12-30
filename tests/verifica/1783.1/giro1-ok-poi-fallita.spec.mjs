// #1783.1 giro 1 — la richiesta rifatta coi passi dell'utente: OK nel popup, l'azione non va, «fatto?». Il caso della
// segnalazione (la finestra si è chiusa), più azioni nella stessa risposta, i messaggi dopo, la chat riaperta.

import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, chiamateAlModello, ripristina } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { clickConfirm, scrollConfirmToEnd, confirmText, fillConfirmInput, CONFIRM_HOST } from '../../helpers/confirm.mjs';

const testoDi = (m) => (typeof m.content === 'string' ? m.content : (m.content || []).map((p) => p.text || '').join('\n'));
const domandaDi = (ms) => testoDi(ms.filter((m) => m.role === 'user').at(-1));
const DATO = "L'utente ha dato l'OK dopo la tua risposta, ma non è successo";
const chiamate = async (app) => (await chiamateAlModello(app)).filter((ms) => !JSON.stringify(ms).includes('preparare la dashboard'));

async function manda(app, page, testo) {
  await expect(page.locator('#sendBtn')).toBeEnabled({ timeout: 10_000 });
  await page.waitForTimeout(800);
  const prima = (await chiamate(app)).length;
  await chiedi(page, testo);
  await expect.poll(async () => (await chiamate(app)).length, { timeout: 10_000 }).toBeGreaterThan(prima);
  const ultima = (await chiamate(app)).at(-1);
  expect(domandaDi(ultima)).toContain(testo);
  return ultima;
}
async function rompiInvio(app) {
  await app.evaluate(() => {
    globalThis.__submitVero = globalThis.SN_FEEDBACK.submit;
    globalThis.SN_FEEDBACK.submit = async () => { throw new Error('fetch failed'); };
    // La rilettura prima dell'invio chiama un modello: senza questo la chiave finta prende un 401 vero.
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts }) => ({ model: attempts[0].model, provider: attempts[0].provider, usage: {}, finishReason: 'stop', text: '{}' });
  });
}
async function rimetti(app) {
  await app.evaluate(() => { if (globalThis.__submitVero) globalThis.SN_FEEDBACK.submit = globalThis.__submitVero; });
  await ripristina(app);
}
const FEEDBACK = { id: 'f1', name: 'INVIA_FEEDBACK', arguments: '{"testo":"Il timer non suona.","titolo":"Timer muto"}' };

test('la finestra da guardare si chiude dopo l’OK: a «fatto?» il modello sa dell’OK e che non è riuscita', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await modelloFinto(app, [
    { toolCalls: [{ id: 'v1', name: 'VEDI_SCHERMO', arguments: '{"finestra":"Errore - Programma di prova"}' }] },
    { text: '' }, { text: 'Ok.' },
  ]);
  await app.evaluate(async ({ nativeImage }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({ schermo: { guarda: true }, models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.DESCRIBE_IMAGE]: 'glm' } });
    globalThis.__chiusa = false;
    const img = nativeImage.createFromBitmap(Buffer.alloc(64 * 64 * 4, 200), { width: 64, height: 64 });
    globalThis.SN_SCHERMO._perProve.usaSistema({
      piattaforma: () => 'win32', wayland: () => false, permessoMac: () => 'granted',
      fonti: async ({ tipi = ['window', 'screen'], lato = 0 } = {}) => [
        ...(globalThis.__chiusa ? [] : [{ id: 'window:4242:0', nome: 'Errore - Programma di prova', tipo: 'finestra', displayId: '', immagine: lato > 0 ? img : null }]),
        { id: 'window:4343:0', nome: 'Note', tipo: 'finestra', displayId: '', immagine: lato > 0 ? img : null },
        { id: 'screen:1:0', nome: 'Entire screen', tipo: 'schermo', displayId: '1', immagine: lato > 0 ? img : null },
      ].filter((f) => tipi.includes(f.tipo === 'schermo' ? 'screen' : 'window')),
    });
  });
  try {
    await chiedi(page, 'cosa mi chiede la finestra del programma di prova?');
    await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 20_000 });
    await app.evaluate(() => { globalThis.__chiusa = true; });
    await scrollConfirmToEnd(page);
    await clickConfirm(page, 'ok');
    await expect(page.locator('.dash-action-btn', { hasText: '✗' })).toBeVisible({ timeout: 20_000 });
    const d = domandaDi(await manda(app, page, 'fatto?'));
    expect(d).toContain(DATO);
    expect(d).toMatch(/NON riuscita: [^\n]*Programma di prova[^\n]*\(perché: /);
  } finally { await ripristina(app); }
});

test('due azioni nella stessa risposta, una riesce e una no: ognuna detta una volta, col suo esito, e i turni dopo non cambiano', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await rompiInvio(app);
  try {
    await livelloAutonomia(app, 'conservativo');
    await modelloFinto(app, [
      { toolCalls: [FEEDBACK, { id: 't1', name: 'ESEGUI_COMANDO', arguments: '{"comando":"mkdir -p /tmp/filo-verifica-17831"}' }] },
      { text: 'La cartella c’è.' }, { text: 'Ok.' },
    ]);
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true, shell: 'bash' } }));
    await chiedi(page, 'segnala il timer e crea la cartella');
    for (let i = 0; i < 2; i++) {
      // Il popup di un comando non si apre da solo: si preme il suo bottone.
      if (i) await page.locator('.dash-action-btn', { hasText: 'mkdir' }).last().click({ timeout: 10_000 });
      await expect.poll(() => confirmText(page), { timeout: 20_000 }).toMatch(i ? /mkdir/ : /timer/i);
      await scrollConfirmToEnd(page);
      await clickConfirm(page, 'ok');
    }
    await expect(page.locator('.dash-bubble-filo', { hasText: 'La cartella c’è.' }), 'dati gli OK, Filo riprende').toBeVisible({ timeout: 15_000 });
    const uno = await manda(app, page, 'fatto?');
    const d = domandaDi(uno);
    expect(d.split(DATO)).toHaveLength(2);
    const [riuscite, fallite] = d.split(DATO);
    expect(riuscite).toContain('ha CONFERMATO e il sistema ha eseguito');
    expect(riuscite).toContain('mkdir');
    expect(fallite.split('non è più in attesa')[0]).not.toContain('mkdir');
    expect(fallite).toMatch(/NON riuscita: [^\n]*rete/);
    const due = await manda(app, page, 'e allora?');
    expect(JSON.stringify(due).split(DATO), 'il fallimento si ripete nel turno dopo').toHaveLength(2);
    expect(domandaDi(due)).not.toContain(DATO);
  } finally { await rimetti(app); }
});

test('un pannello fallito e poi riprovato con successo: a «fatto?» il modello legge che è fatto, non il fallimento di prima', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await app.evaluate(async () => {
    const A = globalThis.SN_ARCHIVED_TABS;
    await A.archive({ url: 'https://archiviata-1.test/', title: 'Archiviata 1', closedAt: new Date().toISOString() });
    const vero = A.removeMany;
    let n = 0;
    A.removeMany = async (...a) => { n += 1; if (n === 1) throw new Error('disco pieno'); return vero.apply(A, a); };
  });
  try {
    await modelloFinto(app, [{ toolCalls: [{ id: 'a1', name: 'CANCELLA_ARCHIVIO', arguments: '{"tutto":true}' }] }, { text: 'Ecco l\'archivio.' }, { text: '' }, { text: '' }, { text: 'Ok.' }]);
    await chiedi(page, 'svuota l\'archivio');
    for (const chiamateDopo of [3, 4]) {
      await page.locator('.dash-delete-panel .dash-action-btn-danger').click({ timeout: 10_000 });
      await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
      await fillConfirmInput(page, 'conferma');
      await scrollConfirmToEnd(page);
      await clickConfirm(page, 'danger');
      await expect.poll(async () => (await chiamate(app)).length, { timeout: 10_000 }).toBe(chiamateDopo);
      await expect(page.locator('#sendBtn')).toBeEnabled({ timeout: 10_000 });
      await page.waitForTimeout(800);
    }
    const d = domandaDi(await manda(app, page, 'fatto?'));
    expect(d).toContain('ha CONFERMATO e il sistema ha eseguito');
    expect(d).not.toContain(DATO);
  } finally { await ripristina(app); }
});

for (const riavvio of [false, true]) {
  test(`chat riaperta${riavvio ? ' dopo un riavvio' : ''} con la conferma in sospeso: OK, non riesce, «fatto?»`, async ({ app }) => {
    test.setTimeout(90_000);
    const page = await home(app);
    await rompiInvio(app);
    try {
      await livelloAutonomia(app, 'conservativo');
      await modelloFinto(app, [{ toolCalls: [FEEDBACK] }, { text: '' }, { text: 'Ok.' }]);
      await chiedi(page, 'segnala che il timer non suona');
      await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
      const id = await app.evaluate(async () => (await globalThis.SN_FILO_CHATS.list()).find((c) => c.messages.some((m) => m.text === 'segnala che il timer non suona')).id);
      if (riavvio) await app.evaluate((_e, c) => globalThis.SN_CONTESTO_FILO.dimentica(c), id);
      await app.evaluate((_e, c) => globalThis.SN_CLOSE_FILO_CHAT(c), id);
      await page.goto(`filo://dashboard/dashboard.html?chat=${encodeURIComponent(id)}`);
      await page.locator('.dash-bubble-filo .dash-action-btn').last().click({ timeout: 10_000 });
      await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
      await scrollConfirmToEnd(page);
      await clickConfirm(page, 'ok');
      await expect(page.locator('.dash-action-btn', { hasText: '✗' })).toBeVisible({ timeout: 10_000 });
      await page.waitForTimeout(1500);
      const ms = await manda(app, page, 'fatto?');
      expect(ms.map(testoDi).join('\n')).toMatch(/(NON riuscita: |col pulsante di conferma: [^\n]*non riuscita: )[^\n]*rete/);
    } finally { await rimetti(app); }
  });
}
