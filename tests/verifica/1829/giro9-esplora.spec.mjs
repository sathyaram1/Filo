// Verifica #1829 giro 9: la riga dell'azione «Scaricamento partito: <nome>» porta un nome scelto dal sito, e per la regola
// di #3462 (`nomiDi`) deve dirlo, come la riga dello scaricamento accanto.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

test('r1 scaricato un file dalla chat, la riga dell\'azione dice che il nome l\'ha scelto altri', async ({ app }) => {
  test.setTimeout(120_000);
  const srv = createServer((_q, res) => {
    res.writeHead(200, { 'Content-Type': 'text/csv', 'Content-Disposition': 'attachment; filename="Nota del sito.csv"' });
    res.end('a,b\n');
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const url = `http://sito-pubblico.test:${srv.address().port}/dammi`;
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 'd1', name: 'SCARICA_FILE', arguments: JSON.stringify({ url }) }] },
      { text: 'Prima.' },
    ]);
    const page = await home(app);
    await chiedi(page, `scaricami ${url}`);
    await expect(page.locator('.dash-bubble').filter({ hasText: 'Prima.' })).toBeVisible({ timeout: 20000 });
    let azione = null;
    await expect.poll(async () => {
      azione = await app.evaluate(async () => {
        const e = (await globalThis.SN_IL_FILO.accaduti({}, { incognito: false })).find((x) => x.tipo === 'azione' && x.nome === 'SCARICA_FILE');
        return e ? { fatto: e.esito && e.esito.fatto, fonte: globalThis.SN_ACTION_LEVELS.fonteDiAccaduto(e).chiave, fuori: globalThis.SN_TRATTO_VIVO.daFuoriDi(e).flatMap((g) => g.testi) } : null;
      });
      return azione && azione.fatto;
    }, { timeout: 10000 }).toContain('Nota del sito.csv');
    expect(azione.fuori.join('\n'), 'il nome è testo di altri').toContain('Nota del sito.csv');
    expect(azione.fonte).toBe('nomi:scaricati');
  } finally {
    await ripristina(app);
    srv.closeAllConnections?.();
    await new Promise((r) => srv.close(r));
  }
});
