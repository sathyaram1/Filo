// #3790 — «Problema di sicurezza» in Gestione: il testo segnato non va in bacheca. Il gesto vale nei due versi, dal
// tasto destro e dalla segnalazione aperta; se il server dice di no il proprietario lo sa e il segno torna com'era.

import { mkdirSync } from 'node:fs';
import { test, expect } from './fixtures/electron.mjs';
import { apriScheda } from './helpers/gestione.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const SEGNO = 'Problema di sicurezza: il testo non va in bacheca';
const fb = (seq, over = {}) => ({
  _id: `fb-${seq}`, name: `Pratica ${seq}`, text: 'Una pagina può ingannare Filo così.', seq, subSeq: 0, status: 'todo',
  statusPublic: 'open', clientId: 'utente-x', createdAt: '2026-10-10T08:00:00Z', images: [], ...over,
});
const LISTA = [
  fb(1), fb(2), fb(3),
  fb(4, { status: 'done', statusPublic: 'closed', resolvedInVersion: '1.0.0' }),
];

async function apri(page) {
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate((lista) => {
    window.__updates = [];
    window.__rifiuta = false;
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      if (msg?.type === 'auth_status') return { ok: true, signedIn: true, isAdmin: true, profile: null };
      if (msg?.type === 'feedback_update') {
        window.__updates.push({ id: msg.id, sicurezza: msg.sicurezza });
        return window.__rifiuta ? { ok: false, error: 'il server non risponde.' } : { ok: true };
      }
      return orig(msg);
    };
    window.__mgTest.setAdmin(true);
    window.__mgTest.setData(lista);
    window.__mgTest.setReleasedVersion('2.0.0');
  }, LISTA);
  await apriScheda(page, 'queue');
}

const riga = (page, seq) => page.locator(`#mgList .mg-item[data-id="fb-${seq}"]`);
const segno = (page, seq) => riga(page, seq).locator('.mg-sicurezza-segno');
const inviati = (page) => page.evaluate(() => window.__updates);
const ordine = (page) => page.locator('#mgList .mg-item').evaluateAll((r) => r.map((x) => x.dataset.id));

test('il segno si mette e si toglie dal tasto destro e dalla segnalazione aperta, anche dopo la chiusura', async ({ openTab }) => {
  const page = await openTab('filo://manage/manage.html');
  await apri(page);
  const prima = await ordine(page);
  await expect(page.locator('.mg-sicurezza-segno')).toHaveCount(0);

  // Dal menu della riga, senza aprirla.
  const menu = menuDi(page);
  await riga(page, 2).click({ button: 'right' });
  await menu.voce('Problema di sicurezza').hover();
  await expect(menu.principale).toContainText('In bacheca va solo un titolo senza dettagli. Il testo non esce.');
  mkdirSync('tests/.shots', { recursive: true });
  await menu.principale.page().screenshot({ path: 'tests/.shots/manage-sicurezza-menu.png' }).catch(() => {});
  await menu.voce('Problema di sicurezza').click();
  await expect(segno(page, 2)).toHaveAttribute('title', SEGNO);
  expect(await inviati(page)).toEqual([{ id: 'fb-2', sicurezza: true }]);
  expect(await ordine(page), 'le righe non si spostano').toEqual(prima);

  // La segnalazione aperta lo mostra; il lucchetto lì ha il menu della riga, che adesso lo toglie.
  await segno(page, 2).click();
  const testata = page.locator('#mgDetailHead .mg-sicurezza-segno');
  await expect(testata).toBeVisible();
  const btn = page.locator('#mgSicurezzaBtn');
  await expect(btn).toHaveAccessibleName('Non è un problema di sicurezza');
  await expect(btn).toHaveAttribute('title', 'Non è un problema di sicurezza. Alla chiusura titolo e testo ripulito vanno in bacheca.');
  for (const t of ['light', 'dark']) {
    await page.evaluate((x) => document.documentElement.setAttribute('data-sn-theme', x), t);
    await page.screenshot({ path: `tests/.shots/manage-sicurezza-${t}.png`, animations: 'disabled' });
  }
  await testata.click({ button: 'right' });
  await menu.voce('Non è un problema di sicurezza').click();
  await expect(page.locator('.mg-sicurezza-segno')).toHaveCount(0);

  // Dal bottone, su una pratica già chiusa: lì la scheda in bacheca c'è già.
  await apriScheda(page, 'resolved');
  await riga(page, 4).click();
  const posto = await btn.boundingBox();
  await btn.click();
  await expect(segno(page, 4)).toBeVisible();
  expect(await btn.boundingBox(), 'il clic che annulla cade nello stesso punto').toEqual(posto);
  await btn.click();
  await expect(segno(page, 4)).toHaveCount(0);
  expect((await inviati(page)).slice(1)).toEqual([
    { id: 'fb-2', sicurezza: false }, { id: 'fb-4', sicurezza: true }, { id: 'fb-4', sicurezza: false },
  ]);
});

test('se il server rifiuta il segno torna com’era, lo dice, e «Riprova» lo mette', async ({ openTab }) => {
  const page = await openTab('filo://manage/manage.html');
  await apri(page);
  await page.evaluate(() => { window.__rifiuta = true; });
  await riga(page, 1).click();
  await page.locator('#mgSicurezzaBtn').click();
  const avviso = page.locator('#mgToast.show');
  await expect(avviso).toContainText('#1 non è segnata come problema di sicurezza: il server non risponde.');
  await expect(segno(page, 1)).toHaveCount(0);
  await expect(page.locator('#mgSicurezzaBtn')).toHaveAccessibleName('Problema di sicurezza');

  await page.evaluate(() => { window.__rifiuta = false; });
  await avviso.getByRole('button', { name: 'Riprova' }).click();
  await expect(segno(page, 1)).toBeVisible();
  await expect(page.locator('#mgDetailHead .mg-sicurezza-segno')).toBeVisible();
});
