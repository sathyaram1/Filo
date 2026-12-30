// I NON FIDATI DI PRIMA (#4388): il gesto unico dell'owner dà la fiducia solo a ciò che ha davanti, e si annulla.
// La provenienza ignota, i segnalati come attacco e chi il server rifiuta restano non fidati.

import { test, expect } from './fixtures/electron.mjs';

const MANAGE = 'filo://manage/manage.html';
const NOSTRO = { clientId: 'local:claude', senderProof: 'admin', mittenteClasse: 'sessione_locale' };

const fb = (seq, over = {}) => ({
  _id: `fb-${seq}`, seq, subSeq: 0, name: `Pratica ${seq}`, text: 'Testo.', status: 'unlabeled', statusPublic: 'open',
  createdAt: '2026-12-20T08:00:00Z', images: [], fiducia: 'non_fidato', ...NOSTRO, ...over,
});
const SPAM = { status: 'spam', pipeline: { verdicts: [{ judge: 'A', class: 'spam' }, { judge: 'B', class: 'spam' }], expectedJudges: ['A', 'B'] } };
const LISTA = [
  fb(11, { radici: ['file:C:/note.txt'], name: 'Un titolo lungo abbastanza da finire tagliato nella colonna stretta dei Ricevuti' }),
  fb(12, { radici: ['esterno:nota'] }), fb(13), fb(14, SPAM), fb(20), fb(21),
  fb(30, { clientId: 'utente-x', senderProof: '', mittenteClasse: 'utente', radici: ['feedback:fb-30'] }),
  fb(31, { radici: ['feedback:fb-30'] }),
];

async function apri(page) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate((l) => {
    const S = window.__server = {
      fidati: [['fb-11', ['file']], ['fb-12', ['nota']], ['fb-13', ['web_pc']], ['fb-14', []]].map(([id, perche]) => ({ id, impronta: `i-${id}`, perche })),
      ignoti: ['fb-20', 'fb-21'].map((id) => ({ id, impronta: `i-${id}` })),
      chieste: [], giu: false,
    };
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (m) => {
      if (m.type === 'auth_status') return { ok: true, signedIn: true, isAdmin: true, profile: null };
      if (m.type === 'merge_approvals_get') return { ok: true, pending: [], failed: [], recent: [], preapproved: [], ttlMs: 1 };
      if (m.type === 'fiducia_segna') { S.chieste.push(m); S.fidati = S.fidati.filter((x) => x.id !== m.feedbackId); return { ok: true, fiducia: 'non_fidato' }; }
      if (m.type !== 'fiducia_arretrato') return orig(m);
      if (m.op === 'elenco') return { ok: true, fidati: S.fidati.slice(), ignoti: S.ignoti.slice() };
      if (S.giu) return { ok: false, error: 'Il server non risponde: controlla la connessione e riprova.' };
      S.chieste.push(m);
      if (m.op === 'annulla') { S.fidati = S.tolti; return { ok: true, annullati: m.ids }; }
      S.tolti = S.fidati;
      const segnati = m.righe.map((x) => x.id).filter((id) => id !== 'fb-13');
      S.fidati = S.fidati.filter((x) => !segnati.includes(x.id));
      return { ok: true, il: 7, segnati, saltati: m.righe.some((x) => x.id === 'fb-13') ? [{ id: 'fb-13', perche: 'cambiato' }] : [] };
    };
    window.__mgTest.setAdmin(true);
    window.__mgTest.setData(l);
  }, LISTA);
  await page.locator('.mg-tab[data-tab="inbox"]').click();
}
const chieste = (page) => page.evaluate(() => window.__server.chieste);
const fidata = (page, id) => page.locator(`#mgList .mg-item[data-id="${id}"].mg-fiducia--fidata, #mgList .mg-item[data-id="${id}"].mg-fiducia--nonfidata`)
  .evaluate((el) => el.classList.contains('mg-fiducia--fidata'));

test('il gesto unico segna solo le righe elencate, dice chi resta fuori e si annulla', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apri(page);
  const righe = page.locator('#mgNatiLista .mg-item');
  await expect(righe).toHaveCount(3);
  await expect(righe.first()).toContainText('aveva letto un file del PC');
  await expect(page.locator('#mgNatiIgnotiBtn')).toHaveText('Provenienza ignota (2)');
  await expect(page.locator('#mgNatiIgnoti .mg-item')).toHaveCount(0);

  // Server giù: niente cambia, e si riprova dallo stesso tasto.
  await page.evaluate(() => { window.__server.giu = true; });
  await page.locator('#mgNatiBtn').click();
  await expect(page.locator('#mgNatiMsg')).toContainText('Nessuno segnato');
  await expect(righe).toHaveCount(3);
  await page.evaluate(() => { window.__server.giu = false; });

  await page.locator('#mgNatiBtn').click();
  await expect(page.locator('#mgNatiMsg')).toHaveText('2 segnati fidati, 1 no: il testo è cambiato.');
  expect((await chieste(page))[0].righe).toEqual(['fb-11', 'fb-12', 'fb-13'].map((id) => ({ id, impronta: `i-${id}` })));
  for (const [id, si] of [['fb-11', true], ['fb-12', true], ['fb-13', false], ['fb-14', false], ['fb-20', false]]) {
    expect(await fidata(page, id), id).toBe(si);
  }

  await page.locator('#mgNatiAnnulla').click();
  await expect(page.locator('#mgNatiMsg')).toContainText('2 di nuovo non fidati');
  expect((await chieste(page))[1]).toMatchObject({ op: 'annulla', ids: ['fb-11', 'fb-12'], il: 7 });
  expect(await fidata(page, 'fb-11')).toBe(false);
  await page.mouse.move(700, 5);
  await expect(righe).toHaveCount(3);
});

test('una riga si lascia non fidata col tasto destro, e gli ignoti si aprono senza un tasto per tutti', async ({ openTab }) => {
  const page = await openTab(MANAGE);
  await apri(page);
  await page.locator('#mgNatiLista .mg-item[data-id="fb-12"]').click({ button: 'right' });
  await page.locator('[role="menuitem"]').filter({ hasText: 'Lascia non fidato' })
    .or(page.locator('[role="menuitem"][aria-label*="Lascia non fidato"]')).first().click();
  await expect(page.locator('#mgNatiLista .mg-item')).toHaveCount(2);
  expect(await chieste(page)).toEqual([{ type: 'fiducia_segna', feedbackId: 'fb-12', fidato: false }]);
  await page.locator('#mgNatiIgnotiBtn').click();
  await expect(page.locator('#mgNatiIgnoti .mg-item')).toHaveCount(2);
  await page.locator('#mgNatiIgnoti .mg-item[data-id="fb-20"]').click();
  await expect(page.locator('#mgFiduciaBtn')).toBeVisible();
  // Lo scudo di un non fidato dice da dove viene.
  const scudo = (id) => page.locator(`#mgList .mg-item[data-id="${id}"] .mg-fiducia-segno`).getAttribute('title');
  expect(await scudo('fb-31')).toContain('Viene dalla segnalazione #30 di un utente');
  expect(await scudo('fb-20')).toContain('Non sappiamo da dove viene');
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme });
    await page.screenshot({ path: `tests/.shots/nati-fidati-${colorScheme}.png` });
  }
});
