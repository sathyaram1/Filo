import { test } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';

const righe = (n) => Array.from({ length: n }, (_, i) => `Riga ${i} incollata`);
async function incolla(app, page, testo) {
  await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), testo);
  await page.keyboard.press('Control+V');
  await page.evaluate(() => new Promise((r) => setTimeout(r, 0)));
}
const vuoto = (page) => page.evaluate(() => { const d = document.getElementById('doc'); d.innerHTML = '<p><br></p>'; d.focus(); getSelection().collapse(d.firstChild, 0); });
const tasti = async (page, seq) => { for (const s of seq) { if (s.startsWith('<')) await page.keyboard.press(s.slice(1)); else await page.keyboard.type(s); } };

test('tema scuro dopo l\'incolla', async ({ app, openTab }) => {
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  mkdirSync('tests/.shots', { recursive: true });
  await vuoto(page);
  await tasti(page, ['> Una citazione ']);
  await incolla(app, page, righe(52).join('\n'));
  await page.evaluate(() => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: 'dark' } }));
  await page.waitForTimeout(900);
  await page.evaluate(() => document.querySelector('#doc blockquote').scrollIntoView({ block: 'start' }));
  await page.screenshot({ path: 'tests/.shots/3380-dark.png' });
});

test('riassunto mare montagna', async ({ openTab }) => {
  test.setTimeout(200_000);
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await page.evaluate(() => {
    window.__reply = 'TITOLO: Il mare\nRIASSUNTO: Un testo sul mare.';
    const MSG = window.SN_MSG.MSG;
    const orig = window.chrome.runtime.sendMessage.bind(window.chrome.runtime);
    window.__c = [];
    window.chrome.runtime.sendMessage = (msg, cb) => {
      let r = null;
      if (msg && msg.type === MSG.AI_REQUEST) { window.__c.push(msg.action); r = { ok: true, text: window.__reply }; }
      else if (msg && msg.type === MSG.FILO_GET_MEMORY) r = { ok: true, memory: {} };
      if (r) { if (typeof cb === 'function') { cb(r); return undefined; } return Promise.resolve(r); }
      return orig(msg, cb);
    };
  });
  const scrivi = (t) => page.evaluate((t) => { const d = document.getElementById('doc'); d.innerHTML = `<p>${t}</p>`; d.dispatchEvent(new Event('input', { bubbles: true })); }, t);
  const doc = (p) => Array.from({ length: 150 }, (_, i) => `${p}${i % 40}`).join(' ');
  const meta = () => page.evaluate(() => { const c = JSON.parse(localStorage.getItem('filo.editor.collection')); const f = c.files.find((x) => x.id === c.activeId); return [f.meta.title, f.meta.summary]; });
  await scrivi(doc('mare')); await page.waitForTimeout(9000);
  console.log('mare', await page.evaluate(() => window.__c), await meta());
  for (const vuota of ['', '   \n', 'TITOLO: La montagna\nRIASSUNTO:', '""']) {
    await page.evaluate((v) => { window.__reply = v; window.__c = []; }, vuota);
    const base = doc(`mont${vuota.length}x`);
    await scrivi(base); await page.waitForTimeout(9000);
    for (const p of ['a', 'b', 'c']) { await scrivi(`${base} parola${p}`); await page.waitForTimeout(8500); }
    console.log(JSON.stringify(vuota), await page.evaluate(() => window.__c), await meta());
  }
  // A mano si riprova sempre.
  await page.evaluate(() => { window.__reply = 'TITOLO: T\nRIASSUNTO: Nuovo.'; });
});
