// Le forme di una copia e quale prende un campo (#2557): ricca, solo testo, solo indirizzo, indirizzi fra parentesi,
// immagine. Logica pura, senza DOM: la usano il main e le pagine. Prove: tests/unit/formeAppunti.test.mjs.

(function (global) {
  'use strict';

  const CAMPO = Object.freeze({ RICCO: 'ricco', INDIRIZZO: 'indirizzo', SEMPLICE: 'semplice' });
  const FORMA = Object.freeze({
    RICCA: 'ricca', TESTO: 'testo', INDIRIZZO: 'indirizzo', INDIRIZZO_LINK: 'indirizzoLink', PARENTESI: 'parentesi', IMMAGINE: 'immagine',
  });
  // L'ordine è quello di «Incolla come».
  const NOMI = Object.freeze({
    [FORMA.TESTO]: 'incolla_come_testo',
    [FORMA.INDIRIZZO]: 'incolla_come_indirizzo',
    [FORMA.INDIRIZZO_LINK]: 'incolla_come_indirizzo_link',
    [FORMA.PARENTESI]: 'incolla_come_parentesi',
    [FORMA.IMMAGINE]: 'incolla_come_immagine',
  });

  // L'HTML degli appunti può venire da un sito o da un altro programma, e finisce in una pagina con insertHTML: esce solo
  // ciò che è in questi elenchi, senza classi, identificativi e gestori di eventi.
  const TENUTI = new Set(['a', 'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'del', 'ins', 'mark', 'sub', 'sup', 'small', 'code', 'pre', 'span', 'font', 'p', 'br', 'hr',
    'div', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'table', 'colgroup', 'col', 'caption', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'img']);
  const VUOTI = new Set(['br', 'hr', 'img', 'col']);
  // Senza un attributo da portare non dicono niente.
  const SOLO_ATTRIBUTI = new Set(['span', 'font']);
  const CELLA = ['colspan', 'rowspan', 'align', 'valign', 'bgcolor', 'width'];
  const ATTRIBUTI = { font: ['color', 'face', 'size'], ol: ['start', 'type'], ul: ['type'], td: CELLA, th: CELLA, tr: ['align', 'valign', 'bgcolor'], col: ['span', 'width'],
    p: ['align'], div: ['align'], h1: ['align'], h2: ['align'], h3: ['align'], table: ['border', 'cellpadding', 'cellspacing', 'width'], img: ['width', 'height'] };
  const LETTI = new Set(['href', 'src', 'alt', 'style', 'class', 'dir', ...Object.values(ATTRIBUTI).flat()]);
  // L'aspetto che Ctrl+V porterebbe (#2557): solo come si scrive e si dispone il testo, mai una posizione o un indirizzo
  // da caricare. Senza, il testo normale di Google Documenti arriva tutto grassetto e il codice senza rientri.
  const STILI = new Set(['font', 'font-weight', 'font-style', 'font-size', 'font-family', 'font-variant', 'font-variant-caps', 'line-height', 'letter-spacing',
    'color', 'background', 'background-color', 'text-decoration', 'text-decoration-line', 'text-decoration-style', 'text-decoration-color', 'text-transform',
    'text-align', 'text-indent', 'vertical-align', 'white-space', 'white-space-collapse', 'text-wrap-mode', 'tab-size', 'direction', 'list-style-type', 'margin', 'margin-top',
    'margin-right', 'margin-bottom', 'margin-left', 'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'width', 'height',
    'border', 'border-top', 'border-right', 'border-bottom', 'border-left', 'border-collapse', 'border-width', 'border-style', 'border-color']);
  const FUNZIONI = /^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)$/i;
  const VALORE_MAX = 400;
  const BLOCCHI = new Set(['p', 'div', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'pre', 'table', 'tr', 'hr',
    'section', 'article', 'header', 'footer', 'main', 'aside', 'dl', 'dt', 'dd', 'figure', 'figcaption']);
  // Di questi si butta anche il contenuto.
  const MUTI = new Set(['script', 'style', 'title', 'template', 'noscript', 'iframe', 'object', 'svg', 'math', 'textarea', 'select', 'xml']);
  if (!global.SN_ENTITA && typeof require === 'function') require('./entitaHtml.js');
  const { carattere } = global.SN_ENTITA;

  // Solo col «;»: in un indirizzo scritto senza escape «&copy=2» è un parametro.
  const decodifica = (s) => (s.includes('&') ? s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z][a-z0-9]{1,31});/gi, (tutto, nome) => {
    if (nome[0] !== '#') return carattere(nome) ?? tutto;
    const n = /^#x/i.test(nome) ? parseInt(nome.slice(2), 16) : parseInt(nome.slice(1), 10);
    try { return n ? String.fromCodePoint(n) : ''; } catch (_) { return ''; }
  }) : s);
  const FINE_STILE = /<\/style/gi;
  const scrivi = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\u00a0/g, '&nbsp;');

  // Dove finisce il tag aperto in `da`, saltando i «>» dentro le virgolette. -1: non finisce.
  function fineDelTag(h, da) {
    let virgoletta = '';
    for (let i = da; i < h.length; i++) {
      const c = h[i];
      if (virgoletta) { if (c === virgoletta) virgoletta = ''; }
      // Una virgoletta apre un valore solo dopo «=»: un apostrofo sciolto non deve mangiare il resto.
      else if ((c === '"' || c === "'") && /=\s*$/.test(h.slice(Math.max(da, i - 8), i))) virgoletta = c;
      else if (c === '>') return i;
    }
    return -1;
  }

  function attributi(s) {
    const out = {};
    const re = /([a-z][a-z0-9:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/gi;
    for (let m = re.exec(s); m; m = re.exec(s)) {
      const nome = m[1].toLowerCase();
      if (LETTI.has(nome) && !(nome in out)) out[nome] = decodifica(m[2] ?? m[3] ?? m[4] ?? '');
    }
    return out;
  }

  // Le dichiarazioni di uno stile, `;` fra virgolette compresi: { proprietà: valore }, solo quelle che si tengono.
  function dichiarazioni(css) {
    const out = {};
    const s = String(css || '');
    const metti = (da, a) => {
      const d = s.slice(da, a);
      const due = d.indexOf(':');
      if (due < 0 || due > 60 || d.length - due > VALORE_MAX) return;
      const nome = d.slice(0, due).trim().toLowerCase();
      const v = d.slice(due + 1).replace(/\s+/g, ' ').replace(/ ?! ?important ?$/i, '').trim();
      if (!v || !STILI.has(nome) || /[\\<>{}@]/.test(v)) return;
      for (const f of v.matchAll(/([a-z-]*)\s?\(/gi)) if (!FUNZIONI.test(f[1])) return;
      out[nome] = v;
    };
    let da = 0;
    let virgoletta = '';
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (virgoletta) { if (c === virgoletta) virgoletta = ''; }
      else if (c === '"' || c === "'") virgoletta = c;
      else if (c === ';') { metti(da, i); da = i + 1; }
    }
    metti(da, s.length);
    return out;
  }

  // Le regole di un foglio di stile (Word, Excel) per nome di tag e di classe; le altre si saltano.
  function regoleDi(css, regole) {
    // I commenti via con indexOf: una regex su «/*» mai chiusi torna indietro ogni volta.
    let pulito = '';
    for (let i = 0; i < css.length;) {
      const da = css.indexOf('/*', i);
      const fine = da < 0 ? -1 : css.indexOf('*/', da + 2);
      pulito += css.slice(i, da < 0 ? css.length : da);
      i = fine < 0 ? css.length : fine + 2;
    }
    for (const pezzo of pulito.replace(/<!--|-->/g, '').split('}')) {
      const graffa = pezzo.lastIndexOf('{');
      if (graffa < 0 || pezzo.includes('@')) continue;
      const stile = dichiarazioni(pezzo.slice(graffa + 1));
      if (!Object.keys(stile).length) continue;
      for (const nome of pezzo.slice(pezzo.lastIndexOf('{', graffa - 1) + 1, graffa).split(',')) {
        const n = nome.trim().toLowerCase();
        if (/^(?:[a-z][a-z0-9]*)?(?:\.[\w-]+)?$/.test(n) && n) regole[n] = { ...regole[n], ...stile };
      }
    }
  }

  function stileDi(tag, attr, regole) {
    const classi = String(attr.class || '').toLowerCase().split(/\s+/).filter(Boolean).slice(0, 20);
    const s = { ...regole[tag] };
    for (const c of classi) Object.assign(s, regole[`.${c}`], regole[`${tag}.${c}`]);
    return Object.entries(Object.assign(s, dichiarazioni(attr.style))).map(([n, v]) => `${n}:${v}`).join(';');
  }

  function attributiTenuti(tag, attr, regole) {
    let out = '';
    for (const n of ATTRIBUTI[tag] || []) if (/^[\w#%+.,' -]{1,80}$/.test(attr[n] || '')) out += ` ${n}="${scrivi(attr[n])}"`;
    if (/^(?:rtl|ltr|auto)$/i.test(attr.dir || '')) out += ` dir="${attr.dir.toLowerCase()}"`;
    const stile = stileDi(tag, attr, regole);
    return stile ? `${out} style="${scrivi(stile)}"` : out;
  }

  /** L'HTML in pezzi: { t: 'testo', v } | { t: 'apri', tag, attr } | { t: 'chiudi', tag } | { t: 'stile', css }. */
  function pezzi(html) {
    const h = String(html || '');
    const out = [];
    let muto = '';
    let i = 0;
    const testo = (v) => { if (v && !muto) out.push({ t: 'testo', v: decodifica(v) }); };
    while (i < h.length) {
      const da = h.indexOf('<', i);
      if (da < 0) { testo(h.slice(i)); break; }
      testo(h.slice(i, da));
      if (h.startsWith('<!--', da)) {
        const fine = h.indexOf('-->', da + 4);
        if (fine < 0) break;
        i = fine + 3;
        continue;
      }
      if (!/[a-z/!?]/i.test(h[da + 1] || '')) { testo('<'); i = da + 1; continue; }
      const fine = fineDelTag(h, da + 1);
      if (fine < 0) break;
      const m = /^(\/?)([a-z][a-z0-9:]*)/i.exec(h.slice(da + 1, Math.min(fine, da + 40)));
      i = fine + 1;
      if (!m) continue;
      const tag = m[2].toLowerCase();
      if (muto) { if (m[1] && tag === muto) muto = ''; continue; }
      if (tag === 'style' && !m[1]) {
        FINE_STILE.lastIndex = i;
        const chiusa = FINE_STILE.exec(h);
        if (!chiusa) break;
        out.push({ t: 'stile', css: h.slice(i, chiusa.index) });
        i = chiusa.index;
        continue;
      }
      if (MUTI.has(tag)) { if (!m[1] && h[fine - 1] !== '/') muto = tag; continue; }
      if (m[1]) out.push({ t: 'chiudi', tag });
      else out.push({ t: 'apri', tag, attr: attributi(h.slice(da + 1 + m[0].length, fine)) });
    }
    return out;
  }

  const web = (u) => /^https?:\/\/[^\s]+$/i.test(String(u || '').trim());
  // «Che cos'è un indirizzo» ha una regola sola, quella delle voci Copia e Condividi (#437).
  function eIndirizzo(u) {
    if (!global.SN_URL_NAV && typeof require === 'function') { try { require('./urlNav.js'); } catch (_) {} }
    return !!global.SN_URL_NAV && global.SN_URL_NAV.isShareableAddress(u);
  }
  // Un testo è un indirizzo se è scritto come tale: «ricetta:pasta» si analizza, e resta una frase.
  function scrittoComeIndirizzo(s) {
    const t = String(s || '').trim();
    return /^(?:[a-z][a-z0-9+.-]*:\/\/|(?:mailto|tel|sms|magnet):)\S+$/i.test(t) && eIndirizzo(t);
  }
  // Un collegamento di posta o di telefono è per chi legge l'indirizzo o il numero: senza schema e senza la coda
  // (oggetto, testo già pronto), che un campo email o telefono rifiuta (#2557.1).
  function nudo(u) {
    const t = String(u || '').trim();
    const m = /^(?:mailto|tel|sms):([^?]+)/i.exec(t);
    if (!m) return t;
    try { return decodeURIComponent(m[1]).trim() || t; } catch (_) { return m[1]; }
  }
  const immagineScritta = (u) => /^data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=\s]+$/i.test(String(u || ''));
  const srcBuono = (u) => web(u) || immagineScritta(u);
  function stessoIndirizzo(a, b) {
    const n = (u) => { try { return new URL(String(u).trim()).href; } catch (_) { return String(u || '').trim(); } };
    return n(a) === n(b);
  }

  function pulisci(html) {
    let out = '';
    const aperti = [];
    const quanti = {};
    const regole = Object.create(null);
    const chiudi = () => { const { tag, scritto } = aperti.pop(); quanti[tag]--; if (scritto) out += `</${tag}>`; return tag; };
    for (const p of pezzi(html)) {
      if (p.t === 'testo') { out += scrivi(p.v); continue; }
      if (p.t === 'stile') { regoleDi(p.css, regole); continue; }
      if (!TENUTI.has(p.tag)) continue;
      if (p.t === 'chiudi') {
        if (quanti[p.tag]) while (chiudi() !== p.tag);
        continue;
      }
      const attr = attributiTenuti(p.tag, p.attr, regole);
      if (p.tag === 'img') {
        const src = String(p.attr.src || '').trim();
        if (srcBuono(src)) out += `<img src="${scrivi(src)}"${p.attr.alt ? ` alt="${scrivi(p.attr.alt)}"` : ''}${attr}>`;
        continue;
      }
      if (VUOTI.has(p.tag)) { out += `<${p.tag}${attr}>`; continue; }
      let scritto = !!attr || !SOLO_ATTRIBUTI.has(p.tag);
      if (p.tag === 'a') {
        const href = String(p.attr.href || '').trim();
        scritto = eIndirizzo(href);
        if (scritto) out += `<a href="${scrivi(href)}"${attr}>`;
      } else if (scritto) out += `<${p.tag}${attr}>`;
      // Anche uno non scritto tiene il posto: la sua chiusura non deve chiudere quello che lo contiene.
      aperti.push({ tag: p.tag, scritto });
      quanti[p.tag] = (quanti[p.tag] || 0) + 1;
    }
    while (aperti.length) chiudi();
    return out;
  }

  const senzaSpazi = (s) => String(s || '').replace(/[\s\u00a0]+/g, ' ').trim();

  // I segni di un collegamento dentro una riga di testo: caratteri che l'HTML non può contenere.
  const APRE = '\u0001';
  const FINE_APRE = '\u0002';
  const CHIUDE = '\u0003';
  const SEGNI = new RegExp(`[${APRE}${FINE_APRE}${CHIUDE}]`, 'g');

  /**
   * Il testo che si legge. Con `indirizzi`, ogni collegamento è seguito dal suo indirizzo fra parentesi; con `segna`, un
   * elenco che riceve gli indirizzi, le parole collegate stanno fra i segni che `conCollegamenti` rende HTML.
   */
  function testo(html, { indirizzi = false, segna = null } = {}) {
    // Per righe, non su una stringa sola che cresce: un foglio di calcolo intero resta lineare.
    const righe = [];
    let riga = '';
    let pre = 0;
    let link = null;
    const apri = (l) => { if (segna) riga += `${APRE}${segna.push(l.href) - 1}${FINE_APRE}`; };
    const senzaCoda = () => { riga = riga.replace(/ +$/, ''); };
    const chiudiRiga = () => {
      const aperto = segna && link;
      righe.push(riga.replace(/[ \t]+$/, '') + (aperto ? CHIUDE : ''));
      riga = '';
      if (aperto) apri(link);
    };
    const chiudiLink = () => {
      const l = link;
      link = null;
      if (l && segna) riga += CHIUDE;
      if (!l || !indirizzi) return;
      const parole = senzaSpazi(l.parole);
      const suo = nudo(l.href);
      if (parole && parole !== suo && !stessoIndirizzo(parole, l.href)) { senzaCoda(); riga += ` (${suo})`; }
    };
    for (const p of pezzi(html)) {
      if (p.t === 'testo') {
        if (segna) p.v = p.v.replace(SEGNI, '');
        if (link) link.parole += p.v;
        if (pre) {
          const parti = p.v.split('\n');
          parti.forEach((x, i) => { riga += x; if (i < parti.length - 1) chiudiRiga(); });
          continue;
        }
        const v = p.v.replace(/[ \t\r\n]+/g, ' ');
        riga += !riga || /\s$/.test(riga) ? v.replace(/^ /, '') : v;
        continue;
      }
      const apre = p.t === 'apri';
      if (p.tag === 'pre') pre = Math.max(0, pre + (apre ? 1 : -1));
      if (p.tag === 'br' && apre) chiudiRiga();
      else if (p.tag === 'a') {
        chiudiLink();
        if (apre && eIndirizzo(p.attr.href)) { link = { parole: '', href: String(p.attr.href).trim() }; apri(link); }
      } else if ((p.tag === 'td' || p.tag === 'th') && !apre) { senzaCoda(); riga += '\t'; }
      else if (BLOCCHI.has(p.tag) && riga.trim()) chiudiRiga();
    }
    chiudiLink();
    chiudiRiga();
    return righe.join('\n').replace(/\u00a0/g, ' ').replace(/^\n+/, '').trimEnd();
  }

  /**
   * Le righe del testo come HTML con i soli collegamenti, per un documento che non vuole gli stili della sorgente.
   * `rendi` scrive in HTML il testo di una riga; `buono` dice quali indirizzi il documento sa tenere.
   */
  function conCollegamenti(html, { rendi = scrivi, buono = eIndirizzo } = {}) {
    const url = [];
    const segnate = testo(html, { segna: url }).split('\n');
    return segnate.map((r) => {
      let aperto = false;
      return rendi(r).replace(new RegExp(`${APRE}(\\d+)${FINE_APRE}|${CHIUDE}`, 'g'), (_, n) => {
        if (n === undefined) { const chiudi = aperto; aperto = false; return chiudi ? '</a>' : ''; }
        aperto = buono(url[Number(n)]);
        return aperto ? `<a href="${scrivi(url[Number(n)])}">` : '';
      }).replace(/<a href="[^"]*"><\/a>/g, '');
    });
  }

  /** Collegamenti (con le parole che li portano) e immagini dentro l'HTML. */
  function contenuto(html) {
    const collegamenti = [];
    const immagini = [];
    let aperto = null;
    for (const p of pezzi(html)) {
      if (p.t === 'testo') { if (aperto) aperto.testo += p.v; continue; }
      if (p.tag === 'a') {
        aperto = null;
        if (p.t === 'apri' && eIndirizzo(p.attr.href)) { aperto = { url: String(p.attr.href).trim(), testo: '' }; collegamenti.push(aperto); }
      } else if (p.tag === 'img' && p.t === 'apri' && srcBuono(p.attr.src)) {
        immagini.push({ src: String(p.attr.src).trim(), alt: p.attr.alt || '' });
      }
    }
    for (const c of collegamenti) c.testo = senzaSpazi(c.testo);
    return { collegamenti, immagini };
  }

  // L'HTML che mette negli appunti la copia di un collegamento o di un'immagine: è lì che stanno i due indirizzi.
  function diLink(url, nome = '') {
    return eIndirizzo(url) ? `<a href="${scrivi(String(url).trim())}">${scrivi(senzaSpazi(nome) || nudo(url))}</a>` : '';
  }
  function diImmagine(src, alt = '', link = '') {
    if (!web(src)) return '';
    const img = `<img src="${scrivi(String(src).trim())}"${senzaSpazi(alt) ? ` alt="${scrivi(senzaSpazi(alt))}"` : ''}>`;
    return eIndirizzo(link) ? `<a href="${scrivi(String(link).trim())}">${img}</a>` : img;
  }

  /**
   * Cosa c'è negli appunti. `immagine` basta che dica se c'è. `cosa`: 'immagine', 'collegamento' (copiato puntandolo:
   * il testo semplice è il suo indirizzo) o 'testo'. Un foglio di calcolo mette testo e immagine: lì vale il testo.
   */
  function leggi({ testo: scritto = '', html = '', immagine = false } = {}) {
    const t = String(scritto || '');
    const h = html ? pulisci(html) : '';
    const { collegamenti, immagini } = contenuto(h);
    const letto = h ? testo(h) : '';
    const url = t.trim();
    const soloIndirizzo = scrittoComeIndirizzo(url);
    const unaImmagine = immagini.length === 1 && !senzaSpazi(letto);
    let cosa = 'testo';
    if ((immagine && !senzaSpazi(letto) && (!url || soloIndirizzo || immagineScritta(url))) || (unaImmagine && (!url || soloIndirizzo))) cosa = 'immagine';
    else if (url && collegamenti.length === 1 && (nudo(collegamenti[0].url) === url || stessoIndirizzo(collegamenti[0].url, url))
      && senzaSpazi(letto) === collegamenti[0].testo) cosa = 'collegamento';
    return { testo: t, html: h, letto, immagine: !!immagine, collegamenti, immagini, cosa };
  }

  // L'indirizzo che la copia porta, se è uno solo: due collegamenti in una selezione non ne hanno uno «suo».
  function indirizzoDi(d) {
    if (d.cosa === 'immagine') {
      if (web(d.testo)) return d.testo.trim();
      return d.immagini.length && web(d.immagini[0].src) ? d.immagini[0].src : '';
    }
    if (d.cosa === 'collegamento' || scrittoComeIndirizzo(d.testo)) return nudo(d.testo);
    const diversi = new Set(d.collegamenti.map((c) => c.url));
    return diversi.size === 1 ? nudo(d.collegamenti[0].url) : '';
  }

  /**
   * I file che un Ctrl+V allega in una casella che tiene allegati; [] quando negli appunti vale il testo (le celle di un
   * foglio di calcolo portano anche una foto di sé), che scrive il browser come farebbe «Incolla» (#2557.1).
   */
  function fileIncollati(dt) {
    const file = Array.from((dt && dt.items) || []).filter((it) => it && it.kind === 'file').map((it) => it.getAsFile()).filter(Boolean);
    if (!file.length || file.some((f) => !/^image\//i.test(f.type || ''))) return file;
    const scritto = dt.getData('text/plain');
    // Un file copiato dal gestore dei file porta come testo il suo nome o il suo percorso: resta un'immagine.
    const nomi = new Set(file.map((f) => f.name));
    const righe = String(scritto || '').split(/\r?\n/).filter((r) => r.trim());
    if (righe.length && righe.every((r) => nomi.has(r.trim().split(/[\\/]/).pop()))) return file;
    return leggi({ testo: scritto, html: dt.getData('text/html'), immagine: true }).cosa === 'immagine' ? file : [];
  }
  const immaginiIncollate = (dt) => fileIncollati(dt).filter((f) => /^image\//i.test(f.type || ''));

  function paroleDi(d) {
    if (d.cosa === 'immagine') return '';
    if (d.cosa === 'collegamento') return d.letto;
    return d.testo || d.letto;
  }

  /** Il contenuto di una forma: { testo, html, immagine }; null se gli appunti non ce l'hanno. */
  function contenutoDi(d, forma) {
    const solo = (s) => (s ? { testo: s, html: '', immagine: false } : null);
    switch (forma) {
      case FORMA.TESTO: return solo(paroleDi(d));
      case FORMA.INDIRIZZO: return solo(indirizzoDi(d));
      case FORMA.INDIRIZZO_LINK: {
        const l = d.cosa === 'immagine' && d.collegamenti[0];
        return l && !stessoIndirizzo(l.url, indirizzoDi(d)) ? solo(l.url) : null;
      }
      case FORMA.PARENTESI: {
        if (d.cosa === 'immagine' || !d.collegamenti.length) return null;
        const con = testo(d.html, { indirizzi: true });
        return con !== d.letto ? solo(con) : null;
      }
      case FORMA.IMMAGINE: return d.immagine || (d.cosa === 'immagine' && d.immagini.length) ? { testo: '', html: d.cosa === 'immagine' ? d.html : '', immagine: d.immagine } : null;
      case FORMA.RICCA: {
        if (d.cosa === 'immagine') return contenutoDi(d, FORMA.IMMAGINE);
        return d.html ? { testo: paroleDi(d) || d.letto, html: d.html, immagine: false } : solo(d.testo);
      }
      default: return null;
    }
  }

  /** La forma che «Incolla» sceglie per un campo: una regola sul tipo di campo, senza modello. */
  function scegli(campo, d) {
    const prova = campo === CAMPO.RICCO ? [FORMA.RICCA, FORMA.TESTO]
      : campo === CAMPO.INDIRIZZO ? [FORMA.INDIRIZZO, FORMA.TESTO, FORMA.IMMAGINE]
        : d.cosa === 'testo' ? [FORMA.TESTO, FORMA.INDIRIZZO] : [FORMA.INDIRIZZO, FORMA.TESTO, FORMA.IMMAGINE];
    for (const f of prova) if (contenutoDi(d, f)) return f;
    return '';
  }

  /**
   * Ciò che «Incolla» mette in quel campo, nella forma chiesta o in quella che il campo prende. `immagine`: servono i
   * pixel. Una casella li riceve con l'indirizzo: chi ha un posto suo per le immagini (la chat, il feedback) la allega.
   */
  function daIncollare(campo, d, forma = '') {
    const c = contenutoDi(d, forma || scegli(campo, d)) || { testo: '', html: '', immagine: false };
    return { ...c, immagine: c.immagine || (!forma && campo === CAMPO.SEMPLICE && d.cosa === 'immagine' && d.immagine) };
  }

  const uguali = (a, b) => a.testo === b.testo && a.html === b.html && a.immagine === b.immagine;

  /** «Incolla come»: le altre forme che gli appunti hanno davvero, ognuna una volta e senza quella di «Incolla». */
  function altre(campo, d) {
    const scelta = contenutoDi(d, scegli(campo, d));
    const viste = scelta ? [scelta] : [];
    const out = [];
    for (const f of Object.keys(NOMI)) {
      const c = contenutoDi(d, f);
      // Una casella non tiene un'immagine: lì la voce non potrebbe funzionare.
      if (!c || (f === FORMA.IMMAGINE && campo !== CAMPO.RICCO) || viste.some((v) => uguali(v, c))) continue;
      viste.push(c);
      out.push(f);
    }
    return out;
  }

  const nome = (forma) => (NOMI[forma] && global.SN_I18N ? global.SN_I18N.t(NOMI[forma]) : '');

  // Che campo è, dai suoi tratti: `ricco` lo dice chi conosce il documento.
  function campoDi(el) {
    if (!el || !el.matches) return CAMPO.SEMPLICE;
    if (el.matches('input, textarea')) return el.tagName === 'INPUT' && String(el.type).toLowerCase() === 'url' ? CAMPO.INDIRIZZO : CAMPO.SEMPLICE;
    return el.isContentEditable && !/^plaintext/i.test(String(el.contentEditable)) ? CAMPO.RICCO : CAMPO.SEMPLICE;
  }

  global.SN_FORME = {
    CAMPO, FORMA, pulisci, testo, conCollegamenti, contenuto, diLink, diImmagine, leggi, contenutoDi, indirizzoDi, scegli, daIncollare, altre, nome, campoDi, eIndirizzo, nudo,
    fileIncollati, immaginiIncollate,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
