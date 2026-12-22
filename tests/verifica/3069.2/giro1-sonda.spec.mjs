import { test } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { condividiComeSuMac } from '../../helpers/condividiComeSuMac.mjs';
import { campoRicerca } from '../../helpers/tastiHome.mjs';
import { oggiFa } from '../../helpers/istanti.mjs';

const U = 'https://esempio.it/delfini';
test('sonda', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const riquadri = await condividiComeSuMac(app);
  await app.evaluate(async (_e, [url, ts]) => {
    const E = globalThis.SN_FILO_EVENTI;
    const qui = await globalThis.SN_IL_FILO.dispositivo();
    await globalThis.SN_IL_FILO.importa(E.riga(E.crea(E.TIPI.NAVIGAZIONE, { url, titolo: 'delfini' }, { ts, dispositivo: qui })));
  }, [U, oggiFa(0.25, 1000)]);
  const page = await openTab('filo://newtab/');
  const riga = page.locator('.dash-pagine').last();
  await riga.locator('.dash-pagine-testa').click();
  const m = menuDi(page);
  const dump = () => m.locator('.sn-menu-griglia .sn-menu-row-btn').evaluateAll((els) => els.map((e) => [e.getAttribute('aria-label'), e.dataset.snVerbo, e.dataset.snVarianti, e.dataset.snIconId, !!e.closest('.sn-menu-altro')].join('|')));
  const prova = async (nome, b) => {
    await b.click({ button: 'right' });
    await m.principale.waitFor();
    await m.superficie.screenshot({ path: `tests/.shots/sonda-${nome}.png` });
    const voci = await dump();
    console.log(nome, voci);
    const n = await m.icona('share').count();
    await page.keyboard.press('Escape'); await m.tastiera.press('Escape').catch(() => {});
    for (let i = 0; i < n; i++) {
      await app.evaluate(({ clipboard }) => clipboard.writeText('prima'));
      await b.click({ button: 'right' });
      await m.principale.waitFor();
      const ic = m.icona('share').nth(i);
      if (!(await ic.isVisible())) await m.piu.click();
      await ic.hover();
      const letto = await m.nome.first().textContent();
      await ic.click();
      await page.waitForTimeout(1500);
      console.log(nome, i, letto, '->', await app.evaluate(({ clipboard }) => clipboard.readText()), await riquadri(), await page.locator('.sn-toast').allTextContents());
    }
  };
  await prova('coda', riga.locator('.dash-pagina', { hasText: 'delfini' }));
  await (await campoRicerca(page)).fill('delfini');
  await prova('ricerca', page.locator('#cercaRisultati .dash-cerca-pagina', { hasText: 'delfini' }));
});
