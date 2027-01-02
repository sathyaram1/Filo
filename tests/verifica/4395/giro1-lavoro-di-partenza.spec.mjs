// Verifica #4395, giro 1: il lavoro di partenza accanto a chi ha aperto un feedback.
import { test, expect } from '../../fixtures/electron.mjs';

const fb = (_id, seq, name, chi) => ({
  _id, seq, subSeq: 0, name, text: `Testo di ${name}`, status: 'unlabeled', createdAt: new Date(Date.now() - 864e5).toISOString(), images: [], ...chi,
});
const routine = (ruolo, altro) => ({ clientId: `routine:${ruolo}`, senderProof: 'server', mittenteClasse: 'routine', mittenteRuolo: ruolo, ...altro });

const LISTA = [
  fb('A', 1234, 'Il lavoro di partenza', { clientId: 'anon-1', mittenteClasse: 'utente' }),
  fb('ver', 4102, 'Trovato verificando', routine('verifier', { apertoDurante: { tipo: 'feedback', id: 'A', num: '1234' } })),
  fb('res', 4103, 'Residuo di un lavoro che non c’è più', routine('residuo', {
    origineId: 'sparito', parentId: 'sparito', apertoDurante: { tipo: 'feedback', id: 'sparito', num: '1300' },
  })),
  fb('dom', 4104, 'Nato da una domanda', routine('smistamento', { apertoDurante: { tipo: 'domanda', id: 'D-12' } })),
];

async function apri(openTab) {
  const page = await openTab('filo://manage/manage.html');
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady && window.SN_MITTENTI);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate((l) => { window.__mgTest.setAdmin(true); window.__mgTest.setData(l); window.__mgTest.setTab('inbox'); }, LISTA);
  await expect(page.locator('.mg-item')).toHaveCount(LISTA.length);
  return page;
}
const origine = (page, id) => page.locator(`.mg-item[data-id="${id}"] .mg-item-author`);

test('r1 il commento scritto a metà si ritrova dopo aver aperto il lavoro di partenza', async ({ openTab }) => {
  const page = await apri(openTab);
  await page.locator('.mg-item[data-id="ver"]').click();
  const commento = page.locator('#mgAcceptComment');
  await commento.fill('Sì, ma solo dopo aver guardato il lavoro di prima');
  await page.locator('#mgLavoroLink').click();
  await expect(page.locator('#mgDetail')).toContainText('Testo di Il lavoro di partenza');
  await page.locator('.mg-item[data-id="ver"]').click();
  await expect(page.locator('#mgDetail')).toContainText('Testo di Trovato verificando');
  await expect(commento).toHaveValue('Sì, ma solo dopo aver guardato il lavoro di prima');
});

test('r2 un residuo il cui lavoro non c’è più dice comunque il numero', async ({ openTab }) => {
  const page = await apri(openTab);
  await expect(origine(page, 'res')).toHaveAttribute('title', /#1300, che non c’è più/);
});

test('r3 le domande arrivate dopo la lista danno il loro titolo all’hover', async ({ openTab }) => {
  const page = await apri(openTab);
  await expect(origine(page, 'dom')).toHaveAttribute('title', /mentre gestiva la domanda D-12$/);
  await page.evaluate(() => window.__mgTest.setDomande([{
    id: 'D-12', numero: 12, stato: 'in_smistamento', priorita: 'importante', titolo: 'Bordo caldo o freddo?',
    creataIl: new Date().toISOString(), fiducia: 'fidato', opzioni: [], conversazione: [],
  }]));
  await expect(origine(page, 'dom')).toHaveAttribute('title', /Bordo caldo o freddo\?/);
});
