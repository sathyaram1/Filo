import { test } from './fixtures/electron.mjs';

const CODICE = '482913';
for (const [nome, corpo] of [
  ['readonly', `<h1>I tuoi codici</h1><label>Codice di recupero: <input readonly value="${CODICE}"></label>`],
  ['campoDelSito', `<label for="rec">Codice di recupero:</label><input id="rec"><script>document.getElementById('rec').value = '264087';</script>`],
  ['iframe', `<h1>Posta</h1><iframe style="width:600px;height:160px" srcdoc="<p>Il tuo codice monouso è ${CODICE}.</p>"></iframe>`],
]) {
  test(`debug ${nome}`, async ({ app, openTab, testServer }) => {
    const page = await testServer.openReady(openTab, `<!doctype html><html><head><title>Banca</title></head><body>${corpo}</body></html>`);
    for (let i = 0; i < 6; i += 1) {
      const s = await app.evaluate(({ BrowserWindow }) => {
        const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
        const t = tm.tabs.find((x) => /^https?:/.test(x.url));
        const a = t.sbAvviso;
        return a ? JSON.stringify({ level: a.level, segnali: a.segnali, title: a.message && a.message.title, diPagina: a.diPagina }) : 'nessuno';
      });
      console.log('AVV', nome, i * 500, s);
      await page.waitForTimeout(500);
    }
  });
}
