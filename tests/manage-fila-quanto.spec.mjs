// Gestione: quanto manca a un feedback nella fila (SPEC-FILA § 2.10, #3034), nell'hover del posto (#3114; a fila spenta
// restano i pallini). Il main è finto in pagina (come manage-fusione-nei-ricevuti.spec.mjs); il server lo provano i suoi
// test, il testo tests/unit/filaQuanto.test.mjs e tests/unit/filaPosti.test.mjs.

import { test, expect } from './fixtures/electron.mjs';
import { apriScheda } from './helpers/gestione.mjs';
import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const URL = 'filo://manage/manage.html';
const SHOTS = join(dirname(fileURLToPath(import.meta.url)), '.shots');

function fb(id, seq, extra = {}) {
  return {
    _id: id, _updateTime: 't1', text: `Testo ${id}.`, name: `Titolo ${id}`, priority: 2,
    seq, subSeq: 0, clientId: 'tester@example.com', createdAt: '2026-12-01T10:00:00Z',
    images: [], status: 'todo', statusPublic: 'open', ...extra,
  };
}

const RISPOSTA = {
  ok: true, accesa: true,
  voci: {
    primo: { numero: '701', posto: 2, davanti: 3, giorni: 1.5 },
    secondo: { numero: '702', posto: 2, davanti: 4 },
    terzo: { numero: '703', posto: 1, motivo: 'da_giudicare', lettiPrima: 12 },
  },
};

async function apri(openTab, risposta) {
  const page = await openTab(URL);
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady && window.filo && window.SN_MANAGE_FILA);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate(({ risposta, docs }) => {
    window.__fq = { chieste: 0 };
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      const t = msg && msg.type;
      if (t === 'auth_status') return { ok: true, signedIn: true, isAdmin: true, profile: null };
      if (t === 'fila_quanto_get') { window.__fq.chieste += 1; return risposta; }
      return orig(msg);
    };
    window.__mgTest.setAdmin(true);
    window.__mgTest.setData(docs);
  }, { risposta, docs: [fb('primo', 701), fb('secondo', 702), fb('terzo', 703, { priority: 1 })] });
  await apriScheda(page, 'queue');
  return page;
}

const titolo = (page, id) => page.locator(`.mg-item[data-id="${id}"] .mg-priority`);
// A fila accesa il posto prende il posto dei pallini (#3114): quanto manca sta nel suo hover.
const posto = (page, id) => page.locator(`.mg-item[data-id="${id}"] .mg-posto`);

test('all’hover del posto l’owner legge quanti lavori ha davanti e in quanti giorni, o quanti letti prima', async ({ openTab }) => {
  const page = await apri(openTab, RISPOSTA);
  const t0 = Date.now();
  await expect(posto(page, 'primo')).toHaveAttribute('title', 'In fila\n3 davanti\nCirca 1,5 giorni');
  const attesa = Date.now() - t0;
  await expect(posto(page, 'primo')).toHaveText('in fila: 4°, circa 1,5 giorni');
  await expect(posto(page, 'secondo')).toHaveAttribute('title', 'In fila\n4 davanti');
  await page.locator('#mgFilaVoci [data-posto="1"]').click();
  await expect(posto(page, 'terzo')).toHaveAttribute('title', 'Fuori dalla fila\n12 verranno letti prima di lui');
  expect(await page.evaluate(() => window.__fq.chieste)).toBe(1);
  // Ridisegnare la lista non richiede di nuovo al server, e il titolo resta.
  await apriScheda(page, 'inbox');
  await apriScheda(page, 'queue');
  await page.locator('#mgFilaVoci [data-posto="2"]').click();
  await expect(posto(page, 'primo')).toHaveAttribute('title', /3 davanti/);
  expect(await page.evaluate(() => window.__fq.chieste)).toBe(1);
  console.log(`quanto manca nel titolo dopo ${attesa} ms`);
  mkdirSync(SHOTS, { recursive: true });
  await page.locator('.mg-item[data-id="primo"]').screenshot({ path: join(SHOTS, 'manage-fila-quanto.png') });
});

test('fila spenta: il titolo resta quello di sempre', async ({ openTab }) => {
  const spenta = await apri(openTab, { ok: true, accesa: false, voci: {} });
  await expect.poll(() => spenta.evaluate(() => window.__fq.chieste)).toBe(1);
  await expect(titolo(spenta, 'primo')).toHaveAttribute('title', 'Priorità: 2');
});

test('server che non risponde: il titolo resta quello di sempre, senza richieste a raffica', async ({ openTab }) => {
  const giu = await apri(openTab, { ok: false, error: 'Il server non risponde.' });
  await expect.poll(() => giu.evaluate(() => window.__fq.chieste)).toBe(1);
  await expect(titolo(giu, 'primo')).toHaveAttribute('title', 'Priorità: 2');
  await apriScheda(giu, 'inbox');
  await apriScheda(giu, 'queue');
  expect(await giu.evaluate(() => window.__fq.chieste)).toBe(1, 'si riprova dopo un minuto, non a ogni disegno');
});
