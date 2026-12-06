// Verifica #2385 giro 3, rilievo 3: un piccolo strumento scritto come lo scrive un modello (si ricorda i dati in locale)
// nella bolla non parte, perché il salvataggio locale la pagina non ce l'ha e il codice si ferma alla prima riga.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

const pagina = (id, html, titolo = 'Prova') => ({ id, name: 'home', arguments: JSON.stringify({ azione: 'pagina', html, titolo }) });
const giri = (...calls) => [{ text: '', toolCalls: calls }, { text: 'Ecco.' }];
const viva = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const v = w && [...w._filoTabs.pagineBolle.vive.values()][0];
  return v && v.wc && v.cornice && v.cornice.getVisible() ? v.id : null;
});
const nellaPagina = (app, id, js) => app.evaluate(({ BrowserWindow }, [i, codice]) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const v = w && w._filoTabs.pagineBolle.vive.get(i);
  return v && v.wc ? v.wc.executeJavaScript(codice) : null;
}, [id, js]);
const clic = (app, id, selettore) => app.evaluate(async ({ BrowserWindow }, [i, sel]) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const v = w && w._filoTabs.pagineBolle.vive.get(i);
  const r = await v.wc.executeJavaScript(`(() => { const b = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) }; })()`);
  v.wc.focus();
  v.wc.sendInputEvent({ type: 'mouseDown', x: r.x, y: r.y, button: 'left', clickCount: 1 });
  v.wc.sendInputEvent({ type: 'mouseUp', x: r.x, y: r.y, button: 'left', clickCount: 1 });
}, [id, selettore]);

const SPESA = `<!doctype html><body style="font:15px system-ui;margin:12px">
<input id="voce" value="latte"> <button id="aggiungi">Aggiungi</button><ul id="lista"></ul>
<script>
const voci = JSON.parse(localStorage.getItem('spesa') || '[]');
const disegna = () => { document.getElementById('lista').innerHTML = voci.map((v) => '<li>' + v + '</li>').join(''); };
document.getElementById('aggiungi').onclick = () => { voci.push(document.getElementById('voce').value); localStorage.setItem('spesa', JSON.stringify(voci)); disegna(); };
disegna();
</script></body>`;

test('r3 una lista della spesa che si ricorda le voci in locale funziona nella bolla', async ({ app }) => {
  const page = await home(app);
  try {
    await modelloFinto(app, giri(pagina('p1', SPESA, 'Lista della spesa')));
    await chiedi(page, 'fammi una lista della spesa qui in chat');
    await expect(page.locator('.dash-bubble-filo').filter({ hasText: 'Ecco.' }).last()).toBeVisible({ timeout: 15000 });
    await expect.poll(() => viva(app), { timeout: 15000 }).not.toBeNull();
    const id = await viva(app);
    await clic(app, id, '#aggiungi');
    await expect.poll(() => nellaPagina(app, id, 'document.querySelectorAll("#lista li").length'), { timeout: 5000, message: 'premuto Aggiungi, la voce compare nella lista' }).toBe(1);
  } finally {
    await ripristina(app);
  }
});
