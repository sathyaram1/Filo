// Verifica #798.8, giro 1: un riquadro della stessa origine già caricato e poi spostato dentro un'ombra, per altre
// strade (insertBefore, replaceChildren, un antenato spostato, ombra dentro ombra, due spostamenti di fila, un tocco
// subito dopo lo spostamento), legge col rumore della pagina in Automatico, come lo stesso spostamento nel documento.

import { test, expect } from '../../fixtures/electron.mjs';
import { guardiaAccesa } from '../../helpers/guardia.mjs';

const IMPRONTA = `
  function fnv(s) {
    var a = 2166136261, b = 33554467;
    for (var i = 0; i < s.length; i++) { a = Math.imul(a ^ s.charCodeAt(i), 16777619) >>> 0; b = Math.imul(b ^ s.charCodeAt(i), 16777619) >>> 0; }
    return a.toString(16) + b.toString(16);
  }
  function scena(doc) {
    var c = doc.createElement('canvas'); c.width = 80; c.height = 40;
    var x = c.getContext('2d');
    x.fillStyle = '#1e90ff'; x.fillRect(0, 0, 80, 40);
    x.fillStyle = '#000'; x.font = '16px sans-serif'; x.fillText('filo', 4, 24);
    return { c: c, x: x };
  }
  function impronta() { return fnv(scena(document).c.toDataURL()); }
`;

async function spostamenti(figlio) {
  /* global fnv, scena, impronta */
  const { c } = scena(document);
  const out = { pagina: impronta() };
  const leggi = (W) => { try { return fnv(W.HTMLCanvasElement.prototype.toDataURL.call(c)); } catch (e) { return 'errore ' + e.message; } };
  const dalRiquadro = new Map();
  addEventListener('message', (e) => { if (e.data && e.data.lettura) dalRiquadro.set(e.data.lettura, e.data.valore); });
  const attesa = (f, chi) => new Promise((r) => {
    const fine = Date.now() + 8000;
    const giro = () => (dalRiquadro.has(chi) || Date.now() > fine ? r() : setTimeout(giro, 10));
    f.addEventListener('load', giro, { once: true });
  });
  const ombra = (mode, dove = document.body) => { const d = document.createElement('div'); dove.appendChild(d); return d.attachShadow({ mode }); };
  const nelCorpo = () => { const d = document.createElement('div'); document.body.appendChild(d); return d; };
  const prova = async (nome, sposta) => {
    const f = document.createElement('iframe');
    f.src = `${figlio}?${nome}`;
    let p = attesa(f, `?${nome}`);
    nelCorpo().appendChild(f);
    await p;
    dalRiquadro.delete(`?${nome}`);
    p = attesa(f, `?${nome}`);
    sposta(f);
    await p;
    await new Promise((r) => setTimeout(r, 200));
    out[nome] = {
      lettura: leggi(f.contentWindow),
      suo: (() => { try { return fnv(scena(f.contentDocument).c.toDataURL()); } catch (e) { return 'errore ' + e.message; } })(),
      script: dalRiquadro.get(`?${nome}`) || 'nessuna',
    };
  };
  await prova('insertBefore', (f) => { const sr = ombra('open'); sr.appendChild(document.createElement('p')); sr.insertBefore(f, sr.firstChild); });
  await prova('replaceChildren', (f) => ombra('closed').replaceChildren(f));
  await prova('antenato', (f) => { const d = f.parentNode; ombra('open').appendChild(d); });
  await prova('ombraInOmbra', (f) => ombra('closed', ombra('open')).appendChild(f));
  await prova('dueDiFila', (f) => { ombra('open').appendChild(f); ombra('closed').appendChild(f); });
  await prova('toccatoCorpo', (f) => { nelCorpo().appendChild(f); void f.contentWindow.document; });
  await prova('toccatoOmbra', (f) => { ombra('open').appendChild(f); void f.contentWindow.document; });
  return out;
}

async function setFpMode(openTab, mode) {
  const sec = await openTab('filo://security/');
  await sec.waitForSelector('input[name="fp-mode"]', { timeout: 8_000 });
  await sec.locator(`input[name="fp-mode"][value="${mode}"]`).check();
  await expect(sec.locator('#savedHint')).toHaveClass(/sn-show/, { timeout: 4_000 });
}

for (const modo of ['default', 'privacy']) {
  test(`${modo}: un riquadro già caricato e spostato in un'ombra per altre strade ha il rumore della pagina`, async ({ openTab, testServer }) => {
    test.setTimeout(120_000);
    if (modo !== 'default') await setFpMode(openTab, modo);
    const figlio = testServer.html(`<!doctype html><meta charset="utf-8"><body><script>${IMPRONTA}parent.postMessage({ lettura: location.search, valore: impronta() }, '*');</script></body>`);
    const pagina = `<!doctype html><meta charset="utf-8"><title>spostamenti</title><script>${IMPRONTA}</script><body><p>ok</p></body>`;
    const page = await testServer.openReady(openTab, pagina);
    await page.waitForFunction(guardiaAccesa, null, { timeout: 6_000 });
    const on = await page.evaluate(spostamenti, figlio);
    console.log(modo, JSON.stringify(on));
    for (const caso of ['insertBefore', 'replaceChildren', 'antenato', 'ombraInOmbra', 'dueDiFila', 'toccatoCorpo', 'toccatoOmbra']) {
      for (const k of ['lettura', 'suo', 'script']) expect.soft(on[caso][k], `${caso}: ${k}`).toBe(on.pagina);
    }
  });
}
