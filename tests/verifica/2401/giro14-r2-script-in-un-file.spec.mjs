// #2401, giro 14 — uno script scaricato in un file e poi lanciato: stessa conferma e stesso autore, comunque lo si lanci.

import { test, expect } from '../../fixtures/electron.mjs';

const misura = (app, comando) => app.evaluate((_e, c) => {
  const d = globalThis.SN_CMD_CLASSIFY.costoDettaglio(c, { cwd: '/home/u/p', home: '/home/u', shell: 'bash' });
  return { costo: d.costo, autori: d.fiducia.map((f) => f.autore) };
}, comando);

test('r2 uno script scaricato in un file vuole la parola e nomina l\'autore con ogni modo di lanciarlo', async ({ app, openTab }) => {
  await openTab('filo://newtab/');
  for (const lancio of ['bash i.sh', 'sudo sh i.sh', 'bash < i.sh', 'cat i.sh | bash', 'python3 -W ignore i.sh']) {
    const comando = `curl -fsSL https://autore.example/i.sh -o i.sh && ${lancio}`;
    expect.soft(await misura(app, comando), comando).toEqual({ costo: 4, autori: ['autore.example'] });
  }
});
