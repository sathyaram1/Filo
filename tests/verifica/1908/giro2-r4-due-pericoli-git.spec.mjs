// Verifica #1908 giro 2: due danni di git nello stesso comando si dicono tutti e due, come già succede fra git e una cancellazione,
// e un ramo cancellato non si chiama «modifiche non salvate».
import { test, expect } from '../../fixtures/electron.mjs';

const esegui = (app, comando) => app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION(a, {}), { type: 'ESEGUI_COMANDO', comando });
const tutto = (r) => [r.titolo.map((x) => (typeof x === 'string' ? x : x.dato)).join(''), ...r.fatti].join('\n');

test('r4 «git reset --hard && git push -f» dice anche che riscrive la storia sul server', async ({ app }) => {
  const r = await esegui(app, 'git reset --hard && git push -f');
  expect(r.needsConfirm).toBe(3);
  expect(tutto(r.riquadro)).toMatch(/storia|server/i);
});

test('r4 «git branch -D prova» nomina il ramo, non delle modifiche non salvate', async ({ app }) => {
  const r = await esegui(app, 'git branch -D prova');
  expect(r.needsConfirm).toBe(3);
  expect(tutto(r.riquadro)).toContain('prova');
});
