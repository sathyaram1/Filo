// Verifica #1551.3 giro 1: sonda del meccanismo, un riquadro fisso messo coi punti della finestra col testo Enorme.
import { test, expect } from '../../fixtures/electron.mjs';

test('r3 un riquadro fisso messo al punto di un elemento ci arriva col testo Enorme', async ({ app }) => {
  await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ textScale: 1.5 }));
  let home = null;
  await expect.poll(() => {
    home = app.windows().find((w) => { try { return w.url().startsWith('filo://newtab'); } catch (_) { return false; } });
    return !!home;
  }, { timeout: 10_000 }).toBe(true);
  await expect(home.locator('#sendBtn')).toBeVisible({ timeout: 8_000 });
  await expect.poll(() => home.evaluate(() => Number(getComputedStyle(document.documentElement).zoom) || 1), { timeout: 5_000 }).toBe(1.5);
  const m = await home.evaluate(() => {
    const ancora = document.querySelector('#sendBtn').getBoundingClientRect();
    const d = document.createElement('div');
    Object.assign(d.style, { position: 'fixed', width: '10px', height: '10px', left: `${ancora.left}px`, top: `${ancora.top}px` });
    document.body.appendChild(d);
    const r = d.getBoundingClientRect();
    d.remove();
    return { ancora: { x: ancora.left, y: ancora.top }, riquadro: { x: r.left, y: r.top }, iw: innerWidth };
  });
  console.log(JSON.stringify(m));
  expect(Math.abs(m.riquadro.x - m.ancora.x), JSON.stringify(m)).toBeLessThanOrEqual(2);
});
