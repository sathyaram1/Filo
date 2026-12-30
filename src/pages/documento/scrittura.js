// Scrivere sul foglio: ciò che il browser vorrebbe fare si ferma, si fa sull'XML, e il paragrafo si ridisegna col cursore
// al suo posto. Dove il browser non si può fermare (tastiere che compongono, il correttore) si legge il paragrafo dopo.

(function (global) {
  'use strict';

  // Ciò che sul foglio si legge soltanto: testate, note, riquadri, e le intestazioni di tabella ripetute a ogni pagina.
  const SOLO_LETTI = '.dc-testata, .dc-piede, .dc-note, .dc-riquadro, tr[contenteditable="false"]';

  // `su` = { selezione(), campo(P, c), rifiuto(P, c), soloLetto(el) }: cosa succede intorno, lo fa la pagina.
  function crea({ doc, foglio, storia, campi, host, tavolo, su = {}, pronto = () => true }) {
    const M = doc.modifica;
    let inAttesa = null;
    let compone = false;
    const vicino = (nodo, quale) => { const e = nodo && (nodo.nodeType === 1 ? nodo : nodo.parentElement); return e && host.contains(e) ? e.closest(quale) : null; };

    // ── dove si è ───────────────────────────────────────────────────────────
    function posDi(nodo, offset) {
      const P = foglio.pDi(nodo);
      if (!P) return null;
      const e = foglio.elDi(P);
      const lunga = M.lunghezza(P);
      if (nodo === e) {
        for (let k = offset; k < e.childNodes.length; k++) { const p = e.childNodes[k]._p; if (p) return { P, a: p.da }; }
        return { P, a: lunga };
      }
      let c = nodo;
      while (c.parentNode !== e) c = c.parentNode;
      if (!c._p) return { P, a: lunga };
      if (c._p.k === 'testo' && c._p.lun) return { P, a: c._p.da + Math.min(c._p.lun, nodo.nodeType === 3 ? offset : offset ? c._p.lun : 0) };
      return { P, a: c._p.da + (offset ? c._p.lun : 0) };
    }
    function puntoDi({ P, a }) {
      const e = foglio.elDi(P);
      if (!e) return null;
      let scelto = null;
      const figli = [...e.childNodes];
      for (let k = 0; k < figli.length; k++) {
        const p = figli[k]._p;
        if (!p) continue;
        if (p.k === 'testo' && p.lun && !p.fermo && a >= p.da && a <= p.da + p.lun) {
          const q = [figli[k].firstChild, a - p.da];
          // In un campo il cursore sta sul campo, non in coda all'etichetta che lo precede.
          if (!scelto || p.campo) scelto = q;
        } else if (!scelto && p.lun && p.da >= a) scelto = [e, k];
      }
      if (!scelto) { const ultimo = figli.filter((n) => n._p).pop(); scelto = [e, ultimo ? figli.indexOf(ultimo) + 1 : 0]; }
      return scelto;
    }
    function selezione() {
      const s = getSelection();
      if (!s.rangeCount || !host.contains(s.anchorNode)) return null;
      const r = s.getRangeAt(0);
      if (vicino(r.commonAncestorContainer, SOLO_LETTI)) return null;
      const A = bordo(r.startContainer, r.startOffset, 1);
      const B = r.collapsed ? A : bordo(r.endContainer, r.endOffset, -1);
      if (!A || !B) return null;
      return { A, B, vuota: r.collapsed || (A.P === B.P && A.a === B.a) };
    }
    // Una selezione larga può finire fuori da un paragrafo (il bordo di una pagina): vale il paragrafo più vicino.
    function bordo(nodo, offset, verso) {
      const p = posDi(nodo, offset);
      if (p) return p;
      const r = document.createRange();
      r.setStart(nodo, offset);
      const tutti = [...host.querySelectorAll('.dc-corpo .dc-p')].filter((e) => foglio.pDi(e));
      const q = verso > 0 ? tutti.find((e) => r.comparePoint(e, 0) >= 0) : tutti.reverse().find((e) => r.comparePoint(e, 0) < 0);
      const P = q && foglio.pDi(q);
      return P ? { P, a: verso > 0 ? 0 : M.lunghezza(P) } : null;
    }
    function metti(A, B = null, { scorri = true } = {}) {
      const a = A && puntoDi(A);
      if (!a) return;
      const b = B ? puntoDi(B) : a;
      if (document.activeElement !== host) host.focus({ preventScroll: true });
      getSelection().setBaseAndExtent(a[0], a[1], b[0], b[1]);
      if (scorri) mostra(A);
    }
    // Tutto il testo del documento, non ciò che gli sta intorno. Mentre le pagine arrivano, ciò che c'è: il resto dopo.
    let finTutto = null;
    function tutto() {
      const l = doc.paragrafi().filter((P) => foglio.elDi(P));
      if (!l.length) return;
      finTutto = { P: l[l.length - 1], a: M.lunghezza(l[l.length - 1]) };
      metti({ P: l[0], a: 0 }, finTutto, { scorri: false });
    }
    function rettangolo(A) {
      const q = puntoDi(A);
      if (!q) return null;
      const r = document.createRange();
      r.setStart(q[0], q[1]);
      const l = r.getClientRects();
      return l.length ? l[0] : foglio.elDi(A.P).getBoundingClientRect();
    }
    function mostra(A) {
      const r = rettangolo(A);
      if (!r) return;
      const t = tavolo.getBoundingClientRect();
      const sotto = t.bottom - 130;
      if (r.bottom > sotto) tavolo.scrollTop += r.bottom - sotto + 20;
      else if (r.top < t.top + 30) tavolo.scrollTop -= t.top + 30 - r.top + 20;
    }

    // ── i gesti ─────────────────────────────────────────────────────────────
    const ricorda = (c) => (c ? storia.memoria(c.P, c.a) : null);
    const fuori = (Ps) => { for (const P of new Set(Ps)) foglio.ridisegna(P); };
    /** Paragrafi da `P1` a `P2` nell'ordine del documento. */
    function fra(P1, P2) { const l = doc.paragrafi(); return l.slice(l.indexOf(P1), l.indexOf(P2) + 1); }

    /** `testo`: ciò che prende il posto e la forma del tolto; dentro un campo non entra. → dove riprende chi scrive. */
    function togliFra(A, B, testo = '') {
      if (A.P === B.P) {
        const c = campi.a(A.P, A.a);
        if (c && c.tipo !== 'cella' && B.a <= c.a && A.a >= c.da) return togliInCampo(A.P, c, A.a, B.a);
        const a = M.sostituisci(A.P, A.a, B.a, testo);
        fuori([A.P]);
        return { P: A.P, a };
      }
      const l = fra(A.P, B.P);
      const a = M.sostituisci(A.P, A.a, M.lunghezza(A.P), testo);
      M.sostituisci(B.P, 0, B.a, '');
      for (const P of l.slice(1, -1)) {
        M.sostituisci(P, 0, M.lunghezza(P), '');
        if (M.unibili(A.P, P) && M.unisci(A.P, P) >= 0) foglio.sostituisci([P], []); else fuori([P]);
      }
      if (M.unibili(A.P, B.P) && M.unisci(A.P, B.P) >= 0) foglio.sostituisci([B.P], []); else fuori([B.P]);
      fuori([A.P]);
      foglio.rinumera();
      return { P: A.P, a };
    }
    const inCampo = (q) => { const c = campi.a(q.P, q.a); return !!c && c.tipo !== 'cella'; };
    // Un elenco chiuso ha solo le sue voci: se ne scrive una intera, o nessuna.
    const chiuso = (c) => !!(c && c.scelte && !c.libera);
    let battuta = { id: '', t: '', ora: 0 };
    function scegli(P, c, t) {
      const ora = Date.now();
      battuta = { id: c.id, t: (battuta.id === c.id && ora - battuta.ora < 1000 ? battuta.t : '') + t, ora };
      let voce = global.SN_DOC_CAMPI.voce(c, battuta.t, true);
      if (!voce) { battuta.t = t; voce = global.SN_DOC_CAMPI.voce(c, t, true); }
      if (voce) { riempi([{ P, c, valore: voce }]); tocca(c.id); return; }
      if (su.rifiuto) su.rifiuto(P, c, !t.trim());
    }
    function togliInCampo(P, c, a, b) {
      if (chiuso(c)) { if (!c.vuoto) { campi.scrivi(P, c, ''); fuori([P]); } return { P, a: c.da }; }
      const i = Math.min(a - c.da, c.valore.length);
      const j = Math.min(b - c.da, c.valore.length);
      if (i === j) return { P, a: c.da + i };
      campi.scrivi(P, c, c.valore.slice(0, i) + c.valore.slice(j));
      fuori([P]);
      return { P, a: c.da + i };
    }

    /** Le righe entrano in `q`, ognuna un paragrafo. Dentro un gesto. → { q: dove finiscono, nati: [[da, P2]] } */
    function righeIn(q0, righe, formato = null) {
      let q = q0;
      const nati = [];
      righe.forEach((riga, k) => {
        if (k) {
          const P2 = M.dividi(q.P, q.a);
          if (P2) { foglio.sostituisci([q.P], [q.P, P2]); nati.push([q.P, P2]); q = { P: P2, a: 0 }; } else q = { P: q.P, a: q.a + 1 };
        }
        if (riga) {
          const a = M.sostituisci(q.P, q.a, q.a, riga);
          if (formato) M.formato(q.P, q.a, a, formato);
          q = { P: q.P, a };
        }
      });
      return { q, nati };
    }

    /** Il testo entra al posto della selezione. Un a capo nel testo è un paragrafo nuovo. */
    function inserisci(t, { unione = '' } = {}) {
      const s = selezione();
      if (!s || !t) return;
      const elenco = s.A.P === s.B.P && campi.a(s.A.P, s.A.a);
      if (chiuso(elenco) && s.B.a <= elenco.a) { scegli(s.A.P, elenco, t); return; }
      const formato = inAttesa;
      inAttesa = null;
      const Ps = s.vuota ? [s.A.P] : fra(s.A.P, s.B.P);
      const righe = String(t).replace(/\r\n?/g, '\n').split('\n');
      const r = storia.gesto(Ps, () => {
        if (!s.vuota && !inCampo(s.A)) {
          const fine = togliFra(s.A, s.B, righe[0]);
          if (formato && righe[0]) M.formato(s.A.P, s.A.a, fine.a, formato);
          const { q, nati } = righeIn(fine, ['', ...righe.slice(1)], formato);
          fuori([...Ps.filter((P) => P.isConnected), q.P]);
          return { q, nati };
        }
        const da = s.vuota ? s.A : togliFra(s.A, s.B);
        const c = campi.a(da.P, da.a);
        if (c && c.tipo !== 'cella' && !chiuso(c)) {
          const q = da;
          const i = c.vuoto ? 0 : Math.min(q.a - c.da, c.valore.length);
          const testo = righe.join(' ');
          const v = c.vuoto ? testo : c.valore.slice(0, i) + testo + c.valore.slice(i);
          campi.scrivi(q.P, c, v);
          fuori([q.P]);
          return { q: { P: q.P, a: c.da + i + testo.length }, id: c.id };
        }
        const { q, nati } = righeIn(da, righe, formato);
        fuori([...Ps.filter((P) => P.isConnected), q.P]);
        return { q, nati };
      }, { cursore: ricorda(s.A), unione, dopo: (x) => ricorda(x.q) });
      if (r.nati && r.nati.length) foglio.rinumera();
      if (r.id) tocca(r.id);
      metti(r.q);
      dopoIlGesto();
    }
    // Un valore messo da Filo, appena lo si tocca, è di chi scrive.
    let suTocco = null;
    function tocca(id) { if (suTocco) suTocco(id); }

    function cancella(verso, intervallo) {
      const s = selezione();
      if (!s) return;
      if (!s.vuota) { applicaTaglio(s.A, s.B); return; }
      let { A, B } = intervallo || {};
      if (!A || !B || (A.P === B.P && A.a === B.a)) {
        const l = doc.paragrafi();
        const i = l.indexOf(s.A.P);
        if (verso < 0 && s.A.a === 0) {
          const su = l[i - 1];
          if (!su || !M.unibili(su, s.A.P)) return;
          A = { P: su, a: M.lunghezza(su) }; B = s.A;
        } else if (verso > 0 && s.A.a >= M.lunghezza(s.A.P)) {
          const giu = l[i + 1];
          if (!giu || !M.unibili(s.A.P, giu)) return;
          A = s.A; B = { P: giu, a: 0 };
        } else { A = { P: s.A.P, a: s.A.a - (verso < 0 ? 1 : 0) }; B = { P: s.A.P, a: s.A.a + (verso < 0 ? 0 : 1) }; }
      }
      // Davanti ai puntini di un campo vuoto non c'è niente da togliere.
      if (A.P === B.P) {
        const c = campi.a(A.P, s.A.a);
        if (c && c.tipo !== 'cella') {
          const v = c.valore.length;
          if (verso < 0 && s.A.a === c.da) return;
          if (verso > 0 && s.A.a >= c.da + v && s.A.a < c.a) return;
        }
      }
      applicaTaglio(A, B, 'togli');
    }
    function applicaTaglio(A, B, unione = '') {
      const r = storia.gesto(fra(A.P, B.P), () => ({ q: togliFra(A, B) }), { cursore: ricorda(A.P === B.P ? B : A), unione, dopo: (x) => ricorda(x.q) });
      metti(r.q);
      dopoIlGesto();
    }

    function aCapo(dentro) {
      const s = selezione();
      if (!s) return;
      const c = s.vuota && campi.a(s.A.P, s.A.a);
      if (c && c.tipo !== 'cella') { vaiAlCampo(1); return; }
      if (dentro) { inserisciPezzo('\n'); return; }
      inserisci('\n');
    }
    function inserisciPezzo(t) {
      const s = selezione();
      if (!s) return;
      const Ps = s.vuota ? [s.A.P] : fra(s.A.P, s.B.P);
      const r = storia.gesto(Ps, () => {
        const q = s.vuota ? s.A : togliFra(s.A, s.B);
        const a = M.sostituisci(q.P, q.a, q.a, t);
        fuori([q.P]);
        return { q: { P: q.P, a } };
      }, { cursore: ricorda(s.A), dopo: (x) => ricorda(x.q) });
      metti(r.q);
      dopoIlGesto();
    }

    function formato(k) {
      const s = selezione();
      if (!s) return;
      if (s.vuota) {
        const ora = inAttesa && k in inAttesa ? inAttesa[k] : s.A.a > 0 && M.haFormato(s.A.P, s.A.a - 1, s.A.a, k);
        inAttesa = { ...(inAttesa || {}), [k]: !ora };
        return;
      }
      const l = fra(s.A.P, s.B.P);
      const di = (P) => [P === s.A.P ? s.A.a : 0, P === s.B.P ? s.B.a : M.lunghezza(P)];
      const pieni = l.filter((P) => { const [a, b] = di(P); return b > a; });
      const tutto = pieni.every((P) => M.haFormato(P, ...di(P), k));
      storia.gesto(pieni, () => { for (const P of pieni) M.formato(P, ...di(P), { [k]: !tutto }); fuori(pieni); }, { cursore: ricorda(s.A), dopo: () => ricorda(s.B) });
      metti(s.A, s.B, { scorri: false });
      dopoIlGesto();
    }
    const haFormato = (k) => { const s = selezione(); if (!s || s.vuota) return false; const l = fra(s.A.P, s.B.P).filter((P) => M.lunghezza(P)); return l.length > 0 && l.every((P) => M.haFormato(P, P === s.A.P ? s.A.a : 0, P === s.B.P ? s.B.a : M.lunghezza(P), k)); };

    function casella(P, da) {
      const p = M.conPosto(P).find((x) => x.k === 'casella' && x.da === da);
      if (!p) return;
      storia.gesto([P], () => { doc.casella(p); doc.dimentica(P); fuori([P]); }, { cursore: ricorda({ P, a: da }), dopo: () => ricorda({ P, a: da }) });
      dopoIlGesto();
    }

    // ── i campi ─────────────────────────────────────────────────────────────
    function vaiAlCampo(verso, solo = null) {
      const l = campi.tutti().filter(({ c }) => !solo || solo(c));
      if (!l.length) return false;
      const s = selezione();
      let i = verso > 0 ? 0 : l.length - 1;
      if (s) {
        const ordine = doc.paragrafi();
        const n = ordine.indexOf(s.A.P);
        const dopo = (x) => { const m = ordine.indexOf(x.P); return m > n || (m === n && x.c.da > s.A.a); };
        const qui = l.findIndex((x) => x.P === s.A.P && s.A.a >= x.c.da && s.A.a <= x.c.a);
        if (verso > 0) i = qui >= 0 ? qui + 1 : l.findIndex(dopo);
        else i = qui >= 0 ? qui - 1 : (l.findIndex(dopo) + l.length + 1) % (l.length + 1) - 1;
        if (i < 0 || i >= l.length) i = verso > 0 ? 0 : l.length - 1;
      }
      const { P, c } = l[i];
      metti({ P, a: c.da + (c.vuoto ? 0 : c.valore.length) });
      if (su.campo) su.campo(P, c);
      return true;
    }

    /** Come Word: Tab passa alla cella dopo e ne prende il contenuto; dall'ultima, a ciò che viene dopo la tabella. */
    function vaiAllaCella(P, verso) {
      const sopra = (n, quale) => { for (let e = n.parentNode; e && e.nodeType === 1; e = e.parentNode) if (quale.test(e.localName)) return e; return null; };
      const cella = (Q) => sopra(Q, /^(tc|table-cell)$/);
      const mia = cella(P);
      if (!mia) return false;
      const T = sopra(mia, /^(tbl|table)$/);
      const l = doc.paragrafi().filter((Q) => foglio.elDi(Q));
      const poi = verso > 0 ? l.slice(l.indexOf(P) + 1) : l.slice(0, l.indexOf(P)).reverse();
      const Q = poi.find((x) => cella(x) !== mia && !mia.contains(x));
      if (!Q) return verso > 0;
      const sua = cella(Q);
      if (!sua || !T.contains(sua)) { if (verso > 0) metti({ P: Q, a: 0 }); return verso > 0; }
      const dentro = l.filter((x) => cella(x) === sua);
      const fine = dentro[dentro.length - 1];
      const lunga = M.lunghezza(fine);
      metti({ P: dentro[0], a: 0 }, dentro.length > 1 || lunga ? { P: fine, a: lunga } : null);
      return true;
    }
    /** Il valore di un campo, scritto intero. `lista`: [{ P, c, valore }] in un passo solo. */
    function riempi(lista, { cursore = true } = {}) {
      if (!lista.length) return;
      const s = selezione();
      let q = null;
      storia.gesto(lista.map((x) => x.P), () => {
        for (const { P, c: vecchio, valore } of lista) {
          const c = campi.campiDi(P).find((x) => x.id === vecchio.id);
          if (!c) continue;
          const a = campi.scrivi(P, c, valore);
          q = { P, a };
          fuori([P]);
        }
      }, { cursore: s ? ricorda(s.A) : null, dopo: () => (q ? ricorda(q) : null) });
      if (cursore && q) metti(q);
      dopoIlGesto();
    }

    // ── gli eventi ──────────────────────────────────────────────────────────
    function intervalloDi(e) {
      const r = e.getTargetRanges ? e.getTargetRanges()[0] : null;
      if (!r) return null;
      const A = posDi(r.startContainer, r.startOffset);
      const B = posDi(r.endContainer, r.endOffset);
      return A && B ? { A, B } : null;
    }
    host.addEventListener('beforeinput', (e) => {
      if (compone || e.inputType === 'insertCompositionText') return;
      const t = e.inputType;
      e.preventDefault();
      switch (t) {
        case 'insertText': inserisci(e.data || '', { unione: /^\s$/.test(e.data || '') ? '' : 'scrivi' }); break;
        case 'insertReplacementText': {
          const q = intervalloDi(e);
          const v = e.data || (e.dataTransfer && e.dataTransfer.getData('text/plain')) || '';
          if (q) { metti(q.A, q.B, { scorri: false }); inserisci(v); }
          break;
        }
        case 'insertParagraph': aCapo(false); break;
        case 'insertLineBreak': aCapo(true); break;
        case 'insertFromPaste': case 'insertFromPasteAsQuotation': case 'insertFromYank': incolla(e.dataTransfer); break;
        case 'formatBold': formato('b'); break;
        case 'formatItalic': formato('i'); break;
        case 'formatUnderline': formato('u'); break;
        case 'historyUndo': annulla(); break;
        case 'historyRedo': ripeti(); break;
        case 'insertFromDrop': break;
        default:
          if (t.startsWith('delete')) cancella(/Forward/.test(t) ? 1 : -1, /ByCut|ByDrag|Content$/.test(t) ? null : intervalloDi(e));
      }
    });
    function incolla(dt) {
      const t = dt ? dt.getData('text/plain') : '';
      if (t) inserisci(t.replace(/\n$/, ''));
    }

    // Il browser ha già cambiato il paragrafo: si confronta con l'XML e si porta lì la differenza.
    function allinea(P) {
      const e = P && foglio.elDi(P);
      if (!e) return;
      const prima = M.testo(P);
      let ora = '';
      for (const n of e.childNodes) {
        const p = n._p;
        if (!p) { if (n.nodeName !== 'BR') ora += n.textContent; continue; }
        if (p.k === 'testo') { if (p.lun) ora += n.textContent; continue; }
        ora += prima.slice(p.da, p.da + p.lun);
      }
      ora = ora.replace(/\u200b/g, '');
      if (ora === prima) return;
      let i = 0;
      while (i < prima.length && i < ora.length && prima[i] === ora[i]) i += 1;
      let j = 0;
      while (j < prima.length - i && j < ora.length - i && prima[prima.length - 1 - j] === ora[ora.length - 1 - j]) j += 1;
      const nuovo = ora.slice(i, ora.length - j);
      foglio.ridisegna(P);
      metti({ P, a: i }, { P, a: prima.length - j }, { scorri: false });
      if (nuovo) inserisci(nuovo); else if (prima.length - j > i) applicaTaglio({ P, a: i }, { P, a: prima.length - j });
    }
    host.addEventListener('compositionstart', () => { compone = true; const s = selezione(); if (s && !s.vuota && (s.A.P !== s.B.P || inCampo(s.A))) { compone = false; applicaTaglio(s.A, s.B); compone = true; } });
    host.addEventListener('compositionend', () => { compone = false; const s = getSelection(); allinea(s.anchorNode && foglio.pDi(s.anchorNode)); });
    host.addEventListener('input', () => { if (compone) return; const s = getSelection(); allinea(s.anchorNode && foglio.pDi(s.anchorNode)); });

    const letto = () => { const s = getSelection(); return s.rangeCount ? vicino(s.anchorNode, SOLO_LETTI) : null; };
    host.addEventListener('paste', () => { const q = letto(); if (q && su.soloLetto) su.soloLetto(q); });

    // «Seleziona tutto», dalla scorciatoia o dal menu, il browser lo annuncia sul foglio intero: da solo prenderebbe anche
    // le testate, dove il cursore non può stare, e non selezionerebbe niente.
    let premuto = false;
    addEventListener('mousedown', (e) => { premuto = !e.button; }, true);
    for (const n of ['mouseup', 'dragend', 'blur']) addEventListener(n, () => { premuto = false; }, true);
    document.addEventListener('selectstart', (e) => {
      if (premuto || ![host, document.body, document.documentElement, document].includes(e.target) || document.querySelector('.dc-velo')) return;
      if (document.activeElement && document.activeElement.closest('.sn-sidebar')) return;
      e.preventDefault();
      tutto();
    });

    host.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      const ctrl = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      const scrive = ctrl ? !e.altKey && ['b', 'i', 'u'].includes(k) : !e.altKey && (e.key.length === 1 || ['Backspace', 'Delete', 'Enter'].includes(e.key));
      const fermo = scrive && letto();
      if (fermo) { e.preventDefault(); if (su.soloLetto) su.soloLetto(fermo); return; }
      if (ctrl && !e.altKey && ['b', 'i', 'u'].includes(k)) { e.preventDefault(); formato(k); return; }
      if (e.key === 'Tab' && !ctrl && !e.altKey) {
        e.preventDefault();
        const s = selezione();
        if (suTab && !e.shiftKey && suTab(s)) return;
        const c = s && campi.a(s.A.P, s.A.a);
        if (s && !c && vaiAllaCella(e.shiftKey ? s.A.P : s.B.P, e.shiftKey ? -1 : 1)) return;
        if (c || e.shiftKey || !s) { vaiAlCampo(e.shiftKey ? -1 : 1); return; }
        inserisciPezzo('\t');
      }
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) { inAttesa = null; storia.spezza(); }
    });
    let suTab = null;

    // Un clic in un campo vuoto mette il cursore all'inizio dei puntini: è lì che si scrive.
    host.addEventListener('click', (e) => {
      if (e.button) return;
      inAttesa = null;
      storia.spezza();
      const ck = e.target.closest && e.target.closest('.dc-casella');
      if (ck && ck._p) { const P = foglio.pDi(ck); if (P) { casella(P, ck._p.da); return; } }
      const s = selezione();
      if (!s || !s.vuota) return;
      const c = campi.a(s.A.P, s.A.a);
      if (c && c.tipo !== 'cella' && s.A.a >= c.da + (c.vuoto ? 0 : c.valore.length)) metti({ P: s.A.P, a: c.da + (c.vuoto ? 0 : c.valore.length) }, null, { scorri: false });
      // Dentro un pezzo che non si scrive (una formula, una casella) il cursore non fa niente: sta accanto.
      else if (vicino(getSelection().anchorNode, '.dc-p [contenteditable="false"]')) metti(s.A, null, { scorri: false });
      if (c && su.campo && vicino(e.target, '.dc-campo')) su.campo(s.A.P, c);
    });

    function vai(q) {
      if (!q) return false;
      const c = storia.ritrova(q.cursore) || (q.toccati[0] ? { P: q.toccati[0], a: 0 } : null);
      if (c) metti(c);
      dopoIlGesto();
      return true;
    }
    // Un passo dell'altra volta può toccare righe non ancora disegnate: si fa appena arrivano, senza perdere il tasto.
    const inCoda = [];
    function passo(verso) {
      if (!pronto() && (inCoda.length || !storia.sulFoglio(verso))) { inCoda.push(verso); return true; }
      return vai(verso < 0 ? storia.annulla() : storia.ripeti());
    }
    const annulla = () => passo(-1);
    const ripeti = () => passo(1);
    /** Le pagine sono arrivate tutte: ciò che aspettava. */
    function arrivate() {
      const s = finTutto && selezione();
      if (s && s.B.P === finTutto.P && s.B.a === finTutto.a) tutto();
      inCoda.splice(0).forEach(passo);
    }

    function dopoIlGesto() { if (su.selezione) su.selezione(); }

    // ── ciò che esce: testo coi suoi a capo, e l'aspetto senza i segni di Filo ──
    function porta(dt) {
      const s = selezione();
      if (!s || s.vuota) return false;
      const l = fra(s.A.P, s.B.P);
      const testo = l.map((P) => M.testo(P).slice(P === s.A.P ? s.A.a : 0, P === s.B.P ? s.B.a : undefined).replace(/\uFFFC/g, '')).join('\n');
      const scatola = document.createElement('div');
      scatola.append(getSelection().getRangeAt(0).cloneContents());
      scatola.querySelectorAll('.dc-testata, .dc-piede, .dc-commento, .dc-vuoto, .dc-tolto, .dc-ancora').forEach((n) => n.remove());
      for (const n of scatola.querySelectorAll('*')) {
        for (const a of [...n.attributes]) if (a.name === 'class' || a.name === 'contenteditable' || a.name === 'title' || a.name.startsWith('data-')) n.removeAttribute(a.name);
      }
      dt.setData('text/plain', testo);
      dt.setData('text/html', scatola.innerHTML);
      return true;
    }
    host.addEventListener('copy', (e) => { if (porta(e.clipboardData)) e.preventDefault(); });
    host.addEventListener('cut', (e) => { if (porta(e.clipboardData)) { e.preventDefault(); const s = selezione(); applicaTaglio(s.A, s.B); } });

    // Trascinare un brano altrove lo copia; dentro il foglio lo sposta; un testo da fuori riempie il campo dove cade.
    let mosso = null;
    host.addEventListener('dragstart', (e) => {
      if (e.target.closest && e.target.closest('.dc-firma')) return;
      if (e.target.nodeType === 1 && e.target.closest('.dc-img')) return;
      if (porta(e.dataTransfer)) { mosso = selezione(); e.dataTransfer.effectAllowed = 'copyMove'; }
    });
    host.addEventListener('dragend', () => { mosso = null; });
    host.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('text/plain') && !e.dataTransfer.types.includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = mosso ? 'move' : 'copy'; } });
    host.addEventListener('drop', (e) => {
      if (e.dataTransfer.types.includes('Files')) return;
      const t = e.dataTransfer.getData('text/plain');
      if (!t) return;
      e.preventDefault();
      const cp = document.caretPositionFromPoint(e.clientX, e.clientY);
      const q = cp && posDi(cp.offsetNode, cp.offset);
      if (!q) return;
      const c = campi.a(q.P, q.a);
      if (c && !mosso) {
        const valore = global.SN_DOC_CAMPI.voce(c, t.replace(/\s+/g, ' ').trim());
        if (valore == null) { metti({ P: q.P, a: c.da }); if (su.rifiuto) su.rifiuto(q.P, c); } else riempi([{ P: q.P, c, valore }]);
        return;
      }
      if (mosso) {
        const { A, B } = mosso;
        mosso = null;
        const l = fra(A.P, B.P);
        const dentro = l.includes(q.P) && !(q.P === A.P && q.a <= A.a) && !(q.P === B.P && q.a >= B.a);
        if (dentro) return;
        if (q.P === B.P && q.a >= B.a) q.a -= B.a - (A.P === B.P ? A.a : 0);
        const primaDi = q.P === B.P && A.P !== B.P ? { P: A.P, a: A.a + q.a } : q;
        applicaTaglio(A, B);
        metti(primaDi);
        inserisci(t);
        return;
      }
      metti(q);
      inserisci(t);
    });

    return {
      selezione, metti, inserisci, formato, haFormato, casella, vaiAlCampo, riempi, annulla, ripeti, posDi, rettangolo, mostra, fra, porta, ricorda,
      puntoDi, tutto, arrivate, righeIn, tocca,
      set suTocco(f) { suTocco = f; }, set suTab(f) { suTab = f; }, fuori,
      incolla,
    };
  }

  global.SN_DOC_SCRITTURA = Object.freeze({ crea });
})(typeof globalThis !== 'undefined' ? globalThis : this);
