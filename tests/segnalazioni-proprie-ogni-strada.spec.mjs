// #1338 — le segnalazioni mandate dalla chat e con «Ancora rotto?» sono proprie come quelle del riquadro: quando il
// server le chiude, «Le tue segnalazioni» in Bacheca passa a «risolta» e la home lo annuncia all'avvio, col premio
// del server se c'è un portafoglio. Partono con un'impronta che non è quella dell'installazione (filo:chat, uid:…),
// e la scheda pubblica la porta così. Finti: la rete (invio e schede pubbliche), l'accesso Google, il portafoglio.

import { test, expect, aspettaFinestra } from './fixtures/electron.mjs';
import { CONFIRM_HOST, clickConfirm } from './helpers/confirm.mjs';

const BACHECA = 'filo://board/board.html';
const UID = 'uid-1338';
const ORIGINALE = {
  _id: 'fb-condividi', name: 'Condividi non risponde', status: 'done', resolvedInVersion: '0.2.70',
  seq: 91, subSeq: 0, createdAt: '2026-06-20T10:00:00Z', votes: {},
};

// Rete e accesso finti: ogni invio riesce con un numero; la riapertura la fa il server (#1076), che la crea con
// l'impronta dell'installazione che ha il posto.
async function reteEAccesso(app) {
  await app.evaluate((_e, { uid, originale }) => {
    const M = process.getBuiltinModule('module');
    const k = Object.keys(M._cache).find((x) => /auth[\\/]google-auth\.js$/.test(x));
    const ga = M._cache[k].exports;
    ga.isSignedIn = () => true;
    ga.isAdmin = () => false;
    ga.getUid = async () => uid;
    ga.getIdToken = async () => 'token-finto-1338';
    ga.getProfile = () => ({ email: 'chi-segnala@example.com' });
    const anon = M._cache[Object.keys(M._cache).find((x) => /auth[\\/]anon-auth\.js$/.test(x))].exports;
    anon.getUid = async () => uid;
    anon.getIdToken = async () => 'token-installazione-1338';
    globalThis.__invii = [];
    let n = 1338;
    const FB = globalThis.SN_FEEDBACK;
    FB.submit = async (payload) => {
      const id = `fbDoc-${n}`;
      globalThis.__invii.push({ id, clientId: payload.clientId, text: payload.text });
      return { id, seq: n++, failed: [] };
    };
    FB.getPublic = async (id) => (id === originale._id ? { ...originale } : null);
    globalThis.SN_MANAGE_REVIEW.canReopen = () => true;
    const WM = globalThis.SN_WALLET_MAIN;
    // Il posto serve alla sola riapertura: i premi alla chiusura li decide `chiuse`, col portafoglio o senza.
    globalThis.__haPortafoglioVero = WM.haPortafoglio;
    WM.haPortafoglio = () => true;
    WM.chiama = async (nome, data) => {
      if (nome !== 'bachecaRiapri') throw new Error(`chiamata inattesa: ${nome}`);
      const id = `fbDoc-${n}`;
      globalThis.__invii.push({ id, clientId: `uid:${uid}`, text: `[Riapertura #${originale.seq}] ${data.text}` });
      return { ok: true, feedbackId: id, num: `#${n++}` };
    };
  }, { uid: UID, originale: ORIGINALE });
}

// La home ha avuto la risposta sulle ricompense dell'avvio.
async function risposta(page) {
  await page.waitForFunction(() => window.__filoDashActions && window.__filoDashActions.ricompenseAvvio, null, { timeout: 0 });
  await page.evaluate(() => window.__filoDashActions.ricompenseAvvio());
}

async function laHome(app) {
  const page = await aspettaFinestra(app, (w) => w.url().startsWith('filo://newtab'), 'la home dell\'avvio non è nata');
  await risposta(page);
  return page;
}

async function dallaChat(app, home, testo) {
  await home.evaluate(() => window.SN_SIDEBAR.open());
  await home.evaluate((t) => {
    window.__filoSidebarTest.runFiloAction({ type: 'INVIA_FEEDBACK', testo: t, titolo: 'Schermo intero' });
  }, testo);
  await expect(home.locator(CONFIRM_HOST)).toBeVisible();
  await clickConfirm(home, 'ok');
  await expect.poll(() => app.evaluate(() => globalThis.__invii.length)).toBe(1);
}

async function ancoraRotto(openTab, testo) {
  const bacheca = await openTab(BACHECA);
  await bacheca.waitForFunction(() => window.__boardTest && window.SN_MANAGE_REVIEW, null, { timeout: 15_000 });
  await bacheca.evaluate(({ fix, uid }) => {
    window.__boardTest.setReleasedVersion('0.2.71');
    window.__boardTest.setSignedIn(uid);
    window.__boardTest.setData([fix]);
  }, { fix: ORIGINALE, uid: UID });
  const card = bacheca.locator(`.bd-card[data-id="${ORIGINALE._id}"]`);
  await card.locator('.bd-reopen-link').click();
  await card.locator('.bd-reopen-text').fill(testo);
  await card.locator('.bd-reopen-actions button', { hasText: 'Invia' }).click();
  await expect(card.locator('.bd-reopen-ok')).toBeVisible({ timeout: 10_000 });
  return bacheca;
}

// Il server chiude le segnalazioni: le schede le costruisce il codice vero del publisher, con l'impronta con cui
// ciascuna è partita. Il portafoglio, se c'è, risponde coi movimenti dati.
async function chiuse(app, { portafoglio = null } = {}) {
  await app.evaluate(async (_e, { portafoglio }) => {
    if (globalThis.__haPortafoglioVero) globalThis.SN_WALLET_MAIN.haPortafoglio = globalThis.__haPortafoglioVero;
    await globalThis.chrome.storage.local.set({ sn_feedback_client_id: 'installazione-1338' });
    const fresh = globalThis.SN_CREDITS.freshState();
    fresh.lastAutoFeedbackBonusDate = globalThis.SN_CREDITS.dateKey();
    await globalThis.SN_CREDITS.writeState(fresh);
    const H = globalThis.SN_FEEDBACK_CLIENT_ID_HASH;
    const V = globalThis.SN_FEEDBACK_PUBLIC_VIEW;
    const adesso = new Date().toISOString();
    const schede = [];
    for (const inv of globalThis.__invii) {
      const riapertura = inv.text.startsWith('[Riapertura');
      schede.push({
        _id: inv.id,
        ...V.cardFor({
          _id: inv.id, name: riapertura ? 'Condividi di nuovo' : 'Schermo intero', text: inv.text,
          seq: Number(inv.id.split('-')[1]), subSeq: 0, status: 'done', priority: 2, resolvedInVersion: '0.2.300',
          createdAt: adesso, resolvedAt: adesso,
          userNote: riapertura ? 'Condividi si apre di nuovo.' : 'La barra sparisce a schermo intero.',
          clientIdHash: await H.hashClientId(inv.clientId),
        }),
      });
    }
    globalThis.__schede = schede;
    globalThis.SN_FEEDBACK.getManyPublic = async (ids) => schede.filter((c) => (ids || []).includes(c._id));
    globalThis.SN_FEEDBACK.listPublic = async () => schede;
    if (portafoglio) {
      globalThis.__grants = portafoglio.grants;
      const WM = globalThis.SN_WALLET_MAIN;
      WM.haPortafoglio = () => true;
      WM.redeemedAt = () => null;
      WM.readState = async () => ({ server: { hasWallet: true, cached: false, grants: globalThis.__grants } });
    }
  }, { portafoglio });
}

const elenco = (app) => app.evaluate(async () => (await globalThis.SN_SEGNALAZIONI_MIE.elenco()) || []);
const stati = async (app) => (await elenco(app)).map((v) => [v.titolo, v.stato]).sort();

test('dalla chat e da «Ancora rotto?»: chiuse dal server, l\'elenco dice «risolta» e la home le annuncia col premio', async ({ app, openTab }) => {
  const home = await laHome(app);
  await reteEAccesso(app);
  await dallaChat(app, home, 'A schermo intero resta la barra in alto');
  const bacheca = await ancoraRotto(openTab, 'Condividi non si apre ancora.');

  // Partono con l'impronta della chat e quella della persona, non con quella dell'installazione.
  const invii = await app.evaluate(() => globalThis.__invii);
  expect(invii.map((i) => i.clientId)).toEqual(['filo:chat', `uid:${UID}`]);
  const righe = bacheca.locator('#bdMie .bd-mia');
  await expect(righe).toHaveCount(2);
  await expect(righe.locator('.bd-mia-stato')).toHaveText(['inviata', 'inviata']);

  await chiuse(app);
  await home.reload();
  await risposta(home);

  await expect(home.locator('#thanksOverlay')).toBeVisible({ timeout: 15_000 });
  await expect(home.locator('.dash-thanks-item')).toHaveCount(2);
  await expect(home.locator('.dash-thanks-item-title')).toHaveText(['#1339 Condividi di nuovo', 'Avevi chiesto «Schermo intero»: adesso si può']);
  await home.screenshot({ path: 'tests/.shots/segnalazioni-proprie-annuncio.png' });

  await expect(righe.locator('.bd-mia-stato')).toHaveText(['risolta', 'risolta']);
  expect(await stati(app)).toEqual([['Condividi di nuovo', 'risolta'], ['Schermo intero', 'risolta']]);
  await bacheca.screenshot({ path: 'tests/.shots/segnalazioni-proprie-risolte.png' });
});

test('col portafoglio: l\'elenco passa a «risolta» subito, e la home ringrazia quando arriva il movimento del server', async ({ app }) => {
  const home = await laHome(app);
  await reteEAccesso(app);
  await dallaChat(app, home, 'A schermo intero resta la barra in alto');
  await expect.poll(() => stati(app)).toEqual([['Schermo intero', 'inviata']]);

  // Chiusa, ma il movimento del server non è ancora arrivato: lo stato non aspetta il premio.
  await chiuse(app, { portafoglio: { grants: [] } });
  await home.reload();
  await risposta(home);
  await expect(home.locator('#thanksOverlay')).toHaveCount(0);
  expect(await stati(app)).toEqual([['Schermo intero', 'risolta']]);

  // Il movimento arriva: al controllo dopo la home ringrazia.
  await app.evaluate(async () => {
    globalThis.__grants = [{ at: new Date().toISOString(), credits: 50, why: `feedback_closed:${globalThis.__invii[0].id}` }];
    const reg = await globalThis.SN_FEEDBACK_MINE.leggi();
    await globalThis.SN_FEEDBACK_MINE.scrivi({ ...reg, checkedAt: 0 });
  });
  await home.reload();
  await risposta(home);
  await expect(home.locator('#thanksOverlay')).toBeVisible({ timeout: 15_000 });
  await expect(home.locator('#thanksOverlay')).toContainText('Avevi chiesto «Schermo intero»: adesso si può');
});
