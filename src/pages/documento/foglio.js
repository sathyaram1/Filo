// Il foglio: i blocchi del documento disegnati su pagine della loro misura, con testate, note e tabulazioni. Le prime
// pagine compaiono subito, le altre un pezzo alla volta. Ogni paragrafo sullo schermo sa qual è il suo nell'XML.

(function (global) {
  'use strict';

  const PX = 4 / 3;
  // Word lascia nel file dove finivano le sue pagine: quando ci sono si segue lui, e una pagina può venire un po' più alta.
  const TOLLERANZA = 1.3;
  const GIRO_MS = 14;

  const el = (tag, classe, testo) => { const e = document.createElement(tag); if (classe) e.className = classe; if (testo != null) e.textContent = testo; return e; };
  const fermo = (e) => { e.setAttribute('contenteditable', 'false'); return e; };

  // campiDi(P) → [{ da, a, … }] e toccato(P) → bool li dice chi conosce le modifiche; senza, il foglio si legge soltanto.
  function crea({ doc, host, suPagina, campiDi = () => [], toccato = () => false }) {
    const diP = new WeakMap();
    const elDiP = new WeakMap();
    const pagine = [];
    const numeriNote = new Map();
    let marche = new Map();
    let scala = 1;
    let interrotto = false;
    let stimate = false;
    const url = new Map();
    const guarda = new IntersectionObserver((voci) => {
      for (const v of voci) if (v.isIntersecting) { guarda.unobserve(v.target); caricaImmagine(v.target); }
    }, { rootMargin: '1800px 0px' });

    async function caricaImmagine(img) {
      const p = img._pezzo;
      try {
        if (!url.has(p.parte)) {
          const suo = doc.risorse && [...doc.risorse.values()].find((r) => r.dove === p.parte);
          const b = suo ? suo.dati : await doc.immagine(p);
          if (!b) throw new Error('assente');
          url.set(p.parte, URL.createObjectURL(new Blob([b], { type: p.mime })));
        }
        img.src = url.get(p.parte);
      } catch (_) { img.replaceWith(mancante(p, 'Immagine')); }
    }

    // ── i pezzi ─────────────────────────────────────────────────────────────
    function mancante(p, cosa) {
      const b = fermo(el('span', 'dc-manca'));
      if (p.w) b.style.width = `${p.w}pt`;
      if (p.h) b.style.minHeight = `${p.h}pt`;
      b.append(el('span', '', cosa));
      b.title = p.web ? 'Sta sul web: chi ha mandato il file saprebbe che l\'hai aperto' : 'Filo non lo disegna, ma nella copia resta';
      if (p.web && /^https:/i.test(p.web)) {
        const c = el('button', 'dc-manca-tasto', 'Carica l\'immagine');
        c.type = 'button';
        c.addEventListener('click', () => { const i = figura({ ...p, mime: 'x', diretta: p.web }); b.replaceWith(i); });
        b.append(c);
      } else if (!p.web) b.dataset.apriFuori = '1';
      return b;
    }
    function figura(p) {
      const i = el('img', 'dc-img');
      i.alt = p.alt || '';
      i.draggable = true;
      if (p.w) i.style.width = `${p.w}pt`;
      if (p.h) i.style.height = `${p.h}pt`;
      if (p.taglio) i.style.objectViewBox = `inset(${p.taglio.map((x) => `${Math.max(0, x)}%`).join(' ')})`;
      if (p.giro) i.style.transform = `rotate(${p.giro}deg)`;
      i._pezzo = p;
      if (p.diretta) { i.referrerPolicy = 'no-referrer'; i.src = p.diretta; } else guarda.observe(i);
      return i;
    }
    // Un oggetto sospeso sta dove dice il file: di fianco al testo, sopra, sotto, o su una riga sua.
    function sospendi(e, p) {
      const s = p.sospesa;
      if (!s) return e;
      e.classList.add('dc-sospesa');
      const lato = s.x.al || (s.testo === 'left' ? 'right' : s.testo === 'right' ? 'left' : '');
      if (s.avvolto === 'blocco') { e.classList.add('dc-blocco'); if (s.x.al !== 'left') e.style.margin = s.x.al === 'right' ? '0 0 0 auto' : '6pt auto'; } else if (s.avvolto === 'fianco') {
        const destra = lato === 'right' || (!lato && s.x.di > 180);
        e.style.cssText += `;float:${destra ? 'right' : 'left'};margin:4pt ${destra ? 0 : 9}pt 4pt ${destra ? 9 : 0}pt`;
      } else {
        e.classList.add('dc-libera');
        e.dataset.x = JSON.stringify(s.x);
        e.dataset.y = JSON.stringify(s.y);
        if (s.dietro) e.style.zIndex = '-1';
      }
      return e;
    }

    const quando = (v) => { const d = new Date(v); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' }); };
    function disegnaPezzo(p, ctx) {
      switch (p.k) {
        case 'testo': {
          if (!p.testo) return null;
          const link = p.link && !p.fermo;
          const s = el(link ? 'a' : 'span', '', p.testo);
          if (p.css) s.style.cssText = p.css;
          if (link) {
            s.classList.add('dc-link');
            if (/^(https?|mailto):/i.test(p.link)) s.href = p.link; else if (p.link.startsWith('#')) s.dataset.ancora = p.link.slice(1);
            s.draggable = false;
            s.title = `${global.SN_TASTI ? global.SN_TASTI.etichetta('Ctrl') : 'Ctrl'}+clic: ${p.link.startsWith('#') ? 'vai al punto' : p.link.slice(0, 200)}`;
          }
          if (p.rev) {
            s.classList.add(p.rev.tipo === 'del' ? 'dc-tolto' : 'dc-messo');
            s.title = `${p.rev.tipo === 'del' ? 'Tolto' : 'Aggiunto'}${p.rev.chi ? ` da ${p.rev.chi}` : ''}${quando(p.rev.quando) ? `, ${quando(p.rev.quando)}` : ''}`;
            if (p.fermo) fermo(s);
          }
          if (p.vuoto) s.classList.add('dc-esempio');
          return s;
        }
        case 'opaco': { const s = fermo(el('span', p.cosa ? 'dc-formula' : '', p.testo)); if (p.css) s.style.cssText = p.css; if (p.cosa) s.title = `${p.cosa}, mostrata in modo semplice`; return s; }
        case 'tab': { const t = fermo(el('span', 'dc-tab')); if (p.css) t.style.cssText = p.css; return t; }
        case 'acapo': return el('br');
        case 'casella': {
          const c = fermo(el('span', 'dc-casella', p.come === 'ff' ? (p.su ? '☒' : '☐') : p.come === 'sdt' || p.come === 'lo' || p.come === 'fm' ? (p.su ? '☒' : '☐') : p.testo));
          c.setAttribute('role', 'checkbox');
          c.setAttribute('aria-checked', p.su ? 'true' : 'false');
          if (p.css) c.style.cssText = p.css;
          return c;
        }
        case 'nota': {
          const chiave = `${p.fine ? 'f' : 'n'}${p.id}`;
          if (!numeriNote.has(chiave)) numeriNote.set(chiave, { n: [...numeriNote.keys()].filter((k) => k[0] === chiave[0]).length + 1, p });
          const s = fermo(el('sup', 'dc-nota', String(numeriNote.get(chiave).n)));
          s.dataset.nota = chiave;
          if (ctx) ctx.note.push(chiave);
          return s;
        }
        case 'pagina': { const s = fermo(el('span', 'dc-numero')); s.dataset.quale = p.quale; if (p.css) s.style.cssText = p.css; return s; }
        case 'immagine':
          if (!p.parte && p.web) return sospendi(mancante(p, 'Immagine dal web'), p);
          return sospendi(p.mime ? figura(p) : mancante(p, 'Immagine'), p);
        case 'manca': return sospendi(mancante(p, p.cosa), p);
        case 'forma': {
          if (p.linea) { const l = fermo(el('span', 'dc-linea')); if (p.w) l.style.width = `${p.w}pt`; return sospendi(l, p); }
          return p.sospesa && !p.sospesa.avvolto ? null : sospendi(mancante(p, 'Disegno'), p);
        }
        case 'riquadro': {
          const r = fermo(el('span', 'dc-riquadro'));
          if (p.w) r.style.width = `${p.w}pt`;
          if (p.h) r.style.minHeight = `${p.h}pt`;
          disegnaBlocchi(r, doc.dentroRiquadro(p.dentro), { fermo: true });
          return sospendi(r, p);
        }
        case 'commento': {
          const c = doc.commenti.get(p.id);
          if (!c) return null;
          const s = fermo(el('span', 'dc-commento'));
          s.dataset.commenti = p.id;
          s.innerHTML = global.SN_ICONS ? global.SN_ICONS.discuss(12) : '';
          return s;
        }
        case 'ancora': { if (!p.nome || /^_GoBack$/.test(p.nome)) return null; const s = el('span', 'dc-ancora'); s.dataset.nome = p.nome; return fermo(s); }
        default: return null;
      }
    }

    // Un campo comincia spesso a metà di un pezzo: lo si divide sullo schermo, l'XML resta com'è.
    function tagliaAiCampi(pezzi, campi) {
      if (!campi.length) return pezzi;
      const out = [];
      for (const p of pezzi) {
        const suoi = p.lun ? campi.filter((c) => c.da < p.da + p.lun && c.a > p.da) : [];
        if (!suoi.length) { out.push(p); continue; }
        if (p.k !== 'testo') { out.push({ ...p, campo: suoi[0] }); continue; }
        let n = 0;
        const parte = (fino, campo) => { if (fino > n) { out.push({ ...p, testo: p.testo.slice(n, fino), da: p.da + n, lun: fino - n, inizio: (p.inizio || 0) + n, campo }); n = fino; } };
        for (const c of suoi) { parte(Math.max(0, c.da - p.da), null); parte(Math.min(p.lun, c.a - p.da), c); }
        parte(p.lun, null);
      }
      return out;
    }

    function riempi(e, P, ctx) {
      const b = doc.bloccoDi(P);
      e.style.cssText = b.css;
      e._blocco = b;
      e._dx = null;
      e.replaceChildren();
      const pezzi = doc.modifica ? doc.modifica.conPosto(P) : doc.pezzi(P);
      const commentati = new Set();
      const campi = ctx && ctx.fermo ? [] : campiDi(P);
      e.classList.toggle('dc-toccato', toccato(P));
      e.classList.toggle('dc-cella', campi.length > 0 && campi[0].tipo === 'cella');
      for (const p of tagliaAiCampi(pezzi, campi)) {
        if (p.k === 'commentoDa') { commentati.add(p.id); continue; }
        if (p.k === 'commentoA') { commentati.delete(p.id); continue; }
        const n = disegnaPezzo(p, ctx);
        if (!n) continue;
        n._p = p;
        if (p.campo) { n.classList.add('dc-campo'); n._campo = p.campo; if (p.campo.saputo) n.classList.add('dc-saputo'); if (p.campo.scelte) n.classList.add('dc-scelte'); }
        if (p.k === 'immagine' && doc.eFirma && doc.eFirma(p.el)) n.classList.add('dc-firma');
        const suoi = commentati.size && p.k === 'testo' ? [...commentati].filter((x) => doc.commenti.has(x)) : [];
        if (suoi.length) { n.classList.add('dc-commentato'); n.dataset.commenti = suoi.join('\n'); }
        e.append(n);
      }
      // Un paragrafo che finisce con un a capo, o vuoto, ha bisogno di una riga in più per tenere il cursore.
      const u = e.lastChild;
      if (!u || u.nodeName === 'BR' || !pezzi.some((p) => p.lun)) { const br = el('br', 'dc-vuoto'); e.append(br); }
      const m = marche.get(P);
      if (m) segna(e, m); else { delete e.dataset.marca; }
      return e;
    }
    function segna(e, m) {
      e.dataset.marca = m.testo;
      e.style.setProperty('--dc-marca', `${m.spazio}pt`);
      e.dataset.poi = m.poi;
      if (m.css) { const b = /font-weight:(\d+)/.exec(m.css); const c = /(?:^|;)color:([^;]+)/.exec(m.css); if (b) e.style.setProperty('--dc-marca-peso', b[1]); if (c) e.style.setProperty('--dc-marca-colore', c[1]); }
    }

    function paragrafo(blocco, { fermo: soloLettura = false, note = [] } = {}) {
      const P = blocco.xml;
      const b = doc.bloccoDi(P);
      const e = el(b.livello != null && !soloLettura ? `h${Math.min(6, b.livello + 1)}` : 'p', 'dc-p');
      riempi(e, P, { note, fermo: soloLettura });
      if (!soloLettura) { diP.set(e, P); elDiP.set(P, e); }
      return e;
    }

    // Lo spazio fra due paragrafi: vince il maggiore, o si sommano se il file lo chiede.
    function spazia(e) {
      const prima = e && e.previousElementSibling;
      const a = prima && prima._blocco;
      if (e && e.nodeName === 'TABLE') {
        if (e._sopra == null) e._sopra = parseFloat(e.style.marginTop) || 0;
        e.style.marginTop = `${Math.max(e._sopra, (a && a.sotto) || 0)}pt`;
        return;
      }
      if (!e || !e._blocco) return;
      const b = e._blocco;
      const uguali = a && a.stretti && b.stretti && a.stile === b.stile;
      const sopra = b.stretti && a && a.stile === b.stile ? 0 : b.sopra;
      const sotto = !a || uguali || (a.stretti && a.stile === b.stile) ? 0 : a.sotto;
      const v = doc.somma ? sopra + sotto : Math.max(sopra, sotto);
      e.style.marginTop = v ? `${v}pt` : '0';
    }

    function disegnaBlocchi(contenitore, blocchi, opzioni) {
      for (const b of blocchi) {
        if (b.tipo === 'p') { const e = paragrafo(b, opzioni); contenitore.append(e); spazia(e); } else if (b.tipo === 't') {
          const t = guscioTabella(b);
          contenitore.append(t);
          spazia(t);
          for (const r of b.righe) t.tBodies[0].append(riga(r, opzioni));
        } else if (b.tipo === 'manca') contenitore.append(mancante({}, b.cosa));
      }
    }
    function guscioTabella(b) {
      const t = el('table', 'dc-tabella');
      t.style.cssText = b.css;
      if (b.colonne.some(Boolean)) {
        const g = el('colgroup');
        const tot = b.colonne.reduce((x, y) => x + y, 0) || 1;
        for (const w of b.colonne) { const c = el('col'); c.style.width = `${w / tot * 100}%`; g.append(c); }
        t.append(g);
        t.style.tableLayout = 'fixed';
      }
      t.append(el('tbody'));
      return t;
    }
    function riga(r, opzioni) {
      const tr = el('tr');
      if (r.alta) tr.style.height = `${r.alta}pt`;
      for (const c of r.celle) {
        const td = el('td');
        td.style.cssText = c.css;
        if (c.cols > 1) td.colSpan = c.cols;
        if (c.rows > 1) td.rowSpan = c.rows;
        disegnaBlocchi(td, c.blocchi, opzioni);
        if (!c.vuota) td._cella = c.xml;
        tr.append(td);
      }
      return tr;
    }

    // ── le tabulazioni, misurate dopo che il paragrafo è sullo schermo ───────
    function tabula(e) {
      const tab = e.getElementsByClassName('dc-tab');
      if (!tab.length || e.closest('.dc-riquadro')) return;
      const b = e._blocco;
      if (!b) return;
      if (e._dx != null) { e.style.marginRight = e._dx; e._dx = null; }
      const r0 = e.getBoundingClientRect();
      if (!r0.width) return;
      const k = scala * PX;
      const inizio = r0.left / k - b.sx;
      let largo = r0.width / k + b.sx;
      const pagina = e.closest('.dc-pagina');
      const limite = !pagina || pagina._sez.colonne > 1 || e.closest('td') ? 0 : pagina.getBoundingClientRect().right / k - inizio;
      for (const t of tab) {
        t.style.width = '0';
        t.dataset.guida = '';
        const x = t.getBoundingClientRect().left / k - inizio;
        let f = b.tab.find((s) => s.pos > x + 0.5);
        if (!f) f = b.sx > x + 0.5 ? { pos: b.sx, tipo: 'left' } : { pos: Math.floor((x + 0.5) / 35.45 + 1) * 35.45, tipo: 'left' };
        let w = f.pos - x;
        if (f.tipo === 'right' || f.tipo === 'end' || f.tipo === 'center' || f.tipo === 'decimal') {
          const g = document.createRange();
          g.setStartAfter(t);
          let fine = t.nextSibling;
          while (fine && !(fine.classList && fine.classList.contains('dc-tab')) && fine.nodeName !== 'BR') fine = fine.nextSibling;
          if (fine) g.setEndBefore(fine); else g.setEndAfter(e.lastChild);
          const lw = g.getBoundingClientRect().width / k;
          w -= f.tipo === 'center' ? lw / 2 : lw;
          // Un allineamento oltre il margine tiene il testo sulla sua riga, anche fuori dal margine, come fa Word.
          const serve = Math.min(limite, x + w + lw + 1);
          if (serve > largo) {
            if (e._dx == null) e._dx = e.style.marginRight;
            e.style.marginRight = `calc(${e.style.marginRight || '0pt'} - ${serve - largo}pt)`;
            largo = serve;
          }
          w = Math.min(w, largo - x - lw - 0.5);
        }
        w = Math.max(2, Math.min(w, largo - x - 0.5));
        t.style.width = `${w}pt`;
        t.dataset.guida = f.guida && f.guida !== 'none' ? (/underscore|heavy/.test(f.guida) ? 'riga' : 'punti') : '';
      }
    }

    function posaLibere(pagina) {
      const k = scala * PX;
      for (const e of pagina.getElementsByClassName('dc-libera')) {
        const su = e.closest('.dc-p') || pagina;
        const s = pagina._sez;
        const rp = su.getBoundingClientRect();
        const rg = pagina.getBoundingClientRect();
        const x = JSON.parse(e.dataset.x);
        const y = JSON.parse(e.dataset.y);
        const w = parseFloat(e.style.width) || 0;
        const h = parseFloat(e.style.height || e.style.minHeight) || 0;
        const aSinistra = x.da === 'page' || x.da === 'leftMargin' ? 0 : s.sx;
        const largo = x.da === 'page' ? s.w : s.w - s.sx - s.dx;
        // Una misura della colonna dentro una cella parte dalla cella.
        const cella = e.closest('td');
        const base = cella && x.da === 'column' ? (cella.getBoundingClientRect().left - rg.left) / k : aSinistra;
        const px = x.al === 'center' ? base + (largo - w) / 2 : x.al === 'right' ? base + largo - w : base + x.di;
        e.style.left = `${px - (rp.left - rg.left) / k}pt`;
        if (y.da === 'page' || y.da === 'margin' || y.da === 'topMargin') {
          const suPagina = y.da === 'margin' ? s.sopra : 0;
          const alto = y.da === 'margin' ? s.h - s.sopra - s.sotto : s.h;
          const py = y.al === 'center' ? suPagina + (alto - h) / 2 : y.al === 'bottom' ? suPagina + alto - h : suPagina + y.di;
          e.style.top = `${py - (rp.top - rg.top) / k}pt`;
        } else e.style.top = `${y.di}pt`;
      }
    }

    // ── le pagine ───────────────────────────────────────────────────────────
    const modelli = new Map();
    function mezza(quale, s, primaPagina, numero, pagina) {
      const chiave = `${quale}|${s.n}|${primaPagina}|${numero % 2}`;
      if (!modelli.has(chiave)) {
        const m = fermo(el('div', quale === 'sopra' ? 'dc-testata' : 'dc-piede'));
        try { disegnaBlocchi(m, doc.testata(s, quale, primaPagina, numero), { fermo: true }); } catch (_) {}
        modelli.set(chiave, m.childNodes.length ? m : null);
      }
      const m = modelli.get(chiave);
      if (!m) return null;
      const c = m.cloneNode(true);
      // Le copie perdono ciò che il disegno aveva appuntato sui nodi: immagini e blocchi si riprendono dal modello.
      const di = m.querySelectorAll('.dc-img, .dc-p');
      c.querySelectorAll('.dc-img, .dc-p').forEach((x, i) => { x._pezzo = di[i]._pezzo; x._blocco = di[i]._blocco; if (x._pezzo) guarda.observe(x); });
      c.style.left = `${s.sx}pt`;
      c.style.right = `${s.dx}pt`;
      if (quale === 'sopra') c.style.top = `${s.testa}pt`; else c.style.bottom = `${s.piede}pt`;
      pagina.append(c);
      return c;
    }

    let numero = 0;
    function nuovaPagina(s, forza = null) {
      const cambio = !pagine.length || pagine[pagine.length - 1]._sez.n !== s.n;
      if (cambio && s.da != null) numero = s.da; else numero += 1;
      const g = el('section', 'dc-pagina');
      g._sez = s;
      g._numero = numero;
      g.dataset.pagina = String(numero);
      g.style.cssText = `width:${s.w}pt;min-height:${s.h}pt;padding:${s.sopra}pt ${s.dx}pt ${s.sotto}pt ${s.sx}pt`;
      const corpo = el('div', 'dc-corpo');
      g.append(corpo);
      host.append(g);
      if (!pagine.length) scala = g.getBoundingClientRect().width / (s.w * PX) || 1;
      const primaPagina = cambio;
      const su = mezza('sopra', s, primaPagina, numero, g);
      const giu = mezza('sotto', s, primaPagina, numero, g);
      for (const m of [su, giu]) if (m) m.querySelectorAll('.dc-p').forEach(tabula);
      const alto = (m) => (m ? m.getBoundingClientRect().height / scala / PX : 0);
      const so = Math.max(s.sopra, su ? s.testa + alto(su) : 0);
      const st = Math.max(s.sotto, giu ? s.piede + alto(giu) : 0);
      g.style.paddingTop = `${so}pt`;
      g.style.paddingBottom = `${st}pt`;
      g._alta = (s.h - so - st) * PX;
      g._corpo = corpo;
      g._forza = forza;
      pagine.push(g);
      contenitoreSez(g, s);
      return g;
    }
    function contenitoreSez(g, s) {
      const c = el('div', 'dc-sez');
      if (s.colonne > 1) { c.style.columnCount = s.colonne; c.style.columnGap = `${s.spazio}pt`; }
      c._sez = s;
      g._corpo.append(c);
      g._qui = c;
      return c;
    }
    const altezza = (g) => {
      const n = g.querySelector(':scope > .dc-note');
      return (g._corpo.getBoundingClientRect().height + (n ? n.getBoundingClientRect().height : 0)) / scala;
    };
    const vuota = (g) => ![...g._corpo.children].some((c) => c.childElementCount);

    function mettiNote(g, chiavi) {
      for (const k of chiavi) {
        if (k[0] === 'f') continue;
        let n = g.querySelector(':scope > .dc-note');
        if (!n) { n = fermo(el('div', 'dc-note')); n.style.cssText = `left:${g._sez.sx}pt;right:${g._sez.dx}pt`; g._corpo.after(n); }
        n.append(testoNota(k));
      }
    }
    function testoNota(k) {
      const { n, p } = numeriNote.get(k);
      const d = el('div', 'dc-testo-nota');
      d.dataset.di = k;
      disegnaBlocchi(d, doc.nota(p.id, p.fine, p) || [], { fermo: true });
      const primo = d.querySelector('.dc-p') || d;
      primo.prepend(el('sup', '', String(n)), ' ');
      return d;
    }

    /** I commenti di una frase, da leggere: chi, quando, cosa. */
    function testoCommenti(ids) {
      const d = el('div', 'dc-detti');
      for (const c of ids.map((x) => doc.commenti.get(x)).filter(Boolean)) {
        const q = el('div');
        q.append(el('div', 'dc-detto-chi', [c.chi || 'Commento', quando(c.quando)].filter(Boolean).join(', ')), el('div', '', c.testo));
        d.append(q);
      }
      return d;
    }

    // Dove si spezza: prima del paragrafo, dopo, o in nessuno dei due.
    function salti(b, conWord) {
      if (b.tipo !== 'p') return {};
      const tutti = doc.pezzi(b.xml);
      const totale = tutti.reduce((n, p) => n + (p.lun || 0), 0) || 1;
      let n = 0;
      const o = {};
      for (const p of tutti) {
        const voluto = p.k === 'salto' && p.dove === 'pagina';
        if (voluto || (conWord && p.k === 'pagina-word')) { if (n / totale < 0.5) o.prima = true; else o.dopo = true; if (voluto && n && n + 1 >= totale) o.dopo = true; }
        if (p.k !== 'salto') n += p.lun || 0;
      }
      return o;
    }
    const NOME_SALTO = doc.formato === 'docx' ? 'lastRenderedPageBreak' : 'soft-page-break';
    const segniDiWord = () => (doc.xmlRadice || doc.xml).getElementsByTagNameNS('*', NOME_SALTO).length > 0;

    async function disegna({ primaDi = 2 } = {}) {
      marche = doc.marche();
      const conWord = segniDiWord();
      stimate = !conWord;
      // La pagina può venire più alta solo se il suo salto è vicino: molti file ne segnano solo qualcuno.
      const segnato = conWord ? doc.blocchi.map((b) => b.tipo === 'pagina' || !!(b.xml && b.xml.getElementsByTagNameNS('*', NOME_SALTO).length)) : [];
      let qui = -1;
      const limite = (g) => g._alta * (segnato[qui] || segnato[qui + 1] || segnato[qui + 2] ? TOLLERANZA : 1) + 1;
      let g = null;
      let t0 = performance.now();
      let mostrate = false;
      let rompi = false;
      const respira = async () => {
        if (interrotto) return;
        const basta = !mostrate ? pagine.length > primaDi : performance.now() - t0 > GIRO_MS;
        if (!basta) return;
        mostrate = true;
        if (suPagina) suPagina(pagine.length, false);
        await new Promise((r) => { requestAnimationFrame(() => setTimeout(r, 0)); });
        t0 = performance.now();
      };
      const trabocca = (e) => {
        if (altezza(g) <= limite(g)) return false;
        if (conWord) stimate = true;
        return e.getBoundingClientRect().height / scala < g._alta * 0.6;
      };
      for (const b of doc.blocchi) {
        if (interrotto) return;
        qui += 1;
        const s = doc.sezioni[b.sez] || doc.sezioni[0];
        if (b.tipo === 'pagina') { rompi = conWord; continue; }
        if (!g) g = nuovaPagina(s);
        else if (g._qui._sez !== s) { if (s.continua && !rompi && g._sez.w === s.w) contenitoreSez(g, s); else if (vuota(g)) { g.remove(); pagine.pop(); numero -= 1; g = nuovaPagina(s); } else g = nuovaPagina(s); rompi = false; }
        const sa = salti(b, conWord);
        const bl = b.tipo === 'p' ? doc.bloccoDi(b.xml) : {};
        if ((rompi || sa.prima || bl.paginaNuova) && !vuota(g)) g = nuovaPagina(s);
        rompi = !!sa.dopo || !!bl.paginaDopo;
        if (b.tipo === 'p') {
          const note = [];
          const e = paragrafo(b, { note });
          g._qui.append(e);
          spazia(e);
          tabula(e);
          mettiNote(g, note);
          if (g._qui.childElementCount > 1 && trabocca(e)) {
            const porta = [e];
            for (let q = e.previousElementSibling; q && q._blocco && q._blocco.colSeguente && porta.length < 4 && q.previousElementSibling; q = q.previousElementSibling) porta.unshift(q);
            for (const k of note) g.querySelector(`:scope > .dc-note > [data-di="${k}"]`)?.remove();
            const nn = g.querySelector(':scope > .dc-note');
            if (nn && !nn.childElementCount) nn.remove();
            g = nuovaPagina(s);
            g._qui.append(...porta);
            porta.forEach(spazia);
            mettiNote(g, note);
          }
        } else if (b.tipo === 't') g = await tabellaSuPagine(b, g, s, { conWord, limite, respira });
        else g._qui.append(mancante({}, b.cosa));
        await respira();
      }
      if (!g) g = nuovaPagina(doc.sezioni[0]);
      const finali = [...numeriNote.keys()].filter((k) => k[0] === 'f');
      if (finali.length) { const n = fermo(el('div', 'dc-note dc-note-finali')); finali.forEach((k) => n.append(testoNota(k))); g._corpo.append(n); }
      numera();
      pagine.forEach(posaLibere);
      if (suPagina) suPagina(pagine.length, true);
    }

    async function tabellaSuPagine(b, g0, s, { conWord, limite, respira }) {
      let g = g0;
      let t = guscioTabella(b);
      g._qui.append(t);
      spazia(t);
      const testa = [];
      let aperte = 0;
      for (const r of b.righe) {
        if (interrotto) return g;
        const note = [];
        const tr = riga(r, { note });
        if (r.testa && t.tBodies[0].rows.length === testa.length) testa.push(tr);
        const segnata = conWord && r.celle.some((c) => c.blocchi.some((x) => x.tipo === 'p' && x.xml.getElementsByTagNameNS('*', NOME_SALTO).length));
        t.tBodies[0].append(tr);
        tr.querySelectorAll('.dc-p').forEach(tabula);
        mettiNote(g, note);
        const piena = !aperte && t.tBodies[0].rows.length > testa.length + (g._qui.firstElementChild === t ? 1 : 0) && (segnata || altezza(g) > limite(g));
        if (piena && !testa.includes(tr)) {
          g = nuovaPagina(s);
          const nuova = guscioTabella(b);
          for (const h of testa) nuova.tBodies[0].append(fermo(h.cloneNode(true)));
          nuova.tBodies[0].append(tr);
          if (!t.tBodies[0].rows.length) t.remove();
          g._qui.append(nuova);
          t = nuova;
        }
        aperte = Math.max(aperte - 1, ...r.celle.map((c) => c.rows - 1), 0);
        await respira();
      }
      return g;
    }

    function numera() {
      const tot = pagine.length;
      for (const g of pagine) for (const n of g.querySelectorAll('.dc-numero')) n.textContent = n.dataset.quale === 'n' ? String(g._numero) : String(tot);
    }

    // ── dopo una modifica: solo ciò che è cambiato ──────────────────────────
    function ridisegna(P) {
      const e = elDiP.get(P);
      if (!e) return null;
      riempi(e, P, null);
      spazia(e);
      if (e.nextElementSibling) spazia(e.nextElementSibling);
      tabula(e);
      const g = e.closest('.dc-pagina');
      if (g && g.querySelector('.dc-libera')) posaLibere(g);
      return e;
    }
    // I paragrafi che stanno al posto di `vecchi` sullo schermo: nuovi elementi dopo `ancora` (un paragrafo o una cella).
    function sostituisci(vecchi, nuovi, ancora) {
      const prima = vecchi.map((P) => elDiP.get(P)).filter(Boolean);
      const messi = nuovi.map((P) => paragrafo({ xml: P }));
      if (prima.length) prima[0].before(...messi);
      else if (ancora) { if (ancora.nodeName === 'TD' || ancora.classList.contains('dc-sez')) ancora.prepend(...messi); else ancora.after(...messi); }
      const dopo = prima.length ? prima[prima.length - 1].nextElementSibling : null;
      for (const e of prima) e.remove();
      for (const e of messi) { spazia(e); tabula(e); if (e.nextElementSibling) spazia(e.nextElementSibling); }
      if (dopo) spazia(dopo);
      const g = messi[0] && messi[0].closest('.dc-pagina');
      if (g && g.querySelector('.dc-libera')) posaLibere(g);
      return messi;
    }
    function rinumera() {
      const nuove = doc.marche();
      for (const [P, m] of nuove) { const e = elDiP.get(P); const v = marche.get(P); if (e && (!v || v.testo !== m.testo || e.dataset.marca == null)) segna(e, m); }
      for (const P of marche.keys()) if (!nuove.has(P)) { const e = elDiP.get(P); if (e) delete e.dataset.marca; }
      marche = nuove;
    }

    return {
      disegna, ridisegna, sostituisci, rinumera, tabula, posaLibere, pagine, testoNota, testoCommenti,
      pDi: (n) => { const e = n && (n.nodeType === 1 ? n : n.parentElement); const p = e && e.closest('.dc-p'); return p ? diP.get(p) || null : null; },
      elDi: (P) => elDiP.get(P) || null,
      stimate: () => stimate,
      scala: (v) => { if (v) scala = v; return scala; },
      chiudi() { interrotto = true; guarda.disconnect(); for (const u of url.values()) URL.revokeObjectURL(u); },
    };
  }

  global.SN_DOC_FOGLIO = Object.freeze({ crea });
})(typeof globalThis !== 'undefined' ? globalThis : this);
