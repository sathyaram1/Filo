// Le icone dell'app sono il logo del bottone (#2966): ogni PNG, disegnato da Chromium dallo stesso SVG, viene uguale a meno
// dei bordi sfumati. La regola che li rigenera sta in scripts/lib/icone-logo.mjs; tests/unit/iconeLogo.test.mjs ne tiene i byte.
// Lascia in tests/.shots/logo-app.png le icone a 16, 32 e 256 px, ingrandite, su fondo chiaro e scuro.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from './fixtures/electron.mjs';
import { png } from '../scripts/lib/bmp-png.mjs';

const ICONE = join(process.cwd(), 'assets', 'icons');

// Il rosso del logo non è un colore dell'interfaccia: le schede delle pagine di Filo, che lo portano come icona, restano
// neutre come col logo di prima, che non aveva colore (src/content/pageColor.js).
test('le schede delle pagine di Filo mostrano il logo e restano senza tinta', async ({ app, openTab, shell }) => {
  await openTab('filo://downloads/downloads.html');
  await expect.poll(() => shell.evaluate(() => [...document.querySelectorAll('.favicon')].some((e) => /data:image\//.test(e.style.backgroundImage))),
    { timeout: 10000 }).toBe(true);
  // Il colore di una scheda arriva entro due secondi dalla pagina letta (tre invii, l'ultimo a 2 s): qui se ne aspettano tre.
  await shell.waitForTimeout(3000);
  const schede = await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    return w._filoTabs.tabs.map((t) => ({ id: t.id, url: t.url, colore: t.identityColor || null }));
  });
  const interne = schede.filter((t) => /^filo:/.test(t.url));
  expect(interne.length).toBeGreaterThan(1);
  expect(interne.filter((t) => t.colore)).toEqual([]);
  const tinte = await shell.evaluate((ids) => ids.map((id) => document.querySelector(`.tab[data-id="${id}"]`)?.style.getPropertyValue('--tab-bg-eff') || ''),
    interne.map((t) => t.id));
  expect(tinte.filter(Boolean)).toEqual([]);
  mkdirSync('tests/.shots', { recursive: true });
  await shell.screenshot({ path: 'tests/.shots/logo-app-scheda.png' });
});

test('ogni icona dell’app è il disegno del suo SVG, come lo disegna il browser', async ({ openTab }) => {
  // Importato qui: lo spec corso su main, che lo strumento non ha, lascia lo stesso la schermata delle schede.
  const { leggiPng } = await import('../scripts/lib/icone-logo.mjs');
  const page = await openTab('filo://asset/icons/filo-logo.svg');
  const coppie = [
    { svg: 'filo-logo-piccolo.svg', png: 'icon-16.png', lato: 16, margine: 0 },
    { svg: 'filo-logo-piccolo.svg', png: 'icon-32.png', lato: 32, margine: 0 },
    { svg: 'filo-logo.svg', png: 'icon-48.png', lato: 48, margine: 0 },
    { svg: 'filo-logo.svg', png: 'icon-128.png', lato: 128, margine: 0 },
    { svg: 'filo-logo.svg', png: 'icon-256.png', lato: 256, margine: 0 },
    { svg: 'filo-logo.svg', png: 'icon-1024.png', lato: 1024, margine: 100 },
  ];
  const esiti = await page.evaluate(async (lista) => {
    const pixel = async (src, lato, margine) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const c = new OffscreenCanvas(lato, lato);
      const g = c.getContext('2d');
      g.drawImage(img, margine, margine, lato - 2 * margine, lato - 2 * margine);
      return g.getImageData(0, 0, lato, lato).data;
    };
    const out = [];
    for (const { svg, png, lato, margine } of lista) {
      const a = await pixel(`filo://asset/icons/${svg}`, lato, margine);
      const b = await pixel(`filo://asset/icons/${png}`, lato, 0);
      let somma = 0, lontani = 0, pieni = 0;
      for (let i = 0; i < a.length; i += 4) {
        let d = Math.abs(a[i + 3] - b[i + 3]);
        for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs((a[i + c] * a[i + 3] - b[i + c] * b[i + 3]) / 255));
        somma += d;
        if (d > 48) lontani++;
        if (b[i + 3] > 0) pieni++;
      }
      const n = a.length / 4;
      out.push({ png, media: somma / n, lontani: lontani / n, pieni: pieni / n, angolo: b[3] });
    }
    return out;
  }, coppie);

  for (const [i, e] of esiti.entries()) {
    // Il bottone è tondo: niente piastra quadrata dietro, l'angolo resta trasparente.
    expect(e.angolo, `${e.png}: angolo trasparente`).toBe(0);
    expect(e.pieni, `${e.png}: il disegno c'è`).toBeGreaterThan(0.3);
    // Fino a 32 px i bordi sfumati sono quasi tutto il disegno, e Chromium li sfuma a modo suo.
    expect(e.media, `${e.png}: differenza media dal disegno del browser`).toBeLessThan(coppie[i].lato <= 32 ? 10 : 3);
    expect(e.lontani, `${e.png}: pixel lontani dal disegno del browser`).toBeLessThan(0.03);
  }

  // Le misure da guardare prima di consegnare, ingrandite a pixel pieni su fondo chiaro e scuro.
  const Q = 256, S = 16;
  const lato = 3 * Q + 4 * S, alto = 2 * Q + 3 * S;
  const tela = Buffer.alloc(lato * alto * 4);
  const fondi = [[247, 243, 236], [31, 31, 31]];
  fondi.forEach((f, r) => {
    for (let y = 0; y < alto; y++) for (let x = 0; x < lato; x++) if (y >= S + r * (Q + S) && y < (r + 1) * (Q + S)) tela.set([...f, 255], (y * lato + x) * 4);
    [16, 32, 256].forEach((m, c) => {
      const { pixel } = leggiPng(readFileSync(join(ICONE, `icon-${m}.png`)));
      const k = Q / m;
      for (let y = 0; y < Q; y++) {
        for (let x = 0; x < Q; x++) {
          const o = ((Math.floor(y / k) * m) + Math.floor(x / k)) * 4;
          const a = pixel[o + 3] / 255;
          const t = ((S + r * (Q + S) + y) * lato + S + c * (Q + S) + x) * 4;
          for (let i = 0; i < 3; i++) tela[t + i] = Math.round(pixel[o + i] * a + f[i] * (1 - a));
          tela[t + 3] = 255;
        }
      }
    });
  });
  mkdirSync('tests/.shots', { recursive: true });
  const righe = Buffer.alloc((lato * 4 + 1) * alto);
  for (let y = 0; y < alto; y++) tela.copy(righe, y * (lato * 4 + 1) + 1, y * lato * 4, (y + 1) * lato * 4);
  writeFileSync('tests/.shots/logo-app.png', png(lato, alto, righe, true));
});
