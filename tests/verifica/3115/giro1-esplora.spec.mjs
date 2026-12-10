// Verifica #3115 giro 1: esplorazione delle Statistiche giorno per giorno con dati di prova.

import { test, expect } from '../../fixtures/electron.mjs';
import { apriScheda } from '../../helpers/gestione.mjs';

const URL = 'filo://manage/manage.html';

async function prepara(page, foto) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady && window.filo && window.__mgAndamento);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate((foto) => {
    const A = window.SN_FEEDBACK_ANDAMENTO;
    const giorno = (n) => A.giornoDi(Date.now() - n * 864e5);
    window.__chiesteFoto = [];
    const vero = window.filo.message.bind(window.filo);
    window.filo.message = async (m) => {
      if (!m || m.type !== 'statistiche_giorni_get') return vero(m);
      window.__chiesteFoto.push({ dal: m.dal, al: m.al });
      const giorni = foto.map((f) => ({
        giorno: giorno(f.n), presoIl: Date.now(),
        aperti: f.aperti === null ? null : { perPriorita: f.aperti, illeggibili: 0 },
        fila: { accesa: false, inFila: null },
        fermi: { domande: { n: 1 }, sicurezza: { n: 0 }, fusioni: { n: 0 }, tutti: { n: 1, medianaOre: 2, massimaOre: 2 } },
      }));
      return { ok: true, giorni, letti: giorni.length };
    };
  }, foto);
  await page.evaluate(() => window.__mgTest.setAdmin(true));
  await page.evaluate(() => window.__mgTest.setData([]));
  await apriScheda(page, 'fbstats');
}

function feedbacks(giorniFa) {
  const mezzogiorno = (n) => { const d = new Date(Date.now() - n * 864e5); d.setHours(12, 0, 0, 0); return d; };
  const out = [];
  for (let i = 0; i < giorniFa; i += 3) {
    out.push({ _id: `u${i}`, seq: 1000 + i, subSeq: 0, createdAt: mezzogiorno(i).toISOString(), status: 'todo', name: 't', text: 'x', mittenteClasse: i % 2 ? 'utente' : 'server' });
    if (i % 6 === 0) out.push({ _id: `f${i}`, seq: 2000 + i, subSeq: 0, createdAt: mezzogiorno(i).toISOString(), status: 'done', name: 't', text: 'x', mittenteClasse: 'owner', fusoIl: mezzogiorno(i).getTime(), fusioneSha: `s${i}` });
  }
  return out;
}

test('esplora: finestra lunga, fotografia senza aperti, rilettura alla riapertura', async ({ openTab }) => {
  const page = await openTab(URL);
  await prepara(page, [{ n: 0, aperti: { p3: 2, p2: 1, p1: 0, p0: 3 } }, { n: 1, aperti: null }, { n: 2, aperti: { p3: 0, p2: 0, p1: 0, p0: 0 } }]);
  await page.evaluate((d) => window.__mgTest.setFsData({ feedbacks: d }), feedbacks(200));
  const chips = await page.locator('[data-fs-range]').evaluateAll((els) => els.map((e) => e.dataset.fsRange + '=' + e.textContent.trim()));
  console.log('[esplora] chip finestra:', chips.join(' | '));
  await page.locator('[data-fs-range="30g"]').click();
  await expect(page.locator('[data-and="priorita"] .mg-and-pila').first()).toBeVisible();
  const info = await page.evaluate(() => {
    const A = window.SN_FEEDBACK_ANDAMENTO;
    const g = (n) => A.giornoDi(Date.now() - n * 864e5);
    const c = (graf, n) => document.querySelector(`[data-and="${graf}"] .mg-and-col[data-giorno="${g(n)}"]`);
    return {
      ieriPrioVuota: c('priorita', 1)?.dataset.vuota, ieriFermi: c('fermi', 1)?.dataset.totale,
      zeroPrio: c('priorita', 2)?.dataset.totale, cols: document.querySelectorAll('[data-and="arrivi"] .mg-and-col').length,
      titoloArr: c('arrivi', 3)?.querySelector('.mg-and-seg')?.getAttribute('title'),
      legenda: [...document.querySelectorAll('[data-and="arrivi"] .mg-and-legenda li')].map((l) => l.textContent),
      hint: document.getElementById('mgAndHint')?.textContent,
    };
  });
  console.log('[esplora] 30g', JSON.stringify(info));
  await page.locator('#mgAndRoot').screenshot({ path: 'tests/.shots/3115-v-30g.png' });
  const tutto = page.locator('[data-fs-range="tutto"], [data-fs-range="all"]').first();
  if (await tutto.count()) {
    await tutto.click();
    await page.waitForTimeout(500);
    const n = await page.locator('[data-and="arrivi"] .mg-and-col').count();
    console.log('[esplora] tutto: colonne', n, 'chieste', JSON.stringify(await page.evaluate(() => window.__chiesteFoto)));
    await page.locator('#mgAndRoot').screenshot({ path: 'tests/.shots/3115-v-tutto.png' });
  }
  await page.locator('[data-and-pct="arrivi"]').click();
  const t = await page.evaluate(() => document.querySelector('[data-and="arrivi"] .mg-and-seg')?.getAttribute('title'));
  console.log('[esplora] titolo in percentuali', JSON.stringify(t));
  await page.locator('[data-and-pct="arrivi"]').click();
  // Riapertura della scheda: una fotografia nuova può essere nata.
  const prima = await page.evaluate(() => window.__chiesteFoto.length);
  await apriScheda(page, 'feedback').catch(() => {});
  await apriScheda(page, 'fbstats');
  await page.waitForTimeout(500);
  console.log('[esplora] letture prima/dopo riapertura', prima, await page.evaluate(() => window.__chiesteFoto.length));
});
