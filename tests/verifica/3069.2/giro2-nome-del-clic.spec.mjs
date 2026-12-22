// Verifica #3069.2 giro 2: la porta del giro 1 rifatta (nome dell'icona = voce che riceve il clic), con tastiera, tema
// scuro, indirizzo tagliato e ogni altra icona del menu della coda.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { condividiComeSuMac } from '../../helpers/condividiComeSuMac.mjs';
import { oggiFa } from '../../helpers/istanti.mjs';

const DELFINI = 'https://esempio.it/delfini?a=1&b=due%20tre#capo';
const LUNGO = `https://lungo.esempio.it/${'x'.repeat(9000)}`;
const appunti = (app) => app.evaluate(({ clipboard }) => clipboard.readText());

async function semina(app) {
  await app.evaluate(async (_e, pagine) => {
    const E = globalThis.SN_FILO_EVENTI;
    const qui = await globalThis.SN_IL_FILO.dispositivo();
    for (const p of pagine) await globalThis.SN_IL_FILO.importa(E.riga(E.crea(E.TIPI.NAVIGAZIONE, { url: p.url, titolo: p.titolo, ...(p.titolo === 'balene' ? { urlTagliato: true } : {}) }, { ts: p.ts, dispositivo: qui })));
  }, [{ url: LUNGO, titolo: 'balene', ts: oggiFa(0.26, 1000) }, { url: DELFINI, titolo: 'delfini', ts: oggiFa(0.25, 2000) }]);
}

async function nomiDi(page, bersaglio, foto) {
  await bersaglio.click({ button: 'right' });
  const m = menuDi(page);
  await expect(m.principale).toBeVisible();
  const icone = m.locator('.sn-menu:not(.sn-menu-sub) .sn-menu-griglia .sn-menu-row-btn:not(.sn-menu-row-overflow):visible');
  const out = [];
  for (let i = 0, n = await icone.count(); i < n; i++) {
    await icone.nth(i).hover();
    out.push({ verbo: await icone.nth(i).getAttribute('data-sn-verbo'), aria: await icone.nth(i).getAttribute('aria-label'), riga: (await m.nome.first().textContent()).trim() });
  }
  if (foto) {
    await m.icona('share').first().hover();
    await m.principale.screenshot({ path: `tests/.shots/3069.2-g2-${foto}.png` });
  }
  await m.tastiera.press('Escape');
  await expect(m.pannelli).toHaveCount(0);
  return out;
}

test('coda del filo su Mac: nome, clic, tasto P e indirizzo tagliato, in chiaro e in scuro', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const riquadri = await condividiComeSuMac(app);
  await semina(app);
  const page = await openTab('filo://newtab/');
  const riga = page.locator('.dash-pagine').last();
  await riga.locator('.dash-pagine-testa').click();
  const delfini = riga.locator('.dash-pagina', { hasText: 'delfini' });
  const balene = riga.locator('.dash-pagina', { hasText: 'balene' });
  for (const tema of ['light', 'dark']) {
    await page.evaluate((t) => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: t } }), tema);
    await expect(page.locator('html')).toHaveAttribute('data-sn-theme', tema);
    for (const [nome, b] of [['delfini', delfini], ['balene', balene]]) {
      const voci = await nomiDi(page, b, `${nome}-${tema}`);
      console.log(tema, nome, JSON.stringify(voci));
      const share = voci.filter((v) => v.verbo === 'share');
      expect(share).toHaveLength(1);
      expect(share[0].riga).toMatch(/^Copia l’indirizzo/);
      for (const v of voci.filter((x) => ['share', 'openTab', 'remove'].includes(x.verbo))) expect(v.aria.replace(/[^\p{L}]/gu, '').startsWith(v.riga.split(' · ')[0].replace(/[^\p{L}]/gu, '')), JSON.stringify(v)).toBe(true);
    }
  }
  const m = menuDi(page);
  for (const [b, atteso] of [[delfini, DELFINI], [balene, 'https://lungo.esempio.it/']]) {
    for (const come of ['clic', 'P']) {
      await app.evaluate(({ clipboard }) => clipboard.writeText('prima'));
      await b.click({ button: 'right' });
      await expect(m.principale).toBeVisible();
      if (come === 'clic') await m.icona('share').first().click();
      else await m.tastiera.press('p');
      await expect.poll(() => appunti(app), { message: come }).toBe(atteso);
      await expect(m.pannelli).toHaveCount(0);
    }
  }
  expect(await riquadri()).toEqual([]);
});
