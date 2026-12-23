import { test, expect } from '../../fixtures/electron.mjs';
import { prepara, lancia } from './chat.mjs';

test('r4 i file nominati nel comando che ssh lancia sull\'altro computer non sono siti', async ({ app }) => {
  test.setTimeout(60_000);
  await prepara(app);
  const domanda = 'collegati a server.example e fammi vedere il programma';
  expect((await lancia(app, 'ssh server.example ls', domanda))._nonCompare, 'il computer l\'ha nominato l\'utente').toBeUndefined();
  for (const comando of ['ssh server.example "cat main.py"', 'ssh server.example "tail -n 1000 README.md"', 'ssh server.example cat main.py']) {
    const c = await lancia(app, comando, domanda);
    expect.soft(c._nonCompare, `${comando}: ${c._confirm && c._confirm.motivo}`).toBeUndefined();
  }
});
