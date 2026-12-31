// Un file Markdown impaginato (#3493). Non è filoMarkdown.js, che rende le risposte dei modelli: qui ci sono tabelle,
// elenchi annidati, caselle, link ai file vicini, e ogni blocco dice la sua riga. Il file può averlo scritto chiunque:
// l'HTML che contiene si mostra come testo. Logica pura. Sentinella: tests/unit/lettoreFile.test.mjs.

(function (global) {
  'use strict';

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  // { href } per il web e la posta, { vicino } per un file accanto, { ancora } per un punto della pagina; null il resto.
  function destinazione(url) {
    const u = String(url || '').trim();
    if (/^(?:https?:\/\/|mailto:)/i.test(u)) return { href: u };
    if (u.startsWith('#')) return { ancora: u.slice(1) };
    if (!u || /^[a-z][a-z0-9+.-]*:/i.test(u) || /^[/\\]{2}/.test(u)) return null;
    let p = u.split('#')[0].split('?')[0];
    try { p = decodeURIComponent(p); } catch (_) {}
    return p ? { vicino: p } : null;
  }

  function link(testo, url) {
    const d = destinazione(url);
    if (!d) return testo;
    if (d.href) return `<a class="md-link" href="${esc(d.href)}" target="_blank" rel="noopener noreferrer nofollow" title="${esc(d.href)}">${testo}</a>`;
    // Senza href: l'indirizzo sarebbe quello interno del lettore, e finirebbe nel tasto destro, nel trascinamento, nel clic centrale.
    if (d.ancora) return `<a class="md-link" role="link" tabindex="0" data-ancora="${esc(d.ancora)}">${testo}</a>`;
    return `<a class="md-link" role="link" tabindex="0" data-vicino="${esc(d.vicino)}" title="Apri «${esc(d.vicino)}»">${testo}</a>`;
  }

  function inLinea(grezzo) {
    const tenuti = [];
    const tieni = (html) => `\u0000${tenuti.push(html) - 1}\u0000`;
    let s = String(grezzo).replace(/\u0000/g, '');
    s = s.replace(/(`+)([\s\S]*?[^`])\1(?!`)/g, (_m, _a, c) => tieni(`<code>${esc(c.trim() || c)}</code>`));
    s = s.replace(/\\([\\`*_{}[\]()#+\-.!|~>])/g, (_m, c) => tieni(esc(c)));
    // Un'immagine resta il suo nome: caricarla da internet direbbe a chi l'ha messa lì che il file è stato aperto.
    s = s.replace(/!\[([^\]]*)\]\(\s*<?([^)\s>]*)>?(?:\s+["'][^)]*["'])?\s*\)/g, (_m, alt, u) => tieni(link(`<span class="md-img">${esc(alt || u || 'immagine')}</span>`, u)));
    s = s.replace(/\[((?:[^\][]|\[[^\]]*\])*)\]\(\s*<?([^)\s>]*(?:\([^)\s]*\)[^)\s>]*)?)>?(?:\s+["'][^)]*["'])?\s*\)/g, (_m, t, u) => tieni(link(stile(esc(t)), u)));
    s = s.replace(/<((?:https?:\/\/|mailto:)[^>\s]+)>/gi, (_m, u) => tieni(link(esc(u), u)));
    s = s.replace(/\bhttps?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]]/gi, (u) => tieni(link(esc(u), u)));
    let out = stile(esc(s));
    for (let giro = 0; giro < 4 && out.includes('\u0000'); giro++) out = out.replace(/\u0000(\d+)\u0000/g, (_m, n) => tenuti[Number(n)] || '');
    return out;
  }
  function stile(s) {
    return s.replace(/(\*\*|__)(?=\S)([\s\S]*?\S)\1/g, '<strong>$2</strong>')
      .replace(/~~(?=\S)([\s\S]*?\S)~~/g, '<s>$1</s>')
      .replace(/(^|[^\w*])\*(?=[^\s*])([^*\n]*?[^\s*])\*(?![\w*])/g, '$1<em>$2</em>')
      .replace(/(^|[^\w])_(?=[^\s_])([^_\n]*?[^\s_])_(?![\w])/g, '$1<em>$2</em>')
      .replace(/ {2,}\n/g, '<br>');
  }

  const VOCE = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
  const ancora = (t) => String(t).toLowerCase().replace(/<[^>]+>/g, '').replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s+/g, '-');
  const celleDi = (r) => r.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));

  // `base`: la riga del file (da 0) da cui parte questo pezzo. Ogni blocco porta la sua in data-r, da 1.
  function blocchi(righe, base, livello) {
    let out = '';
    let i = 0;
    const r = (n) => ` data-r="${base + n + 1}"`;
    while (i < righe.length) {
      const riga = righe[i];
      if (!riga.trim()) { i++; continue; }
      const recinto = /^\s{0,3}(`{3,}|~{3,})\s*([\w+#.-]*)/.exec(riga);
      if (recinto) {
        let j = i + 1;
        while (j < righe.length && !(righe[j].trim().startsWith(recinto[1]) && !righe[j].trim().replace(/^[`~]+/, ''))) j++;
        out += `<pre${r(i)} data-lingua="${esc(recinto[2])}"><code>${esc(righe.slice(i + 1, j).join('\n'))}</code></pre>`;
        i = j + 1;
        continue;
      }
      const titolo = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(riga);
      if (titolo) {
        const n = titolo[1].length;
        out += `<h${n}${r(i)} data-id="${esc(ancora(titolo[2]))}">${inLinea(titolo[2])}</h${n}>`;
        i++;
        continue;
      }
      if (/^\s{0,3}(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/.test(riga)) { out += `<hr${r(i)}>`; i++; continue; }
      if (/^\s{0,3}>/.test(riga)) {
        let j = i;
        while (j < righe.length && righe[j].trim() && (/^\s{0,3}>/.test(righe[j]) || j > i)) j++;
        const dentro = righe.slice(i, j).map((x) => x.replace(/^\s{0,3}>\s?/, ''));
        out += `<blockquote${r(i)}>${livello < 12 ? blocchi(dentro, base + i, livello + 1) : esc(dentro.join('\n'))}</blockquote>`;
        i = j;
        continue;
      }
      if (/\|/.test(riga) && /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/.test(righe[i + 1] || '') && /-/.test(righe[i + 1])) {
        const versi = celleDi(righe[i + 1]).map((c) => (/^:.*:$/.test(c) ? 'center' : /:$/.test(c) ? 'right' : ''));
        const cella = (tag, c, k) => `<${tag}${versi[k] ? ` style="text-align:${versi[k]}"` : ''}>${inLinea(c)}</${tag}>`;
        const testa = celleDi(riga);
        out += `<table${r(i)}><thead><tr>${testa.map((c, k) => cella('th', c, k)).join('')}</tr></thead><tbody>`;
        i += 2;
        for (; i < righe.length && righe[i].trim() && righe[i].includes('|'); i++) {
          const cc = celleDi(righe[i]);
          out += `<tr${r(i)}>${testa.map((_t, k) => cella('td', cc[k] || '', k)).join('')}</tr>`;
        }
        out += '</tbody></table>';
        continue;
      }
      const voce = VOCE.exec(riga);
      if (voce) {
        const ordinato = /\d/.test(voce[2]);
        const rientro = voce[1].length;
        let html = '';
        while (i < righe.length) {
          const v = VOCE.exec(righe[i]);
          if (!v || v[1].length > rientro + 3 || v[1].length < rientro || /\d/.test(v[2]) !== ordinato) break;
          const largo = v[1].length + v[2].length + 1;
          const dentro = [v[3]];
          let j = i + 1;
          while (j < righe.length) {
            const x = righe[j];
            const spazi = /^\s*/.exec(x)[0].length;
            if (!x.trim()) { if (/^\s+\S/.test(righe[j + 1] || '') && /^\s*/.exec(righe[j + 1])[0].length >= largo) { dentro.push(''); j++; continue; } break; }
            if (spazi >= Math.min(largo, rientro + 2)) { dentro.push(x.slice(Math.min(spazi, largo))); j++; continue; }
            if (VOCE.test(x) || /^\s{0,3}(?:#{1,6}\s|>|`{3}|~{3})/.test(x)) break;
            dentro.push(x.trim());
            j++;
          }
          const casella = /^\[([ xX])\]\s+/.exec(dentro[0]);
          if (casella) dentro[0] = dentro[0].slice(casella[0].length);
          const corpo = livello < 12 ? blocchi(dentro, base + i, livello + 1) : esc(dentro.join('\n'));
          const semplice = corpo.replace(/^<p[^>]*>([\s\S]*?)<\/p>/, '$1');
          html += `<li${r(i)}${casella ? ' class="md-casella"' : ''}>${casella ? `<input type="checkbox"${casella[1] === ' ' ? '' : ' checked'} data-spunta="${base + i + 1}" aria-label="Fatto">` : ''}${semplice}</li>`;
          i = j;
          while (i < righe.length && !righe[i].trim() && VOCE.test(righe[i + 1] || '')) i++;
        }
        const primo = ordinato ? Number(/\d+/.exec(voce[2])[0]) : 1;
        out += ordinato ? `<ol${primo !== 1 ? ` start="${primo}"` : ''}>${html}</ol>` : `<ul>${html}</ul>`;
        continue;
      }
      if (/^(?: {4}|\t)/.test(riga)) {
        let j = i;
        while (j < righe.length && (/^(?: {4}|\t)/.test(righe[j]) || !righe[j].trim())) j++;
        out += `<pre${r(i)}><code>${esc(righe.slice(i, j).map((x) => x.replace(/^(?: {4}|\t)/, '')).join('\n').trimEnd())}</code></pre>`;
        i = j;
        continue;
      }
      let j = i;
      while (j < righe.length && righe[j].trim() && (j === i || !(/^\s{0,3}(?:#{1,6}\s|>|`{3}|~{3})/.test(righe[j]) || /^\s{0,3}(?:[-*+]|1[.)])\s+\S/.test(righe[j])))) {
        const sotto = /^\s{0,3}(=+|-{2,})\s*$/.exec(righe[j + 1] || '');
        if (sotto && j === i) break;
        j++;
      }
      const sotto = /^\s{0,3}(=+|-{2,})\s*$/.exec(righe[i + 1] || '');
      if (j === i && sotto) {
        const n = sotto[1][0] === '=' ? 1 : 2;
        out += `<h${n}${r(i)} data-id="${esc(ancora(riga))}">${inLinea(riga.trim())}</h${n}>`;
        i += 2;
        continue;
      }
      if (j === i) j = i + 1;
      out += `<p${r(i)}>${inLinea(righe.slice(i, j).map((x) => x.replace(/^\s+/, '')).join('\n'))}</p>`;
      i = j;
    }
    return out;
  }

  function render(testo) {
    const righe = String(testo == null ? '' : testo).replace(/\r\n?/g, '\n').split('\n');
    let da = 0;
    let testa = '';
    // L'intestazione di dati (---) di certi file: non è testo da impaginare, ma non sparisce.
    if (/^---\s*$/.test(righe[0])) {
      const f = righe.findIndex((x, k) => k > 0 && /^(?:---|\.\.\.)\s*$/.test(x));
      if (f > 0 && f < 200) { testa = `<pre class="md-dati" data-r="1"><code>${esc(righe.slice(1, f).join('\n'))}</code></pre>`; da = f + 1; }
    }
    return testa + blocchi(righe.slice(da), da, 0);
  }

  // La riga `n` (da 1) con la casella spuntata o no; null se lì non ce n'è una.
  function spunta(testo, n, si) {
    const righe = String(testo).split('\n');
    const m = /^(\s*(?:>\s*)*(?:[-*+]|\d{1,9}[.)])\s+\[)([ xX])(\].*)$/.exec(righe[n - 1] || '');
    if (!m) return null;
    const da = righe.slice(0, n - 1).reduce((s, x) => s + x.length + 1, 0) + m[1].length;
    return { da, a: da + 1, con: si ? 'x' : ' ' };
  }

  global.SN_MARKDOWN_FILE = Object.freeze({ render, spunta, destinazione });
  if (typeof module !== 'undefined' && module.exports) module.exports = global.SN_MARKDOWN_FILE;
})(typeof globalThis !== 'undefined' ? globalThis : this);
