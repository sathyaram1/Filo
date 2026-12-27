// Il testo di un PDF per il lettore di Filo (#3490): cercarlo, copiarlo pulito, trovarci i rimandi, dire dov'è un punto.
// Logica pura, usata dalla pagina del lettore, dalle letture per la chat e dalle prove.
// Regole: patterns/un-pdf-e-una-pagina-di-filo-con-l-indirizzo-del-documento.md

(function (global) {
  'use strict';

  const LETTERA = /\p{L}/u;
  const SEGNI = { '’': "'", '‘': "'", '`': "'", '“': '"', '”': '"', '«': '"', '»': '"', '–': '-', '—': '-', '‐': '-', '‑': '-', '−': '-' };

  // La parola spezzata a fine riga: una regola sola per ciò che si cerca, si copia e si mostra.
  const SPEZZATA = '(?<=[\\p{L}\\p{M}])[-‐][ \\t]*[\\n\\u2028\\u2029]\\s*(?=\\p{Ll})';
  const spezzate = new RegExp(SPEZZATA, 'gu');
  const riunisci = (t) => String(t || '').replace(/\u00AD/g, '').replace(spezzate, '');

  // Le parole di una pagina dai pezzi che dà pdf.js: chi ha `str` è testo, `hasEOL` è la fine della riga.
  function testoDiPagina(items) {
    let t = '';
    for (const i of items || []) if (i && i.str !== undefined) t += i.str + (i.hasEOL ? '\n' : '');
    return t;
  }

  // Il testo come lo cerca una persona: senza maiuscole, accenti, a capo e trattini di fine riga. `mappa[k]` è il posto
  // nel testo vero del carattere k, per evidenziare quello trovato.
  function normalizza(testo) {
    const s = String(testo || '');
    let out = '';
    const mappa = [];
    let spazio = true;
    const metti = (c, i) => { out += c; mappa.push(i); };
    const spezzata = new RegExp(SPEZZATA, 'uy');
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      const n = s.charCodeAt(i);
      if (n === 0xAD) continue;
      if (n <= 32 || n === 0xA0 || (n > 0x1FFF && /\s/.test(c))) {
        if (!spazio) { metti(' ', i); spazio = true; }
        continue;
      }
      if (c === '-' || c === '‐') {
        spezzata.lastIndex = i;
        if (spezzata.test(s)) { i = spezzata.lastIndex - 1; continue; }
      }
      spazio = false;
      if (n < 128) { metti(n > 64 && n < 91 ? c.toLowerCase() : (SEGNI[c] || c), i); continue; }
      const piano = SEGNI[c] || c.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
      for (const x of piano) metti(x, i);
    }
    return { testo: out, mappa };
  }

  // Dove sta `cosa` (già normalizzata) in una pagina normalizzata: [da, a) nel testo vero.
  function trova(pagina, cosa) {
    const out = [];
    if (!cosa) return out;
    for (let i = pagina.testo.indexOf(cosa); i >= 0; i = pagina.testo.indexOf(cosa, i + cosa.length)) {
      out.push({ da: pagina.mappa[i], a: pagina.mappa[i + cosa.length - 1] + 1 });
    }
    return out;
  }
  const chiave = (v) => normalizza(v).testo.trim();

  // ── i capoversi ──
  // Un capoverso va a capo perché la parola dopo non ci stava; una riga di tabella, di indirizzo o di poesia finisce prima.
  // Lo dicono le misure dei pezzi: nel testo, a parità di posti, l'a capo diventa CONTINUA o CHIUDE.
  const CONTINUA = '\u2028';
  const CHIUDE = '\u2029';
  const VOCE = /^\s*(?:[-•*–—]|\d{1,3}[.)])\s/;
  function righe(pezzi) {
    const out = [];
    let r = null;
    let i = 0;
    for (const p of pezzi || []) {
      if (p.str.trim()) {
        const [a, b, , , x, y] = p.transform;
        const m = Math.hypot(a, b) || 1;
        if (!r) r = { ux: a / m, uy: b / m, testo: '', alta: 0, a: -Infinity, vuoto: false };
        const da = x * r.ux + y * r.uy;
        const su = y * r.ux - x * r.uy;
        const alta = p.height || m;
        const prima = out[out.length - 1];
        // Un numerino di nota rialzato può arrivare come una riga sua: è ancora quella di prima.
        if (!r.testo && prima && Math.abs(su - prima.su) < prima.alta * 0.6 && da > prima.a - prima.alta && da < prima.a + prima.alta) r = out.pop();
        if (!r.testo) { r.da = da; r.su = su; }
        // Il numero o il pallino di una voce sta staccato dal suo testo: la riga comincia dal testo.
        else if (da - r.a > alta * 1.5) { if (r.testo.trim().length <= 4) r.da = da; else r.vuoto = true; }
        r.a = Math.max(r.a, da + p.width);
        r.alta = Math.max(r.alta, alta);
      }
      if (r) r.testo += p.str;
      i += p.str.length;
      if (p.hasEOL) { if (r) { r.fine = i; out.push(r); r = null; } i += 1; }
    }
    if (r) { r.fine = i; out.push(r); }
    return out;
  }
  // Quanto sta sotto una riga quella dopo, se possono essere dello stesso blocco: Infinity se no.
  function passo(p, r) {
    const giu = p && r ? p.su - r.su : 0;
    return giu > 0 && !p.vuoto && !r.vuoto && p.ux * r.ux + p.uy * r.uy > 0.99 && Math.abs(p.alta - r.alta) <= p.alta * 0.15
      && Math.abs(p.da - r.da) < p.alta * 4 && giu > p.alta * 0.5 && giu <= p.alta * 2.5 ? giu : Infinity;
  }
  // `bordo`: dove arriva la riga più lunga della pagina.
  function eProsa(blocco, piene, destra, bordo) {
    const quante = piene.filter(Boolean).length;
    if (!quante) return false;
    const larga = Math.max(...blocco.map((r) => r.testo.trim().length));
    // Due righe sole sono anche due voci di una lettera: lo dice la frase che continua, o la riga che arriva al margine.
    if (piene.length === 1) return larga >= 45 && (destra > bordo - blocco[0].alta * 4 || riprende(blocco[0].testo, blocco[1].testo));
    if (larga >= 60) return quante > 1 || destra > bordo - blocco[0].alta * 4;
    if (larga >= 35 && quante >= piene.length * 0.8) return true;
    // Una colonna stretta giustificata: le righe finiscono tutte sullo stesso filo, al punto. Via e città lunghe quasi
    // uguali non bastano.
    return larga >= 15 && blocco.filter((r) => destra - r.a < r.alta * 0.1).length >= Math.max(2, blocco.length / 2);
  }
  // `testo` e `pezzi` di una pagina, come li dà testoDiPagina: lo stesso testo coi suoi a capo distinti.
  function capoversi(testo, pezzi) {
    const l = righe(pezzi);
    const segni = String(testo || '').split('');
    const segna = (r, unita) => { if (segni[r.fine] === '\n') segni[r.fine] = unita ? CONTINUA : CHIUDE; };
    const bordo = Math.max(...l.map((r) => r.a));
    const passi = l.map((r, k) => passo(l[k - 1], r));
    // Fra un capoverso e l'altro c'è più spazio che fra le sue righe.
    const insieme = (k) => passi[k] <= 1.3 * Math.min(passi[k - 1], passi[k + 1] ?? Infinity) && passi[k] < Infinity;
    for (let i = 0, f; i < l.length; i = f) {
      f = i + 1;
      while (f < l.length && insieme(f)) f++;
      const blocco = l.slice(i, f);
      const destra = Math.max(...blocco.map((r) => r.a));
      // La prima parola della riga dopo non ci sarebbe stata.
      const piena = (r, dopo) => r.a + (dopo.a - dopo.da) * dopo.testo.trim().split(/\s/)[0].length / dopo.testo.trim().length > destra - r.alta * 0.3;
      const prosa = eProsa(blocco, blocco.slice(1).map((dopo, k) => piena(blocco[k], dopo)), destra, bordo);
      blocco.forEach((r, k) => {
        const dopo = l[i + k + 1];
        if (dopo) segna(r, prosa && !VOCE.test(dopo.testo) && piena(r, dopo) && (k < blocco.length - 1 || (!dopo.vuoto && riprende(r.testo, dopo.testo))));
      });
    }
    return segni.join('');
  }
  // Una colonna o una pagina nuova continua la frase se comincia minuscola, quella di prima non era finita e le sue righe
  // erano di un capoverso.
  const riprende = (prima, dopo) => /^\s*\p{Ll}/u.test(dopo) && !/[.:;!?]\s*$/.test(prima);
  function unisciPagine(testi) {
    const l = testi.map((t) => t.trim()).filter(Boolean);
    return l.map((t, i) => {
      if (!i) return t;
      const prima = l[i - 1];
      const ultimo = Math.max(prima.lastIndexOf(CONTINUA), prima.lastIndexOf(CHIUDE), prima.lastIndexOf('\n'));
      return (riprende(prima.slice(-1), t) && (prima[ultimo] === CONTINUA || prima.length - ultimo > 45) ? CONTINUA : CHIUDE) + t;
    }).join('');
  }

  // Ciò che si copia: senza il trattino di fine riga, e con le righe di uno stesso capoverso unite.
  function pulisciCopia(testo) {
    return riunisci(String(testo || '').replace(/\r\n?/g, '\n'))
      .replace(/[ \t]*\u2028\s*/g, ' ')
      .replace(/([^\n\u2029.:;!?])[ \t]*\n[ \t]*(?=\S)(?![-•*–—]\s|\d+[.)]\s)/g, '$1 ')
      .replace(/\u2029/g, '\n')
      .replace(/[ \t]+\n/g, '\n').replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  }

  // La riga attorno a un punto trovato, col punto in mezzo: { prima, qui, dopo }.
  function rigaAttorno(testo, da, a, intorno = 60) {
    const s = String(testo || '');
    const piano = (x) => riunisci(x).replace(/\s+/g, ' ');
    let i = Math.max(0, da - intorno);
    let f = Math.min(s.length, a + intorno);
    while (i > 0 && i < da && /\S/.test(s[i - 1]) && /\S/.test(s[i])) i++;
    while (f < s.length && f > a && /\S/.test(s[f - 1]) && /\S/.test(s[f])) f--;
    // La parola può essere spezzata proprio sul bordo di ciò che si è trovato: ogni lato si unisce vedendo il vicino.
    const prima = da > i ? piano(s.slice(i, da) + s.slice(da, da + 1)).slice(0, -1) : '';
    const dopo = f > a ? piano(s.slice(a - 1, f)).slice(1) : '';
    return { prima: (i > 0 ? '…' : '') + prima, qui: piano(s.slice(da, a)), dopo: dopo + (f < s.length ? '…' : '') };
  }

  // I rimandi scritti nel testo. «p. 94» vale solo con chi ci manda («v. p. 94», «a p. 94»): da solo è la citazione di un
  // altro libro.
  const FIGURA = /(?<![\p{L}\d])(fig(?:ur[ae]|\.)?|tab(?:ell[ae]|le|\.)?|grafico|schema)\s*(\d{1,3}(?:[.\-]\d{1,3})?[a-z]?)(?![\p{L}\d])/giu;
  const NOTA = /(?<![\p{L}\d])(not[ae]|nt\.)\s+(\d{1,4})(?![\p{L}\d]|\/\d|\.\d)/giu;
  const PAGINA = /(?<![\p{L}\d])(?:v\.|vd\.|vedi|veda|vedano|vedere|nella|cfr\.?|infra|supra|see|on|at|alla|alle|a|da|di|in)\s*,?\s*((?:p{1,2}\.|pag{1,2}\.|pagin[ae]|pages?)\s*(\d{1,4}|[ivxlc]{1,8}))(?![\p{L}\d])/giu;
  // Il numerino di una nota: piccolo e rialzato rispetto alla parola a cui è attaccato, o scritto coi suoi caratteri.
  // Un'unità di misura, una variabile e una potenza di dieci hanno la stessa forma e non sono note.
  const NON_NOTA = /(?:^|[^\p{L}])(?:[kcdmh]?m|\p{L})\s*$|(?:^|\D)10\s*$/u;
  const NUMERINI = /(?<=[^\s¹²³⁰⁴-⁹])[¹²³⁰⁴-⁹]{1,4}/g;
  function apici(testo, pezzi) {
    const out = [];
    const metti = (numero, da, a) => out.push({ tipo: 'nota', parola: '', numero, da, a });
    for (const m of testo.matchAll(NUMERINI)) if (!NON_NOTA.test(testo.slice(Math.max(0, m.index - 6), m.index))) metti(m[0].normalize('NFKC'), m.index, m.index + m[0].length);
    let i = 0;
    let prima = null;
    for (const p of pezzi || []) {
      if (p.str.trim()) {
        if (prima && p.height < prima.height * 0.86 && /^[\s\d,;()[\]*–-]+$/.test(p.str) && !NON_NOTA.test(prima.str)) {
          const [a, b, , , x, y] = prima.transform;
          const su = ((p.transform[5] - y) * a - (p.transform[4] - x) * b) / (Math.hypot(a, b) || 1);
          if (su > prima.height * 0.12 && su < prima.height) for (const m of p.str.matchAll(/\d{1,4}/g)) metti(m[0], i + m.index, i + m.index + m[0].length);
        }
        prima = p;
      }
      i += p.str.length + (p.hasEOL ? 1 : 0);
    }
    return out;
  }
  // `pezzi`: quelli di pdf.js, con la loro misura; senza, i numerini fatti solo di posizione non si riconoscono.
  function rimandi(testo, pezzi = null) {
    const s = String(testo || '');
    const out = apici(s, pezzi);
    for (const m of s.matchAll(FIGURA)) out.push({ tipo: /^ta/i.test(m[1]) ? 'tabella' : 'figura', parola: m[1], numero: m[2].toLowerCase(), da: m.index, a: m.index + m[0].length });
    for (const m of s.matchAll(NOTA)) out.push({ tipo: 'nota', parola: m[1], numero: m[2], da: m.index, a: m.index + m[0].length });
    for (const m of s.matchAll(PAGINA)) {
      const da = m.index + m[0].length - m[1].length;
      out.push({ tipo: 'pagina', parola: m[1], numero: m[2].toLowerCase(), da, a: m.index + m[0].length });
    }
    return out.sort((a, b) => a.da - b.da);
  }

  const perRegola = (v) => String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  // Dove porta un rimando: { p, da } (la pagina da 1 e il punto nel suo testo) o null, e resta testo normale. `pagine`:
  // i testi, `qui`: dove il rimando è scritto { p, da }, `etichette`: i numeri stampati, se il file li dice.
  function arrivo(r, pagine, qui, etichette = null) {
    if (!r) return null;
    if (r.tipo === 'pagina') {
      const p = paginaDetta(r.numero, pagine.length, etichette);
      return p && p !== qui.p ? { p, da: 0 } : null;
    }
    if (r.tipo === 'nota') {
      // Davanti alla nota il numero può essere a sua volta un numerino, attaccato alla prima parola o su un filo suo.
      const n = `(?:${perRegola(r.numero)}|${[...r.numero].map((c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[c]).join('')})[.)]?`;
      const riga = new RegExp(`(?:^|\\n)[ \\t]*(${n}(?:[ \\t]+\\S|\\p{Lu}))`, 'gu');
      const staccata = new RegExp(`(?:^|\\n)[ \\t]*(${n}[ \\t]*\\n[ \\t]*\\p{Lu})`, 'gu');
      const in_ = (p, dopo, come = riga) => {
        for (const m of (pagine[p - 1] || '').matchAll(come)) { const da = m.index + m[0].length - m[1].length; if (da > dopo) return { p, da }; }
        return null;
      };
      const stessa = in_(qui.p, qui.da + 1) || in_(qui.p, qui.da + 1, staccata);
      if (stessa) return stessa;
      // Le note in fondo al capitolo o al libro stanno sotto il loro titolo.
      let sotto = false;
      for (let p = qui.p; p <= pagine.length; p++) {
        const t = /(?:^|\n)[ \t]*(?:note|notes|note al testo)[ \t]*\n/i.exec(pagine[p - 1] || '');
        if (t) sotto = true;
        const v = sotto ? in_(p, t && p === qui.p ? t.index : -1) : null;
        if (v) return v;
      }
      return null;
    }
    const nome = r.tipo === 'tabella' ? 'tab(?:ell[ae]|le|\\.)?' : /^(?:gra|sch)/i.test(r.parola) ? perRegola(r.parola) : 'fig(?:ur[ae]|\\.)?';
    // La didascalia comincia la sua riga: è lì che sta la figura, non dove il testo ne parla.
    const didascalia = new RegExp(`(?:^|\\n)[ \\t]*(${nome}\\s*${perRegola(r.numero)}(?![\\p{L}\\d]|\\.\\d))`, 'giu');
    const ordine = pagine.map((_, i) => i + 1).sort((a, b) => Math.abs(a - qui.p) - Math.abs(b - qui.p) || b - a);
    for (const p of ordine) {
      for (const m of (pagine[p - 1] || '').matchAll(didascalia)) {
        const da = m.index + m[0].length - m[1].length;
        const dopo = pagine[p - 1].slice(da + m[1].length, da + m[1].length + 3);
        if (p === qui.p && Math.abs(da - qui.da) < 2) continue;
        if (/^\s*(?:[.:)\-–—]|\n|$|\p{Lu})/u.test(dopo)) return { p, da };
      }
    }
    return null;
  }

  // La pagina che un numero scritto nomina: prima quello stampato, poi quello del file. Accetta «187», «xii», «187/412».
  function paginaDetta(detto, totale, etichette = null, soloFile = false) {
    const v = String(detto || '').trim().toLowerCase().replace(/^(?:p{1,2}|pag{1,2}|pagina)\.?\s*/, '').replace(/\s*(?:\/|di)\s*\d+$/, '');
    if (!v) return 0;
    if (!soloFile && Array.isArray(etichette)) {
      const i = etichette.findIndex((e) => String(e || '').trim().toLowerCase() === v);
      if (i >= 0) return i + 1;
    }
    const n = /^\d+$/.test(v) ? Number(v) : 0;
    return n >= 1 && n <= totale ? n : 0;
  }

  // I numeri stampati valgono qualcosa solo se da qualche parte sono diversi da quelli del file.
  function etichetteUtili(etichette) {
    return Array.isArray(etichette) && etichette.some((e, i) => String(e || '').trim() && String(e).trim() !== String(i + 1)) ? etichette : null;
  }

  // Un punto del documento nell'indirizzo: «#p=12&t=parole+esatte». Si capiscono anche «#page=12» e «#nameddest=capitolo3»
  // dei PDF sul web.
  const ancora = (p, t = '') => `#p=${p}${t ? `&t=${chiaveBreve(t)}` : ''}`;
  function chiaveBreve(t) {
    return encodeURIComponent(String(t).replace(/\s+/g, ' ').trim().split(' ').slice(0, 12).join(' ').slice(0, 160)).replace(/%20/g, '+').replace(/[()']/g, (c) => `%${c.charCodeAt(0).toString(16)}`);
  }
  function leggiAncora(hash) {
    const h = String(hash || '').replace(/^#/, '');
    const m = /(?:^|&)(?:p|page)=(\d{1,6})/i.exec(h);
    const t = /(?:^|&)t=([^&]*)/.exec(h);
    const d = /(?:^|&)nameddest=([^&]+)/i.exec(h);
    const leggi = (v) => { try { return decodeURIComponent(v); } catch (_) { return v; } };
    const frase = t ? leggi(t[1].replace(/\+/g, ' ')) : '';
    const nome = d && !m ? leggi(d[1]) : '';
    if (!m && !frase && !nome) return null;
    return { p: m ? Math.max(1, Number(m[1])) : 0, t: frase.trim(), ...(nome ? { nome } : {}) };
  }

  // Il testo intero per un modello, con la pagina davanti a ogni pezzo: è da lì che una risposta sa citare la pagina.
  const segnoPagina = (p) => `[pagina ${p}]`;
  const [SEGNO_DA, SEGNO_A] = segnoPagina('#').split('#').map((s) => s.replace(/[[\]]/g, '\\$&'));
  const INIZIO_PAGINA = new RegExp(`(?:^|\\n\\n)${SEGNO_DA}(\\d+)${SEGNO_A}(?=\\n|$)`);
  function conSegni(pagine) {
    const l = (pagine || []).map((t) => String(t || '').replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim());
    return l.some(Boolean) ? l.map((t, i) => `${segnoPagina(i + 1)}\n${t}`.trim()).join('\n\n') : '';
  }
  // Il contrario di conSegni: [{ p, testo }], con p 0 per ciò che sta prima del primo segno.
  function daSegni(testo) {
    const [prima, ...l] = String(testo || '').split(INIZIO_PAGINA);
    const out = prima ? [{ p: 0, testo: prima }] : [];
    for (let i = 0; i < l.length; i += 2) out.push({ p: Number(l[i]), testo: l[i + 1].replace(/^\n/, '') });
    return out;
  }

  // La regola con cui un modello cita un punto, scritta una volta per la lettura di una pagina e di un file.
  function regolaRimando(indirizzo) {
    return indirizzo ? `[Accanto a ogni cosa che dici presa da questo PDF metti la sua pagina come collegamento, in questa forma: `
      + `[p. 3](${indirizzo}#p=3&t=parole+copiate+dal+testo). Il numero è quello del segno ${segnoPagina(3)} che precede il punto; dopo t= vanno da tre a otto `
      + 'parole di fila copiate alla lettera, unite da +.]' : '';
  }

  global.SN_TESTO_PDF = Object.freeze({
    testoDiPagina, capoversi, unisciPagine, normalizza, trova, chiave, pulisciCopia, rigaAttorno, rimandi, arrivo, paginaDetta, etichetteUtili, ancora, leggiAncora, segnoPagina, conSegni, daSegni, regolaRimando,
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
