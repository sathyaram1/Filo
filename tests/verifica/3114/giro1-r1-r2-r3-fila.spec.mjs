// Verifica #3114, giro 1: i Ricevuti tengono un lavoro che aspetta la fusione da cui nasce (r1), l'ordine «per prossimo
// letto» resta acceso fuori dalla voce 1 (r2), «circa 1 giorni» sulle righe e in Automazioni (r3).
import { test, expect } from '../../fixtures/electron.mjs';

const URL = 'filo://manage/manage.html';
const ORA = Date.now();

function fb(id, seq, extra = {}) {
  return {
    _id: id, _updateTime: 't1', text: `Testo ${id}.`, name: `Titolo ${id}`, seq, subSeq: 0,
    clientId: 'tester@example.com', createdAt: new Date(ORA - seq * 60000).toISOString(), images: [],
    status: 'todo', statusPublic: 'open', fiducia: 'fidato', ...extra,
  };
}

const RIGHE = [
  fb('primo', 701, { priority: 2 }),
  fb('letto5', 704),
  fb('letto0', 705),
  fb('nuovo', 720, { status: 'aligned', fiducia: 'non_fidato' }),
];
const QUANTO = {
  ok: true, accesa: true,
  voci: {
    primo: { numero: '701', posto: 2, davanti: 0, giorni: 1 },
    letto5: { numero: '704', posto: 1, motivo: 'da_giudicare', lettiPrima: 5 },
    letto0: { numero: '705', posto: 1, motivo: 'da_giudicare', lettiPrima: 0 },
  },
  fila: { tetto: 200, inFila: 1, emergenze: 0, lavori: [{ numero: '701', giorni: 1 }], incagliati: [] },
};
// Lo stato della fila porta i giorni dell'ultimo lavoro: un giorno esatto.
QUANTO.fila.giorni = 1;

async function prepara(page, righe = RIGHE) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady && window.filo && window.SN_MANAGE_FILA);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate((quanto) => {
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      const t = msg && msg.type;
      if (t === 'auth_status') return { ok: true, signedIn: true, isAdmin: true, profile: null };
      if (t === 'fila_quanto_get') return quanto;
      if (t === 'feedback_update') return { ok: true };
      if (t === 'merge_approvals_get') return { ok: true, pending: [], failed: [], recent: [], preapproved: [], ttlMs: 1 };
      return orig(msg);
    };
    window.__mgTest.setAdmin(true);
  }, QUANTO);
  await page.evaluate((docs) => window.__mgTest.setData(docs), righe);
}

const ids = (page) => page.locator('#mgList .mg-item').evaluateAll((els) => els.map((e) => e.dataset.id));
const voce = (page, n) => page.locator(`#mgFilaVoci [data-posto="${n}"]`);

test('r1 un lavoro nato da un altro che aspetta la sua fusione non chiede un giudizio: non sta nei Ricevuti', async ({ openTab }) => {
  const page = await openTab(URL);
  const derivato = fb('derivato', 730, { status: 'unlabeled', statusReason: 'attesa_origine', parentId: 'primo', priority: 2 });
  await prepara(page, [...RIGHE, derivato]);
  await page.evaluate(() => window.__mgTest.setTab('inbox'));
  await expect(page.locator('.mg-item[data-id="nuovo"]')).toBeVisible();
  expect(await ids(page)).toEqual(['nuovo']);
});

test('r2 l’ordine «per prossimo letto» vale solo nella voce 1: fuori il tasto dell’ordine non lo dice acceso', async ({ openTab }) => {
  const page = await openTab(URL);
  await prepara(page);
  await page.evaluate(() => window.__mgTest.setTab('queue'));
  await voce(page, 1).click();
  await page.locator('#mgSortBtn').click();
  await page.locator('.sn-select-option', { hasText: 'Per prossimo letto' }).click();
  expect(await ids(page)).toEqual(['letto0', 'letto5']);
  await voce(page, 2).click();
  await expect(page.locator('#mgSortBtn')).not.toHaveAttribute('title', /prossimo letto/);
  await page.evaluate(() => window.__mgTest.setTab('inbox'));
  await expect(page.locator('#mgSortBtn')).not.toHaveAttribute('title', /prossimo letto/);
});

test('r3 un giorno si scrive al singolare, sulla riga e in Automazioni', async ({ openTab }) => {
  const page = await openTab(URL);
  await prepara(page);
  await page.evaluate(() => window.__mgTest.setTab('queue'));
  await voce(page, 2).click();
  const posto = page.locator('.mg-item[data-id="primo"] .mg-posto');
  await expect(posto).toHaveText('in fila: 1°, circa 1 giorno');
  await page.evaluate(() => window.__mgTest.setTab('automation'));
  await expect(page.locator('#mgFilaLunghezza')).toContainText('circa 1 giorno');
  await expect(page.locator('#mgFilaLunghezza')).not.toContainText('1 giorni');
  await expect(page.locator('#mgFilaLunghezza')).not.toContainText('1 lavori');
});
