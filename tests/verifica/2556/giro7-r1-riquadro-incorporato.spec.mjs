// Verifica #2556, giro 7: il colore sotto un elemento manca nei riquadri incorporati (iframe), e chi lo usa si ferma.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { paginaDelloStrato } from '../../helpers/riquadri.mjs';

const FOTO = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="120"><rect width="300" height="120" fill="white"/><text x="20" y="60" font-size="28">Fattura 4821</text></svg>');
const DENTRO = `<body style='margin:20px;background:#fff'><img id='foto' width='300' height='120' src='${FOTO}'><div id='campo' contenteditable style='width:260px'>Testo da tagliare</div></body>`;
const PAGINA = `<!doctype html><html><head><title>Riquadro</title></head><body style="margin:40px;background:#fff">
  <iframe id="dentro" width="460" height="260"></iframe>
  <script>document.getElementById('dentro').srcdoc = ${JSON.stringify(DENTRO)};</script></body></html>`;

async function lettoreFinto(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.TRANSCRIBE_IMAGE]: 'gemma' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const righe = [{ testo: 'Fattura 4821', x1: 60, y1: 200, x2: 700, y2: 600 }];
    const finto = (vero) => async (opts) => (JSON.stringify(opts.messages || '').includes('Trascrivi ESATTAMENTE il testo')
      ? { text: JSON.stringify({ righe }), model: 'finto', provider: 'finto', costEur: 0, usage: {} } : vero(opts));
    const P = globalThis.SN_PROVIDERS;
    P.completeWithFallback = finto(P.completeWithFallback);
    P.streamCompleteWithFallback = finto(P.streamCompleteWithFallback);
  });
}

test('r1 «Trascrivi» su un\'immagine dentro un riquadro incorporato mostra il suo testo', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await lettoreFinto(app);
  await page.frameLocator('#dentro').locator('#foto').click({ button: 'right', position: { x: 150, y: 60 } });
  const menu = menuDi(page);
  await expect(menu.locator('.sn-menu').first()).toBeVisible();
  await menu.scegli(menu.locator('.sn-menu button', { hasText: 'Trascrivi' }).first());
  const strato = await paginaDelloStrato(app, page);
  await expect(strato.locator('.sn-tr-overlay.sn-tr-pronto')).toBeVisible({ timeout: 10_000 });
  await expect(strato.locator('.sn-tr-riga')).toHaveText(['Fattura 4821']);
});

test('r1 passare su «Taglia» sbiadisce il testo scelto anche dentro un riquadro incorporato', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  const campo = page.frameLocator('#dentro').locator('#campo');
  await campo.click();
  await campo.evaluate((e) => getSelection().selectAllChildren(e));
  await campo.click({ button: 'right', position: { x: 30, y: 8 } });
  const menu = menuDi(page);
  const taglia = menu.icona('cut');
  await expect(taglia).toBeAttached();
  if (!(await taglia.isVisible())) await menu.piu.click();
  await taglia.hover();
  await expect(menu.locator('.sn-menu-velo-pezzo').first()).toBeVisible({ timeout: 3000 });
});
