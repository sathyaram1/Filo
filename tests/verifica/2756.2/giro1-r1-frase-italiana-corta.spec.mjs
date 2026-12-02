// #2756.2 giro 1 — una frase italiana che le sue parole grammaticali non decidono (corta, o legata con una virgola alle
// frasi inglesi della riga) prende la lingua della riga: il tasto destro su «andatto» propone «mandatory».
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { riquadroDelSegno, segniDi } from '../../helpers/segniDelCorrettore.mjs';
import { batti } from '../../helpers/tastiera.mjs';

test.use({ argomentiInPiu: ['--lang=it-IT'], envInPiu: { LANG: 'it_IT.UTF-8', LANGUAGE: 'it_IT' } });

const PAGINA = `<!doctype html><meta charset="utf-8">
<body style="margin:0;padding:20px;font:16px sans-serif">
  <textarea id="t" style="display:block;width:1100px;height:90px;font:20px monospace"></textarea>
</body>`;
const FINE_EN = 'the ending was great but the middle was really slow and I think they could have cut it ';

async function primaProposta(app, testServer, openTab, testo) {
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.updateSettings({
      featureFlags: { spellcheck: true, spellcheckContext: false },
      correttore: { modelloErrori: false, automatica: false },
    });
  });
  await expect.poll(() => app.evaluate(() => globalThis.__filoDizionarioDiFilo.stato().fase), { timeout: 20_000 }).toBe('pronto');
  const page = await testServer.openReady(openTab, PAGINA, { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await page.locator('#t').click();
  await batti(page, testo);
  const segno = segniDi(page, '.sn-spell-overlay .sn-errore', { hasText: 'andatto' });
  await expect(segno).toHaveCount(1, { timeout: 8000 });
  const b = await riquadroDelSegno(segno);
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { button: 'right' });
  const menu = menuDi(page);
  await expect(menu.primaCorrezione).toBeVisible({ timeout: 5000 });
  return menu.primaCorrezione.locator('.sn-menu-correction-main');
}

// «mandatory» contiene «andato»: si guarda la parola intera, seguita dal suo motivo («Il dizionario…»).
test('r1 una frase italiana legata con la virgola alle frasi inglesi riceve «andato»', async ({ app, openTab, testServer }) => {
  const p = await primaProposta(app, testServer, openTab, `ieri sono andatto al cinema, ${FINE_EN}`);
  await expect(p).toHaveText(/^\s*andato(?!\p{Ll})/u);
});

test('r1 una frase italiana corta in una riga inglese riceve «andato»', async ({ app, openTab, testServer }) => {
  const p = await primaProposta(app, testServer, openTab, `sono andatto. The ${FINE_EN.slice(4)}`);
  await expect(p).toHaveText(/^\s*andato(?!\p{Ll})/u);
});
