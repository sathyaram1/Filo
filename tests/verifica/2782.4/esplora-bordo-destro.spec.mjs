// Esplorazione della verifica #2782.4: misura il caso del bordo destro con la regola viva e con la regola spenta.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SHOTS = resolve(dirname(fileURLToPath(import.meta.url)), '../../.shots');
mkdirSync(SHOTS, { recursive: true });

const pose = (menu) => menu.valuta(() => {
  const r = (e) => { const b = e.getBoundingClientRect(); return { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) }; };
  const menu = document.querySelector('.sn-menu');
  const frase = menu.querySelector('.sn-menu-frase');
  return {
    menu: r(menu),
    frase: frase && !frase.hidden ? { ...r(frase), testo: frase.textContent, cls: frase.className } : null,
    vista: { w: innerWidth, h: innerHeight },
  };
});

for (const spenta of [false, true]) {
  for (const xPunto of ['bordo', 'meta']) {
    test(`bordo destro, regola ${spenta ? 'spenta' : 'viva'}, punto ${xPunto}`, async ({ openTab }) => {
      const pagina = await openTab('filo://manage/manage.html');
      await pagina.waitForLoadState('domcontentloaded');
      await pagina.waitForFunction(() => window.__mgTest && window.SN_FEEDBACK && window.SN_MENU_ICONS);
      const fb = {
        _id: 'fb-bordo-destro', text: 'Feedback in coda.', name: 'In coda', seq: 12, subSeq: 0, status: 'todo',
        reviewDecision: 'accepted', clientId: 'tester@example.com', createdAt: '2026-06-22T10:00:00Z', images: [],
      };
      await pagina.evaluate((f) => { window.__mgTest.setAdmin(true); window.__mgTest.setData([f]); window.__mgTest.setTab('queue'); }, fb);
      const riga = pagina.locator(`.mg-item[data-id="${fb._id}"]`);
      await expect(riga).toBeVisible();
      await riga.evaluate((el, xPunto) => {
        const b = el.getBoundingClientRect();
        const x = xPunto === 'bordo' ? innerWidth - 6 : Math.round(innerWidth / 2);
        el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: x, clientY: b.top + b.height / 2 }));
      }, xPunto);
      const menu = menuDi(pagina);
      const fidato = menu.locator('.sn-menu-griglia .sn-menu-row-btn[aria-label="🤝 Segna fidato"], .sn-menu-griglia .sn-menu-row-btn[aria-label="Segna fidato"]').first();
      await expect(fidato).toBeVisible();
      if (spenta) {
        await menu.valuta(() => {
          const s = document.createElement('style');
          s.textContent = '.sn-menu-frase.sn-menu-frase-destra { left: -1px !important; right: auto !important; }';
          (document.head || document.documentElement).appendChild(s);
        });
      }
      await pagina.waitForTimeout(300);
      await fidato.hover();
      await expect.poll(async () => (await pose(menu)).frase?.testo || '').toContain('ti fidi');
      const ora = await pose(menu);
      await pagina.screenshot({ path: resolve(SHOTS, `verifica-2782.4-${spenta ? 'spenta' : 'viva'}-${xPunto}.png`) });
      const f = ora.frase;
      console.log('MISURA', spenta ? 'spenta' : 'viva', xPunto, JSON.stringify({ menu: ora.menu, frase: { x: f.x, y: f.y, w: f.w, h: f.h, cls: f.cls }, vista: ora.vista, fine: f.testo.slice(-40) }));
    });
  }
}
