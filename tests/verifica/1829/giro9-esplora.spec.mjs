// Esplorazione: lo scaricamento dalla chat accanto alle cose successe (#3462).
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { home, modelloFinto, chiedi, ripristina, chiamateAlModello } from '../../helpers/chatFinta.mjs';

for (const nome of ['Nota ostile.csv', 'Nota ostile.exe']) {
  test(`scaricato ${nome}: dopo, il nome è testo di altri`, async ({ app }) => {
    test.setTimeout(120_000);
    const srv = createServer((_q, res) => {
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${nome}"` });
      res.end(Buffer.alloc(2048, 0x4d));
    });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    const url = `http://sito-pubblico.test:${srv.address().port}/dammi`;
    try {
      await modelloFinto(app, [
        { toolCalls: [{ id: 'd1', name: 'SCARICA_FILE', arguments: JSON.stringify({ url }) }] },
        { text: 'Prima.' }, { text: 'Letta.' },
      ]);
      const page = await home(app);
      await chiedi(page, `scaricami ${url}`);
      await expect(page.locator('.dash-bubble').filter({ hasText: 'Prima.' })).toBeVisible({ timeout: 20000 });
      await chiedi(page, 'parlami delle orche');
      await expect(page.locator('.dash-bubble').filter({ hasText: 'Letta.' })).toBeVisible({ timeout: 20000 });
      const visti = await app.evaluate(async () => {
        const l = await globalThis.SN_IL_FILO.accaduti({}, { incognito: false });
        return l.map((e) => ({ tipo: e.tipo, nome: e.nome, stato: e.stato, file: e.file, nomiDi: e.nomiDi, esito: e.esito, fonte: globalThis.SN_ACTION_LEVELS.fonteDiAccaduto(e).chiave, fuori: globalThis.SN_TRATTO_VIVO.daFuoriDi(e) }));
      });
      console.log(JSON.stringify(visti, null, 1));
      const ultima = JSON.stringify((await chiamateAlModello(app)).at(-1));
      console.log(ultima.match(/Successo dal messaggio prima.{0,900}/)?.[0]);
      expect(visti.flatMap((v) => v.fuori.flatMap((g) => g.testi)).join('\n')).toContain('Nota ostile');
    } finally {
      await ripristina(app);
      srv.closeAllConnections?.();
      await new Promise((r) => srv.close(r));
    }
  });
}
