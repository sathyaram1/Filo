// Esplorazione della verifica #2971: audio in streaming e scheda cambiata durante l'attesa.
import { test, expect } from '../../fixtures/electron.mjs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const base = cartellaTemporanea('filo-ver2971-');
const caso = join(base, 'caso.json');
const registro = join(base, 'registro.jsonl');

test.use({
  envInPiu: {
    FILO_YTDLP_COMANDO: JSON.stringify([require('electron'), join(process.cwd(), 'tests', 'helpers', 'ytdlpFinto.mjs')]),
    FILO_YTDLP_FINTO_CASO: caso,
    FILO_YTDLP_FINTO_REGISTRO: registro,
  },
});
test.beforeAll(() => { mkdirSync(base, { recursive: true }); });
test.afterAll(() => { togliCartella(base); });

const PAGINA = (tag) => `<!doctype html><html><head><title>Brano di prova - YouTube</title></head>
  <body style="margin:0;padding:24px"><${tag} id="v" controls style="width:480px;height:270px;display:block;background:#222"></${tag}>
  <script>const ms = new MediaSource(); document.getElementById('v').src = URL.createObjectURL(ms);</script></body></html>`;

test('audio in streaming: un avviso solo nella finestra, niente nella pagina', async ({ openTab, testServer, avvisi }) => {
  test.setTimeout(60_000);
  const parti = join(base, 'parti-a'); const lascia = join(base, 'lascia-a');
  writeFileSync(caso, JSON.stringify({ titolo: 'Brano audio', pausaMs: 40, parti, aspetta: lascia }));
  writeFileSync(registro, '');
  const page = await testServer.openReady(openTab, PAGINA('audio'));
  await expect.poll(() => page.evaluate(() => document.getElementById('v').src.startsWith('blob:'))).toBe(true);
  await page.locator('#v').click({ button: 'right', position: { x: 40, y: 40 } });
  await menuDi(page).locator('.sn-menu button', { hasText: 'Salva audio come' }).click();
  const vista = await avvisi();
  await expect(vista.locator('.shell-notif', { hasText: /^.*Preparo l'audio: Brano di prova/ })).toBeVisible({ timeout: 15000 });
  await page.waitForTimeout(1500);
  await expect(page.locator('.sn-toast')).toHaveCount(0);
  writeFileSync(parti, '');
  await expect(vista.locator('.shell-notif', { hasText: 'Scaricamento avviato: Brano audio' })).toBeVisible({ timeout: 15000 });
  await expect(vista.locator('.shell-notif:not([data-closing="1"])', { hasText: /Preparo|Scaricamento avviato/ })).toHaveCount(1, { timeout: 500 });
  writeFileSync(lascia, '');
  await expect(vista.locator('.shell-notif', { hasText: 'Scaricato: Brano audio' })).toBeVisible({ timeout: 15000 });
  rmSync(parti, { force: true }); rmSync(lascia, { force: true });
});

test('scheda cambiata subito dopo il clic: l\'attesa si dice lo stesso nella finestra', async ({ openTab, testServer, avvisi }) => {
  test.setTimeout(60_000);
  const parti = join(base, 'parti-b'); const lascia = join(base, 'lascia-b');
  writeFileSync(caso, JSON.stringify({ titolo: 'Video altra scheda', pausaMs: 40, parti, aspetta: lascia }));
  writeFileSync(registro, '');
  const page = await testServer.openReady(openTab, PAGINA('video'));
  await expect.poll(() => page.evaluate(() => document.getElementById('v').src.startsWith('blob:'))).toBe(true);
  await page.locator('#v').click({ button: 'right', position: { x: 40, y: 40 } });
  await menuDi(page).locator('.sn-menu button', { hasText: 'Salva video come' }).click();
  await testServer.openReady(openTab, '<!doctype html><title>Altra</title><p>altra');
  const vista = await avvisi();
  await expect(vista.locator('.shell-notif', { hasText: 'Preparo il video: Brano di prova' })).toBeVisible({ timeout: 15000 });
  writeFileSync(parti, ''); writeFileSync(lascia, '');
  await expect(vista.locator('.shell-notif', { hasText: 'Scaricato: Video altra scheda' })).toBeVisible({ timeout: 20000 });
});
