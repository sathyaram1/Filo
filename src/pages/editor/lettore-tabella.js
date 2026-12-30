// Un CSV come tabella nel lettore (#3493): intestazione ferma, ordinare e filtrare cambiano la vista e mai il file, una
// cella si cambia col doppio clic toccando solo i suoi caratteri. Le celle si leggono riga per riga quando servono.

(function (global) {
  'use strict';

  const ALTA = 28;
  const MISURA_RIGHE = 300;
  const F = () => global.SN_FORME_FILE;
  const html = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const itNum = (n) => (n === null || !Number.isFinite(n) ? '-' : n.toLocaleString('it-IT', { maximumFractionDigits: Math.abs(n) < 1 ? 6 : 3, useGrouping: true }));

  global.SN_LETTORE_TABELLA = function tabella(host, d) {
    const LF = global.SN_LETTORE_FORME;
    const scorre = document.createElement('div');
    scorre.className = 'lf-tabella';
    scorre.tabIndex = 0;
    scorre.setAttribute('role', 'grid');
    const testa = document.createElement('div');
    testa.className = 'lf-t-testa';
    const intesta = document.createElement('div');
    intesta.className = 'lf-t-intesta';
    intesta.setAttribute('role', 'row');
    const filtro = document.createElement('div');
    filtro.className = 'lf-t-filtro';
    filtro.hidden = true;
    const corpo = document.createElement('div');
    corpo.className = 'lf-t-corpo';
    scorre.append(testa, filtro, intesta, corpo);
    host.appendChild(scorre);

    let testo = '';
    let sep = ',';
    let righe = [];         // [da, a] delle righe di dati
    let nomi = [];
    let conNomi = false;
    let vista = null;       // indici in `righe`, o null se sono tutte in ordine
    const s = { ordine: null, filtri: [], ...(d.scelte().tabella || {}) };
    let scelta = null;      // { r0, c0, r1, c1 } sulle righe viste
    let trovata = null;
    let tira = false;

    const celleDi = (i) => F().celle(testo, righe[i], sep);
    const valore = (i, c) => { const x = celleDi(i)[c]; return x ? x.v : ''; };
    let aDestra = [];
    const quante = () => (vista ? vista.length : righe.length);
    const vera = (k) => (vista ? vista[k] : k);
    const tieni = () => d.tieni({ tabella: s.ordine || s.filtri.length ? { ordine: s.ordine, filtri: s.filtri } : undefined });
    const nomeCol = (c) => nomi[c] || `Colonna ${c + 1}`;
    const colonna = (c) => righe.map((_r, i) => valore(i, c));

    function leggi() {
      testo = d.testo();
      sep = d.scelte().separatore || F().separatore(testo, { ext: /\.tsv$/i.test(d.nome()) ? 'tsv' : 'csv' }) || ',';
      const tutte = F().righeTabella(testo);
      const prima = tutte.length ? F().celle(testo, tutte[0], sep) : [];
      conNomi = tutte.length > 1 && F().haIntestazione(prima);
      righe = conNomi ? tutte.slice(1) : tutte;
      let col = prima.length;
      const larghi = prima.map((c) => (conNomi ? c.v.length + 2 : 4));
      aDestra = [];
      for (const r of righe.slice(0, MISURA_RIGHE)) {
        const c = F().celle(testo, r, sep);
        if (c.length > col) col = c.length;
        c.forEach((x, i) => { if (x.v.trim()) aDestra[i] = aDestra[i] !== false && F().numero(x.v, sep) !== null; });
        c.forEach((x, i) => { larghi[i] = Math.max(larghi[i] || 4, Math.min(48, x.v.length)); });
      }
      nomi = Array.from({ length: col }, (_x, i) => (conNomi && prima[i] ? prima[i].v.trim() : ''));
      const cifre = String(righe.length + 1).length;
      scorre.style.setProperty('--lf-colonne', `calc(${cifre}ch + 26px) ${Array.from({ length: col }, (_x, i) => `calc(${Math.ceil(Math.max(5, Math.min(48, larghi[i] || 5)) * 1.15)}ch + 26px)`).join(' ')}`);
      applica();
    }

    // Vuote sempre in fondo, qualunque sia il verso: chi ordina cerca i valori.
    function applica() {
      const attivi = s.filtri.filter((f) => f.c < nomi.length && (f.vuote || f.testo));
      if (!attivi.length && !(s.ordine && s.ordine.c < nomi.length)) vista = null;
      else {
        vista = righe.map((_r, i) => i);
        for (const f of attivi) {
          const ago = String(f.testo || '').toLowerCase();
          const stat = f.vuote ? F().conti(colonna(f.c), sep) : null;
          vista = vista.filter((i) => {
            const v = valore(i, f.c);
            if (!f.vuote) return f.uguale ? v === f.testo : v.toLowerCase().includes(ago);
            const c = F().conti([v], sep);
            return c.mancanti > 0 || (stat.numerica && c.testi > 0);
          });
        }
        if (s.ordine && s.ordine.c < nomi.length) {
          const { c, giu } = s.ordine;
          const chiavi = new Map(vista.map((i) => { const v = valore(i, c); return [i, { v, n: F().numero(v, sep), vuota: F().manca(v) }]; }));
          const lingua = new Intl.Collator('it', { numeric: true, sensitivity: 'base' });
          vista.sort((a, b) => {
            const x = chiavi.get(a);
            const y = chiavi.get(b);
            if (x.vuota !== y.vuota) return x.vuota ? 1 : -1;
            const k = x.n !== null && y.n !== null ? x.n - y.n : x.n !== null ? -1 : y.n !== null ? 1 : lingua.compare(x.v, y.v);
            return (giu ? -k : k) || a - b;
          });
        }
      }
      disegnaTesta();
      elenco.disegna();
    }

    function disegnaTesta() {
      intesta.replaceChildren();
      const angolo = document.createElement('div');
      angolo.className = 'lf-t-num';
      intesta.appendChild(angolo);
      nomi.forEach((n, c) => {
        const el = document.createElement('div');
        el.className = `lf-t-col${aDestra[c] ? ' lf-num' : ''}`;
        el.setAttribute('role', 'columnheader');
        el.dataset.c = c;
        el.tabIndex = -1;
        const verso = s.ordine && s.ordine.c === c ? (s.ordine.giu ? 'descending' : 'ascending') : '';
        if (verso) el.setAttribute('aria-sort', verso);
        const t = document.createElement('span');
        t.textContent = nomeCol(c);
        el.append(t);
        el.title = `${nomeCol(c)}: un clic ordina la vista, il file resta com'è`;
        intesta.appendChild(el);
      });
      filtro.hidden = !s.filtri.length;
      if (!filtro.hidden && !(filtro.contains(document.activeElement) && filtro.children.length === s.filtri.length + 1)) {
        filtro.replaceChildren(...s.filtri.map((f, k) => {
          const p = document.createElement('span');
          p.className = 'lf-t-pezzo';
          const nome = document.createElement('span');
          nome.textContent = f.vuote ? `${nomeCol(f.c)}: mancanti` : nomeCol(f.c);
          p.appendChild(nome);
          if (!f.vuote) {
            const i = document.createElement('input');
            i.type = 'text';
            i.value = f.testo || '';
            i.placeholder = 'contiene…';
            i.setAttribute('aria-label', `Filtra ${nomeCol(f.c)}`);
            i.addEventListener('input', () => { f.testo = i.value; delete f.uguale; tieni(); applica(); });
            p.appendChild(i);
          }
          const x = document.createElement('button');
          x.type = 'button';
          x.textContent = '×';
          x.title = 'Togli il filtro';
          x.setAttribute('aria-label', 'Togli il filtro');
          x.addEventListener('click', () => { s.filtri.splice(k, 1); tieni(); applica(); });
          p.appendChild(x);
          return p;
        }), document.createElement('span'));
        filtro.lastChild.className = 'lf-t-quante';
      }
      if (!filtro.hidden) filtro.lastChild.textContent = `${quante().toLocaleString('it-IT', { useGrouping: true })} di ${righe.length.toLocaleString('it-IT', { useGrouping: true })} righe`;
    }

    const dentro = (k, c) => scelta && k >= Math.min(scelta.r0, scelta.r1) && k <= Math.max(scelta.r0, scelta.r1)
      && c >= Math.min(scelta.c0, scelta.c1) && c <= Math.max(scelta.c0, scelta.c1);

    const elenco = LF.elencoVirtuale({
      scorre, contenuto: corpo, alta: ALTA, quante, sopra: () => intesta.offsetHeight + (filtro.hidden ? 0 : filtro.offsetHeight),
      riga(k) {
        const i = vera(k);
        const el = document.createElement('div');
        el.className = `lf-t-riga${trovata === i ? ' lf-trovato' : ''}`;
        el.setAttribute('role', 'row');
        el.dataset.k = k;
        const num = document.createElement('div');
        num.className = 'lf-t-num';
        num.textContent = i + 1 + (conNomi ? 1 : 0);
        const segno = d.segni().size ? d.segni().get(d.vista().rigaDi(righe[i][0])) : null;
        if (segno) { num.classList.add('lf-cambiata'); num.dataset.riga = d.vista().rigaDi(righe[i][0]); num.title = segno.detto; }
        el.appendChild(num);
        const c = celleDi(i);
        const segreti = d.segreti();
        for (let j = 0; j < nomi.length; j++) {
          const cella = document.createElement('div');
          cella.className = `lf-t-cella${dentro(k, j) ? ' lf-scelta' : ''}`;
          cella.setAttribute('role', 'gridcell');
          cella.dataset.c = j;
          const v = c[j] ? c[j].v : '';
          const coperta = c[j] && segreti.some((x) => x.da < c[j].a && x.a > c[j].da) && !(scelta && scelta.r0 === k && scelta.c0 === j);
          cella.textContent = coperta ? '•'.repeat(Math.max(3, v.length)) : v;
          if (!coperta && v.length > 40) cella.title = v;
          if (F().numero(v, sep) !== null) cella.classList.add('lf-num');
          el.appendChild(cella);
        }
        return el;
      },
    });

    const punto = (e) => {
      const cella = e.target.closest('.lf-t-cella, .lf-t-num');
      const riga = cella && cella.closest('.lf-t-riga');
      return riga ? { k: Number(riga.dataset.k), c: cella.dataset.c === undefined ? -1 : Number(cella.dataset.c), cella } : null;
    };

    // Le righe scelte come testo a tabulazioni e come tabella vera, che l'Editor e i fogli di calcolo riconoscono.
    function scelte() {
      const q = scelta || { r0: 0, r1: quante() - 1, c0: 0, c1: nomi.length - 1 };
      const [a, b] = [Math.min(q.r0, q.r1), Math.max(q.r0, q.r1)];
      const [c0, c1] = [Math.min(q.c0, q.c1), Math.max(q.c0, q.c1)];
      const out = [];
      for (let k = a; k <= b; k++) { const c = celleDi(vera(k)); out.push(Array.from({ length: c1 - c0 + 1 }, (_x, j) => (c[c0 + j] ? c[c0 + j].v : ''))); }
      return { righe: out, nomi: Array.from({ length: c1 - c0 + 1 }, (_x, j) => nomi[c0 + j] || '') };
    }
    function copia() {
      const { righe: r, nomi: n } = scelte();
      const una = r.length === 1 && r[0].length === 1;
      const conTesta = conNomi && !una && r.length > 1;
      const piano = (x) => (/[\t\n"]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x);
      const t = una ? r[0][0] : [...(conTesta ? [n] : []), ...r].map((x) => x.map(piano).join('\t')).join('\n');
      const h = una ? '' : `<table>${conTesta ? `<thead><tr>${n.map((x) => `<th>${html(x)}</th>`).join('')}</tr></thead>` : ''}<tbody>${r.map((x) => `<tr>${x.map((v) => `<td>${html(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
      d.copia(t, h);
    }

    function modifica(k, c) {
      const i = vera(k);
      const x = celleDi(i)[c];
      const el = corpo.querySelector(`.lf-t-riga[data-k="${k}"] .lf-t-cella[data-c="${c}"]`);
      if (!x || !el) return;
      LF.campo(el, x.v, (nuovo) => {
        if (nuovo !== null) d.cambia(x.da, x.a, F().scriviCella(nuovo, sep, testo.slice(x.da, x.a)) + (/\r$/.test(testo.slice(x.da, x.a)) ? '\r' : ''));
        else elenco.disegna();
        scorre.focus({ preventScroll: true });
      });
    }

    intesta.addEventListener('click', (e) => {
      const el = e.target.closest('[data-c]');
      if (!el) return;
      const c = Number(el.dataset.c);
      s.ordine = !s.ordine || s.ordine.c !== c ? { c, giu: false } : s.ordine.giu ? null : { c, giu: true };
      tieni();
      applica();
    });
    intesta.addEventListener('contextmenu', (e) => {
      const el = e.target.closest('[data-c]');
      if (!el) return;
      e.preventDefault();
      e.stopPropagation();
      const c = Number(el.dataset.c);
      const st = F().conti(colonna(c), sep);
      const buchi = st.mancanti + (st.numerica ? st.testi : 0);
      const frase = [st.numerica ? `Media ${itNum(st.media)}, minimo ${itNum(st.min)}, massimo ${itNum(st.max)}` : `${(st.n + st.testi).toLocaleString('it-IT', { useGrouping: true })} valori`,
        `${st.mancanti.toLocaleString('it-IT', { useGrouping: true })} ${st.mancanti === 1 ? 'mancante' : 'mancanti'}`,
        ...(st.numerica && st.testi ? [st.testi === 1 ? '1 non è un numero' : `${st.testi} non sono numeri`] : [])].join('; ');
      d.menu(e, [
        ['Filtra', () => { s.filtri = [...s.filtri.filter((f) => f.c !== c), { c, testo: '' }]; tieni(); applica(); filtro.querySelector('.lf-t-pezzo:nth-last-child(2) input')?.focus(); }, 'only'],
        ...(buchi ? [[`Mostra solo i mancanti (${buchi})`, () => { s.filtri = [...s.filtri.filter((f) => f.c !== c), { c, vuote: true }]; tieni(); applica(); }]] : []),
        ['Copia la colonna', () => d.copia([...(conNomi ? [nomeCol(c)] : []), ...Array.from({ length: quante() }, (_x, k) => valore(vera(k), c))].join('\n'))],
      ], frase);
    });
    corpo.addEventListener('mousedown', (e) => {
      const p = punto(e);
      // Il segno di una riga cambiata prende lui il clic: ridisegnarlo sotto il dito glielo toglierebbe.
      if (!p || e.target.closest('input') || p.cella.dataset.riga) return;
      if (e.button === 2 && p.c >= 0 && dentro(p.k, p.c)) return;
      e.preventDefault();
      // La pressione ridisegna le righe, quindi il browser non manda né clic né doppio clic: il secondo si legge qui.
      if (e.button === 0 && e.detail === 2 && p.c >= 0 && !e.shiftKey) { tira = false; modifica(p.k, p.c); return; }
      scorre.focus({ preventScroll: true });
      const c0 = p.c < 0 ? 0 : p.c;
      const c1 = p.c < 0 ? nomi.length - 1 : p.c;
      scelta = e.shiftKey && scelta ? { ...scelta, r1: p.k, c1 } : { r0: p.k, r1: p.k, c0, c1 };
      tira = e.button === 0;
      elenco.disegna();
    });
    corpo.addEventListener('mousemove', (e) => {
      if (!tira || !(e.buttons & 1)) { tira = false; return; }
      const p = punto(e);
      if (!p) return;
      const c1 = p.c < 0 ? nomi.length - 1 : p.c;
      if (scelta && (scelta.r1 !== p.k || scelta.c1 !== c1)) { scelta = { ...scelta, r1: p.k, c1 }; elenco.disegna(); }
    });
    corpo.addEventListener('contextmenu', (e) => {
      const p = punto(e);
      if (!p || e.target.closest('input') || p.cella.dataset.riga) return;
      e.preventDefault();
      e.stopPropagation();
      const v = p.c >= 0 ? valore(vera(p.k), p.c) : '';
      const breve = v.length > 24 ? `${v.slice(0, 23)}…` : v;
      d.menu(e, [
        ['Copia', copia],
        ...(p.c >= 0 ? [['Modifica', () => modifica(p.k, p.c)]] : []),
        ...(p.c >= 0 && v.trim() ? [[`Mostra solo «${breve}»`, () => { s.filtri = [...s.filtri.filter((f) => f.c !== p.c), { c: p.c, testo: v, uguale: true }]; tieni(); applica(); }]] : []),
      ]);
    });
    scorre.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') return;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === 'c') { e.preventDefault(); copia(); return; }
      if ((e.ctrlKey || e.metaKey) && k === 'a') { e.preventDefault(); scelta = { r0: 0, r1: quante() - 1, c0: 0, c1: nomi.length - 1 }; elenco.disegna(); return; }
      const passi = { ArrowDown: [1, 0], ArrowUp: [-1, 0], ArrowRight: [0, 1], ArrowLeft: [0, -1] }[e.key];
      if (passi) {
        e.preventDefault();
        const r = Math.max(0, Math.min(quante() - 1, (scelta ? scelta.r1 : -1) + passi[0]));
        const c = Math.max(0, Math.min(nomi.length - 1, (scelta ? scelta.c1 : 0) + passi[1]));
        scelta = e.shiftKey && scelta ? { ...scelta, r1: r, c1: c } : { r0: r, r1: r, c0: c, c1: c };
        elenco.mostra(r);
      } else if (e.key === 'F2' || e.key === 'Enter') { if (scelta) { e.preventDefault(); modifica(scelta.r1, scelta.c1); } } else if (e.key === 'Escape' && scelta) { scelta = null; elenco.disegna(); }
    });

    leggi();
    const rigaNelFile = (k) => (quante() ? d.vista().rigaDi(righe[vera(Math.min(quante() - 1, k))][0]) : 1);
    const cerca = (da) => { let lo = 0; let hi = righe.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (righe[m][0] <= da) lo = m; else hi = m - 1; } return lo; };
    return {
      scorre,
      testa: (el) => testa.appendChild(el),
      aggiorna: leggi,
      riga: () => (scorre.scrollTop > 4 ? rigaNelFile(elenco.prima()) : 1),
      vaiARiga(n) { if (n <= 1 || vista) return; scorre.scrollTop = corpo.offsetTop + cerca(d.vista().inizioRiga(n)) * ALTA - intesta.offsetHeight; elenco.disegna(); },
      mostra(da) {
        const i = cerca(da);
        // Una riga trovata ma nascosta dal filtro si mostra: il filtro si toglie, e si vede che non c'è più.
        if (vista && !vista.includes(i)) { s.filtri = []; tieni(); applica(); }
        const k = vista ? vista.indexOf(i) : i;
        const c = celleDi(i).findIndex((x) => da >= x.da && da <= x.a);
        trovata = i;
        scelta = c >= 0 ? { r0: k, r1: k, c0: c, c1: c } : null;
        elenco.mostra(k);
      },
      separatore: () => sep,
      via: () => elenco.via(),
    };
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
