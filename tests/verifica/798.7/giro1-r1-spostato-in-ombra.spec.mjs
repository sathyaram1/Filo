// Verifica #798.7 giro 1, rilievo 1: un riquadro della stessa origine che ha già caricato e viene spostato dentro
// un'ombra ricarica senza nessuna protezione, in Automatico: il canvas della pagina e il suo escono come con Off.
import { test, expect } from '../../fixtures/electron.mjs';

async function setFpMode(openTab, mode) {
  const sec = await openTab('filo://security/');
  await sec.waitForSelector('input[name="fp-mode"]', { timeout: 8_000 });
  await sec.locator(`input[name="fp-mode"][value="${mode}"]`).check();
  await expect(sec.locator('#savedHint')).toHaveClass(/sn-show/, { timeout: 4_000 });
}

const IMPRONTA = `
  function fnv(s) { var a = 2166136261; for (var i = 0; i < s.length; i++) a = Math.imul(a ^ s.charCodeAt(i), 16777619) >>> 0; return a.toString(16); }
  function scena(doc) { var c = doc.createElement('canvas'); c.width = 80; c.height = 40; var x = c.getContext('2d');
    x.fillStyle = '#1e90ff'; x.fillRect(0, 0, 80, 40); x.fillStyle = '#000'; x.font = '16px sans-serif'; x.fillText('filo', 4, 24); return c; }
`;

async function letture(urls) {
  const c = scena(document);
  const out = { pagina: fnv(c.toDataURL()) };
  const daQui = (W) => { try { return fnv(W.HTMLCanvasElement.prototype.toDataURL.call(c)); } catch (e) { return 'errore ' + e.message; } };
  const carica = (f) => new Promise((res) => { f.addEventListener('load', () => res(), { once: true }); setTimeout(() => res('scaduto'), 8000); });
  const prova = async (nome, dove, url) => {
    const f = document.createElement('iframe'); f.src = url; let p = carica(f); document.body.appendChild(f); await p;
    const r = dove(); p = carica(f); r.appendChild(f); out[nome + 'Carico'] = (await p) || 'ok';
    out[nome] = daQui(f.contentWindow);
    try { out[nome + 'Suo'] = fnv(scena(f.contentDocument).toDataURL()); } catch (e) { out[nome + 'Suo'] = 'errore ' + e.message; }
  };
  // Spostato altrove nel documento: per confronto, ha il rumore.
  await prova('nelDocumento', () => { const d = document.createElement('div'); document.body.appendChild(d); return d; }, urls.a);
  await prova('nellOmbra', () => { const h = document.createElement('div'); document.body.appendChild(h); return h.attachShadow({ mode: 'open' }); }, urls.b);
  return out;
}

test('r1 un riquadro della stessa origine spostato in un\'ombra dopo il carico ha il rumore della pagina', async ({ openTab, testServer }) => {
  test.setTimeout(120_000);
  const vuota = '<!doctype html><meta charset="utf-8"><body><p>riquadro</p></body>';
  const urls = { a: testServer.html(vuota), b: testServer.html(vuota) };
  const pagina = testServer.html(`<!doctype html><html><head><meta charset="utf-8"><script>${IMPRONTA}</script></head><body></body></html>`);
  const leggi = async (s) => {
    const page = await openTab(pagina + s);
    await page.waitForFunction(() => document.readyState === 'complete', null, { timeout: 10_000 });
    return page.evaluate(letture, urls);
  };
  const on = await leggi('');
  await setFpMode(openTab, 'off');
  const off = await leggi('?off');
  expect(on.pagina).not.toBe(off.pagina);
  expect(on.nelDocumentoCarico).toBe('ok');
  expect(on.nellOmbraCarico).toBe('ok');
  expect(on.nelDocumento, 'spostato nel documento').toBe(on.pagina);
  expect.soft(on.nellOmbra, 'spostato nell\'ombra: il canvas della pagina letto dal riquadro').toBe(on.pagina);
  expect.soft(on.nellOmbraSuo, 'spostato nell\'ombra: il canvas del riquadro').not.toBe(off.nellOmbraSuo);
});
