// Il modulo di ricerca nella home di un sito: un form GET con un campo di testo, che porta sullo stesso sito.
// L'indirizzo che ne esce è quello che il sito stesso costruirebbe con le parole dell'utente.
// Chi scarica la home: pageRead.js. Prove: tests/unit/pageRead.test.mjs.
'use strict';

const { decodificaEntita } = require('./pageText');
const { tag } = require('./markupLineare');

const MAX_CARATTERI = 2_000_000;
const radice = (h) => h.toLowerCase().replace(/^www\./, '').split('.').slice(-2).join('.');

/** `home`: l'indirizzo della pagina. → { url, campo } o null. */
function moduloDiRicerca(html, home) {
  let base;
  try { base = new URL(home); } catch (_) { return null; }
  const testo = String(html || '').slice(0, MAX_CARATTERI);
  const chiusura = /<\/form>/gi;
  let finito = 0;
  for (const { attr, fine } of tag(testo, 'form')) {
    if (fine <= finito) continue;
    chiusura.lastIndex = fine;
    const chiuso = chiusura.exec(testo);
    if (!chiuso) break;
    finito = chiuso.index;
    const metodo = (/\bmethod\s*=\s*["']?([a-z]+)/i.exec(attr) || [])[1] || 'get';
    if (metodo.toLowerCase() !== 'get') continue;
    const azione = (/\baction\s*=\s*["']([^"']*)["']/i.exec(attr) || /\baction\s*=\s*([^\s>]+)/i.exec(attr) || [])[1] || base.href;
    let dest = null;
    try { dest = new URL(decodificaEntita(azione), base); } catch (_) { dest = null; }
    if (!dest || (dest.protocol !== 'https:' && dest.protocol !== 'http:') || radice(dest.hostname) !== radice(base.hostname)) continue;
    let campo = '';
    const nascosti = [];
    for (const { attr: a } of tag(testo.slice(fine, finito), 'input')) {
      const tipo = ((/\btype\s*=\s*["']?([a-z]+)/i.exec(a) || [])[1] || 'text').toLowerCase();
      const nome = (/\bname\s*=\s*["']([^"']+)["']/i.exec(a) || /\bname\s*=\s*([^\s>]+)/i.exec(a) || [])[1] || '';
      if (!nome) continue;
      if (tipo === 'hidden') {
        const v = (/\bvalue\s*=\s*["']([^"']*)["']/i.exec(a) || [])[1] || '';
        nascosti.push([decodificaEntita(nome), decodificaEntita(v)]);
      } else if (!campo && (tipo === 'search' || tipo === 'text')) campo = decodificaEntita(nome);
    }
    if (!campo) continue;
    dest.hash = '';
    dest.search = '';
    for (const [n, v] of nascosti) dest.searchParams.append(n, v);
    return { url: dest.href, campo };
  }
  return null;
}

module.exports = { moduloDiRicerca };
