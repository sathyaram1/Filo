// #1334 (#1002, #1035): l'allarme della pubblicazione (agent:costruzione con la prova del server) in Gestione si legge
// come allarme del server, di origine Routine (#4389); il solo nome non è un allarme. In Automazioni gli interruttori
// sono per fiducia: allarmi ed esplorazione entrano comunque.

import { test, expect } from './fixtures/electron.mjs';
import { apriScheda } from './helpers/gestione.mjs';

const URL = 'filo://manage/manage.html';
const GIORNO = 24 * 60 * 60 * 1000;
const g = (n) => new Date(Date.now() - n * GIORNO).toISOString();

const ALLARME = Object.freeze({
  _id: 'al-1', seq: 1000, subSeq: 0, priority: 3, priorityManual: true,
  name: 'Controlli automatici rossi (statoSistema.test.mjs)',
  text: 'not ok 3 - tests/unit/statoSistema.test.mjs:54\n  ENOENT: nome di file con «:»',
  status: 'todo', statusPublic: 'open',
  clientId: 'agent:costruzione', senderProof: 'server', fiducia: 'fidato',
  pipeline: { skipped: 'routine_proven', verdicts: [], l1Category: null, l2Class: null, action: 'candidate_change', stage: 'nascita' },
  createdAt: g(1), images: [],
});

function fb(over = {}) {
  return Object.assign({
    _id: 'x-' + Math.random().toString(36).slice(2), seq: 1, subSeq: 0, priority: 1,
    name: 'titolo', text: 'testo', status: 'todo', statusPublic: 'open', createdAt: g(1), images: [],
  }, over);
}

async function apri(page, lista, tab) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady && window.filo && window.SN_FEEDBACK_THREAD);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate((l) => { window.__mgTest.setAdmin(true); window.__mgTest.setData(l); }, lista);
  await page.evaluate((t) => window.__mgTest.setTab(t), tab);
}

test('l’allarme della pubblicazione si legge come allarme del server, il suo solo nome no', async ({ openTab }) => {
  const page = await openTab(URL);
  const finto = fb({ _id: 'al-2', seq: 1001, name: 'Finto allarme', clientId: 'agent:costruzione', status: 'aligned' });
  await apri(page, [ALLARME, finto], 'queue');

  const autore = page.locator('.mg-item[data-id="al-1"] .mg-item-author');
  await expect(autore).toHaveText('Routine');
  await expect(autore).toHaveAttribute('title', 'Scritto da: allarme del server');

  await page.evaluate(() => window.__mgTest.openDetail('al-1'));
  const link = page.locator('#senderLink');
  await expect(link).toHaveText('Routine');
  await expect(link).toHaveAttribute('title', 'Scritto da: allarme del server');
  await expect(page.locator('#mgThread')).toContainText('Allarme aperto dal server: i giudici non servono.');
  await page.screenshot({ path: 'tests/.shots/manage-allarme-1334.png' });

  // Lo stesso nome senza la prova del server non è un allarme.
  await page.evaluate(() => window.__mgTest.setTab('inbox'));
  const finta = page.locator('.mg-item[data-id="al-2"] .mg-item-author');
  await expect(finta).toHaveAttribute('title', 'Scritto da: collaudo');
  await page.evaluate(() => window.__mgTest.openDetail('al-2'));
  await expect(page.locator('#senderLink')).toHaveAttribute('title', 'Scritto da: collaudo');
  await expect(page.locator('#mgThread')).not.toContainText('Allarme aperto dal server');
});

test('in Automazioni niente interruttore per l’esplorazione e gli allarmi: la descrizione dice che entrano comunque', async ({ openTab }) => {
  const page = await openTab(URL);
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.SN_CONST && window.filo);
  await apriScheda(page, 'automation');

  const blocco = page.locator('#mgAutoApproveBlock');
  await expect(blocco).toBeVisible();
  await expect(blocco.locator('.mg-switch')).toHaveCount(2);
  await expect(blocco).not.toContainText('esplorazione');
  await expect(blocco).not.toContainText('Allarme');
  await expect(page.locator('#mgAutoApproveProber')).toHaveCount(0);
  await expect(page.locator('#mgAutoSwitch + .mg-auto-block-desc'))
    .toContainText('Gli allarmi della pubblicazione e i ritrovamenti dell\'esplorazione entrano in coda comunque.');
  await page.screenshot({ path: 'tests/.shots/manage-automazioni-1334.png' });
});
