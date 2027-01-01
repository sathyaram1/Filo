// Giro 4 di #4296, r2 r4 r5: la chat accanto e un'immagine nella casella della home; e i gesti che Filo non vede.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { chatAccanto } from '../../helpers/chatAccanto.mjs';
import { createServer } from 'node:http';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const impedimento = (app) => app.evaluate(async (_e, f) => {
  const M = process.mainModule.require(f);
  const r = await M.impedimento({ ...M.FONTI, schermoIntero: async () => false, batteria: async () => null, modelli: () => false }, { ultimo: true });
  return r ? r.codice : null;
}, join(ROOT, 'src', 'main', 'impedimentiAggiornamento.js'));

test('r2 una domanda a metà nella chat accanto a un sito ferma l\'aggiornamento', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, '<title>Sito</title><p>ciao</p>');
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.chatAccanto.comanda('apri'));
  const c = await chatAccanto(app);
  await c.locator('#input').click();
  await c.keyboard.type('una domanda lunga lasciata a metà');
  await expect.poll(() => impedimento(app), { timeout: 5_000 }).not.toBe(null);
});

test('r2 un\'immagine messa nella casella della home e non mandata ferma l\'aggiornamento', async ({ app }) => {
  const h = await home(app);
  await app.evaluate(({ clipboard, ClipboardItem, nativeImage }) => {
    const png = nativeImage.createFromBitmap(Buffer.alloc(40 * 40 * 4, 120), { width: 40, height: 40 }).toPNG();
    return clipboard.write([new ClipboardItem({ 'image/png': new Blob([png], { type: 'image/png' }) })]);
  });
  await h.locator('#input').click();
  await h.keyboard.press(process.platform === 'darwin' ? 'Meta+v' : 'Control+v');
  await h.waitForTimeout(1500);
  await expect.poll(() => impedimento(app), { timeout: 5_000 }).not.toBe(null);
});

const QUIZ = '<h1 id="q">Domanda 1</h1><button id="x">Roma</button><script>let n=1;x.onclick=()=>{q.textContent="Domanda "+(++n)}</script>';
test.describe('pagine', () => {
  test.use({ hostInPiu: ['telematici.agenziaentrate.gov.it', 'www.paginaquiz.it'] });
  const conSito = async (html, fai) => {
    const sito = createServer((q, r) => {
      if (q.method === 'POST') { q.resume(); q.on('end', () => r.end('{}')); return; }
      r.setHeader('content-type', 'text/html');
      r.end(`<!doctype html><title>Pagina</title>${q.url === '/quiz' ? QUIZ : html(sito.address().port)}`);
    });
    await new Promise((r) => sito.listen(0, '127.0.0.1', r));
    try { await fai(sito.address().port); } finally { sito.closeAllConnections(); sito.close(); }
  };

  test('r4 senza il giudizio del modello, una statistica mandata dal sito non vale come salvataggio', async ({ app, openTab }) => {
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ security: { privacy: { livello: 'delicate' } } }));
    await conSito(() => '<form><label><input type="radio" name="r" id="r1">Residente</label><label><input type="radio" name="r">No</label><select id="s"><option>Scegli<option>Roma</select><button>Invia</button></form><script>document.onchange=()=>fetch("/track",{method:"POST",body:"{}"})</script>', async (porta) => {
      const p = await openTab(`http://telematici.agenziaentrate.gov.it:${porta}/modulo`);
      await p.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
      await p.locator('#r1').check();
      await p.locator('#s').focus();
      await p.keyboard.press('ArrowDown');
      await p.waitForTimeout(3500);
      expect(await impedimento(app)).not.toBe(null);
    });
  });

  test('r5 il primo clic in un riquadro di un altro sito', async ({ app, openTab }) => {
    await conSito((porta) => `<iframe src="http://www.paginaquiz.it:${porta}/quiz" width="600" height="400"></iframe>`, async (porta) => {
      const p = await openTab(`http://127.0.0.1:${porta}/fuori`);
      await expect.poll(() => p.frames().some((x) => x.url().includes('/quiz'))).toBe(true);
      await p.waitForTimeout(1500);
      await p.frames().find((x) => x.url().includes('/quiz')).locator('#x').click();
      await p.waitForTimeout(3500);
      expect(await impedimento(app)).not.toBe(null);
    });
  });

  test('r5 una partita giocata con le frecce', async ({ app, openTab, testServer }) => {
    const p = await testServer.openReady(openTab, '<title>2048</title><p id="g">0</p><script>onkeydown=(e)=>{e.preventDefault();g.textContent=+g.textContent+2}</script>');
    for (let i = 0; i < 6; i++) await p.keyboard.press(i % 2 ? 'ArrowLeft' : 'ArrowDown');
    await expect(p.locator('#g')).toHaveText('12');
    await p.waitForTimeout(3500);
    expect(await impedimento(app)).not.toBe(null);
  });
});
