import { test, expect } from './fixtures/electron.mjs';

test('misura col sistema vero', async ({ app }) => {
  test.setTimeout(240_000);
  const r = await app.evaluate(async () => {
    const S = globalThis.SN_SCHERMO;
    const out = [];
    for (let i = 0; i < 20; i++) {
      const a = { type: 'VEDI_SCHERMO', finestra: 'Schermo intero' };
      const t = Date.now();
      const p = await S.prepara(a, { settings: { schermo: { guarda: true } }, chiave: `m${i}` });
      out.push({ ms: Date.now() - t, ok: !!(p.voce && p.voce.tipo === 'schermo'), err: p.esito ? JSON.stringify(p.esito.output).slice(0, 120) : '' });
    }
    return out;
  });
  console.log('MISURA', JSON.stringify(r));
  expect(r.every((x) => x.ok)).toBe(true);
});
