// Esplorazione del giro 1 (si cancella prima della critica).
import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { home, modelloFinto } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';

const SHOTS = 'tests/.shots';
mkdirSync(SHOTS, { recursive: true });

async function casa(app, w = 1366, h = 728) {
  await homeIntera(app);
  const page = await home(app);
  await app.evaluate(({ BrowserWindow }, [a, b]) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito).setContentSize(a, b), [w, h]);
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  return page;
}
async function semina(app) {
  await app.evaluate(async () => {
    const E = globalThis.SN_FILO_EVENTI;
    const qui = await globalThis.SN_IL_FILO.dispositivo();
    const iso = (m) => new Date(Date.now() - m * 60_000).toISOString();
    const ev = [];
    const chat = (id, testi, m) => {
      ev.push(E.crea(E.TIPI.CHAT_APERTA, { chat: id }, { ts: iso(m), dispositivo: qui }));
      testi.forEach(([role, text], i) => ev.push(E.crea(E.TIPI.MESSAGGIO, { chat: id, msg: { role, text } }, { ts: iso(m - i * 0.1), dispositivo: qui, autore: role === 'user' ? 'utente' : 'filo' })));
      ev.push(E.crea(E.TIPI.CHAT_CHIUSA, { chat: id }, { ts: iso(m - 0.5), dispositivo: qui }));
    };
    chat('orche', [['user', 'come cacciano le orche?'], ['filo', 'In **branco**, con le onde. Vedi [il sito](https://orche.example/).']], 300);
    ev.push(E.crea(E.TIPI.NAVIGAZIONE, { url: 'https://orche.example/', titolo: 'Le orche del nord' }, { ts: iso(295), dispositivo: qui }));
    for (let i = 0; i < 12; i++) chat(`x${i}`, [['user', `riempitivo orca ${i}`], ['filo', `risposta ${i}`]], 200 - i * 4);
    await globalThis.SN_IL_FILO.importa(ev.map(E.riga).join(''));
  });
}

test('misure del +', async ({ app }) => {
  test.setTimeout(120_000);
  for (const [w, h] of [[1366, 728], [1280, 672], [1093, 582], [1024, 560], [911, 500], [720, 500]]) {
    const page = await casa(app, w, h);
    await page.waitForTimeout(500);
    const m = await page.evaluate(() => {
      const c = document.getElementById('right').getBoundingClientRect();
      const p = document.getElementById('altroPiu').getBoundingClientRect();
      return { ih: innerHeight, iw: innerWidth, colBottom: c.bottom, piuTop: p.top, piuBottom: p.bottom, vistoTutto: p.bottom <= c.bottom + 1 };
    });
    console.log('MISURA', w, h, JSON.stringify(m));
    await page.screenshot({ path: `${SHOTS}/v-piu-${w}.png` });
  }
});

test('lettere dopo ogni clic al centro', async ({ app }) => {
  test.setTimeout(180_000);
  await semina(app);
  const page = await casa(app);
  await modelloFinto(app, [{ text: 'NO' }]);
  const stato = () => page.evaluate(() => ({ a: document.activeElement && (document.activeElement.id || document.activeElement.className || document.activeElement.tagName), cerca: document.getElementById('cercaInput').value, chat: document.getElementById('input').value, colonna: document.getElementById('right').dataset.app || '' }));
  const prova = async (nome, fai, lettere = 'zq') => {
    if (await page.locator('#cercaInput').isVisible()) { await page.locator('#cercaInput').focus(); await page.keyboard.press('Escape'); }
    await page.locator('#input').fill('');
    await page.locator('#altro .dash-altro-app[data-id="cerca"]').click();
    await page.keyboard.type('orc');
    await expect(page.locator('#cercaRisultati .dash-cerca-voce').first()).toBeVisible();
    await page.waitForTimeout(700);
    try { await fai(); } catch (e) { console.log('PROVA', nome, 'NON FATTA', String(e).slice(0, 200)); return; }
    await page.waitForTimeout(400);
    const dopo = await stato();
    await page.keyboard.type(lettere);
    await page.waitForTimeout(150);
    console.log('PROVA', nome, JSON.stringify({ dopo, fine: await stato() }));
  };
  const T = { timeout: 3000 };
  await prova('bolla filo', () => page.locator('.dash-bubble-filo').last().click(T));
  await prova('bolla utente', () => page.locator('.dash-bubble-user').last().click(T));
  await prova('riga pagine', () => page.locator('.dash-pagine').first().click(T));
  await prova('testa riga pagine', () => page.locator('.dash-pagine button').first().click(T));
  await prova('risali', () => page.locator('button:has-text("risali")').first().click(T));
  await prova('risultato clic', () => page.locator('.dash-cerca-msg').nth(1).click(T));
  await prova('risultato invio', () => page.keyboard.press('Enter'));
  await prova('tasto azione bolla', async () => { const b = page.locator('.dash-bubble-user').last(); await b.hover(T); await page.waitForTimeout(300); await page.locator('.dash-azioni button:visible, .dash-bubble-azioni button:visible').first().click(T); });
  await prova('area composer', async () => { const r = await page.locator('#inputForm').boundingBox(); await page.mouse.click(r.x + 4, r.y + 4); });
  await prova('clic campo chat', () => page.locator('#input').click(T));
  await prova('sinistra', async () => { await page.mouse.click(60, 400); });
  await prova('doppio clic parola', () => page.locator('.dash-bubble-filo').last().dblclick(T));
  await prova('selezione trascinata', async () => { const r = await page.locator('.dash-bubble-filo').last().boundingBox(); await page.mouse.move(r.x + 14, r.y + r.height / 2); await page.mouse.down(); await page.mouse.move(r.x + 60, r.y + r.height / 2, { steps: 5 }); await page.mouse.up(); });
  await prova('spazio dopo bolla', () => page.locator('.dash-bubble-filo').last().click(T), ' b');
  await page.screenshot({ path: `${SHOTS}/v-cerca.png` });
  console.log('CLASSI', await page.evaluate(() => [...new Set([...document.querySelectorAll('#bubbles *, .dash-center button')].map((n) => n.className).filter((c) => typeof c === 'string'))].slice(0, 60).join(' | ')));
});
