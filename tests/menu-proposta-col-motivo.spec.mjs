// #2782 — esplorazione (provvisoria).

import { test, expect } from './fixtures/electron.mjs';
import { menuDi, nelMondoDelMenu } from './helpers/menuContestuale.mjs';
import { riquadroDelSegno, segniDi } from './helpers/segniDelCorrettore.mjs';
import { batti } from './helpers/tastiera.mjs';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SHOTS = resolve(dirname(fileURLToPath(import.meta.url)), '.shots');
mkdirSync(SHOTS, { recursive: true });

const PAGINA = `<!doctype html><meta charset="utf-8">
<body style="margin:0;padding:20px;font:16px sans-serif">
  <textarea id="ta" lang="it" style="display:block;width:760px;height:120px;font:22px monospace"></textarea>
</body>`;

async function apri(app, openTab, testServer, errori) {
  await app.evaluate(async (_e, errori) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.SPELLCHECK_SEMANTIC]: 'deepseek-flash', [C.ACTIONS.SPELLCHECK_CONTEXT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      featureFlags: { spellcheck: true, spellcheckContext: false },
      correttore: { modelloErrori: true, ripetizioni: true, automatica: false },
    });
    const M = globalThis.SN_ESTERNO.marcature('TESTO_IN_PAGINA');
    const tag = (t, nome) => {
      const a = t.indexOf(`<${nome}>\n`);
      const b = t.indexOf(`</${nome}>`, a);
      if (a < 0 || b < 0) return '';
      const dentro = t.slice(a, b);
      const i = dentro.indexOf(M.inizio);
      return i < 0 ? '' : dentro.slice(i + M.inizio.length + 1, dentro.indexOf(M.fine) - 1);
    };
    const finto = async ({ messages }) => {
      const sistema = String(messages[0].content);
      const t = String(messages[messages.length - 1].content);
      const fine = (text) => ({ text, model: 'finto', provider: 'openrouter', costEur: 0, usage: {} });
      if (sistema.includes('Sei il controllo rapido')) {
        const nuovo = tag(t, 'testo_nuovo');
        const righe = Object.entries(errori).filter(([p]) => nuovo.includes(p)).map(([p, v]) => `[${p}][${v[0]}][${v[1]}][errore]`);
        return fine(righe.join('\n') || 'NIENTE');
      }
      return fine('');
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  }, errori);
  const page = await testServer.openReady(openTab, PAGINA, { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await expect.poll(() => nelMondoDelMenu(app, page, 'globalThis.SN_DIZIONARIO.sbagliata("quseta")'), { timeout: 20_000 }).toBe(true);
  return page;
}

test('esplora', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, { parti: ['parte', 'accordo tra soggetto e verbo'] });
  await page.locator('#ta').click();
  await batti(page, 'la barra a destra parti dal alto con subito le app ');
  const segno = segniDi(page, '.sn-spell-overlay .sn-errore', { hasText: 'parti' });
  await expect(segno).not.toHaveClass(/sn-dubbio/, { timeout: 6000 });
  const b = await riquadroDelSegno(segno);
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { button: 'right' });
  const menu = menuDi(page);
  await expect(menu.pannelli.first()).toBeVisible({ timeout: 5000 });
  await page.waitForTimeout(500);
  const stato = () => menu.valuta(() => {
    const m = document.querySelector('.sn-menu:not(.sn-menu-sub)');
    const r = (e) => { if (!e) return null; const x = e.getBoundingClientRect(); return [Math.round(x.x), Math.round(x.y), Math.round(x.width), Math.round(x.height)]; };
    return {
      menu: r(m),
      icone: [...m.querySelectorAll('.sn-menu-row-btn')].map((e) => [e.getAttribute('aria-label'), e.dataset.snVerbo, r(e)]),
      nome: [m.querySelector('.sn-menu-nome')?.innerText, r(m.querySelector('.sn-menu-nome'))],
      figli: [...m.children].map((e) => [e.className, r(e), e.innerText.slice(0, 60)]),
    };
  });
  console.log(JSON.stringify(await stato(), null, 1));
  await page.screenshot({ path: resolve(SHOTS, 'esplora-riposo.png') });
  const icone = menu.locator('.sn-menu:not(.sn-menu-sub) .sn-menu-row-btn');
  for (let i = 0; i < await icone.count(); i++) {
    if (!(await icone.nth(i).isVisible())) continue;
    await icone.nth(i).hover();
    await page.waitForTimeout(250);
    console.log('HOVER', i, JSON.stringify(await stato()));
    await page.screenshot({ path: resolve(SHOTS, `esplora-hover-${i}.png`) });
  }
});
