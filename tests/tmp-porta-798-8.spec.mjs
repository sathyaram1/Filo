// Prova temporanea #798.8: si toglie prima della consegna.
import { test, expect } from './fixtures/electron.mjs';

const IMPRONTA = `
  function fnv(s) { var a = 2166136261; for (var i = 0; i < s.length; i++) a = Math.imul(a ^ s.charCodeAt(i), 16777619) >>> 0; return a.toString(16); }
  function scena(doc) { var c = doc.createElement('canvas'); c.width = 80; c.height = 40; var x = c.getContext('2d');
    x.fillStyle = '#1e90ff'; x.fillRect(0, 0, 80, 40); x.fillStyle = '#000'; x.font = '16px sans-serif'; x.fillText('filo', 4, 24); return c; }
`;

async function letture(url) {
  /* global fnv, scena */
  const out = { pagina: fnv(scena(document).toDataURL()) };
  const carica = (f) => new Promise((res) => { f.addEventListener('load', () => res(), { once: true }); setTimeout(() => res('scaduto'), 8000); });
  for (const modo of ['vuoto', 'indice', 'nuovoInOmbra']) {
    const h = document.createElement('div'); document.body.appendChild(h); const sr = h.attachShadow({ mode: 'open' });
    const f = document.createElement('iframe'); f.src = url + '?' + modo; const p = carica(f);
    if (modo === 'nuovoInOmbra') { sr.appendChild(f); for (let i = 0; i < 5; i++) { void window[i]; void window.length; } }
    else {
      sr.appendChild(f);
      // Un altro riquadro vuoto nella pagina mentre quello nell'ombra carica: chi prepara i vuoti fa il giro.
      const v = document.createElement('iframe'); document.body.appendChild(v);
      if (modo === 'indice') { for (let i = 0; i < window.length; i++) { try { void window[i].document; } catch (e) {} } }
    }
    await p;
    out[modo] = fnv(scena(f.contentDocument).toDataURL());
  }
  return out;
}

test('porta', async ({ openTab, testServer }) => {
  test.setTimeout(120_000);
  const url = testServer.html('<!doctype html><meta charset="utf-8"><body><p>riquadro</p></body>');
  const pagina = testServer.html(`<!doctype html><html><head><meta charset="utf-8"><script>${IMPRONTA}</script></head><body></body></html>`);
  const page = await openTab(pagina);
  await page.waitForFunction(() => document.readyState === 'complete', null, { timeout: 10_000 });
  const on = await page.evaluate(letture, url);
  console.log(JSON.stringify(on));
  expect(on.pagina).toBeTruthy();
});
