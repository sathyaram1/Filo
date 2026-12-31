// #2249 — l'owner legge e cambia le impostazioni di Gestione dalla chat: il riquadro mostra il valore di adesso e quello
// nuovo, il sì lo scrive sul server, la pagina aperta si aggiorna senza togliere quello che si sta scrivendo, «annulla»
// lo rimette. Il modello, le callable e Firestore sono finti (gestioneServer.mjs); il resto è l'app vera.

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from './fixtures/electron.mjs';
import { GESTIONE } from './helpers/gestione.mjs';
import { serverDiGestione, entraOwner } from './helpers/gestioneServer.mjs';
import { home, modelloFinto, chiamateAlModello, chiedi } from './helpers/chatFinta.mjs';
import { clickConfirm, confirmState, confirmText, fillConfirmInput, scrollConfirmToEnd, CONFIRM_HOST } from './helpers/confirm.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots', 'gestione-da-chat');
const ISTRUZIONI = 'Testo di partenza delle istruzioni.';
const DOCS = {
  'config/credits': {
    limiteSettimanaleUsd: 11, sogliaLeggeraPct: 90, postiMassimi: 25, giorniPostoAttivo: 14, giorniPostoMaiUsato: 1, postiNuoviPerRete: 3, sogliaFrenoComunePct: 10,
    invitesMaxUses: 3, moltiplicatore: 3, margineFinitoUsd: 5, chiaviAnthropic: [{ rinnovoGiorno: 13, importoUsd: 200 }], ripiegoPagamento: true,
  },
  'config/automation': { enabled: false, routinesEnabled: true },
  'config/routines': { routinesEnabled: true, fixInstructions: ISTRUZIONI, cap2: 3, cap1: 1 },
  'config/supportModels': { judge1: 'alfa' },
  'config/models': {
    modelRegistry: { alfa: { provider: 'openrouter', model: 'deepseek/deepseek-v4-pro' }, beta: { provider: 'openrouter', model: 'deepseek/deepseek-v4-flash' } },
    models: { filo_chat: 'alfa', explain: 'alfa' },
  },
};

let s;
test.beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true });
  s = await serverDiGestione();
});
test.afterAll(async () => { await s.chiudi(); });
test.beforeEach(() => { s.azzera(DOCS); });

const chiamata = (argomenti, id = 'g1') => ({ toolCalls: [{ id, name: 'impostazioni', arguments: JSON.stringify(argomenti) }] });
const imposta = (chiave, valore, id) => chiamata({ azione: 'gestione_imposta', chiave, valore }, id);
const ultimaRichiesta = async (app) => JSON.stringify((await chiamateAlModello(app)).at(-1));
const scritto = (doc, campo) => s.patch.filter((p) => p.doc === doc && campo in p.valori).at(-1)?.valori[campo];

async function cambiaDallaChat(app, page, chiave, valore, atteso) {
  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  await modelloFinto(app, [imposta(chiave, valore), { text: `Fatto: ${chiave}.` }]);
  await chiedi(page, `cambia ${chiave}`);
  await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain(atteso);
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'ok');
  await expect(page.locator('.dash-bubble-filo', { hasText: `Fatto: ${chiave}.` })).toBeVisible({ timeout: 15_000 });
}

test('«alza il tetto elargibile a 15»: il riquadro dice adesso e dopo, il sì lo scrive e Gestione aperta lo mostra, annulla lo rimette', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await entraOwner(app, s.base);
  const gestione = await openTab(`${GESTIONE}#utenti`);
  await expect(gestione.locator('#knob-limiteSettimanaleUsd')).toHaveValue('11', { timeout: 15_000 });
  await shell.locator('.tab').first().click();
  await modelloFinto(app, [imposta('tetto elargibile', '15 dollari', 'g1'), { text: 'Va bene, resta com\'è.' }]);

  const t0 = Date.now();
  await chiedi(page, 'alza il tetto elargibile a 15 dollari');
  await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain('Limite settimanale → 15 $');
  console.log(`[misura] dalla richiesta al riquadro, senza il tempo del modello: ${Date.now() - t0} ms`);
  const testo = await confirmText(page);
  expect(testo).toContain('Adesso: 11 $');
  expect(testo).toContain('Il tetto elargibile dei crediti non c\'è più');
  expect((await confirmState(page)).hasInput, 'un clic basta').toBe(false);
  await page.screenshot({ path: join(SHOTS, 'riquadro-chiaro.png') });

  await clickConfirm(page, 'cancel');
  await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
  expect(s.patch, 'un no non scrive niente').toEqual([]);

  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  await modelloFinto(app, [imposta('limiteSettimanaleUsd', 15, 'g2'), { text: 'Ho portato il limite settimanale a 15 $.' }]);
  await chiedi(page, 'anzi sì, mettilo a 15');
  await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain('15 $');
  await scrollConfirmToEnd(page);
  const t1 = Date.now();
  await clickConfirm(page, 'ok');
  await expect.poll(() => s.patch.length, { timeout: 10_000 }).toBe(1);
  expect(s.patch[0]).toEqual({ doc: 'config/credits', valori: { limiteSettimanaleUsd: 15 } });
  await expect(gestione.locator('#knob-limiteSettimanaleUsd')).toHaveValue('15', { timeout: 10_000 });
  console.log(`[misura] dal sì alla pagina Gestione aggiornata: ${Date.now() - t1} ms`);
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Ho portato il limite' })).toBeVisible({ timeout: 10_000 });
  expect(await ultimaRichiesta(app)).toMatch(/Limite settimanale, da 11 \$ a 15 \$/);
  await page.screenshot({ path: join(SHOTS, 'fatto-chiaro.png') });

  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  await modelloFinto(app, [{ toolCalls: [{ id: 'u1', name: 'filo', arguments: '{"azione":"annulla"}' }] }, { text: 'Rimesso a 11 $.' }]);
  await chiedi(page, 'annulla');
  await page.locator('.dash-action-btn', { hasText: 'Rimettere com\'era' }).click({ timeout: 15_000 });
  expect(await confirmText(page)).toMatch(/Gestione, Limite settimanale:[\s\S]*11 \$[\s\S]*15 \$/);
  await page.screenshot({ path: join(SHOTS, 'annulla-chiaro.png') });
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'ok');
  await expect(gestione.locator('#knob-limiteSettimanaleUsd')).toHaveValue('11', { timeout: 10_000 });
  expect(s.patch[1].valori).toEqual({ limiteSettimanaleUsd: 11 });
});

test('nel blocco di attività le righe di Gestione dicono cosa è letto e cosa è cambiato, col disegno di Filo', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await entraOwner(app, s.base);
  await modelloFinto(app, [
    chiamata({ azione: 'gestione_leggi', cerca: 'posti massimi' }, 'l1'),
    imposta('limiteSettimanaleUsd', 15),
    { text: 'Fatto.' },
  ]);
  await chiedi(page, 'leggi i posti massimi e metti il limite settimanale a 15');
  await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain('15 $');
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'ok');
  for (const testo of [/Leggo le impostazioni di Gestione/, /Cambiato · .*Limite settimanale: 11 \$ → 15 \$/]) {
    const riga = page.locator('.dash-activity-row', { hasText: testo });
    await expect(riga).toHaveCount(1, { timeout: 15_000 });
    await expect(riga.locator('.dash-activity-row-icon svg')).toHaveCount(1);
    await expect(riga).not.toContainText('⚙');
  }
});

test('accendere l\'approvazione automatica vuole la parola «conferma»; leggere dà al modello i valori veri', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await entraOwner(app, s.base);
  await page.evaluate(() => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: 'dark' } }));
  await modelloFinto(app, [
    chiamata({ azione: 'gestione_leggi', cerca: 'posti massimi' }, 'l1'),
    { text: 'I posti massimi sono 25.' },
    imposta('Modalità automatica', 'accesa'),
    { text: 'Accesa.' },
  ]);
  await chiedi(page, 'quanti posti massimi ci sono?');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'sono 25' })).toBeVisible({ timeout: 15_000 });
  expect(await ultimaRichiesta(app)).toMatch(/\[postiMassimi\] Posti massimi: 25/);
  await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);

  await chiedi(page, 'accendi la modalità automatica');
  await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain('Modalità automatica → acceso');
  expect((await confirmState(page)).hasInput).toBe(true);
  await page.screenshot({ path: join(SHOTS, 'riquadro-conferma-scuro.png') });
  await fillConfirmInput(page, 'conferma');
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'danger');
  await expect.poll(() => scritto('config/automation', 'enabled'), { timeout: 10_000 }).toBe(true);
});

test('ogni impostazione che la chat conosce si legge dal server vero dei gestori: nessuna resta «non letto»', async ({ app }) => {
  await home(app);
  await entraOwner(app, s.base);
  const lette = await app.evaluate(async () => {
    const { voci } = await globalThis.__reqMain('./services/gestioneDaChat').leggi('');
    return voci.map((v) => ({ chiave: v.voce.chiave, letto: v.valore !== undefined, perche: v.perche }));
  });
  expect(lette.length).toBeGreaterThan(150);
  expect(lette.filter((v) => !v.letto)).toEqual([]);
});

test('il modello predefinito di una funzione si cambia dalla chat: Gestione aperta lo mostra, tiene le modifiche a metà, e «Salva» non riporta indietro niente', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const page = await home(app);
  await entraOwner(app, s.base);
  const g = await openTab(`${GESTIONE}#predefiniti`);
  const catena = (azione) => g.locator(`#modelsGrid > div:has(.mg-leggera-scelta[data-action="${azione}"]) .sn-chain-input`).first();
  await expect(catena('filo_chat')).toHaveValue('alfa', { timeout: 15_000 });
  await catena('explain').fill('beta');
  await g.locator('#lunghezzaTesti').fill('9000');
  await shell.locator('.tab').first().click();

  await modelloFinto(app, [chiamata({ azione: 'gestione_leggi', cerca: 'modelli predefiniti' }), { text: 'Letti.' }]);
  await chiedi(page, 'che modello predefinito ha la chat, per tutti?');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Letti.' })).toBeVisible({ timeout: 15_000 });
  const letto = await ultimaRichiesta(app);
  expect(letto).toContain('manage.html#predefiniti');
  expect(letto).toMatch(/\[modello\.filo_chat\][^\n]*: alfa/);

  await cambiaDallaChat(app, page, 'modello.filo_chat', 'beta', '→ beta');
  expect(scritto('config/models', 'models')).toMatchObject({ filo_chat: 'beta', explain: 'alfa' });
  await expect(catena('filo_chat')).toHaveValue('beta', { timeout: 10_000 });
  await expect(catena('explain')).toHaveValue('beta');
  await expect(g.locator('#lunghezzaTesti')).toHaveValue('9000');
  await cambiaDallaChat(app, page, 'lunghezza.brevi', 3000, '→ 3');
  await expect(g.locator('#lunghezzaBrevi')).toHaveValue('3000', { timeout: 10_000 });

  await shell.locator('.tab').nth(1).click();
  await g.locator('#saveBtn').click();
  await expect.poll(() => scritto('config/models', 'lunghezzaRisposte'), { timeout: 10_000 }).toEqual({ testi: 9000, brevi: 3000 });
  expect(scritto('config/models', 'models')).toMatchObject({ filo_chat: 'beta', explain: 'beta' });
});

test('un modello dei giudici cambiato dalla chat arriva in Automazioni aperta, accanto a uno slot che si sta scrivendo', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await home(app);
  await entraOwner(app, s.base);
  const g = await openTab(`${GESTIONE}#automation`);
  const slot = (nome) => g.locator(`#mgSmChain-${nome} .sn-chain-input`).first();
  await expect(slot('judge1')).toHaveValue('alfa', { timeout: 15_000 });
  await slot('judge2').fill('in scrittura');
  await app.evaluate(async () => {
    const G = globalThis.SN_IMPOSTAZIONI_GESTIONE;
    const voce = G.voci().find((v) => v.chiave === 'giudice.judge1');
    const r = await globalThis.__reqMain('./services/gestioneDaChat').scrivi(voce, 'alfa', 'beta');
    if (!r.ok) throw new Error(r.errore);
  });
  await expect(slot('judge1')).toHaveValue('beta', { timeout: 10_000 });
  await expect(slot('judge2')).toHaveValue('in scrittura');
});

test('la soglia del conto Google messa e tolta dalla chat compare in Gestione aperta, nel campo e nella riga', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await entraOwner(app, s.base);
  const g = await openTab(`${GESTIONE}#automation`);
  await expect(g.locator('#mgGoogleRiga')).toContainText('senza soglia, nessun allarme', { timeout: 15_000 });
  await shell.locator('.tab').first().click();
  await cambiaDallaChat(app, page, 'soglia Google', '2,5 euro', 'Soglia Google, €/giorno → 2,5 €');
  expect(scritto('config/routines', 'googleSogliaGiorno')).toBe(2.5);
  await expect(g.locator('#mgGoogleSoglia')).toHaveValue('2,5', { timeout: 10_000 });
  await expect(g.locator('#mgGoogleRiga')).not.toContainText('senza soglia');
  await cambiaDallaChat(app, page, 'soglia del conto Google', 'togli', 'nessuna soglia, nessun allarme');
  await expect(g.locator('#mgGoogleSoglia')).toHaveValue('', { timeout: 10_000 });
  await expect(g.locator('#mgGoogleRiga')).toContainText('senza soglia, nessun allarme');
});

test('ogni scheda di Gestione aperta rilegge le sue impostazioni quando cambiano dalla chat, e non toglie quello che si sta scrivendo', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await home(app);
  await entraOwner(app, s.base);
  const gestione = await openTab(`${GESTIONE}#automation`);
  await expect(gestione.locator('#mgFixInstructions')).toHaveValue(ISTRUZIONI, { timeout: 15_000 });
  const annuncia = (scheda) => app.evaluate((_e, x) => {
    globalThis.__reqMain('./services/broadcast').broadcastToFiloPages({ type: globalThis.SN_MSG.MSG.GESTIONE_CAMBIATA, scheda: x });
  }, scheda);
  await gestione.evaluate(() => {
    const vero = window.filo.message;
    window.__lette = [];
    window.filo.message = (m) => { window.__lette.push(m.type); return vero.call(window.filo, m); };
  });
  const lette = () => gestione.evaluate(() => window.__lette);
  for (const [scheda, attese] of [
    ['stats', ['redteam_open_get', 'in_pausa_get']],
    ['crediti', ['routine_crediti_get']],
    ['automation', ['automation_get', 'automation_caps_get', 'automation_sessions_get', 'support_models_get', 'routine_chiusura_get', 'manutentore_recap_get']],
  ]) {
    await gestione.evaluate(() => { window.__lette = []; });
    await annuncia(scheda);
    for (const t of attese) await expect.poll(lette, { message: `${scheda}: ${t}`, timeout: 8_000 }).toContain(t);
  }

  // Una bozza in OGNI campo della scheda, anche in quelli che si aggiungeranno, col cursore altrove: il server cambia, le
  // bozze restano. Uno intatto, che segue il server, dice che la rilettura è arrivata.
  const quanti = await gestione.evaluate(() => {
    const campi = [...document.querySelectorAll('#panel-automation textarea, #panel-automation input')]
      .filter((e) => !e.disabled && e.id !== 'mgCap1' && !['checkbox', 'radio', 'button', 'submit', 'hidden'].includes(e.type));
    window.__bozze = campi.map((e, i) => {
      e.value = e.type === 'number' ? '6' : e.type === 'date' ? '2026-12-01' : e.type === 'datetime-local' ? '2026-12-01T10:00' : `bozza ${i}`;
      e.dispatchEvent(new Event('input', { bubbles: true }));
      return { e, valore: e.value, nome: e.id || `${e.dataset.classe || ''}.${e.dataset.campo || ''}${e.className}` };
    });
    return window.__bozze.length;
  });
  expect(quanti).toBeGreaterThan(20);
  Object.assign(s.documenti['config/routines'], { fixInstructions: 'altro testo', cap2: 2, cap1: 4, maxSessions: 3, riservatiTetto: 2, classiVerifica: { visibile: { cap2: 1 } } });
  Object.assign(s.documenti['config/supportModels'], { judge1: 'beta', judgeTimeoutMs: 40_000 });
  s.ordine = ['900'];
  await gestione.evaluate(() => { window.__lette = []; });
  await annuncia('automation');
  await expect(gestione.locator('#mgCap1'), 'un campo intatto segue il server').toHaveValue('4', { timeout: 8_000 });
  await expect.poll(lette, { timeout: 8_000 }).toContain('routine_chiusura_get');
  await gestione.waitForTimeout(500);
  expect(await gestione.evaluate(() => window.__bozze.filter((b) => !b.e.isConnected || b.e.value !== b.valore).map((b) => `${b.nome}: ${b.valore} → ${b.e.value}`))).toEqual([]);
});

test('un fornitore escluso dalla chat entra nella lista aperta in Gestione, accanto a uno che si sta aggiungendo lì', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await home(app);
  await entraOwner(app, s.base);
  const g = await openTab(`${GESTIONE}#predefiniti`);
  const nomi = () => g.locator('#excludedList .sn-excluded-name').evaluateAll((v) => v.map((x) => x.value));
  await expect.poll(async () => (await nomi()).length, { timeout: 15_000 }).toBeGreaterThan(1);
  const prima = await nomi();
  await g.locator('#addExcludedRow').click();
  await g.locator('#excludedList .sn-excluded-name').last().fill('Aggiunto Qui');
  await app.evaluate(async (_e, lista) => {
    const voce = globalThis.SN_IMPOSTAZIONI_GESTIONE.voci().find((v) => v.chiave === 'fornitoriEsclusi');
    const r = await globalThis.__reqMain('./services/gestioneDaChat').scrivi(voce, lista, [...lista.slice(1), 'Aggiunto In Chat']);
    if (!r.ok) throw new Error(r.errore);
  }, prima);
  await expect.poll(nomi, { timeout: 10_000 }).toEqual([...prima.slice(1), 'Aggiunto Qui', 'Aggiunto In Chat']);
  await g.locator('#saveBtn').click();
  await expect.poll(() => scritto('config/models', 'excludedProviders'), { timeout: 10_000 }).toEqual([...prima.slice(1), 'Aggiunto Qui', 'Aggiunto In Chat']);
});

test('la bozza in Automazioni resta dopo un cambio dalla chat, uscendo dal campo; «Salva» premuto con calma salva lei', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await entraOwner(app, s.base);
  const g = await openTab(`${GESTIONE}#automation`);
  const campo = g.locator('#mgFixInstructions');
  await expect(campo).toHaveValue(ISTRUZIONI, { timeout: 15_000 });
  await campo.click();
  await g.keyboard.press('Control+End');
  await g.keyboard.type(' E la mia bozza.');
  await shell.locator('.tab').first().click();
  await cambiaDallaChat(app, page, 'maxSessions', 5, 'Freno d\'emergenza → 5');
  await shell.locator('.tab').nth(1).click();
  await expect(g.locator('#mgMaxSessions')).toHaveValue('5', { timeout: 10_000 });
  await g.locator('#mgCap2').click();
  await expect(campo).toHaveValue(`${ISTRUZIONI} E la mia bozza.`);
  // La pressione è lenta di proposito: una rilettura arrivata in mezzo salvava il testo di prima.
  await g.locator('#mgFixInstructionsSave').click({ delay: 400 });
  await expect.poll(() => scritto('config/routines', 'fixInstructions'), { timeout: 8_000 }).toBe(`${ISTRUZIONI} E la mia bozza.`);
});

test('«tetto dell\'account A», che non c\'è, non propone di cambiare quello dell\'account B', async ({ app }) => {
  const page = await home(app);
  await entraOwner(app, s.base);
  await modelloFinto(app, [imposta('tetto dell\'account A', 80), { text: 'Quale intendi?' }]);
  await chiedi(page, 'metti all\'80% il tetto dell\'account A');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Quale intendi?' })).toBeVisible({ timeout: 15_000 });
  await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
  expect(s.patch).toEqual([]);
  expect(s.callable).toEqual([]);
});

test('riaccendere un automatismo col segno «annulla» chiede la parola, come dalla chat', async ({ app }) => {
  test.setTimeout(90_000);
  s.documenti['config/automation'].enabled = true;
  const page = await home(app);
  await entraOwner(app, s.base);
  await cambiaDallaChat(app, page, 'enabled', 'spento', 'Modalità automatica → spento');
  s.patch.length = 0;
  const annulla = page.locator('.dash-cambi-annulla', { hasText: 'annulla' }).first();
  // Il segno si apre passandoci sopra: qui conta cosa fa il bottone, non come ci si arriva.
  await annulla.evaluate((e) => e.click());
  await expect.poll(async () => !!(await confirmState(page))?.hasInput, { timeout: 10_000 }).toBe(true);
  await page.screenshot({ path: join(SHOTS, 'annulla-dal-segno.png') });
  expect(s.patch, 'niente si scrive prima della parola').toEqual([]);
  await fillConfirmInput(page, 'conferma');
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'danger');
  await expect.poll(() => scritto('config/automation', 'enabled'), { timeout: 10_000 }).toBe(true);
});

test('un numero mai impostato prima: «non si annulla» dice il motivo vero, non che era un segreto', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await entraOwner(app, s.base);
  await cambiaDallaChat(app, page, 'cap3', 4, 'livello 3) → 4');
  const stato = page.locator('.dash-cambi-stato', { hasText: 'non si annulla' });
  await expect(stato).toHaveCount(1, { timeout: 10_000 });
  const motivo = await stato.getAttribute('title');
  expect(motivo).not.toMatch(/segreto/);
  expect(motivo).toMatch(/non c.era/i);
});

test('chi non gestisce Filo: nessun riquadro, nessuna scrittura, e il modello sa perché', async ({ app }) => {
  const page = await home(app);
  await modelloFinto(app, [imposta('postiMassimi', 99), { text: 'Non posso: lo cambia solo chi gestisce Filo.' }]);
  await chiedi(page, 'porta i posti massimi a 99');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'solo chi gestisce Filo' })).toBeVisible({ timeout: 15_000 });
  await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
  expect(await ultimaRichiesta(app)).toMatch(/NON (cambiata|eseguita)[^"]*solo chi gestisce Filo/);
  expect(s.patch).toEqual([]);
});
