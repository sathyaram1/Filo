// #2970: in Gestione una priorità mai assegnata è un trattino, non tre pallini vuoti come lo 0 scelto; sotto il
// puntatore i pallini tornano e la si assegna. In Automazioni l'attesa di una priorità 3 si legge, si cambia e vuota
// vale la partenza del server.

import { test, expect } from './fixtures/electron.mjs';
import { apriScheda } from './helpers/gestione.mjs';

const URL = 'filo://manage/manage.html';
const ieri = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
const fb = (over) => Object.assign({ seq: 1, subSeq: 0, name: 'titolo', text: 'testo', status: 'aligned', statusPublic: 'open', createdAt: ieri, images: [] }, over);

async function apri(page, lista, tab) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady && window.filo && window.SN_FEEDBACK_THREAD);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate((l) => { window.__mgTest.setAdmin(true); window.__mgTest.setData(l); }, lista);
  await page.evaluate((t) => window.__mgTest.setTab(t), tab);
}

// Quali pallini si vedono: un bordo o un riempimento con un colore.
const pallini = (priorita) => priorita.locator('.mg-dot').evaluateAll((els) => els.map((el) => {
  const c = getComputedStyle(el);
  const trasparente = (v) => v === 'transparent' || /,\s*0\)$/.test(v);
  return c.opacity !== '0' && !(trasparente(c.borderTopColor) && trasparente(c.backgroundColor));
}));

test('una priorità mai assegnata è un trattino; lo 0 scelto restano i pallini; dal trattino la si assegna', async ({ openTab }) => {
  const page = await openTab(URL);
  await page.evaluate(() => {
    window.__invii = [];
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      if (msg && msg.type === 'feedback_update') { window.__invii.push(msg); return { ok: true }; }
      return orig(msg);
    };
  });
  await apri(page, [fb({ _id: 'mai', seq: 2617 }), fb({ _id: 'zero', seq: 2618, priority: 0, priorityManual: true }), fb({ _id: 'due', seq: 2619, priority: 2 })], 'inbox');

  const mai = page.locator('.mg-item[data-id="mai"] .mg-priority');
  const zero = page.locator('.mg-item[data-id="zero"] .mg-priority');
  await expect(mai).toHaveClass(/mg-priority--mai/);
  await expect(mai).toHaveAttribute('title', /mai assegnata/);
  await expect(mai.locator('.mg-prio-trattino')).toBeVisible();
  await expect(zero).not.toHaveClass(/mg-priority--mai/);
  await expect(zero.locator('.mg-prio-trattino')).toHaveCount(0);
  // Il trattino occupa lo spazio dei pallini: la riga non si sposta quando tornano.
  const [lm, lz] = await Promise.all([mai.boundingBox(), zero.boundingBox()]);
  expect(Math.abs(lm.width - lz.width)).toBeLessThan(1);
  expect(Math.abs(lm.height - lz.height)).toBeLessThan(1);
  await expect.poll(() => pallini(mai)).toEqual([false, false, false]);
  // Uno strato per pallino, su migliaia di righe, costava 17 ms a ogni movimento del puntatore (#3182).
  expect(await page.locator('.mg-item[data-id="mai"]').evaluate((riga) => Array.from(riga.querySelectorAll('*'))
    .filter((el) => { const c = getComputedStyle(el); return c.position !== 'static' || c.opacity !== '1' || c.transform !== 'none'; })
    .map((el) => el.className))).toEqual([]);
  await page.locator('.mg-list, #mgList').first().screenshot({ path: 'tests/.shots/manage-priorita-mai-2970.png' });

  await mai.hover();
  await expect.poll(() => pallini(mai)).toEqual([true, true, true]);
  await page.locator('.mg-item[data-id="mai"] .mg-dot[data-prio-n="2"]').click();
  await expect.poll(() => page.evaluate(() => window.__invii.length)).toBe(1);
  expect(await page.evaluate(() => window.__invii[0])).toMatchObject({ type: 'feedback_update', id: 'mai', priority: 2, priorityManual: true });
  await expect(page.locator('.mg-item[data-id="mai"] .mg-priority')).not.toHaveClass(/mg-priority--mai/);
  await expect(page.locator('.mg-item[data-id="mai"] .mg-priority')).toHaveAttribute('data-prio', '2');
});

async function stubCaps(page, initial) {
  await page.evaluate((init) => {
    window.__capsValue = { ...init };
    window.__capsSets = [];
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      if (msg && msg.type === 'automation_caps_get') return { ok: true, ...window.__capsValue };
      if (msg && msg.type === 'automation_caps_set') {
        if (msg.treAttesaMinuti === false) { delete window.__capsValue.treAttesaMinuti; window.__capsSets.push({ treAttesaMinuti: false }); }
        else if (msg.treAttesaMinuti != null) { window.__capsValue.treAttesaMinuti = msg.treAttesaMinuti; window.__capsSets.push({ treAttesaMinuti: msg.treAttesaMinuti }); }
        return { ok: true, ...window.__capsValue };
      }
      return orig(msg);
    };
  }, initial);
}

test('l’attesa di una priorità 3 sta col manutentore: si legge, si salva, vuota vale la partenza', async ({ openTab }) => {
  const page = await openTab(URL);
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.SN_CONST && window.filo);
  await apriScheda(page, 'automation');
  const attesa = page.locator('#mgTreAttesa');
  await expect(attesa).toBeVisible();
  expect(await page.evaluate(() => document.getElementById('mgTreAttesa').closest('section').id)).toBe('mgManutentoreBlock');
  await expect(attesa).toBeDisabled();
  await expect(attesa).toHaveAttribute('placeholder', '30');

  await stubCaps(page, { cap3: 3, cap2: 1, cap1: 0, tettoVerifiche: 6, fixInstructions: '' });
  await page.evaluate(() => window.__mgTest.setAdmin(true));
  await page.evaluate(() => window.__mgTest.loadCaps());
  await expect(attesa).toBeEnabled();
  await expect(attesa).toHaveValue('');
  await expect(page.locator('#mgTreAttesaMsg')).toHaveText('');

  const t0 = Date.now();
  await attesa.fill('45');
  await page.locator('#mgTreAttesaSave').click();
  await expect(page.locator('#mgTreAttesaMsg')).toHaveText('Salvato.');
  console.log(`[misura] salvataggio dell'attesa in ${Date.now() - t0} ms (stub del main)`);
  await attesa.fill('99999');
  await attesa.press('Enter');
  await expect(attesa).toHaveValue('1440');
  await page.locator('#mgManutentoreBlock').screenshot({ path: 'tests/.shots/manage-tre-attesa-2970.png' });

  await attesa.fill('');
  await page.locator('#mgTreAttesaSave').click();
  await expect(page.locator('#mgTreAttesaMsg')).toHaveText('Tolto: vale la partenza, 30 minuti.');
  expect(await page.evaluate(() => window.__capsSets)).toEqual([{ treAttesaMinuti: 45 }, { treAttesaMinuti: 1440 }, { treAttesaMinuti: false }]);

  await stubCaps(page, { cap3: 3, cap2: 1, cap1: 0, tettoVerifiche: 6, fixInstructions: '', treAttesaMinuti: 20 });
  await page.evaluate(() => window.__mgTest.loadCaps());
  await expect(attesa).toHaveValue('20');
});
