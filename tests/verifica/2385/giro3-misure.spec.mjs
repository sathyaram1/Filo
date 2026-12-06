// Verifica #2385 giro 3: una pagina che salva in locale come fanno i piccoli strumenti; una pagina che cresce dopo un clic.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

const pagina = (id, html, titolo = 'Prova') => ({ id, name: 'home', arguments: JSON.stringify({ azione: 'pagina', html, titolo }) });
const giri = (...calls) => [{ text: '', toolCalls: calls }, { text: 'Ecco.' }];
const aperte = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  return w ? w._filoTabs.pagineBolle.aperte() : [];
});
const nellaPagina = (app, id, js) => app.evaluate(({ BrowserWindow }, [i, codice]) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const v = w && w._filoTabs.pagineBolle.vive.get(i);
  return v && v.wc ? v.wc.executeJavaScript(codice) : null;
}, [id, js]);
const visibile = (app, id) => app.evaluate(({ BrowserWindow }, i) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const v = w && w._filoTabs.pagineBolle.vive.get(i);
  return !!(v && v.cornice && v.cornice.getVisible() && v.cornice.getBounds().height > 0);
}, id);
const clic = (app, id, selettore) => app.evaluate(async ({ BrowserWindow }, [i, sel]) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const v = w && w._filoTabs.pagineBolle.vive.get(i);
  const r = await v.wc.executeJavaScript(`(() => { const b = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) }; })()`);
  v.wc.focus();
  v.wc.sendInputEvent({ type: 'mouseDown', x: r.x, y: r.y, button: 'left', clickCount: 1 });
  v.wc.sendInputEvent({ type: 'mouseUp', x: r.x, y: r.y, button: 'left', clickCount: 1 });
  return r;
}, [id, selettore]);

// Come la scrive di solito un modello: la lista si ricorda da sola, letta all'avvio dal salvataggio locale.
const SPESA = `<!doctype html><body style="font:15px system-ui;margin:12px">
<input id="voce" value="latte"> <button id="aggiungi">Aggiungi</button><ul id="lista"></ul>
<script>
const voci = JSON.parse(localStorage.getItem('spesa') || '[]');
const disegna = () => { document.getElementById('lista').innerHTML = voci.map((v) => '<li>' + v + '</li>').join(''); };
document.getElementById('aggiungi').onclick = () => { voci.push(document.getElementById('voce').value); localStorage.setItem('spesa', JSON.stringify(voci)); disegna(); };
disegna();
</script></body>`;

test('k1: un piccolo strumento che si ricorda i dati in locale funziona nella bolla', async ({ app }) => {
  const page = await home(app);
  try {
    await modelloFinto(app, giri(pagina('p1', SPESA, 'Lista della spesa')));
    await chiedi(page, 'fammi una lista della spesa qui in chat');
    await expect.poll(() => aperte(app), { timeout: 15000 }).toHaveLength(1);
    const [id] = await aperte(app);
    await expect(page.locator('.dash-bubble-filo').filter({ hasText: 'Ecco.' }).last()).toBeVisible({ timeout: 15000 });
    await expect.poll(() => visibile(app, id), { timeout: 10000 }).toBe(true);
    await clic(app, id, '#aggiungi');
    await expect.poll(() => nellaPagina(app, id, 'document.querySelectorAll("#lista li").length'), { timeout: 5000, message: 'premuto Aggiungi, la voce compare nella lista' }).toBe(1);
  } finally {
    await ripristina(app);
  }
});

test('k2: una pagina che cresce dopo un clic si allunga nella bolla', async ({ app }) => {
  const CRESCE = `<!doctype html><body style="font:15px system-ui;margin:12px"><button id="b">Mostra la spiegazione</button>
<div id="d" style="display:none;height:300px;background:#f3e3cc">spiegazione lunga</div>
<script>document.getElementById('b').onclick = () => { document.getElementById('d').style.display = 'block'; };</script></body>`;
  const page = await home(app);
  try {
    await modelloFinto(app, giri(pagina('p1', CRESCE, 'Cresce')));
    await chiedi(page, 'una pagina che cresce');
    await expect.poll(() => aperte(app), { timeout: 15000 }).toHaveLength(1);
    const [id] = await aperte(app);
    await expect(page.locator('.dash-bubble-filo').filter({ hasText: 'Ecco.' }).last()).toBeVisible({ timeout: 15000 });
    await expect.poll(() => visibile(app, id), { timeout: 10000 }).toBe(true);
    const posto = page.locator('.dash-bubble-filo .dash-pagina');
    const h0 = (await posto.boundingBox()).height;
    await clic(app, id, '#b');
    await expect.poll(async () => (await posto.boundingBox()).height, { timeout: 5000, message: `partita da ${h0}` }).toBeGreaterThan(h0 + 250);
  } finally {
    await ripristina(app);
  }
});
