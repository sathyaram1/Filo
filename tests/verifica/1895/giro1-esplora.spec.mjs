// Verifica #1895 giro 1: le strade che le prove del lavoro non fanno (ordine invertito, chiusure in fretta,
// due manopole insieme, rilettura dopo il salvataggio).

import { test, expect } from '../../fixtures/electron.mjs';

const NEWTAB = 'filo://newtab/';

async function apriBox(shell, openTab) {
  const page = await openTab(NEWTAB);
  await expect(page.locator('#input')).toBeVisible({ timeout: 8_000 });
  await shell.evaluate(() => window.filoShell.message({
    type: window.SN_MSG.MSG.FILO_RUN_ACTION,
    action: { type: 'IMPOSTA_ESTETICA', token: 'button.bg', valore: '#3a7d44' },
  }));
  await page.evaluate(() => {
    const { MSG } = window.SN_MSG;
    const orig = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = (msg, cb) => {
      if (msg && msg.type === MSG.FILO_CHAT) {
        cb && cb({ ok: true, text: 'Fatto.', actions: [{ type: 'IMPOSTA_ESTETICA', token: 'button.bg', valore: '#3a7d44' }] });
        return;
      }
      return orig(msg, cb);
    };
  });
  await page.locator('#input').fill('rendi i bottoni verdi');
  await page.locator('#sendBtn').click();
  await page.locator('.sn-refine-trigger').click();
  await expect(page.locator('.sn-refine-overlay')).toBeVisible({ timeout: 8_000 });
  const salvati = () => page.evaluate(async () => {
    const r = await chrome.storage.local.get('settings');
    return ((r && r.settings) || {}).themeTokens || {};
  });
  const aSchermo = () => page.evaluate(() => (document.getElementById('sn-theme-tokens')?.textContent || '').toLowerCase());
  const daFuori = (token, valore) => shell.evaluate(([t, v]) => window.filoShell.message({
    type: window.SN_MSG.MSG.FILO_RUN_ACTION,
    action: { type: 'IMPOSTA_ESTETICA', token: t, valore: v },
  }), [token, valore]);
  const scegli = (hex) => page.evaluate((v) => {
    const inp = document.querySelector('.sn-refine-color');
    inp.value = v;
    inp.dispatchEvent(new Event('input', { bubbles: true }));
  }, hex);
  return { page, salvati, aSchermo, daFuori, scegli };
}

test('tonalità scelta PRIMA del cambio d’accento, poi clic fuori: restano tutti e due', async ({ shell, openTab }) => {
  const { page, salvati, aSchermo, daFuori, scegli } = await apriBox(shell, openTab);
  await scegli('#112233');
  await expect.poll(async () => (await salvati())['button.bg'], { timeout: 8_000 }).toBe('#112233');
  await daFuori('accent', '#ff0000');
  await expect.poll(async () => (await salvati()).accent, { timeout: 8_000 }).toBe('#ff0000');
  await page.mouse.click(5, 5);
  await expect(page.locator('.sn-refine-overlay')).toHaveCount(0);
  await page.waitForTimeout(600);
  expect(await salvati()).toMatchObject({ accent: '#ff0000', 'button.bg': '#112233' });
  const css = await aSchermo();
  expect(css).toContain('#ff0000');
  expect(css).toContain('#112233');
});

test('tonalità scelta, accento da fuori, poi Annulla: il verde torna e l’accento resta', async ({ shell, openTab }) => {
  const { page, salvati, aSchermo, daFuori, scegli } = await apriBox(shell, openTab);
  await scegli('#112233');
  await expect.poll(async () => (await salvati())['button.bg'], { timeout: 8_000 }).toBe('#112233');
  await daFuori('accent', '#ff0000');
  await expect.poll(aSchermo, { timeout: 8_000 }).toContain('#ff0000');
  await page.locator('.sn-refine-cancel').click();
  await expect.poll(async () => (await salvati())['button.bg'], { timeout: 8_000 }).toBe('#3a7d44');
  expect((await salvati()).accent).toBe('#ff0000');
  const css = await aSchermo();
  expect(css).toContain('#ff0000');
  expect(css).toContain('#3a7d44');
});

test('accento da fuori, due ritocchi e Esc subito: l’ultimo ritocco arriva in memoria e l’accento resta', async ({ shell, openTab }) => {
  const { page, salvati, aSchermo, daFuori, scegli } = await apriBox(shell, openTab);
  await daFuori('accent', '#ff0000');
  await expect.poll(aSchermo, { timeout: 8_000 }).toContain('#ff0000');
  await scegli('#112233');
  await scegli('#445566');
  expect(await aSchermo()).toContain('#ff0000');
  await page.keyboard.press('Escape');
  await expect(page.locator('.sn-refine-overlay')).toHaveCount(0);
  await expect.poll(async () => (await salvati())['button.bg'], { timeout: 8_000 }).toBe('#445566');
  expect((await salvati()).accent).toBe('#ff0000');
  await page.waitForTimeout(600);
  const css = await aSchermo();
  expect(css).toContain('#ff0000');
  expect(css).toContain('#445566');
});

test('riaprire il box dopo un accento cambiato: Fatto senza toccare non toglie niente', async ({ shell, openTab }) => {
  const { page, salvati, aSchermo, daFuori } = await apriBox(shell, openTab);
  await page.locator('.sn-refine-done').click();
  await daFuori('accent', '#ff0000');
  await expect.poll(aSchermo, { timeout: 8_000 }).toContain('#ff0000');
  await page.locator('.sn-refine-trigger').click();
  await expect(page.locator('.sn-refine-overlay')).toBeVisible();
  await page.locator('.sn-refine-done').click();
  await page.waitForTimeout(600);
  expect(await salvati()).toMatchObject({ accent: '#ff0000', 'button.bg': '#3a7d44' });
  expect(await aSchermo()).toContain('#ff0000');
});

// ── Lettura ad alta voce ──

const daFuoriPref = (shell, chiave, valore) => shell.evaluate(
  ({ c, v }) => window.filoShell.message({
    type: window.SN_MSG.MSG.FILO_RUN_ACTION,
    action: { type: 'IMPOSTA_PREFERENZA', chiave: c, valore: v },
  }),
  { c: chiave, v: valore },
);
const salvate = (page) => page.evaluate(async () => {
  const r = await chrome.storage.local.get('settings');
  return (r && r.settings) || {};
});

test('velocità e tono spostati insieme, due cambi da fuori prima e dopo il salvataggio: restano tutti e due', async ({ shell, openTab }) => {
  const prefs = await openTab('filo://preferences/preferences.html');
  await prefs.waitForSelector('#ttsRate');
  await prefs.locator('#ttsRate').fill('1.8');
  await prefs.locator('#ttsRate').dispatchEvent('input');
  await prefs.locator('#ttsPitch').fill('0.6');
  await prefs.locator('#ttsPitch').dispatchEvent('input');
  await daFuoriPref(shell, 'volume_suoneria', 50);
  await expect(prefs.locator('#timerRingtoneVolume')).toHaveValue('50', { timeout: 8_000 });
  await expect(prefs.locator('#ttsRate')).toHaveValue('1.8');
  await expect(prefs.locator('#ttsPitch')).toHaveValue('0.6');
  await expect.poll(async () => (await salvate(prefs)).tts?.rate, { timeout: 8_000 }).toBe(1.8);
  expect((await salvate(prefs)).tts?.pitch).toBe(0.6);
  await daFuoriPref(shell, 'durata_notifiche', 15);
  await expect.poll(async () => (await salvate(prefs)).notifications?.durationSec, { timeout: 8_000 }).toBe(15);
  await prefs.waitForTimeout(800);
  await expect(prefs.locator('#ttsRate')).toHaveValue('1.8');
  await expect(prefs.locator('#ttsRateVal')).toHaveText('1,8×');
  await expect(prefs.locator('#ttsPitch')).toHaveValue('0.6');
  await prefs.reload();
  await prefs.waitForSelector('#ttsRate');
  await expect(prefs.locator('#ttsRate')).toHaveValue('1.8', { timeout: 8_000 });
  await expect(prefs.locator('#ttsPitch')).toHaveValue('0.6');
});

test('la velocità spostata a scatti mentre arrivano cambi da fuori finisce sull’ultimo valore', async ({ shell, openTab }) => {
  const prefs = await openTab('filo://preferences/preferences.html');
  await prefs.waitForSelector('#ttsRate');
  for (const [v, vol] of [['1.4', 10], ['1.6', 20], ['1.9', 30]]) {
    await prefs.locator('#ttsRate').fill(v);
    await prefs.locator('#ttsRate').dispatchEvent('input');
    await daFuoriPref(shell, 'volume_suoneria', vol);
  }
  await expect(prefs.locator('#timerRingtoneVolume')).toHaveValue('30', { timeout: 8_000 });
  await expect.poll(async () => (await salvate(prefs)).tts?.rate, { timeout: 8_000 }).toBe(1.9);
  await prefs.waitForTimeout(800);
  await expect(prefs.locator('#ttsRate')).toHaveValue('1.9');
});
