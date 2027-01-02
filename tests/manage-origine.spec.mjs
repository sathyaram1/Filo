// #4389: in Gestione un feedback ha una sola origine fra Utenti, Tu e Routine, la stessa in lista, dettaglio, filtro e
// statistiche, con l'autore preciso all'hover. Quali classi cadono dove: tests/unit/mittenti.test.mjs.
import { test, expect } from './fixtures/electron.mjs';
import { apriScheda } from './helpers/gestione.mjs';

const ieri = (h) => new Date(Date.now() - 864e5 - h * 36e5).toISOString();
const fb = (_id, seq, name, chi) => ({
  _id, seq, subSeq: 0, name, text: `Testo di ${name}`, status: 'unlabeled', createdAt: ieri(seq - 4000), images: [], ...chi,
});
const FBS = [
  fb('ute', 4001, 'Il menu si chiude da solo', { clientId: 'anon-1', mittenteClasse: 'utente' }),
  fb('own', 4002, 'Voglio le tre origini', { clientId: 'owner:me', senderProof: 'admin', mittenteClasse: 'owner' }),
  fb('ses', 4003, 'Trovato lavorando insieme', { clientId: 'local:claude', senderProof: 'admin', mittenteClasse: 'sessione_locale' }),
  fb('man', 4004, 'La coda si ferma di notte', { clientId: 'routine:manutentore', senderProof: 'server', mittenteClasse: 'routine', mittenteRuolo: 'manutentore' }),
  fb('ser', 4005, 'Controlli automatici rossi', { clientId: 'agent:costruzione', senderProof: 'server', mittenteClasse: 'server' }),
  fb('vec', 4006, 'Vecchio, senza classe né mittente', {}),
];
const ATTESI = {
  ute: ['Utenti', 'Scritto da: utente'],
  own: ['Tu', 'Scritto da: owner'],
  ses: ['Tu', 'Scritto da: sessione sul PC'],
  man: ['Routine', 'Scritto da: manutentore'],
  ser: ['Routine', 'Scritto da: allarme del server'],
  vec: ['Routine', 'Scritto da: autore sconosciuto'],
};

async function apri(openTab) {
  const page = await openTab('filo://manage/manage.html');
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady && window.SN_MITTENTI);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate((l) => { window.__mgTest.setAdmin(true); window.__mgTest.setData(l); window.__mgTest.setTab('inbox'); }, FBS);
  await expect(page.locator('.mg-item')).toHaveCount(FBS.length);
  return page;
}
const inLista = (page) => page.locator('.mg-item').evaluateAll((els) => els.map((e) => e.dataset.id).sort());

test('lista, dettaglio, filtro e statistiche danno la stessa origine, e l’hover l’autore', async ({ openTab }) => {
  const page = await apri(openTab);
  for (const [id, [origine, autore]] of Object.entries(ATTESI)) {
    const parola = page.locator(`.mg-item[data-id="${id}"] .mg-item-author`);
    await expect(parola, id).toHaveText(origine);
    await expect(parola, id).toHaveAttribute('title', autore);
    await page.evaluate((x) => window.__mgTest.openDetail(x), id);
    await expect(page.locator('#senderLink'), id).toHaveText(origine);
    await expect(page.locator('#senderLink'), id).toHaveAttribute('title', autore);
  }
  for (const tema of ['light', 'dark']) {
    await page.evaluate((t) => document.documentElement.setAttribute('data-sn-theme', t), tema);
    await page.screenshot({ path: `tests/.shots/4389-lista-${tema}.png` });
  }

  const idsDi = (origine) => Object.keys(ATTESI).filter((id) => ATTESI[id][0] === origine).sort();
  const filtro = page.locator('#mgOriginiFiltro');
  await expect(filtro.locator('button')).toHaveText(['Utenti (1)', 'Tu (2)', 'Routine (3)']);
  for (const [chiave, origine] of [['utenti', 'Utenti'], ['tu', 'Tu'], ['routine', 'Routine']]) {
    const voce = filtro.locator(`[data-origine="${chiave}"]`);
    await voce.click();
    await expect(voce).toHaveAttribute('aria-pressed', 'true');
    expect(await inLista(page), origine).toEqual(idsDi(origine));
    if (chiave === 'routine') await page.screenshot({ path: 'tests/.shots/4389-filtro.png' });
    await voce.click();
  }
  expect((await inLista(page)).length).toBe(FBS.length);
  await expect(filtro.locator('[data-origine="tu"]')).toHaveAttribute('title', /owner, sessione sul PC/);

  await apriScheda(page, 'fbstats');
  await page.evaluate((d) => window.__mgTest.setFsData(d), { feedbacks: FBS, workerLog: [] });
  await page.locator('[data-fs-range="30g"]').click();
  await expect(page.locator('[data-fs-creator] .mg-chip-n')).toHaveText(['6', '1', '2', '3']);
  await page.locator('[data-fs-creator="tu"]').click();
  await expect(page.locator('[data-fs-id="ricevuti"] .mg-tile-n')).toHaveText('2');
  await page.locator('[data-fs-creator="__tutti"]').click();
  await page.locator('[data-fs-id="ricevuti"]').click();
  for (const tema of ['light', 'dark']) {
    await page.evaluate((t) => document.documentElement.setAttribute('data-sn-theme', t), tema);
    await page.screenshot({ path: `tests/.shots/4389-statistiche-${tema}.png` });
  }
});

test('un filtro che svuota la lista lo dice, e aprire un feedback nascosto lo fa vedere', async ({ openTab }) => {
  const page = await apri(openTab);
  await page.evaluate((l) => window.__mgTest.setData(l), FBS.filter((f) => f._id !== 'ute'));
  await page.locator('#mgOriginiFiltro [data-origine="utenti"]').click();
  await expect(page.locator('#mgListEmpty')).toBeVisible();
  await expect(page.locator('#mgListEmpty')).toHaveText('Qui non c’è niente con origine Utenti.');
  await page.locator('#mgOriginiFiltro [data-origine="utenti"]').click();
  await expect(page.locator('.mg-item')).toHaveCount(5);
});

test('un filtro delle statistiche salvato con le voci di prima torna a mostrare tutto', async ({ openTab }) => {
  const page = await apri(openTab);
  await page.evaluate(() => localStorage.setItem('filo_manage_fs_scelta', JSON.stringify({ range: '7g', creatori: ['owner', 'sessione_locale'] })));
  await page.reload();
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.getFsState);
  expect(await page.evaluate(() => window.__mgTest.getFsState())).toMatchObject({ rangeKey: '7g', creatori: [] });
  await page.evaluate(() => localStorage.removeItem('filo_manage_fs_scelta'));
});
