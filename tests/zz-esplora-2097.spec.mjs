import { test, expect } from './fixtures/electron.mjs';

test('esplora la carta della home di un timer che suona', async ({ app }) => {
  await app.evaluate(async () => {
    const fine = new Date(Date.now() - 1000).toISOString();
    await globalThis.SN_STORAGE.setRaw('filo_timers', [{ id: 'e1', label: 'Pasta', kind: 'timer', startedAt: new Date(Date.now() - 600000).toISOString(),
      endsAt: fine, ringing: true, suonaDa: fine, durataMs: 600000, chat: 'c-1' }]);
    globalThis.SN_BROADCAST_LIVE?.();
  });
  let home = null;
  await expect.poll(() => { home = app.windows().find((w) => w.url().startsWith('filo://newtab')); return !!home; }).toBe(true);
  const carta = home.locator('#accade .dash-carta[data-tipo="timer"]');
  await expect(carta).toHaveAttribute('data-suona', '1', { timeout: 10_000 });
  await carta.click({ button: 'right', position: { x: 30, y: 12 } });
  await home.waitForTimeout(800);
  await home.screenshot({ path: 'tests/.shots/zz-home.png' });
});
