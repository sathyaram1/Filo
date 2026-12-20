// Esplorazione del verificatore (#2649), da cancellare.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { menuDi, davanti } from '../../helpers/menuContestuale.mjs';

test('home: tasto destro sul fondo vuoto', async ({ app }) => {
  const casa = await home(app);
  await casa.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 10_000 }).catch(() => {});
  const punto = await casa.evaluate(() => {
    const W = innerWidth, H = innerHeight;
    const out = [];
    for (let y = 10; y < H; y += 40) for (let x = 10; x < W; x += 40) {
      const el = document.elementFromPoint(x, y);
      if (el === document.body || el === document.documentElement) out.push([x, y]);
    }
    return { W, H, n: out.length, primo: out[Math.floor(out.length / 2)] || null, tag: out.length ? '' : document.elementFromPoint(W - 30, H / 2)?.className };
  });
  console.log('PUNTO', JSON.stringify(punto));
  const [x, y] = punto.primo || [punto.W - 30, Math.round(punto.H / 2)];
  await casa.mouse.click(x, y, { button: 'right' });
  const m = menuDi(casa);
  const aperto = await m.principale.isVisible({ timeout: 5000 }).catch(() => false);
  await expect.poll(() => m.principale.isVisible(), { timeout: 5000 }).toBe(true).catch(() => {});
  const voci = await m.voci.evaluateAll((vs) => vs.map((v) => v.textContent.trim())).catch(() => []);
  console.log('VOCI HOME', aperto, JSON.stringify(voci));
});

test('sito: tasto destro su un\'immagine', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<h1>foto</h1><img id="f" width="400" height="300" src="data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%22400%22 height=%22300%22><rect width=%22400%22 height=%22300%22 fill=%22%23f60%22/></svg>">');
  await page.locator('#f').click({ button: 'right' });
  const m = menuDi(page);
  await expect.poll(() => m.principale.isVisible(), { timeout: 8000 }).toBe(true).catch(() => {});
  const voci = await m.voci.evaluateAll((vs) => vs.map((v) => (v.getAttribute('aria-label') || v.title || v.textContent).trim())).catch(() => []);
  console.log('VOCI IMG', JSON.stringify(voci));
});

test('preferenze: dove si regola quanto si vede', async ({ openTab }) => {
  const prefs = await openTab('filo://preferences/preferences.html');
  const testo = await prefs.evaluate(() => {
    const s = document.getElementById('sec-sfondo-home');
    const t = document.getElementById('tokenCode');
    return { sezione: s && s.innerText, tokenHaOpacita: !!t && t.innerText.includes('home.sfondo.opacita'), tokenHaSfondo: !!t && t.innerText.includes('home.sfondo'), riga: t ? [...t.querySelectorAll('*')].filter((e) => /home\.sfondo/.test(e.textContent) && e.children.length < 4).slice(0, 4).map((e) => e.outerHTML.slice(0, 400)) : [] };
  });
  console.log('PREFS', JSON.stringify(testo, null, 1));
});
