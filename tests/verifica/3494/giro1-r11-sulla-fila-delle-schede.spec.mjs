// #3494: un documento lasciato sulla fila delle schede si apre, come Filo dice a chi chiede come si fa.
import { test, expect, docx, riga, join, writeFileSync, cartellaTemporanea } from './comune.mjs';

test('r11 un Word lasciato sulla fila delle schede si apre', async ({ app, shell }) => {
  const word = join(cartellaTemporanea('filo-documento-'), 'contratto.docx');
  writeFileSync(word, docx(riga('Contratto')));
  const b = await shell.locator('#tabs').boundingBox();
  const s = await shell.context().newCDPSession(shell);
  for (const type of ['dragEnter', 'dragOver', 'drop']) await s.send('Input.dispatchDragEvent', { type, x: b.x + b.width - 30, y: b.y + b.height / 2, data: { items: [], files: [word], dragOperationsMask: 1 } });
  await expect.poll(() => app.windows().filter((w) => w.url().startsWith('filo://documento/')).length, { timeout: 10_000 }).toBe(1);
});
