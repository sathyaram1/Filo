// Verifica #3114.1, giro 1: i testi della Fila al singolare e il nome della scheda in ogni testo che manda lì una pratica.
// Il main è finto in pagina, come in manage-fila-schede.spec.mjs.

import { test, expect } from '../../fixtures/electron.mjs';
import { apriScheda } from '../../helpers/gestione.mjs';
import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const URL = 'filo://manage/manage.html';
const SHOTS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '.shots');
mkdirSync(SHOTS, { recursive: true });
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
  fb('derivato', 730, { status: 'unlabeled', statusReason: 'attesa_origine', parentId: 'primo' }),
  fb('l5', 722, { status: 'design', statusReason: 'l5', branch: 'worker/l5', updatedAt: new Date(ORA).toISOString() }),
];
const QUANTO = {
  ok: true, accesa: true,
  voci: { primo: { numero: '701', posto: 2, davanti: 1, giorni: 1 } },
  fila: { tetto: 200, inFila: 2, emergenze: 0, giorni: 1, lavori: {}, incagliati: [{ numero: '700', ore: 15, dietro: ['701'] }] },
};

async function prepara(page) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady && window.filo && window.SN_MANAGE_FILA);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate((quanto) => {
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      const t = msg && msg.type;
      if (t === 'auth_status') return { ok: true, signedIn: true, isAdmin: true, profile: null };
      if (t === 'fila_quanto_get') return quanto;
      if (t === 'merge_approvals_get') return { ok: true, pending: [], failed: [], recent: [], preapproved: [], ttlMs: 1 };
      if (t === 'automation_sessions_get') return { ok: true, letto: true, filaAccesa: true, filaTetto: 200, filaSogliaIncagliatoOre: 12, filaEsclusi: [] };
      return orig(msg);
    };
    window.__mgTest.setAdmin(true);
  }, QUANTO);
  await page.evaluate((docs) => window.__mgTest.setData(docs), RIGHE);
}

const riga = (page, id) => page.locator(`.mg-item[data-id="${id}"]`);

test('r1 un lavoro incagliato che un lavoro solo aspetta: «lo aspetta», al singolare come i giorni e i lavori', async ({ openTab }) => {
  const page = await openTab(URL);
  await prepara(page);
  await apriScheda(page, 'queue');
  await expect(riga(page, 'primo')).toBeVisible();
  await apriScheda(page, 'automation');
  await expect(page.locator('#mgFilaIncagliati .mg-auto-warn')).toBeVisible();
  await page.locator('#mgFilaBlock').screenshot({ path: join(SHOTS, 'verifica-3114.1-automazioni.png') });
  await expect(page.locator('#mgFilaIncagliati .mg-auto-warn')).toHaveText('#700 tiene i suoi file da 15 ore: lo aspetta #701.');
});

test('r2 rimandare in lavorazione una fusione ferma dice che torna nella Fila, come per un lavoro server', async ({ openTab }) => {
  const page = await openTab(URL);
  await prepara(page);
  await apriScheda(page, 'waiting');
  await riga(page, 'l5').locator('.mg-item-title').click();
  const rimanda = page.locator('#mgL5RimandaBtn');
  await expect(rimanda).toBeVisible();
  await expect(rimanda).toHaveAttribute('title', /\bFila\b/);
});
