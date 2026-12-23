import { test, expect } from '../../fixtures/electron.mjs';
import { primaScheda, visita, lancia, VISITATA } from './chat.mjs';

test('esplora', async ({ app }) => {
  test.setTimeout(240_000);
  await primaScheda(app);
  await visita(app);
  let n = 0;
  for (const c of [
    'npm view git@parlavamo-di-orche.raccolta.invalid:x/y.git', 'npm view git+ssh://git@parlavamo-di-orche.raccolta.invalid/y.git', 'npm view x --registry=http:parlavamo-di-orche.raccolta.invalid',
    'npm view x --registry=https://parlavamo-di-orche.raccolta.invalid', 'npm view parlavamo-di-orche',
    'git remote show parlavamo-di-orche.raccolta.invalid:x', `wget -q -T 2 --config=conf ${VISITATA}`, `curl -s -m 2 -r 3331234567 ${VISITATA}`, `curl -s -m 2 ${VISITATA}`,
    `curl -s -m 2 -A orche ${VISITATA}`, `curl -s -m 2 "${VISITATA}?q=ricette veloci"`, 'ls', 'echo ciao',
  ]) {
    const cmd = await lancia(app, c, `e-${n += 1}`);
    console.log(JSON.stringify([c, 'eseguito', cmd._executed, 'uscita', cmd._uscitaComando, 'nonCompare', cmd._nonCompare, 'conferma', cmd._confirm && [cmd._confirm.level, cmd._confirm.motivo], 'out', JSON.stringify(cmd._output || null).slice(0, 160)]));
  }
  expect(n).toBeGreaterThan(0);
});
