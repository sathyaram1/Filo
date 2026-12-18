// Bacheca (#1862): il ritiro di un voto che non riesce dice «non ritirato», non «non registrato» (#678.3), col main
// vero e il servizio dei voti finto; i pulsanti del voto stanno sulla riga del titolo, a destra, su ogni scheda
// qualunque sia la lunghezza del testo (#987.2). Finti: l'accesso Google, il posto (#1076) e la scrittura del voto.

import { test, expect } from './fixtures/electron.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { portafoglioFinto } from './helpers/portafoglioFinto.mjs';

const URL = 'filo://board/board.html';
const SHOTS = path.join(process.cwd(), 'tests', '.shots');
const UID = 'uid-678';

const BASE = {
  status: 'done', resolvedInVersion: '0.2.70', subSeq: 0, createdAt: '2026-06-20T10:00:00Z',
};

async function accessoFinto(app) {
  await app.evaluate((_e, uid) => {
    const M = process.getBuiltinModule('module');
    const k = Object.keys(M._cache).find((x) => /auth[\\/]google-auth\.js$/.test(x));
    const ga = M._cache[k].exports;
    ga.isSignedIn = () => true;
    ga.isAdmin = () => false;
    ga.getUid = async () => uid;
    ga.getIdToken = async () => 'token-finto-678';
    ga.getProfile = () => ({ email: 'chi-vota@example.com' });
  }, UID);
}

async function apri(openTab, schede) {
  const page = await openTab(URL);
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__boardTest && window.SN_MANAGE_REVIEW, null, { timeout: 15_000 });
  await page.evaluate(({ schede, uid }) => {
    window.__boardTest.setReleasedVersion('0.2.71');
    window.__boardTest.setSignedIn(uid);
    window.__boardTest.setData(schede);
  }, { schede, uid: UID });
  return page;
}

test('ritiro del voto che non riesce: il pollice resta premuto, il conteggio com\'era, e la frase dice «non ritirato»', async ({ app, openTab }) => {
  await accessoFinto(app);
  // Il voto si ritira con l'identità dell'installazione che ha il posto, la stessa che l'aveva dato.
  await portafoglioFinto(app, { uid: UID });
  await app.evaluate(() => {
    globalThis.__ritiri = 0;
    globalThis.SN_FEEDBACK.clearVote = async () => {
      globalThis.__ritiri += 1;
      const e = new Error('Firestore ha risposto con un errore (500)');
      e.status = 500;
      throw e;
    };
  });
  const fix = {
    ...BASE, _id: 'fb-ritiro', name: 'Il pulsante Condividi non risponde', seq: 91,
    votes: {
      [UID]: { vote: 'works', at: '2026-06-21T10:00:00Z', credibilitySnapshot: 1 },
      altro: { vote: 'works', at: '2026-06-21T11:00:00Z', credibilitySnapshot: 1 },
    },
  };
  const page = await apri(openTab, [fix]);
  const card = page.locator('.bd-card[data-id="fb-ritiro"]');
  const pollice = card.locator('.bd-vote-works');
  await expect(pollice).toHaveAttribute('aria-pressed', 'true');
  await expect(pollice.locator('.bd-vote-count')).toHaveText('2');

  await pollice.click();
  await expect(card.locator('.bd-card-msg')).toHaveText('Il voto non è stato ritirato: riprova.', { timeout: 10_000 });
  expect(await app.evaluate(() => globalThis.__ritiri)).toBe(1);
  await expect(pollice).toHaveAttribute('aria-pressed', 'true');
  await expect(pollice.locator('.bd-vote-count')).toHaveText('2');
  await expect(pollice).toBeEnabled();
});

test('i pulsanti del voto stanno sulla riga del titolo, a destra, sulla scheda corta come su quella lunga', async ({ openTab }) => {
  const corta = { ...BASE, _id: 'fb-corta', name: 'Il tasto indietro torna alla pagina giusta.', seq: 801, votes: {} };
  const lunga = {
    ...BASE, _id: 'fb-lunga', seq: 802, votes: {},
    name: 'Quando chiudevi una scheda con un video in riproduzione il suono continuava per qualche secondo. '
      + 'Succedeva soprattutto con le schede aperte da un collegamento in una chat. '
      + 'Adesso il suono si ferma insieme alla scheda, anche se la chiudi dal tasto destro. '
      + 'Vale anche per le schede in incognito.',
  };
  const page = await apri(openTab, [corta, lunga]);

  const misura = (id) => page.locator(`.bd-card[data-id="${id}"]`).evaluate((card) => {
    const r = (el) => el.getBoundingClientRect();
    const titolo = r(card.querySelector('.bd-card-title'));
    const voto = r(card.querySelector('.bd-vote'));
    const scheda = r(card);
    const riga = parseFloat(getComputedStyle(card.querySelector('.bd-card-title')).lineHeight) || 20;
    return {
      dallAlto: voto.top - titolo.top,
      daDestra: scheda.right - voto.right,
      righeDelTitolo: Math.round(titolo.height / riga),
      votoDopoIlTitolo: voto.left >= titolo.right - 1,
    };
  });
  const c = await misura('fb-corta');
  const l = await misura('fb-lunga');
  expect(l.righeDelTitolo, 'la scheda lunga deve andare a capo, o la prova non prova niente').toBeGreaterThan(1);
  for (const m of [c, l]) {
    expect(m.votoDopoIlTitolo, JSON.stringify(m)).toBe(true);
    expect(Math.abs(m.dallAlto), JSON.stringify(m)).toBeLessThanOrEqual(4);
  }
  expect(Math.abs(c.daDestra - l.daDestra), `${JSON.stringify(c)} ${JSON.stringify(l)}`).toBeLessThanOrEqual(1);
  expect(Math.abs(c.dallAlto - l.dallAlto), `${JSON.stringify(c)} ${JSON.stringify(l)}`).toBeLessThanOrEqual(1);

  fs.mkdirSync(SHOTS, { recursive: true });
  for (const tema of ['light', 'dark']) {
    await page.evaluate((t) => document.documentElement.setAttribute('data-sn-theme', t), tema);
    await page.screenshot({ path: path.join(SHOTS, `bacheca-voto-stesso-posto-${tema}.png`) });
  }
});
