import { test, expect } from '../../fixtures/electron.mjs';
import { computer, MB } from './aiuto.mjs';

test('r1: i file uguali di due programmi fuori dalle cartelle solite non sono copie di troppo', async ({ app }) => {
  const pc = await computer(app);
  for (const v of ['progetti/foto-ai/venv', 'progetti/tesi/venv']) {
    pc.scrivi(`${v}/pyvenv.cfg`, 'home = /usr/bin', 40);
    pc.scrivi(`${v}/lib/python3.12/site-packages/torch/lib/libtorch_cuda.so`, Buffer.alloc(2 * MB, 'c'), 40);
  }
  for (const v of ['Giochi/Strada', 'Giochi/Corsa']) {
    pc.scrivi(`${v}/gioco.exe`, v, 40);
    pc.scrivi(`${v}/motore/engine.dll`, Buffer.alloc(3 * MB, 'e'), 40);
  }
  await pc.notteEMattina();
  expect((await pc.messaggi()).map((m) => m.testo)).toEqual([]);
});
