// #4268 giro 1, r9: con Download su un altro disco, un installatore tolto non libera quello pieno: non si elimina subito.
import { test, expect } from '../../fixtures/electron.mjs';
import { mkdtempSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { SALUTE_DIR } from './computer.mjs';

test('r9 Download su un altro disco: niente eliminato per sempre, niente spazio promesso', async ({ app }) => {
  test.skip(process.platform !== 'linux' || statSync('/dev/shm').dev === statSync(homedir()).dev, 'serve un secondo disco');
  const dir = mkdtempSync('/dev/shm/filo-dl-');
  const f = join(dir, 'Blender-setup.exe');
  writeFileSync(f, 'x');
  utimesSync(f, new Date(Date.now() - 4e9), new Date(Date.now() - 4e9));
  const piano = await app.evaluate(async (_e, { dir, SALUTE_DIR }) => {
    const S = globalThis.SN_SALUTE;
    const v = await process.mainModule.require(`${SALUTE_DIR}/file.js`).installatori(dir, [{ file: 'Blender-setup.exe', prodotto: 'Blender', versione: '4', descrizione: 'Setup' }], [{ nome: 'Blender', versione: '4' }]);
    const p = S.componi({ lettura: { quando: Date.now(), disco: { liberi: 2 * S.GB, totali: 100 * S.GB }, file: v.map((x) => ({ ...x, peso: 9 * S.GB })), avvii: [] } });
    return { libera: p.libera, subito: p.voci.filter((x) => x.subito).length };
  }, { dir, SALUTE_DIR });
  expect(piano).toEqual({ libera: 0, subito: 0 });
});
