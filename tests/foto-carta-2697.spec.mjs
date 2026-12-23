// Temporaneo: foto della carta del gettone sullo schermo vero.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { test, expect } from './fixtures/electron.mjs';
import { home } from './helpers/chatFinta.mjs';
import { paginaDellAiuto } from './helpers/riquadri.mjs';
import * as Gesti from './helpers/gestiVeri.mjs';

test('foto', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  fs.mkdirSync('tests/.shots', { recursive: true });
  const url = testServer.html('<title>Articolo sulla Tesla</title><body style="background:#cde"><h1>La Tesla nello spazio</h1><p>Falcon Heavy</p>');
  await openTab(url);
  const s0 = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).tabs);
  const src = s0.find((t) => t.url === url).id;
  const sito = await openTab(testServer.html('<title>Un sito</title><p>un sito qualunque'));
  await Gesti.finestraASchermo(app);
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows().find((x) => x._filoTabs).setSize(1200, 700);
    setInterval(() => { for (const w of BrowserWindow.getAllWindows()) if (w.webContents.getURL().includes('anteprima.html')) w.setOpacity(1); }, 100);
  });
  const foto = (n) => execFileSync('scrot', ['-o', `tests/.shots/carta-${n}.png`]);
  const metti = (p, sel) => p.locator(sel).evaluate((t, a) => t._snGettoni.aggiungi(a), { id: src, titolo: 'Articolo sulla Tesla', url });
  const passa = async (p) => {
    const g = await p.locator('.sn-gettoni-fondo .sn-gettone').boundingBox();
    await p.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
    await p.mouse.move(g.x + g.width / 2 + 1, g.y + g.height / 2);
    await p.waitForTimeout(1500);
  };
  const casa = s0.find((t) => String(t.url).startsWith('filo://newtab'));
  await shell.evaluate((i) => window.filoShell.tabs.activate(i), casa.id);
  const page = await home(app);
  await metti(page, '#input');
  await expect(page.locator('.sn-gettoni-fondo .sn-gettone')).toHaveCount(1);
  await passa(page);
  foto('home');
  const c = await app.evaluate(async ({ BrowserWindow }) => {
    const tutte = BrowserWindow.getAllWindows();
    const k = tutte.find((x) => x.webContents.getURL().includes('anteprima.html'));
    const img = await k.webContents.capturePage();
    return { b: k.getBounds(), cb: tutte.find((x) => x._filoTabs).getContentBounds(), v: k.isVisible(), png: img.toPNG().toString('base64') };
  });
  fs.writeFileSync('tests/.shots/carta-sola.png', Buffer.from(c.png, 'base64'));
  fs.writeFileSync('tests/.shots/carta-dove.png', JSON.stringify({ b: c.b, cb: c.cb, v: c.v }));
  execFileSync('python3', ['-I', '-c', `from PIL import Image
a=Image.open('tests/.shots/carta-home.png').convert('RGBA');b=Image.open('tests/.shots/carta-sola.png').convert('RGBA')
a.alpha_composite(b,(${c.b.x},${c.b.y}));a.crop((0,0,1280,760)).save('tests/.shots/carta-composta.png')`]);
  if (c) return;
  await page.mouse.move(5, 5);
  const id = (await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).tabs)).find((t) => t.url === sito.url()).id;
  await shell.evaluate((i) => window.filoShell.tabs.activate(i), id);
  await shell.evaluate((i) => window.filoShell.tabs.help(i), id);
  const aiuto = await paginaDellAiuto(app, sito);
  await aiuto.waitForSelector('.sn-sidebar-input textarea');
  await metti(aiuto, '.sn-sidebar-input textarea');
  await passa(aiuto);
  foto('aiuto');
});
