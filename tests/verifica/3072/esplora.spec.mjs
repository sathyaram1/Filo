import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { apriScheda, GESTIONE } from '../../helpers/gestione.mjs';
import { accendi, spegni, azzera, metti, stato, daOwner, rileggi, impostazioni, grezze } from './finto.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots');
test.beforeAll(async () => { mkdirSync(SHOTS, { recursive: true }); await accendi(); });
test.beforeEach(() => azzera());
test.afterAll(spegni);

const PREF = 'filo://preferences/preferences.html';
const pronta = (page) => page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 15_000 });

test('E1 cosa manca del menu nelle Preferenze', async ({ openTab }) => {
  test.setTimeout(90_000);
  for (const url of [PREF, 'filo://options/altro.html']) {
    const page = await openTab(url);
    await pronta(page);
    await page.waitForTimeout(1500);
    const senza = await page.evaluate(() => {
      const M = window.SN_MENU_IMPOSTAZIONI;
      const out = [];
      for (const el of document.querySelectorAll('main input, main select, main textarea, main button')) {
        if (!M.vociMenu(el).some((v) => /Torna|Togli/.test(v.label))) {
          const s = el.closest('section');
          out.push(`${s && (s.id || s.querySelector('h2,h3')?.textContent.trim())} > ${el.tagName}#${el.id}.${String(el.className).slice(0, 30)} «${(el.textContent || el.value || '').trim().slice(0, 30)}»`);
        }
      }
      return out;
    });
    console.log(url, senza.length, '\n' + [...new Set(senza)].join('\n'));
  }
});

test('E2 un cambio solo segna una voce sola, anche con tutte le partenze diverse', async ({ app, openTab }) => {
  test.setTimeout(300_000);
  const nuove = await app.evaluate(() => {
    const E = globalThis.SN_ELENCO_IMPOSTAZIONI;
    return Object.fromEntries(E.APERTE.map((p) => {
      const v = E.voce(p);
      const c = E.partenzaDelCodice(p);
      return [p, v.tipo === 'si_no' ? !c : v.tipo === 'scelta' ? v.valori.find((x) => x !== c) : v.tipo === 'siti' ? ['uno.it']
        : v.tipo === 'numero' ? (c === v.max || c == null ? v.min : (v.max)) : c];
    }));
  });
  metti(nuove);
  await rileggi(app);
  const page = await openTab(PREF);
  await pronta(page);
  await page.waitForTimeout(1500);
  console.log('dopo apertura', JSON.stringify((await grezze(app))?._toccate));
  const s = await impostazioni(app);
  const leggi = (o, p) => p.split('.').reduce((x, k) => x?.[k], o);
  const diverse = Object.entries(nuove).filter(([p, v]) => JSON.stringify(leggi(s, p)) !== JSON.stringify(v)).map(([p, v]) => `${p}: ${JSON.stringify(leggi(s, p))} vs ${JSON.stringify(v)}`);
  console.log('non arrivate:', diverse);
  // Quello che la pagina mostra.
  const mostra = await page.evaluate((n) => {
    const campi = window.SN_VOCI_IMPOSTAZIONI.campi('preferences');
    const out = [];
    for (const [id, p] of Object.entries(campi)) {
      if (!(p in n)) continue;
      const el = document.getElementById(id);
      if (!el) { out.push(`${id} manca`); continue; }
      const v = el.type === 'checkbox' ? el.checked : el.value;
      if (String(v) !== String(n[p] ?? '')) out.push(`${id} ${p}: mostra ${v}, partenza ${n[p]}`);
    }
    return out;
  }, nuove);
  console.log('mostra diverso:', mostra);
  const ids = await page.evaluate((n) => Object.entries(window.SN_VOCI_IMPOSTAZIONI.campi('preferences')).filter(([id, p]) => p in n && document.getElementById(id)), nuove);
  let gia = new Set((await grezze(app))?._toccate || []);
  for (const [id, p] of ids) {
    const ok = await page.evaluate((i) => {
      const el = document.getElementById(i);
      if (el.type === 'checkbox') el.checked = !el.checked;
      else if (el.tagName === 'SELECT') { const o = [...el.options].find((x) => x.value !== el.value && !x.disabled); if (!o) return false; el.value = o.value; }
      else if (el.type === 'number' || el.type === 'range') { const m = Number(el.min); el.value = Number(el.value) === m ? String(m + Number(el.step || 1)) : el.min; }
      else return false;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }, id);
    if (!ok) { console.log('saltata', id); continue; }
    await page.waitForTimeout(700);
    const ora = (await grezze(app))?._toccate || [];
    const nate = ora.filter((x) => !gia.has(x));
    if (nate.length !== 1 || nate[0] !== p) console.log('STRANO', id, p, '→', JSON.stringify(nate));
    gia = new Set(ora);
  }
  await page.screenshot({ path: join(SHOTS, 'v3072-pref.png') });
});

test('E3 la Gestione guardata', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await daOwner(app);
  const g = await openTab(GESTIONE);
  await apriScheda(g, 'partenze');
  await expect(g.locator('.mg-pz-riga[data-voce="theme"]')).toBeVisible({ timeout: 15_000 });
  await g.screenshot({ path: join(SHOTS, 'v3072-g1.png') });
  await g.screenshot({ path: join(SHOTS, 'v3072-g1-intera.png'), fullPage: true });
  const riga = (v) => g.locator(`.mg-pz-riga[data-voce="${v}"]`);
  // Numeri strani
  for (const [v, t] of [['tts.rate', ''], ['tts.rate', '99'], ['tts.rate', '1,5'], ['autoArchive.idleHours', '2.5'], ['notifications.breviSec', '3'], ['notifications.breviSec', '']]) {
    const i = riga(v).locator('input');
    await i.click();
    await i.fill('').catch(() => {});
    await i.pressSequentially(t);
    await i.press('Enter');
    await g.waitForTimeout(900);
    console.log(v, JSON.stringify(t), '→ campo', await i.inputValue(), '| toast', (await g.locator('.mg-toast').allTextContents()).at(-1), '| server', JSON.stringify(stato.partenze));
  }
  for (const t of ['https://www.Banca.it/x?y=1', 'non un sito', 'a.it\nb.it a.it', '<img src=x onerror=alert(1)>', '']) {
    const a = riga('blocklist').locator('textarea');
    await a.fill(t);
    await a.blur();
    await g.waitForTimeout(900);
    console.log('blocklist', JSON.stringify(t), '→', JSON.stringify(await a.inputValue()), '| toast', (await g.locator('.mg-toast').allTextContents()).at(-1), '| server', JSON.stringify(stato.partenze.blocklist));
  }
  // In fretta: acceso e spento tre volte
  for (let i = 0; i < 5; i += 1) await riga('tabPreview.enabled').locator('.mg-switch').click();
  await g.waitForTimeout(2500);
  console.log('fretta', JSON.stringify(stato.partenze['tabPreview.enabled']), await riga('tabPreview.enabled').locator('input').isChecked());
  // Guasto
  stato.guasto = 500;
  await riga('homeSistema.ora').locator('.mg-switch').click();
  await g.waitForTimeout(1200);
  console.log('guasto', (await g.locator('.mg-toast').allTextContents()).at(-1), await riga('homeSistema.ora').locator('input').isChecked());
  stato.guasto = 0;
  await g.locator('#pzRegistro summary').click();
  await g.waitForTimeout(800);
  console.log((await g.locator('.mg-pz-cambio').allTextContents()).join('\n'));
  await g.locator('#pzCerca').fill('bluetoot');
  await g.waitForTimeout(300);
  await g.screenshot({ path: join(SHOTS, 'v3072-g2.png') });
  await g.locator('#pzCerca').fill('zzzz');
  await g.screenshot({ path: join(SHOTS, 'v3072-g3.png') });
  await g.locator('#pzCerca').fill('');
  await riga('security.blockPopups').scrollIntoViewIfNeeded();
  await riga('security.blockPopups').click({ button: 'right' });
  await g.waitForTimeout(400);
  await g.screenshot({ path: join(SHOTS, 'v3072-g4.png') });
  await g.keyboard.press('Escape');
  await g.evaluate(() => chrome.runtime.sendMessage({ type: SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: 'dark' } }));
  await riga('theme').scrollIntoViewIfNeeded();
  await g.waitForTimeout(500);
  await g.screenshot({ path: join(SHOTS, 'v3072-g5.png') });
});
