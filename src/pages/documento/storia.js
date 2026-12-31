// Le modifiche come storia: fotografie dei paragrafi toccati, prima e dopo ogni gesto. Da qui vengono annulla e ripeti,
// «Com'era prima», il segno nel margine e ciò che si conserva per ritrovare tutto alla prossima apertura.

(function (global) {
  'use strict';

  const X = global.SN_DOC_XML;
  const MAX_PASSI = 400;
  const MAX_CARATTERI = 6 * 1024 * 1024;
  const UNISCI_MS = 1500;

  function crea({ doc, foglio, suCambio }) {
    const M = doc.modifica;
    // Un gruppo è un'unità del file com'era: un paragrafo, o la voce di elenco più esterna in un .odt.
    const unitaDi = (P) => { let u = P; for (let n = P.parentNode; n && n.nodeType === 1; n = n.parentNode) if (n.localName === 'list-item') u = n; return u; };
    const altrove = (e, u) => { for (let n = e.parentNode; n && n !== u; n = n.parentNode) if (['note', 'annotation', 'text-box', 'txbxContent'].includes(n.localName)) return true; return false; };
    const paragrafiDi = (u) => (/^(p|h)$/.test(u.localName) ? [u] : [...u.getElementsByTagName('*')].filter((e) => /^(p|h)$/.test(e.localName) && !altrove(e, u)));
    const gruppi = [];
    const nDi = new WeakMap();
    for (const P of doc.paragrafi()) {
      const u = unitaDi(P);
      if (nDi.has(u)) continue;
      nDi.set(u, gruppi.length);
      gruppi.push({ ora: [u], P0: P, prima: null, testo: null, valori: {} });
    }
    const gruppoDi = (P) => { const n = nDi.get(unitaDi(P)); return n == null ? -1 : n; };
    const segnaposto = new Map();
    const passi = [];
    let i = 0;
    let ultimo = null;

    const scatto = (n) => gruppi[n].ora.map((u) => X.inTesto(u));
    const testoDi = (u) => paragrafiDi(u).map((P) => M.testo(P)).join('\n');
    // Com'era nel file, fotografato la prima volta che qualcuno sta per toccarlo.
    function originale(n) {
      const g = gruppi[n];
      if (g.prima == null) { g.testo = g.ora.map(testoDi).join('\n'); g.prima = X.inTesto(g.ora[0]); }
      return g;
    }
    // Dentro un gesto il confronto non è ancora fatto, e chi disegna o cerca i campi deve già vedere il gruppo cambiato.
    let aperti = new Set();
    const cambiato = (n) => { const g = gruppi[n]; return !!g && g.prima != null && (!!g.diverso || (aperti.has(n) && diverso(n))); };
    const diverso = (n) => { const s = gruppi[n].ora.filter((u) => u.isConnected).map((u) => X.inTesto(u)); return s.length !== 1 || s[0] !== gruppi[n].prima; };
    function confronta(n) { const g = gruppi[n]; const s = scatto(n); g.diverso = s.length !== 1 || s[0] !== g.prima; }

    // Il valore scritto in uno spazio di puntini: dal solo testo non si capisce dove finisce, se contiene un punto.
    function scriviValore(n, chiave, v) {
      const { [chiave]: gia = '', ...altri } = gruppi[n].valori;
      if (gia !== v) gruppi[n].valori = v ? { ...altri, [chiave]: v } : altri;
    }

    // Un gruppo che resta vuoto tiene il posto con un commento, che nella copia non esce.
    function marca(n) {
      if (segnaposto.has(n)) return;
      const u = gruppi[n].ora[0];
      const c = u.ownerDocument.createComment(`filo:${n}`);
      u.parentNode.insertBefore(c, u);
      segnaposto.set(n, c);
    }
    function smarca(n) { const c = segnaposto.get(n); if (c && gruppi[n].ora.length) { c.remove(); segnaposto.delete(n); } }

    /**
     * Un gesto. `Ps`: i paragrafi che può toccare. `fa()` cambia l'XML e il foglio e può rendere { nati: [[da, P2]] }.
     * `unione`: gesti di fila con lo stesso nome (le lettere di una parola) sono un passo solo.
     */
    function gesto(Ps, fa, { cursore = null, dopo = null, unione = '' } = {}) {
      const ns = [...new Set(Ps.map(gruppoDi))].filter((n) => n >= 0);
      const prima = ns.map((n) => { originale(n); return scatto(n); });
      const vPrima = ns.map((n) => gruppi[n].valori);
      ns.forEach(marca);
      aperti = new Set(ns);
      let r;
      try { r = fa() || {}; } finally { aperti = new Set(); }
      for (const [da, P2] of r.nati || []) {
        const u = unitaDi(P2);
        if (nDi.has(u)) continue;
        const n = gruppoDi(da);
        const l = gruppi[n].ora;
        l.splice(l.indexOf(unitaDi(da)) + 1, 0, u);
        nDi.set(u, n);
      }
      for (const n of ns) gruppi[n].ora = gruppi[n].ora.filter((u) => u.isConnected);
      ns.forEach(smarca);
      const voci = ns.map((n, k) => ({ n, prima: prima[k], dopo: scatto(n), vPrima: vPrima[k], vDopo: gruppi[n].valori }))
        .filter((v) => v.vPrima !== v.vDopo || v.prima.join('') !== v.dopo.join(''));
      if (!voci.length) return r;
      voci.forEach((v) => confronta(v.n));
      const ora = Date.now();
      const u = passi[i - 1];
      if (unione && u && u === ultimo && u.unione === unione && ora - u.ora < UNISCI_MS && u.voci.length === 1 && voci.length === 1 && u.voci[0].n === voci[0].n) {
        u.voci[0].dopo = voci[0].dopo;
        u.voci[0].vDopo = voci[0].vDopo;
        u.ora = ora;
        u.poi = dopo ? dopo(r) : null;
      } else {
        passi.length = i;
        passi.push({ voci, unione, ora, pre: cursore, poi: dopo ? dopo(r) : null });
        i = passi.length;
        taglia();
      }
      ultimo = passi[i - 1];
      aggiornaSegni(voci.map((v) => v.n));
      avvisa(voci.map((v) => v.n));
      return r;
    }
    function taglia() {
      let peso = passi.reduce((t, p) => t + p.voci.reduce((s, v) => s + v.prima.join('').length + v.dopo.join('').length, 0), 0);
      while (passi.length > 1 && (passi.length > MAX_PASSI || peso > MAX_CARATTERI)) {
        const p = passi.shift();
        i -= 1;
        peso -= p.voci.reduce((s, v) => s + v.prima.join('').length + v.dopo.join('').length, 0);
      }
    }
    const aggiornaSegni = (ns) => { for (const n of ns) for (const u of gruppi[n].ora) for (const P of paragrafiDi(u)) { const e = foglio.elDi(P); if (e) e.classList.toggle('dc-toccato', cambiato(n)); } };
    const avvisa = (ns) => { if (suCambio) suCambio(ns); };

    // ── rimettere un gruppo com'era in una fotografia ────────────────────────
    function rimetti(n, xmls, valori) {
      const g = gruppi[n];
      originale(n);
      g.valori = valori || {};
      const vecchi = g.ora.flatMap(paragrafiDi);
      if (g.ora.length) marca(n);
      const posto = segnaposto.get(n);
      const nuovi = xmls.map((x) => { const e = X.daTesto(x, posto.ownerDocument); posto.parentNode.insertBefore(e, posto); nDi.set(e, n); return e; });
      for (const u of g.ora) u.remove();
      g.ora = nuovi;
      const tutti = nuovi.flatMap(paragrafiDi);
      tutti.forEach((P) => doc.eredita(P, g.P0));
      // Prima del disegno il foglio non c'è ancora: lo leggerà già cambiato.
      const ancora = vecchi.length || !foglio.pagine.length ? null : ancoraPrimaDi(posto);
      smarca(n);
      confronta(n);
      if (vecchi.some((P) => foglio.elDi(P)) || ancora) foglio.sostituisci(vecchi, tutti, ancora);
      return tutti;
    }
    // Dove rimettere sul foglio un gruppo che non ha più paragrafi: dopo quello che lo precede, o in cima alla sua cella.
    function ancoraPrimaDi(posto) {
      for (let s = posto.previousSibling; s; s = s.previousSibling) {
        if (s.nodeType !== 1) continue;
        const P = /^(p|h)$/.test(s.localName) ? s : [...s.getElementsByTagName('*')].reverse().find((e) => foglio.elDi(e));
        const e = P && foglio.elDi(P);
        if (e) { const t = e.closest('table'); return s.localName === 'tbl' || s.localName === 'table' ? t : e; }
      }
      let poi = posto.nextSibling;
      while (poi && !(poi.nodeType === 1 && foglio.elDi(poi))) poi = poi.nextSibling;
      return poi ? foglio.elDi(poi).parentElement : foglio.pagine[0]._qui;
    }

    function vai(verso) {
      const p = verso < 0 ? passi[i - 1] : passi[i];
      if (!p) return null;
      i += verso;
      ultimo = null;
      const lista = verso < 0 ? [...p.voci].reverse() : p.voci;
      const toccati = [];
      for (const v of lista) toccati.push(...(verso < 0 ? rimetti(v.n, v.prima, v.vPrima) : rimetti(v.n, v.dopo, v.vDopo)));
      foglio.rinumera();
      avvisa(p.voci.map((v) => v.n));
      return { cursore: verso < 0 ? p.pre : p.poi, toccati, ns: p.voci.map((v) => v.n) };
    }
    // Vero se ciò che il prossimo passo cambia è già disegnato: rimetterlo prima lascerebbe al disegno i nodi vecchi.
    const sulFoglio = (verso) => { const p = verso < 0 ? passi[i - 1] : passi[i]; return !p || p.voci.every((v) => { const l = gruppi[v.n].ora.flatMap(paragrafiDi); return l.length > 0 && l.every((P) => foglio.elDi(P)); }); };
    /** Più gruppi in un passo solo: { n: [xml] }. È anche «Com'era prima» e «Torna all'originale». */
    function imposta(mappa, cursore = null) {
      const voci = [];
      const toccati = [];
      for (const [k, xmls] of Object.entries(mappa)) {
        const n = Number(k);
        const prima = scatto(n);
        const vPrima = gruppi[n].valori;
        toccati.push(...rimetti(n, xmls));
        voci.push({ n, prima, dopo: scatto(n), vPrima });
      }
      if (!voci.length) return toccati;
      passi.length = i;
      passi.push({ voci, unione: '', ora: Date.now(), pre: cursore, poi: null });
      i = passi.length;
      ultimo = null;
      taglia();
      foglio.rinumera();
      avvisa(voci.map((v) => v.n));
      return toccati;
    }
    const cambiati = () => gruppi.map((_g, n) => n).filter(cambiato);

    // Il cursore scritto in un passo parla di gruppi e non di nodi: dopo un annulla i nodi sono altri.
    const memoria = (P, a) => { const n = gruppoDi(P); return n < 0 ? null : { n, k: gruppi[n].ora.flatMap(paragrafiDi).indexOf(P), a }; };
    const ritrova = (c) => { const l = c && gruppi[c.n] ? gruppi[c.n].ora.flatMap(paragrafiDi) : []; const P = l[c && c.k] || l[l.length - 1]; return P ? { P, a: Math.min(c.a, M.lunghezza(P)) } : null; };

    /** Ciò che si conserva. */
    function salva() {
      const g = {};
      for (const n of cambiati()) g[n] = { prima: gruppi[n].prima, testo: gruppi[n].testo, dopo: scatto(n), valori: gruppi[n].valori };
      return { gruppi: g, passi: passi.map((p) => ({ voci: p.voci, pre: p.pre, poi: p.poi })), i };
    }
    // Un pezzo di XML che cita immagini o collegamenti del file vale solo in quel file: gli indirizzi stanno altrove.
    const citaAltro = (xmls) => xmls.some((x) => /\br:(embed|id|link)="(?!rIdFilo)|xlink:href="Pictures\/(?!firma)/.test(x));
    /** Rimette ciò che era conservato. `stesso`: il file non è cambiato. → { rimesse, perse: [{ prima, dopo }] } */
    function riprendi(s, stesso) {
      const perse = [];
      let rimesse = 0;
      if (!s || !s.gruppi) return { rimesse, perse };
      const voci = Object.entries(s.gruppi);
      const presi = new Set();
      for (const [k, v] of voci) {
        let n = stesso ? Number(k) : -1;
        if (!stesso) {
          let meglio = Infinity;
          gruppi.forEach((g, j) => {
            if (presi.has(j)) return;
            const o = originale(j);
            if (o.testo !== v.testo || (o.prima !== v.prima && citaAltro(v.dopo))) return;
            const d = Math.abs(j - Number(k));
            if (d < meglio) { meglio = d; n = j; }
          });
        }
        if (n < 0 || !gruppi[n]) { perse.push({ prima: v.testo || '', dopo: testoXml(v.dopo) }); continue; }
        presi.add(n);
        try { rimetti(n, v.dopo, v.valori); rimesse += 1; } catch (_) { perse.push({ prima: v.testo || '', dopo: testoXml(v.dopo) }); }
      }
      if (stesso && Array.isArray(s.passi)) { passi.push(...s.passi); i = Math.min(passi.length, s.i == null ? passi.length : s.i); }
      if (rimesse) foglio.rinumera();
      return { rimesse, perse };
    }
    const testoXml = (xmls) => xmls.map((x) => { try { const d = X.leggi(x).documentElement; return [...(d.getElementsByTagNameNS('*', 't').length ? d.getElementsByTagNameNS('*', 't') : [d])].map((t) => t.textContent).join(''); } catch (_) { return ''; } }).join('\n');

    return {
      gesto, imposta, salva, sulFoglio, riprendi, gruppoDi, cambiato, cambiati, memoria, ritrova,
      originale: (n) => { const g = originale(n); return { xml: [g.prima], testo: g.testo }; },
      testoOra: (n) => gruppi[n].ora.map(testoDi).join('\n'),
      paragrafi: (n) => gruppi[n].ora.flatMap(paragrafiDi),
      valori: (n) => gruppi[n].valori, scriviValore,
      quanti: () => gruppi.length,
      annulla: () => vai(-1), ripeti: () => vai(1), puoiAnnullare: () => i > 0, puoiRipetere: () => i < passi.length,
      spezza: () => { ultimo = null; },
    };
  }

  global.SN_DOC_STORIA = Object.freeze({ crea });
})(typeof globalThis !== 'undefined' ? globalThis : this);
