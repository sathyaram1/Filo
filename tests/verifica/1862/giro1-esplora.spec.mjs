// Verifica #1862 giro 1: esplorazione. Voto ritirato, posto dei pulsanti a finestra stretta, testo intero, elenco proprio.

import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import fs from 'node:fs';
import path from 'node:path';

const URL = 'filo://board/board.html';
const SHOTS = path.join(process.cwd(), 'tests', '.shots');
const BASE = { status: 'done', resolvedInVersion: '0.2.70', subSeq: 0, createdAt: '2026-06-20T10:00:00Z' };
const LUNGO = 'Quando chiudevi una scheda con un video in riproduzione il suono continuava per qualche secondo. '
  + 'Succedeva soprattutto con le schede aperte da un collegamento in una chat. '
  + 'Adesso il suono si ferma insieme alla scheda, anche se la chiudi dal tasto destro. '
  + 'Vale anche per le schede in incognito.';

async function apri(openTab, schede, risposte = {}) {
  const page = await openTab(URL);
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__boardTest && window.SN_MANAGE_REVIEW, null, { timeout: 15_000 });
  await page.evaluate((ris) => {
    const vero = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      const coda = msg && ris[msg.type];
      if (coda) return coda.length > 1 ? coda.shift() : coda[0];
      if (msg && msg.type === 'auth_status') return { ok: true, signedIn: true, uid: 'chi-vota' };
      return vero(msg);
    };
  }, risposte);
  await page.evaluate((s) => {
    window.__boardTest.setReleasedVersion('0.2.71');
    window.__boardTest.setSignedIn('chi-vota');
    window.__boardTest.setData(s);
  }, schede);
  await expect(page.locator('.bd-card').first()).toBeVisible({ timeout: 10_000 });
  return page;
}

const misura = (page, id) => page.locator(`.bd-card[data-id="${id}"]`).evaluate((card) => {
  const r = (el) => el.getBoundingClientRect();
  const t = r(card.querySelector('.bd-card-title'));
  const v = r(card.querySelector('.bd-vote'));
  const c = r(card);
  return { dallAlto: Math.round(v.top - c.top), daDestra: Math.round(c.right - v.right), largTitolo: Math.round(t.width), dopo: v.left >= t.right - 1 };
});

test('ritiro fallito senza frase del main: la scheda dice «non ritirato»', async ({ openTab }) => {
  const fix = { ...BASE, _id: 'fb-r', name: 'Condividi', seq: 91, votes: { 'chi-vota': { vote: 'broken', at: 'x', credibilitySnapshot: 1 } } };
  const page = await apri(openTab, [fix], { board_clear_vote: [{ ok: false }] });
  const card = page.locator('.bd-card').first();
  await card.locator('.bd-vote-broken').click();
  await expect(card.locator('.bd-card-msg')).toHaveText(/non è stato ritirato/, { timeout: 10_000 });
  await expect(card.locator('.bd-vote-broken')).toHaveAttribute('aria-pressed', 'true');
});

for (const larghezza of [1000, 560, 420]) {
  test(`pulsanti nello stesso posto a finestra larga ${larghezza}`, async ({ app, openTab }) => {
    await app.evaluate(({ BrowserWindow }, w) => { for (const x of BrowserWindow.getAllWindows()) if (x._filoTabs) x.setSize(w, 760); }, larghezza);
    const corta = { ...BASE, _id: 'c', name: 'Il tasto indietro torna alla pagina giusta.', seq: 801, votes: {} };
    const lunga = { ...BASE, _id: 'l', name: LUNGO, seq: 802, votes: {} };
    const parola = { ...BASE, _id: 'p', name: 'x'.repeat(300), seq: 803, votes: {} };
    const page = await apri(openTab, [corta, lunga, parola], { board_cast_vote: [{ ok: false, error: 'Non riesco a raggiungere il server: controlla la connessione e riprova.', code: 'offline' }] });
    await page.locator('.bd-card[data-id="l"] .bd-vote-works').click();
    await expect(page.locator('.bd-card[data-id="l"] .bd-card-msg')).toBeVisible({ timeout: 10_000 });
    const m = { c: await misura(page, 'c'), l: await misura(page, 'l'), p: await misura(page, 'p') };
    console.log(larghezza, JSON.stringify(m));
    fs.mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: path.join(SHOTS, `v1862-posto-${larghezza}.png`) });
    for (const k of ['l', 'p']) {
      expect(Math.abs(m[k].dallAlto - m.c.dallAlto), JSON.stringify(m)).toBeLessThanOrEqual(1);
      expect(Math.abs(m[k].daDestra - m.c.daDestra), JSON.stringify(m)).toBeLessThanOrEqual(1);
      expect(m[k].dopo).toBe(true);
    }
  });
}

test('testo intero di una riga propria tagliata in alto: si apre dentro la finestra', async ({ app, openTab }) => {
  await app.evaluate(({ BrowserWindow }) => { for (const x of BrowserWindow.getAllWindows()) if (x._filoTabs) x.setSize(900, 540); });
  await app.evaluate(async (_e, lungo) => {
    for (let i = 0; i < 4; i++) {
      await globalThis.SN_SEGNALAZIONI_MIE.registra({ id: `m${i}`, feedbackId: `m${i}`, testo: (lungo + ' ').repeat(i === 0 ? 6 : 1), stato: 'inviata' });
    }
  }, LUNGO);
  const schede = Array.from({ length: 6 }, (_, i) => ({ ...BASE, _id: `s${i}`, name: LUNGO, seq: 900 + i, votes: {} }));
  const page = await apri(openTab, schede);
  await expect(page.locator('#bdMie .bd-mia')).toHaveCount(4, { timeout: 10_000 });
  const riga = page.locator('#bdMie .bd-mia').last();
  const titolo = riga.locator('.bd-mia-titolo');
  // La riga sta a cavallo del bordo alto.
  await titolo.evaluate((el) => { const r = el.getBoundingClientRect(); window.scrollBy(0, r.top - 6); });
  const b = await titolo.boundingBox();
  console.log('titolo', JSON.stringify(b));
  await page.mouse.move(b.x + 40, Math.max(1, b.y + b.height - 3));
  await page.waitForTimeout(1500);
  const tip = await page.evaluate(() => {
    const a = window.SN_SUGGERIMENTO && window.SN_SUGGERIMENTO.aperto && window.SN_SUGGERIMENTO.aperto();
    const host = [...document.querySelectorAll('body *')].find((n) => n.shadowRoot && n.shadowRoot.textContent.length > 100);
    const r = host ? host.getBoundingClientRect() : null;
    return { aperto: !!a, testo: a ? a.testo.slice(0, 40) : '', r: r && { top: r.top, bottom: r.bottom, h: r.height }, vh: innerHeight };
  });
  console.log('tip', JSON.stringify(tip));
  await page.screenshot({ path: path.join(SHOTS, 'v1862-testo-intero.png') });
  expect(tip.aperto).toBe(true);
  expect(tip.r.top).toBeGreaterThanOrEqual(0);
});

for (const togli of [false, true]) test(`chat: voce ${togli ? 'tolta' : 'tenuta'} nell'elenco e poi chiusa dal server, la home la annuncia?`, async ({ app }) => {
  const home = await aspettaFinestra(app, (w) => w.url().startsWith('filo://newtab'), 'home');
  await home.waitForFunction(() => window.__filoDashActions && window.__filoDashActions.ricompenseAvvio, null, { timeout: 0 });
  await app.evaluate(async (_e, togli) => {
    await globalThis.chrome.storage.local.set({ sn_feedback_client_id: 'installazione-x' });
    const fresh = globalThis.SN_CREDITS.freshState();
    fresh.lastAutoFeedbackBonusDate = globalThis.SN_CREDITS.dateKey();
    await globalThis.SN_CREDITS.writeState(fresh);
    await globalThis.SN_FEEDBACK_MINE.ricordaId('fbChat-1');
    await globalThis.SN_SEGNALAZIONI_MIE.registra({ id: 'fbChat-1', feedbackId: 'fbChat-1', testo: 'barra a schermo intero', titolo: 'Schermo intero', stato: 'inviata' });
    if (togli) await globalThis.SN_SEGNALAZIONI_MIE.togli('fbChat-1');
    const H = globalThis.SN_FEEDBACK_CLIENT_ID_HASH;
    const V = globalThis.SN_FEEDBACK_PUBLIC_VIEW;
    const adesso = new Date().toISOString();
    const scheda = { _id: 'fbChat-1', ...V.cardFor({ _id: 'fbChat-1', name: 'Schermo intero', text: 't', seq: 1400, subSeq: 0, status: 'done', priority: 2, resolvedInVersion: '0.2.300', createdAt: adesso, resolvedAt: adesso, userNote: 'ok', clientIdHash: await H.hashClientId('filo:chat') }) };
    globalThis.SN_FEEDBACK.getManyPublic = async (ids) => [scheda].filter((c) => (ids || []).includes(c._id));
    globalThis.SN_FEEDBACK.listPublic = async () => [scheda];
  }, togli);
  const r = await home.evaluate(() => window.filo.message({ type: 'get_feedback_rewards' }));
  console.log('rewards', JSON.stringify(r));
  expect(r.rewards.length).toBe(1);
});
