// #501, giro 1: l'elenco di un sito video coi passi di chi guarda. Il filmatino nasce al passaggio del mouse, suona
// davvero e sparisce quando il mouse esce: il menu ha in cima le azioni della scheda, e aprono, salvano e condividono lei.

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

let clip = null;
test.beforeAll(() => {
  const d = cartellaTemporanea('filo-501-');
  const f = join(d, 'clip.webm');
  try {
    execFileSync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'testsrc=duration=2:size=320x180:rate=15', '-f', 'lavfi', '-i',
      'sine=duration=2', '-c:v', 'libvpx', '-c:a', 'libvorbis', f], { stdio: 'ignore' });
    clip = readFileSync(f);
  } catch (_) { clip = null; }
  rmSync(d, { recursive: true, force: true });
});

const elenco = (clipUrl, href) => `<!doctype html><title>Elenco</title><body style="margin:0;padding:24px;font:16px sans-serif">
  <div class="scheda" id="una" style="position:relative;width:320px;height:180px;background:#a65">
    <a href="${href}" aria-label="Il gatto suona il piano" style="position:absolute;inset:0"></a></div>
  <a href="${href}">Il gatto suona il piano</a>
  <p><video id="vero" src="${clipUrl}" width="320" height="180"></video></p>
  <p><a href="${href}"><video id="veroInLink" src="${clipUrl}" width="320" height="180"></video></a></p>
  <script>
    const una = document.getElementById('una');
    una.addEventListener('mouseenter', () => {
      const v = document.createElement('video');
      v.id = 'esca'; v.muted = true; v.loop = true; v.playsInline = true; v.src = '${clipUrl}';
      v.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
      window.ultima = v; una.append(v); v.play();
    });
    una.addEventListener('mouseleave', () => document.getElementById('esca')?.remove());
  </script></body>`;

const verbi = (menu) => menu.locator('.sn-menu-row:not(.sn-menu-altro) .sn-menu-row-btn[data-sn-icon-id]')
  .evaluateAll((els) => els.map((e) => e.dataset.snVerbo));

async function suona(page) {
  await page.mouse.move(150, 100);
  await page.waitForFunction(() => { const v = document.getElementById('esca'); return v && !v.paused && v.currentTime > 0.1; });
}

async function apri({ openTab, testServer }) {
  test.skip(!clip, 'manca ffmpeg');
  const href = testServer.asset('<!doctype html><title>Il video</title><p>il video</p>', 'text/html');
  const page = await testServer.openReady(openTab, elenco(testServer.asset(clip, 'video/webm'), href));
  return { page, href, menu: menuDi(page) };
}

test('mentre il filmatino suona, la prima icona apre la scheda', async ({ app, openTab, testServer }) => {
  const { page, href, menu } = await apri({ openTab, testServer });
  await suona(page);
  await page.mouse.click(150, 100, { button: 'right' });
  await expect(menu.principale).toBeVisible();
  await menu.principale.screenshot({ path: 'tests/.shots/501-verifica.png' });
  const v = await verbi(menu);
  expect(v.slice(0, 3)).toEqual(['openTab', 'saveForLater', 'share']);
  expect(v).toEqual(expect.arrayContaining(['playPause', 'mute', 'speed']));
  await menu.locator('.sn-menu-row-btn[data-sn-icon-id]').first().click();
  await expect.poll(() => app.evaluate(({ webContents }, u) => webContents.getAllWebContents().some((w) => w.getURL() === u), href)).toBe(true);
});

test('le azioni della scheda valgono per la scheda, quelle del filmato per il filmato', async ({ app, openTab, testServer }) => {
  const { page, href, menu } = await apri({ openTab, testServer });
  await suona(page);
  await page.mouse.click(150, 100, { button: 'right' });
  await menu.icona('share').first().click();
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe(href);
  await expect(menu.pannelli).toHaveCount(0);
  await suona(page);
  await page.mouse.click(150, 100, { button: 'right' });
  // Il mouse che va sul menu fa togliere il filmatino alla pagina: si guarda l'elemento, anche se è già staccato.
  await menu.icona('mute').first().click();
  await expect.poll(() => page.evaluate(() => window.ultima.muted)).toBe(false);
});

test('il video vero tiene in cima i suoi comandi, anche dentro un collegamento', async ({ openTab, testServer }) => {
  const { page, menu } = await apri({ openTab, testServer });
  for (const sel of ['#vero', '#veroInLink']) {
    await page.locator(sel).click({ button: 'right' });
    await expect(menu.principale).toBeVisible();
    expect((await verbi(menu)).slice(0, 3), sel).toEqual(['playPause', 'mute', 'speed']);
    await page.keyboard.press('Escape');
    await expect(menu.pannelli).toHaveCount(0);
  }
});
