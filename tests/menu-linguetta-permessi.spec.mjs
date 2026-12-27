// #2087 — il tasto destro sulla linguetta: niente «Aiuto», e i permessi ricordati per il sito una riga ciascuno. Il clic
// su una riga toglie quella scelta sola, le altre restano, e al menu dopo la riga non c'è più. La strada per la domanda
// «chiedi» sull'avviso del sito la provano tests/safebrowse.spec.mjs (tasto destro sull'avviso, Alt+H).
import { test, expect } from './fixtures/electron.mjs';
import { tastoDestro, aspettaMenu, scegli, apriEAspetta, fotoDelMenu } from './helpers/menuLinguetta.mjs';

// Le risposte ricordate per un sito, scritte dove Filo le tiene e rilette da lì, come all'avvio.
async function ricorda(app, scelte) {
  await app.evaluate(async (_m, scelte) => {
    const rq = process.mainModule.require;
    const p = rq('node:path');
    const disco = rq(p.join(process.cwd(), 'src/main/shim/storage.js'));
    await disco.set({ sitePermissions: scelte });
    await rq(p.join(process.cwd(), 'src/main/services/permessiPagine.js')).carica();
  }, scelte);
}

// «Tieni l'accesso qui» dipende dalla privacy di serie, e le eccezioni del sito (#1813) da ogni pagina web: non da questo
// lavoro. Le prove guardano il resto, e il loro posto.
const CONNESSO = /^(Tieni l'accesso qui|Non tenere l'accesso)$/;
const ECCEZIONI = /^(Consenti la pubblicità qui|Blocca la pubblicità qui|Blocca questo sito)$/;
const senzaConnesso = (voci) => voci.map((x) => x.testo).filter((t) => !CONNESSO.test(t) && !ECCEZIONI.test(t));

const ricordate = (shell) => shell.evaluate(async () => {
  const r = await window.filoShell.message({ type: 'permessi_siti_get' });
  return (r && r.scelte ? r.scelte : []).map((s) => `${s.parte}:${s.si}`).sort();
});

test('scheda di un sito senza permessi ricordati: niente Aiuto, nessuna riga dei permessi', async ({ app, shell, testServer }) => {
  const id = await apriEAspetta(app, testServer.html('<title>Uno</title><p>uno'));
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  const voci = await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Duplica'));
  const testi = senzaConnesso(voci);
  expect(testi).toEqual(['Blocca', 'Duplica', 'Muta', 'Osserva questa scheda', 'Chiudi']);
  expect(voci.some((x) => x.hover)).toBe(false);
});

test('microfono consentito e notifiche negate: due righe, il clic su una toglie solo quella', async ({ app, shell, testServer }) => {
  const url = testServer.html('<title>Riunione</title><p>stanza');
  const origine = new URL(url).origin;
  await ricorda(app, { [`${origine}|audio`]: true, [`${origine}|notifiche`]: false, 'https://altro.example|video': true });
  const id = await apriEAspetta(app, url);

  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  const voci = await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Duplica'));
  // Nel menu a icone (#2555) le righe dei permessi stanno sotto la griglia, scritte: sono dati del sito.
  expect(senzaConnesso(voci)).toEqual(['Blocca', 'Duplica', 'Muta', 'Osserva questa scheda', 'Chiudi', 'Microfono: consentito', 'Notifiche: negate']);
  const righe = await app.evaluate(({ BrowserWindow }) => {
    const m = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('filo://shell/menu.html'));
    return m.webContents.executeJavaScript(`[...document.querySelectorAll('button.item.riga')].map((b) => ({ testo: b.querySelector('.lbl').innerText.trim(), cella: b.classList.contains('cella') }))`);
  });
  expect(righe.map((r) => r.testo)).toEqual(['Microfono: consentito', 'Notifiche: negate']);
  expect(righe.every((r) => !r.cella)).toBe(true);
  const tutte = voci.map((x) => x.testo);
  const connesso = tutte.findIndex((t) => CONNESSO.test(t));
  if (connesso >= 0) expect(connesso).toBeLessThan(tutte.indexOf('Microfono: consentito'));
  expect(voci.filter((x) => x.hover).map((x) => x.hover)).toEqual(['Togli', 'Togli']);
  expect(voci.find((x) => x.testo === 'Microfono: consentito').icona).toBe(true);
  await fotoDelMenu(app, 'tests/.shots/menu-linguetta-permessi.png');
  // La riga sotto il mouse (o scelta da tastiera) mostra «Togli».
  await app.evaluate(({ BrowserWindow }) => {
    const m = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('filo://shell/menu.html'));
    return m.webContents.executeJavaScript(`[...document.querySelectorAll('button.item')].find((b) => /Notifiche/.test(b.textContent)).classList.add('attiva')`);
  });
  await fotoDelMenu(app, 'tests/.shots/menu-linguetta-permessi-hover.png');
  await scegli(app, 'Notifiche: negate');

  await expect.poll(() => ricordate(shell), { timeout: 8_000 }).toEqual(['audio:true', 'video:true']);
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  const dopo = await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Duplica') && !v.some((x) => x.testo === 'Notifiche: negate'));
  expect(senzaConnesso(dopo)).toEqual(['Blocca', 'Duplica', 'Muta', 'Osserva questa scheda', 'Chiudi', 'Microfono: consentito']);
});

test('da tastiera: giù dall\'ultima fila della griglia scende alle righe dei permessi, e Invio toglie quella accesa', async ({ app, shell, testServer }) => {
  const url = testServer.html('<title>Riunione</title><p>stanza');
  const origine = new URL(url).origin;
  await ricorda(app, { [`${origine}|audio`]: true, [`${origine}|notifiche`]: false });
  const id = await apriEAspetta(app, url);
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Notifiche: negate'));
  const nelMenu = (js) => app.evaluate(({ BrowserWindow }, js) => {
    const m = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('filo://shell/menu.html'));
    return m ? m.webContents.executeJavaScript(js) : null;
  }, js);
  const tasto = (k) => app.evaluate(({ BrowserWindow }, k) => {
    const m = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('filo://shell/menu.html'));
    m.webContents.sendInputEvent({ type: 'keyDown', keyCode: k });
    m.webContents.sendInputEvent({ type: 'char', keyCode: k === 'Enter' ? '\r' : k });
    m.webContents.sendInputEvent({ type: 'keyUp', keyCode: k });
  }, k);
  const accesa = () => nelMenu(`(document.querySelector('.item.attiva .lbl') || {}).textContent || ''`);
  await tasto('Right');
  await expect.poll(accesa).toBe('Blocca');
  // Le eccezioni del sito (#1813) possono portare la griglia su due file: si scende finché si arriva alle righe.
  for (let i = 0, prima = 'Blocca'; i < 3; i++) {
    await tasto('Down');
    await expect.poll(accesa).not.toBe(prima);
    prima = await accesa();
    if (prima === 'Microfono: consentito') break;
  }
  await expect.poll(accesa).toBe('Microfono: consentito');
  await tasto('Down');
  await expect.poll(accesa).toBe('Notifiche: negate');
  await tasto('Up');
  await expect.poll(accesa).toBe('Microfono: consentito');
  await tasto('Enter');
  await expect.poll(() => ricordate(shell), { timeout: 8_000 }).toEqual(['notifiche:false']);
});
