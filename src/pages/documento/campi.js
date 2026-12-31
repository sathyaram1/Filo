// Gli spazi da riempire: righe di puntini, tabulazioni con la guida, celle vuote accanto a un'etichetta, controlli da
// modulo. Li riconosce il codice, sul computer: il testo non esce. Se sbaglia, è testo su cui si scrive lo stesso.

(function (global) {
  'use strict';

  const X = global.SN_DOC_XML;
  const PUNTINI = /_{3,}(?: ?_{3,})*|\.{5,}|…{2,}[.…]*|(?:[.…_]){6,}|(?<![\p{L}\p{N}])(?:[._…] ){4,}[._…]?/gu;
  const VUOTO = /^[\s\u2002\u00a0]*$/;
  const EN = /^[\u2002\u00a0 ]+$/;
  const protetto = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const piano = (s) => String(s).normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ').trim().toLowerCase();

  /** Ciò che un campo accetta di un testo: la voce dell'elenco che gli corrisponde, o null. `inizia`: basta l'inizio. */
  function voce(c, testo, inizia = false) {
    if (!c.scelte || !testo) return testo;
    const t = piano(testo);
    const v = (t && c.scelte.find((x) => piano(x) === t)) || (inizia && t && c.scelte.find((x) => piano(x).startsWith(t)));
    return v || (c.libera ? testo : null);
  }

  function crea({ doc, foglio, storia, stato }) {
    const M = doc.modifica;

    // I pezzi di testo che nel file com'era sono «vuoti»: → [{ da, a, D }]
    function vuotiIn(testo, P) {
      const out = [];
      for (const m of testo.matchAll(PUNTINI)) out.push({ da: m.index, a: m.index + m[0].length, D: m[0] });
      if (testo.includes('\t') && conGuida(P, testo)) {
        for (let i = testo.indexOf('\t'); i >= 0; i = testo.indexOf('\t', i + 1)) if (!out.some((v) => v.da <= i && v.a > i)) out.push({ da: i, a: i + 1, D: '\t' });
      }
      return out.sort((x, y) => x.da - y.da);
    }
    // I puntini di un sommario portano a un numero di pagina, non a uno spazio da riempire.
    function conGuida(P, testo) {
      const b = doc.bloccoDi(P);
      return b.tab.some((t) => t.guida && t.guida !== 'none') && !/\t\s*[\divxlc]{0,6}\s*$/i.test(testo.replace(/\t\s*$/, '\t_')) && !/toc|sommario|contents|index/i.test(b.stile || '');
    }

    const pezziControllo = (P) => {
      const out = [];
      let ultimo = null;
      for (const p of M.conPosto(P)) {
        const di = p.controllo || p.modulo;
        if (!di || p.k !== 'testo') { ultimo = null; continue; }
        if (ultimo && ultimo.di === di) { ultimo.a = p.da + p.lun; ultimo.testo += p.testo; ultimo.vuoto = ultimo.vuoto || !!p.vuoto; } else { ultimo = { di, da: p.da, a: p.da + p.lun, testo: p.testo, vuoto: !!p.vuoto, intero: !!p.intero, ...(p.scelte ? { scelte: p.scelte, libera: !!p.libera } : {}), ...(p.nome ? { nome: p.nome } : {}) }; out.push(ultimo); }
      }
      return out;
    };

    function etichettaDellaCella(P) {
      const tc = P.parentNode;
      if (!tc || !/^(tc|table-cell)$/.test(tc.localName) || X.figli(tc).filter((e) => /^(p|h)$/.test(e.localName)).length !== 1) return null;
      const testo = (c) => (c ? [...c.getElementsByTagName('*')].filter((e) => /^(p|h)$/.test(e.localName)).map((p) => M.testo(p)).join(' ').trim() : '');
      const prima = tc.previousElementSibling && /^(tc|table-cell)$/.test(tc.previousElementSibling.localName) ? testo(tc.previousElementSibling) : '';
      if (prima && prima.length <= 120 && /\p{L}{2}/u.test(prima)) return prima;
      // Una tabella con le intestazioni in alto e le righe tutte vuote.
      const tr = tc.parentNode;
      const righe = X.figli(tr.parentNode, tr.localName);
      if (righe.length < 2 || righe[0] === tr) return null;
      const i = X.figli(tr).filter((e) => e.localName === tc.localName).indexOf(tc);
      const capo = testo(X.figli(righe[0]).filter((e) => e.localName === tc.localName)[i]);
      return capo && capo.length <= 120 && vuota(tr, tc.localName) ? capo : null;
    }
    // Conta come vuota una riga che lo era nel file: scrivere nella prima cella non spegne le altre.
    const vuota = (tr, nome) => X.figli(tr, nome).every((c) => X.figli(c).every((p) => { const n = storia.gruppoDi(p); return n < 0 || (storia.cambiato(n) ? !storia.originale(n).testo : !M.testo(p)); }));

    /** Gli spazi di un paragrafo com'è adesso, coi valori già scritti. */
    function campiDi(P) {
      const n = storia.gruppoDi(P);
      if (n < 0) return [];
      const testo = M.testo(P);
      const out = [];
      const metti = (id, c) => { if (!stato.nonCampi.has(id)) out.push({ id, n, saputo: !c.vuoto && stato.saputi.has(id), ...c }); };
      pezziControllo(P).forEach(({ di, testo: t, ...c }, k) => {
        const vuoto = c.vuoto || EN.test(t) || !t;
        metti(`${n}:k${k}`, { tipo: 'controllo', ...c, D: '', valore: vuoto ? '' : t, vuoto });
      });
      const solo = storia.paragrafi(n).length === 1;
      const base = !storia.cambiato(n) ? testo : solo ? storia.originale(n).testo : null;
      const vuoti = base == null ? [] : vuotiIn(base, P);
      const scritto = (k) => storia.valori(n)[chiave(P, n, k)] || '';
      const pari = vuoti.length ? allinea(base, vuoti, testo, scritto) : null;
      const libero = (da, a) => !out.some((c) => c.da < a && c.a > da);
      if (pari) pari.forEach((c, k) => { if (libero(c.da, c.a)) metti(`${n}:${k}`, { tipo: 'punti', ...c, vuoto: VUOTO.test(c.valore) }); });
      else if (testo !== base) vuotiIn(testo, P).forEach((v, k) => {
        // Qui il valore è già testo del paragrafo: i punti con cui finisce non sono più spazio da riempire.
        const s = scritto(`t${k}`);
        const da = s && v.D.startsWith(s) ? v.da + s.length : v.da;
        if (da < v.a && libero(da, v.a)) metti(`${n}:t${k}`, { tipo: 'punti', da, a: v.a, D: v.D.slice(da - v.da), valore: '', vuoto: true });
      });
      if (!out.length && (base == null || VUOTO.test(base)) && solo && etichettaDellaCella(P)) metti(`${n}:c`, { tipo: 'cella', da: 0, a: testo.length, D: '', valore: testo, vuoto: VUOTO.test(testo) });
      return out.sort((x, y) => x.da - y.da);
    }
    // Il testo di adesso, messo a fronte di quello del file: ciò che sta fra due parti ferme è il valore scritto.
    function allinea(base, vuoti, testo, scritto) {
      if (testo === base) return vuoti.map((v, k) => ({ ...v, valore: valoreDi(v.D, v.D, scritto(k)) }));
      let r = '^';
      let q = 0;
      for (const v of vuoti) { r += `${protetto(base.slice(q, v.da))}([\\s\\S]*?${v.D === '\t' ? '\\t' : ''})`; q = v.a; }
      const m = new RegExp(`${r}${protetto(base.slice(q))}$`, 'd').exec(testo);
      if (!m) return null;
      return vuoti.map((v, k) => {
        const [da, a] = m.indices[k + 1];
        return { da, a, D: v.D, valore: valoreDi(testo.slice(da, a), v.D, scritto(k)) };
      });
    }
    const chiave = (P, n, k) => `${storia.paragrafi(n).indexOf(P)}:${k}`;
    function valoreDi(s, D, scritto) {
      if (D === '\t') return s.replace(/\t$/, '');
      if (scritto && s.startsWith(scritto) && D.endsWith(s.slice(scritto.length))) return scritto;
      let k = 0;
      while (k < s.length && k < D.length && s[s.length - 1 - k] === D[D.length - 1 - k]) k += 1;
      return s.slice(0, s.length - k);
    }

    // Quanti puntini restano perché la riga non si allunghi.
    function resto(P, c, valore) {
      if (c.D === '\t') return '\t';
      if (c.tipo !== 'punti' || !valore) return c.D;
      const e = foglio.elDi(P);
      const nodo = e && [...e.children].find((x) => x._campo && x._campo.id === c.id);
      const [tutto, v] = nodo ? larghezze(nodo, [c.D, valore]) : [c.D.length, valore.length];
      const k = Math.max(0, Math.floor(c.D.length * (1 - v / tutto) + 0.01));
      return c.D.slice(c.D.length - k);
    }
    // Misurate sul foglio: il carattere vero può essere un sostituto del nome scritto nel documento.
    function larghezze(nodo, testi) {
      const n = nodo.cloneNode(false);
      n.style.cssText += ';position:absolute;visibility:hidden;white-space:pre';
      nodo.after(n);
      const r = document.createRange();
      const l = testi.map((t) => { n.textContent = t; r.selectNodeContents(n); return r.getBoundingClientRect().width; });
      n.remove();
      return l[0] ? l : testi.map((t) => t.length);
    }
    /** Il campo prende un valore, cambiando solo i caratteri che servono. Dentro un gesto. → dove finisce il valore. */
    function scrivi(P, c, valore) {
      if (c.tipo === 'controllo') { scriviControllo(P, c, valore); return c.da + valore.length; }
      const testo = M.testo(P).slice(c.da, c.a);
      const nuovo = valore + (c.tipo === 'punti' ? resto(P, c, valore) : '');
      let i = 0;
      while (i < testo.length && i < nuovo.length && testo[i] === nuovo[i]) i += 1;
      let j = 0;
      while (j < testo.length - i && j < nuovo.length - i && testo[testo.length - 1 - j] === nuovo[nuovo.length - 1 - j]) j += 1;
      const da = c.da + i;
      const metti = nuovo.slice(i, nuovo.length - j);
      const togli = testo.length - i - j;
      if (metti) M.sostituisci(P, da, da, metti, i === 0);
      if (togli > 0) M.sostituisci(P, da + metti.length, da + metti.length + togli, '');
      if (c.tipo === 'punti' && c.D !== '\t') {
        const k = c.id.slice(c.id.indexOf(':') + 1);
        const v = k.startsWith('t') ? /[._…]*$/.exec(M.testo(P).slice(0, c.da + valore.length))[0] : valore;
        storia.scriviValore(c.n, chiave(P, c.n, k), v);
      }
      return c.da + valore.length;
    }
    function scriviControllo(P, c, valore) {
      if (c.vuoto && !valore) return;
      const t = M.testo(P).slice(c.da, c.a);
      const p = M.conPosto(P).find((x) => x.k === 'testo' && x.da >= c.da && x.lun);
      if (c.intero) { doc.adattatore.scriviIntero(p, valore); doc.dimentica(P); return; }
      if (p && p.controllo && doc.adattatore.valoreMesso) doc.adattatore.valoreMesso(p, valore);
      if (c.vuoto && t.length) {
        // L'esempio («Fare clic per immettere testo») se ne va intero con la prima lettera.
        if (p && p.vuoto && doc.adattatore.scriviControllo) { doc.adattatore.scriviControllo(p, valore); doc.dimentica(P); return; }
        if (valore) M.sostituisci(P, c.da, c.da, valore, true);
        M.sostituisci(P, c.da + valore.length, c.da + valore.length + t.length, '');
        return;
      }
      let i = 0;
      while (i < t.length && i < valore.length && t[i] === valore[i]) i += 1;
      let j = 0;
      while (j < t.length - i && j < valore.length - i && t[t.length - 1 - j] === valore[valore.length - 1 - j]) j += 1;
      // Un controllo di Word senza più testo sparirebbe: ci restano gli spazi larghi che usa Word per dire «vuoto».
      const metti = valore ? valore.slice(i, valore.length - j) : '\u2002'.repeat(5);
      if (metti) M.sostituisci(P, c.da + i, c.da + i, metti, i === 0);
      if (t.length - i - j > 0) M.sostituisci(P, c.da + i + metti.length, c.da + i + metti.length + t.length - i - j, '');
    }

    /** L'etichetta con cui un campo si presenta: il testo che lo precede, o la cella accanto. */
    function etichetta(P, c) {
      if (c.tipo === 'cella') return etichettaDellaCella(P) || '';
      const altri = campiDi(P);
      const testo = M.testo(P);
      const prima = altri.filter((x) => x.a <= c.da).pop();
      let s = testo.slice(prima ? prima.a : 0, c.da);
      // Senza un'etichetta scritta prima, il campo si chiama come dice il file.
      if (!/\p{L}{2}/u.test(s) && c.nome) s = c.nome;
      else if (!/\p{L}{2}/u.test(s)) { const sopra = doc.paragrafi(); const q = sopra[sopra.indexOf(P) - 1]; if (!prima && q) s = M.testo(q); }
      return s.replace(/[\s\uFFFC]+/g, ' ').replace(/^[\s,;.:)–-]+|[\s:]+$/g, '').slice(-90);
    }

    /** Tutti, nell'ordine del documento: [{ P, c }]. */
    function tutti() {
      const out = [];
      for (const P of doc.paragrafi()) for (const c of campiDi(P)) out.push({ P, c });
      return out;
    }
    const eFirma = (P, c) => { const e = etichetta(P, c); if (/\b(firma|firmato|signature|sign)\b/i.test(e)) return true; if (c.tipo !== 'punti') return false; const l = doc.paragrafi(); const i = l.indexOf(P); return !/\p{L}{2}/u.test(M.testo(P)) && [l[i - 1], l[i + 1]].some((q) => q && /\bfirma|signature\b/i.test(M.testo(q))); };

    return { campiDi, scrivi, tutti, etichetta, eFirma, a: (P, x) => campiDi(P).find((c) => x >= c.da && x <= c.a) || null };
  }

  global.SN_DOC_CAMPI = Object.freeze({ crea, voce });
})(typeof globalThis !== 'undefined' ? globalThis : this);
