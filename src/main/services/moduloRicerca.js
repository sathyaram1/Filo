// Il modulo di ricerca nella home di un sito: un form GET con un campo di testo, che porta sullo stesso sito.
// L'indirizzo che ne esce è quello che il sito stesso costruirebbe con le parole dell'utente.
// Lo scarica e lo usa pageRead.js; prove in tests/unit/pageRead.test.mjs.

'use strict';

const PT = require('./pageText');

function moduloDiRicerca(html, home) {
  let base = null;
  try { base = new URL(home); } catch (_) { return null; }
  const radice = (h) => h.toLowerCase().replace(/^www\./, '').split('.').slice(-2).join('.');
  for (const m of String(html || '').slice(0, 2000000).matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/gi)) {
    const attr = m[1];
    const metodo = (/\bmethod\s*=\s*["']?([a-z]+)/i.exec(attr) || [])[1] || 'get';
    if (metodo.toLowerCase() !== 'get') continue;
    const azione = (/\baction\s*=\s*["']([^"']*)["']/i.exec(attr) || /\baction\s*=\s*([^\s>]+)/i.exec(attr) || [])[1] || base.href;
    let dest = null;
    try { dest = new URL(PT.decodificaEntita(azione), base); } catch (_) { dest = null; }
    if (!dest || (dest.protocol !== 'https:' && dest.protocol !== 'http:') || radice(dest.hostname) !== radice(base.hostname)) continue;
    let campo = '';
    const nascosti = [];
    for (const c of m[2].matchAll(/<input\b([^>]*)>/gi)) {
      const a = c[1];
      const tipo = ((/\btype\s*=\s*["']?([a-z]+)/i.exec(a) || [])[1] || 'text').toLowerCase();
      const nome = (/\bname\s*=\s*["']([^"']+)["']/i.exec(a) || /\bname\s*=\s*([^\s>]+)/i.exec(a) || [])[1] || '';
      if (!nome) continue;
      if (tipo === 'hidden') {
        const v = (/\bvalue\s*=\s*["']([^"']*)["']/i.exec(a) || [])[1] || '';
        nascosti.push([PT.decodificaEntita(nome), PT.decodificaEntita(v)]);
      } else if (!campo && (tipo === 'search' || tipo === 'text')) campo = PT.decodificaEntita(nome);
    }
    if (!campo) continue;
    dest.hash = '';
    dest.search = '';
    for (const [n, v] of nascosti) dest.searchParams.append(n, v);
    return { url: dest.href, campo };
  }
  return null;
}

function urlConParole(modulo, parole) {
  const u = new URL(modulo.url);
  u.searchParams.set(modulo.campo, String(parole || '').replace(/\s+/g, ' ').trim());
  return u.href;
}

module.exports = { moduloDiRicerca, urlConParole };
