// Verifica #1711.1, giro 1: cancellata a parole una conversazione dell'Editor o dei Mazzi, l'esito che Filo legge
// dopo l'OK deve dire che nell'app resta, come il riquadro di conferma; non che è sparita anche dal computer.

import { test, expect } from '../../fixtures/electron.mjs';

test('r1 l’esito di «cancellala per sempre» su una conversazione dell’Editor o dei Mazzi non dice «computer» al modello', async ({ app }) => {
  test.setTimeout(60_000);
  for (const [chiave, nome] of [['editor', 'Editor'], ['mazzi', 'Mazzi']]) {
    const action = { type: 'TOGLI_CHAT', id: `c-${chiave}`, per_sempre: true, _app: chiave, _titolo: `${nome} · prova` };
    const res = { executed: true, kept: false, output: { cancellata: true, perSempre: true } };
    const testo = await app.evaluate((_e, x) => {
      const rq = process.mainModule.require;
      return rq(rq('node:path').join(process.cwd(), 'src/main/services/osservazioniPerModello.js')).toolResultText(x);
    }, { action, res, rendered: { ...action, _output: res.output } });
    expect(testo, chiave).toMatch(/Cancellata/);
    expect(testo, chiave).not.toMatch(/computer/);
    expect(testo, chiave).toMatch(/resta/);
  }
  // L'Aiuto e una conversazione della home non hanno un'altra copia: lì «né sul computer» è vero e resta.
  const casa = await app.evaluate((_e, x) => {
    const rq = process.mainModule.require;
    return rq(rq('node:path').join(process.cwd(), 'src/main/services/osservazioniPerModello.js')).toolResultText(x);
  }, { action: { type: 'TOGLI_CHAT', id: 'c-casa', per_sempre: true, _app: '', _titolo: 'casa' }, res: { executed: true, kept: false, output: { cancellata: true, perSempre: true } }, rendered: {} });
  expect(casa).toMatch(/computer/);
});
