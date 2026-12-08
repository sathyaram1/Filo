// Diagnostica temporanea #798.8: si toglie prima della consegna.
import { test, expect } from './fixtures/electron.mjs';

const IMPRONTA = `
  function fnv(s) { var a = 2166136261; for (var i = 0; i < s.length; i++) a = Math.imul(a ^ s.charCodeAt(i), 16777619) >>> 0; return a.toString(16); }
  function scena(doc) { var c = doc.createElement('canvas'); c.width = 80; c.height = 40; var x = c.getContext('2d');
    x.fillStyle = '#1e90ff'; x.fillRect(0, 0, 80, 40); x.fillStyle = '#000'; x.font = '16px sans-serif'; x.fillText('filo', 4, 24); return c; }
`;

async function letture(urls) {
  /* global fnv, scena */
  const c = scena(document);
  const out = { pagina: fnv(c.toDataURL()) };
  const daQui = (W) => { try { return fnv(W.HTMLCanvasElement.prototype.toDataURL.call(c)); } catch (e) { return 'errore ' + e.message; } };
  const carica = (f) => new Promise((res) => { f.addEventListener('load', () => res(), { once: true }); setTimeout(() => res('scaduto'), 8000); });
  const prova = async (nome, dove, url) => {
    const f = document.createElement('iframe'); f.src = url; let p = carica(f); document.body.appendChild(f); await p;
    out[nome + 'Prima'] = daQui(f.contentWindow);
    console.log('[diag] caso ' + nome);
    const r = dove(); p = carica(f); r.appendChild(f); out[nome + 'Carico'] = (await p) || 'ok';
    out[nome + 'Subito'] = daQui(f.contentWindow);
    console.log('[diag] letto ' + nome + ' ' + out[nome + 'Subito'] + ' ' + f.contentWindow.location.href + ' ' + f.contentWindow.HTMLCanvasElement.prototype.toDataURL);
    try { out[nome + 'SuoSubito'] = fnv(scena(f.contentDocument).toDataURL()); } catch (e) { out[nome + 'SuoSubito'] = 'errore ' + e.message; }
    await new Promise((x) => setTimeout(x, 300));
    out[nome] = daQui(f.contentWindow);
    try { out[nome + 'Suo'] = fnv(scena(f.contentDocument).toDataURL()); } catch (e) { out[nome + 'Suo'] = 'errore ' + e.message; }
    try { out[nome + 'Cornice'] = f.contentWindow.frameElement === f; } catch (e) { out[nome + 'Cornice'] = 'errore ' + e.message; }
    try { out[nome + 'Sonda'] = !!Object.getPrototypeOf(f.contentWindow).__filoFpGuard; } catch (e) { out[nome + 'Sonda'] = 'errore'; }
    try { out[nome + 'Href'] = f.contentWindow.location.href; } catch (e) { out[nome + 'Href'] = 'errore'; }
  };
  await prova('nelDocumento', () => { const d = document.createElement('div'); document.body.appendChild(d); return d; }, urls.a);
  await prova('nellOmbra', () => { const h = document.createElement('div'); document.body.appendChild(h); return h.attachShadow({ mode: 'open' }); }, urls.b);
  await prova('nellOmbra2', () => { const h = document.createElement('div'); document.body.appendChild(h); return h.attachShadow({ mode: 'open' }); }, urls.b + '?2');
  await prova('nellOmbraChiusa', () => { const h = document.createElement('div'); document.body.appendChild(h); return h.attachShadow({ mode: 'closed' }); }, urls.b + '?3');
  await prova('nelDocumento2', () => { const d = document.createElement('div'); document.body.appendChild(d); return d; }, urls.a + '?4');
  { const h = document.createElement('div'); document.body.appendChild(h); const sr = h.attachShadow({ mode: 'open' });
    sr.innerHTML = `<iframe src="${urls.c}?inner"></iframe>`; const f = sr.querySelector('iframe'); await carica(f);
    out.inner = daQui(f.contentWindow); out.innerSuo = fnv(scena(f.contentDocument).toDataURL()); }
  { const h = document.createElement('div'); h.setHTMLUnsafe('<template shadowrootmode="open"><p>x</p></template>'); document.body.appendChild(h);
    const sr = h.shadowRoot || h.attachShadow({ mode: 'open' }); out.dsdVero = !!h.shadowRoot; const f = document.createElement('iframe'); f.src = urls.c + '?dsd'; const p = carica(f); sr.appendChild(f); await p;
    out.dsd = daQui(f.contentWindow); out.dsdSuo = fnv(scena(f.contentDocument).toDataURL()); }
  { const f = document.createElement('iframe'); f.src = urls.c + '?mosso2'; let p = carica(f); document.body.appendChild(f); await p;
    const h = document.createElement('div'); document.body.appendChild(h); const sr = h.attachShadow({ mode: 'closed' });
    p = carica(f); sr.append(f); await p; out.mossoAppend = daQui(f.contentWindow); out.mossoAppendSuo = fnv(scena(f.contentDocument).toDataURL()); }
  { const h = document.createElement('div'); document.body.appendChild(h); const sr = h.attachShadow({ mode: 'open' });
    const f = document.createElement('iframe'); f.src = urls.c + '?ombraombra'; let p = carica(f); sr.appendChild(f); await p;
    const h2 = document.createElement('div'); document.body.appendChild(h2); const sr2 = h2.attachShadow({ mode: 'open' });
    p = carica(f); sr2.appendChild(f); await p; out.ombraOmbra = daQui(f.contentWindow); out.ombraOmbraSuo = fnv(scena(f.contentDocument).toDataURL()); }
  // Aggiunto direttamente nell'ombra, senza spostamento.
  { const h = document.createElement('div'); document.body.appendChild(h); const sr = h.attachShadow({ mode: 'open' });
    const f = document.createElement('iframe'); f.src = urls.c; const p = carica(f); sr.appendChild(f); await p; await new Promise((x) => setTimeout(x, 300));
    out.diretto = daQui(f.contentWindow); out.direttoSuo = fnv(scena(f.contentDocument).toDataURL()); out.direttoSonda = !!Object.getPrototypeOf(f.contentWindow).__filoFpGuard; }
  return out;
}

test('diag', async ({ openTab, testServer }) => {
  test.setTimeout(120_000);
  const vuota = '<!doctype html><meta charset="utf-8"><body><p>riquadro</p></body>';
  const urls = { a: testServer.html(vuota), b: testServer.html(vuota), c: testServer.html(vuota) };
  const pagina = testServer.html(`<!doctype html><html><head><meta charset="utf-8"><script>${IMPRONTA}</script></head><body></body></html>`);
  const page = await openTab(pagina);
  page.on('console', (m) => { if (m.text().includes('[diag]')) console.log('CONSOLE', m.text().slice(0, 2000)); });
  await page.waitForFunction(() => document.readyState === 'complete', null, { timeout: 10_000 });
  const on = await page.evaluate(letture, urls);
  console.log(JSON.stringify(on, null, 1));
  const sec = await openTab('filo://security/');
  await sec.waitForSelector('input[name="fp-mode"]', { timeout: 8_000 });
  await sec.locator('input[name="fp-mode"][value="off"]').check();
  await expect(sec.locator('#savedHint')).toHaveClass(/sn-show/, { timeout: 4_000 });
  const p2 = await openTab(pagina + '?off');
  await p2.waitForFunction(() => document.readyState === 'complete', null, { timeout: 10_000 });
  const off = await p2.evaluate(letture, urls);
  console.log('OFF', JSON.stringify(off, null, 1));
  expect(on.pagina).toBeTruthy();
});
