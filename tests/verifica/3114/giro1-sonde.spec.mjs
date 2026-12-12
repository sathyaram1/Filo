// Verifica #3114, giro 1: sonde sulla Fila e su Aspettano (selettore ricordato, ordini, trattini, tempi, fila spenta).
import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const URL = 'filo://manage/manage.html';
const SHOTS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '.shots');
mkdirSync(SHOTS, { recursive: true });
const ORA = Date.now();
const GIORNO = 24 * 60 * 60 * 1000;

function fb(id, seq, extra = {}) {
  return {
    _id: id, _updateTime: 't1', text: `Testo ${id}.`, name: `Titolo ${id}`, seq, subSeq: 0,
    clientId: 'tester@example.com', createdAt: new Date(ORA - seq * 60000).toISOString(), images: [],
    status: 'todo', statusPublic: 'open', fiducia: 'fidato', ...extra,
  };
}

const RIGHE = [
  fb('emerg', 700, { priority: 3 }),
  fb('primo', 701, { priority: 2 }),
  fb('senzavoce', 702, { priority: 2 }),
  fb('letto5', 704),
  fb('letto0', 705),
  fb('catal', 707, { priority: 0 }),
  fb('attende', 708, { priority: 2, waitsFor: [{ id: 'primo', num: '701' }] }),
  fb('domanda', 721, { priority: 2, domandeBloccanti: ['D-21'], updatedAt: new Date(ORA - 3 * GIORNO).toISOString() }),
];
const QUANTO = {
  ok: true, accesa: true,
  voci: {
    emerg: { numero: '700', posto: 3, davanti: 0, giorni: 0 },
    primo: { numero: '701', posto: 2, davanti: 0, giorni: 0.5 },
    attende: { numero: '708', posto: 2, davanti: 1, giorni: 1 },
    letto5: { numero: '704', posto: 1, motivo: 'da_giudicare', lettiPrima: 5 },
    letto0: { numero: '705', posto: 1, motivo: 'da_giudicare', lettiPrima: 0 },
    catal: { numero: '707', posto: 0 },
  },
  fila: { tetto: 200, inFila: 3, emergenze: 1, giorni: 1, lavori: {}, incagliati: [] },
};
const D21 = {
  id: 'D-21', numero: 21, stato: 'aperta', priorita: 'importante', titolo: 'Domanda D-21', problema: 'Va scelto.',
  creataIl: ORA, origine: { tipo: 'feedback', id: 'domanda' }, legata: 'domanda', blocca: true, consiglio: { opzione: 0, perche: 'meglio' },
  opzioni: [
    { testo: 'Sì', pro: 'va', contro: 'costa', azione: { tipo: 'riprendi', feedbackId: 'domanda' } },
    { testo: 'No', pro: 'costa meno', contro: 'non va', azione: { tipo: 'riprendi', feedbackId: 'domanda' } },
  ],
};

async function prepara(page, { quanto = QUANTO, righe = RIGHE } = {}) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady && window.filo && window.SN_MANAGE_FILA);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate(({ quanto }) => {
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
  }, { quanto });
  await page.evaluate((docs) => window.__mgTest.setData(docs), righe);
  await page.evaluate((ds) => window.__mgTest.setDomande(ds, {
    riferimenti: { domanda: { num: '#721', priorita: 2, stato: 'todo', motivo: '' } },
  }), [D21]);
}

const riga = (page, id) => page.locator(`.mg-item[data-id="${id}"]`);
const ids = (page) => page.locator('#mgList .mg-item').evaluateAll((els) => els.map((e) => e.dataset.id));
const voce = (page, n) => page.locator(`#mgFilaVoci [data-posto="${n}"]`);

test('sonda: la voce scelta si ricorda a pagina riaperta', async ({ openTab }) => {
  const page = await openTab(URL);
  await prepara(page);
  await page.evaluate(() => window.__mgTest.setTab('queue'));
  await expect(voce(page, 2)).toHaveAttribute('aria-pressed', 'true');
  await voce(page, 0).click();
  await expect(voce(page, 0)).toHaveAttribute('aria-pressed', 'true');
  await expect(await ids(page)).toEqual(['catal']);
  await page.reload();
  await prepara(page);
  await page.evaluate(() => window.__mgTest.setTab('queue'));
  await expect(voce(page, 0)).toHaveAttribute('aria-pressed', 'true');
  expect(await ids(page)).toEqual(['catal']);
});

test('sonda: trattini, attese in fila, ordine per prossimo letto', async ({ openTab }) => {
  const page = await openTab(URL);
  await prepara(page);
  await page.evaluate(() => window.__mgTest.setTab('waiting'));
  expect(await ids(page)).toEqual(['domanda']);
  await page.evaluate(() => window.__mgTest.setTab('queue'));
  await voce(page, 2).click();
  console.log('SONDA voce2', await ids(page));
  await expect(riga(page, 'senzavoce').locator('.mg-posto')).toHaveText('in fila: -');
  await expect(riga(page, 'attende')).toBeVisible();
  await voce(page, 1).click();
  console.log('SONDA voce1 smart', await ids(page));
  await page.locator('#mgSortBtn').click();
  await page.locator('.sn-select-option', { hasText: 'Per prossimo letto' }).click();
  expect(await ids(page)).toEqual(['letto0', 'letto5']);
  // Torno alla voce 2 e ai Ricevuti: cosa dice l'ordinamento?
  await voce(page, 2).click();
  console.log('SONDA voce2 dopo lettura', await ids(page), await page.locator('#mgSortBtn').getAttribute('title'));
  await page.locator('#mgSortBtn').click();
  console.log('SONDA menu voce 2', await page.locator('.sn-select-option').evaluateAll((els) => els.map((e) => `${e.textContent.trim()}:${e.getAttribute('aria-checked')}`)));
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.__mgTest.setTab('inbox'));
  console.log('SONDA ricevuti titolo sort', await page.locator('#mgSortBtn').getAttribute('title'));
});

test('sonda: risposta data, esce da Aspettano e torna in fila', async ({ openTab }) => {
  const page = await openTab(URL);
  await prepara(page);
  await page.evaluate(() => window.__mgTest.setTab('waiting'));
  const t0 = Date.now();
  await expect(riga(page, 'domanda')).toBeVisible();
  console.log('SONDA aspettano visibile in ms', Date.now() - t0);
  await page.screenshot({ path: join(SHOTS, 'v3114-aspettano.png') });
  await riga(page, 'domanda').click();
  await expect(page.locator('#mgDomandaDettaglio .mg-dq[data-id="D-21"]')).toBeVisible();
  // Il server toglie il fermo: la riga torna in fila.
  const dopo = RIGHE.map((r) => (r._id === 'domanda' ? { ...r, domandeBloccanti: [], _updateTime: 't2' } : r));
  await page.evaluate((docs) => window.__mgTest.setData(docs), dopo);
  await page.evaluate(() => window.__mgTest.setDomande([], {}));
  await page.locator('.mg-sezione[data-sezione="feedback"]').click();
  await page.evaluate(() => window.__mgTest.setTab('waiting'));
  await expect(riga(page, 'domanda')).toHaveCount(0);
  await page.evaluate(() => window.__mgTest.setTab('queue'));
  await voce(page, 2).click();
  await expect(riga(page, 'domanda')).toBeVisible();
  console.log('SONDA posto dopo risposta:', await riga(page, 'domanda').locator('.mg-posto').textContent());
});

test('sonda: tempi di apertura e fila spenta', async ({ openTab }) => {
  const page = await openTab(URL);
  const molte = [];
  for (let i = 0; i < 1500; i++) molte.push(fb(`m${i}`, 1000 + i, i % 3 === 0 ? { priority: 2 } : (i % 3 === 1 ? {} : { priority: 0 })));
  await prepara(page, { righe: [...RIGHE, ...molte] });
  for (const tab of ['inbox', 'queue', 'waiting', 'queue']) {
    const ms = await page.evaluate((t) => { const a = performance.now(); window.__mgTest.setTab(t); return performance.now() - a; }, tab);
    console.log(`apertura ${tab}: ${ms.toFixed(1)} ms`);
  }
  for (const n of [3, 2, 1, 0]) {
    const ms = await page.evaluate((k) => { const a = performance.now(); document.querySelector(`#mgFilaVoci [data-posto="${k}"]`).click(); return performance.now() - a; }, n);
    console.log(`voce ${n}: ${ms.toFixed(1)} ms`);
  }
});

test('sonda: foto delle quattro voci, di Aspettano e di Automazioni', async ({ openTab }) => {
  const page = await openTab(URL);
  await page.setViewportSize({ width: 1280, height: 800 }).catch(() => {});
  const lunghi = fb('lungo', 760, { priority: 2, name: 'Un titolo lunghissimo '.repeat(12) + '<b>html</b> 🎉' });
  await prepara(page, { righe: [...RIGHE, lunghi] });
  await page.evaluate(() => window.__mgTest.setTab('queue'));
  for (const n of [3, 2, 1, 0]) {
    await voce(page, n).click();
    await page.mouse.move(700, 600);
    await page.waitForTimeout(400);
    console.log('SONDA premute', n, await page.locator('#mgFilaVoci [aria-pressed="true"]').evaluateAll((els) => els.map((e) => e.dataset.posto)));
    await page.screenshot({ path: join(SHOTS, `v3114-voce${n}.png`) });
  }
  await voce(page, 2).hover();
  await page.evaluate(() => window.__mgTest.setTab('waiting'));
  await page.screenshot({ path: join(SHOTS, 'v3114-aspettano.png') });
  await page.evaluate(() => window.__mgTest.setTab('automation'));
  await page.waitForTimeout(500);
  await page.locator('#mgFilaBlock').scrollIntoViewIfNeeded().catch(() => {});
  await page.screenshot({ path: join(SHOTS, 'v3114-automazioni.png') });
});

test('sonda: fila spenta dopo essere stata accesa', async ({ openTab }) => {
  const page = await openTab(URL);
  await prepara(page);
  await page.evaluate(() => window.__mgTest.setTab('queue'));
  await expect(page.locator('#mgFilaVoci')).toBeVisible();
  const p2 = page;
  await p2.reload();
  await prepara(p2, { quanto: { ok: true, accesa: false, voci: {} } });
  await p2.evaluate(() => window.__mgTest.setTab('queue'));
  await p2.waitForTimeout(1500);
  console.log('SONDA SONDA fila spenta dati', JSON.stringify(await p2.evaluate(() => window.SN_MANAGE_FILA.dati())));
  console.log('SONDA SONDA fila spenta selettore visibile', await p2.locator('#mgFilaVoci').isVisible(), await ids(p2));
});

test('sonda: un lavoro che aspetta il feedback da cui nasce non sta nei Ricevuti', async ({ openTab }) => {
  const page = await openTab(URL);
  const deriv = fb('derivato', 730, { status: 'unlabeled', statusReason: 'attesa_origine', parentId: 'primo', priority: 2 });
  await prepara(page, { righe: [...RIGHE, deriv] });
  await page.evaluate(() => window.__mgTest.setTab('inbox'));
  console.log('SONDA SONDA ricevuti', await ids(page));
  await page.evaluate(() => window.__mgTest.setTab('waiting'));
  console.log('SONDA SONDA aspettano', await ids(page));
});
