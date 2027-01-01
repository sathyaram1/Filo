// Una scelta lasciata a metà coi pezzi che i siti di oggi si costruiscono da sé: Filo non la vede, si aggiorna, e alla
// riapertura non c'è più.

import { test, expect } from '../../fixtures/electron.mjs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const impedimento = (app) => app.evaluate(async (_e, f) => {
  const M = process.mainModule.require(f);
  const r = await M.impedimento({ ...M.FONTI, schermoIntero: async () => false, batteria: async () => null, modelli: () => false });
  return r ? r.codice : null;
}, join(ROOT, 'src', 'main', 'impedimentiAggiornamento.js'));

const componente = (dentro) => `<div id="h"></div><script>h.attachShadow({mode:'open'}).innerHTML='${dentro}'</script>`;
const giu = async (p) => { await p.locator('#x').focus(); await p.keyboard.press('ArrowDown'); };
const clic = (p) => p.locator('#x').click();
const incolla = async (p, app) => {
  await app.evaluate(({ clipboard, ClipboardItem, nativeImage }) => {
    const png = nativeImage.createFromBitmap(Buffer.alloc(40 * 40 * 4, 120), { width: 40, height: 40 }).toPNG();
    return clipboard.write([new ClipboardItem({ 'image/png': new Blob([png], { type: 'image/png' }) })]);
  });
  await p.locator('#x').click();
  await p.keyboard.press(process.platform === 'darwin' ? 'Meta+v' : 'Control+v');
  await expect(p.locator('img, li')).toHaveCount(1);
};
for (const [cosa, html, gesto] of [
  ['una tendina dentro un componente della pagina', componente('<select id="x"><option>Scegli<option>Roma</select>'), giu],
  ['una spunta dentro un componente della pagina', componente('<label><input type="checkbox" id="x">Accetto</label>'), clic],
  ['una data dentro un componente della pagina', componente('<input type="date" id="x">'), async (p) => { await p.locator('#x').focus(); await p.keyboard.type('02031990'); }],
  ['una tendina disegnata dalla pagina', `<form><button type="button" id="c" role="combobox" aria-haspopup="listbox" aria-expanded="false">Scegli</button><input type="hidden" name="prov" id="v"></form><div id="m"></div>
    <script>c.onclick=()=>{m.innerHTML='<ul role="listbox"><li role="option" id="x">Roma</ul>';m.querySelector('#x').onclick=()=>{c.textContent='Roma';v.value='RM';m.innerHTML=''}}</script>`,
  async (p) => { await p.locator('#c').click(); await p.locator('#x').click(); }],
  ['un interruttore disegnato dalla pagina', '<form><button type="button" id="x" role="switch" aria-checked="false" onclick="this.setAttribute(\'aria-checked\',\'true\')">Consenso</button></form>', clic],
  ['un\'immagine incollata in un editor', '<div id="x" contenteditable style="width:300px;height:100px"></div>', incolla],
  ['un allegato incollato', `<form><div id="x" tabindex="0" style="width:300px;height:100px">Incolla qui</div><ul id="l"></ul></form>
    <script>addEventListener('paste',(e)=>{for(const f of e.clipboardData.files)l.innerHTML+='<li>'+f.name})</script>`, incolla],
]) {
  test(`r1 ferma l'aggiornamento: ${cosa}`, async ({ app, openTab, testServer }) => {
    const p = await testServer.openReady(openTab, `<title>Modulo</title>${html}`);
    expect(await impedimento(app)).toBe(null);
    await gesto(p, app);
    await expect.poll(() => impedimento(app), { timeout: 5_000 }).toBe('testo');
  });
}
