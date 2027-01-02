// L'elenco dell'app File (#4486): righe o miniature disegnate solo dove si guarda, la selezione e il nome che si cambia
// in riga. Non legge dischi e non apre niente: lo chiede a chi lo ha creato (dashboard-file.js).
// Prove: tests/file-app.spec.mjs.
(function (global) {
  'use strict';

  const A = () => global.SN_FILE_APP;
  const el = (tag, cls, testo) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (testo != null) n.textContent = testo;
    return n;
  };
  const icona = (nome, size) => (global.SN_ICONS[nome] ? global.SN_ICONS[nome](size) : '');
  // I disegni sono quelli delle schede dei file (aspettoSchede.js): lo stesso file, la stessa icona.
  const ICONE = {
    cartella: 'folder', foto: 'image', pdf: 'pdf', doc: 'righeTesto', foglio: 'tabella', video: 'filmato', audio: 'musica',
    archivio: 'archive', pagina: 'globe', testo: 'codice', programma: 'terminal', altro: 'foglioVuoto',
  };
  const SCRITTO = /^(txt|md|markdown|log|rtf)$/;
  function iconaDi(v, size = 20) {
    const t = v.c ? 'cartella' : v.t || A().famiglia(v.n);
    return icona(t === 'testo' && SCRITTO.test(A().estensione(v.n)) ? 'righeTesto' : ICONE[t] || 'foglioVuoto', size);
  }

  const RIGA = 36;
  const RIGA_RISULTATO = 48;
  const IN_PIU = 8;
  const SPAZIO = 8;
  const SOTTO_MINIATURA = 44;
  // Dove Filo legge il contenuto dei file: la spiegazione sta sulla parola, non in un avviso.
  const NEL_TESTO = 'Filo legge il testo dei file in Documenti, Download e Desktop. Un\'altra cartella si aggiunge col tasto destro su «risultati»';

  // `su`: clic(v, e), doppio(v), scelta(lista, motivo), persa(percorsi), vuoto(e), rinominata(v, nome), scorso()
  function crea(host, su) {
    const tela = el('div', 'file-tela');
    host.appendChild(tela);
    let voci = [];
    let posto = new Map();
    let o = { vista: 'elenco', ricerca: false, colonna: true, chiave: 'nome', lato: 150 };
    let scelti = new Set();
    let fuoco = null;
    let ancora = null;
    let nomeInCorso = null;
    const nodi = new Map();

    const larga = () => Math.max(1, tela.clientWidth);
    const colonne = () => (o.vista === 'miniature' ? Math.max(1, Math.floor((larga() + SPAZIO) / (o.lato + SPAZIO))) : 1);
    const passo = () => (o.vista === 'miniature' ? o.lato * 0.72 + SOTTO_MINIATURA + SPAZIO : o.ricerca ? RIGA_RISULTATO : RIGA);

    function disegna() {
      const c = colonne();
      const h = passo();
      const alta = Math.ceil(voci.length / c) * h;
      const vuole = `${alta}px`;
      if (tela.style.height !== vuole) tela.style.height = vuole;
      const cima = host.scrollTop - tela.offsetTop;
      const da = Math.max(0, (Math.floor(cima / h) - IN_PIU) * c);
      const a = Math.min(voci.length, (Math.ceil((cima + host.clientHeight) / h) + IN_PIU) * c);
      const vivi = new Set();
      const largaUna = (larga() - SPAZIO * (c - 1)) / c;
      host.classList.toggle('molti', scelti.size > 1);
      for (let i = da; i < a; i++) {
        const v = voci[i];
        vivi.add(v.p);
        let n = nodi.get(v.p);
        if (!n) { n = nodo(v); nodi.set(v.p, n); tela.appendChild(n); } else if (n._v !== v) riempi(n, v);
        const x = o.vista === 'miniature' ? (i % c) * (largaUna + SPAZIO) : 0;
        const dove = `translate(${x}px, ${Math.floor(i / c) * h}px)`;
        if (n._dove !== dove) { n._dove = dove; n.style.transform = dove; }
        if (o.vista === 'miniature') n.style.width = `${largaUna}px`;
        segna(n, v);
        n.setAttribute('aria-posinset', String(i + 1));
        n.setAttribute('aria-setsize', String(voci.length));
      }
      for (const [p, n] of nodi) {
        if (vivi.has(p) || (nomeInCorso && nomeInCorso.p === p)) continue;
        n.remove();
        nodi.delete(p);
      }
      if (o.vista === 'miniature') global.SN_DASH_FILE_MINI.vista([...vivi].map((p) => nodi.get(p)), { cima: host.scrollTop, alta: host.clientHeight });
    }
    function segna(n, v) {
      const si = scelti.has(v.p);
      if (n._scelto !== si) { n._scelto = si; n.classList.toggle('scelta', si); n.setAttribute('aria-selected', String(si)); }
      n.classList.toggle('fuoco', fuoco === v.p);
      n.classList.toggle('tagliata', tagliati.has(v.p));
    }

    function nodo(v) {
      const mini = o.vista === 'miniature';
      const n = el('div', mini ? 'file-mini' : 'file-riga');
      n.setAttribute('role', 'option');
      n.draggable = true;
      n.id = `file-v-${contatore++}`;
      const scegli = el('button', 'file-scegli');
      scegli.type = 'button';
      scegli.tabIndex = -1;
      scegli.title = 'Scegli';
      scegli.innerHTML = icona('check', 11);
      n._ico = el('span', mini ? 'file-riquadro' : 'file-ico');
      n._nome = el('span', 'file-nome');
      n.append(scegli, n._ico, n._nome);
      if (!mini) { n._data = el('span', 'file-data'); n._peso = el('span', 'file-peso'); n.append(n._data, n._peso); }
      riempi(n, v);
      return n;
    }
    function riempi(n, v) {
      const prima = n._v;
      n._v = v;
      n.dataset.p = v.p;
      const mini = o.vista === 'miniature';
      if (!prima || prima.t !== v.t || prima.d !== v.d || prima.w !== v.w || mini) {
        if (!mini || !global.SN_DASH_FILE_MINI.uguale(n, v)) n._ico.innerHTML = v.w && !mini ? icona('soloNelCloud', 20) : iconaDi(v, mini ? 40 : 20);
        if (v.w) n._ico.title = 'È solo nel cloud'; else n._ico.removeAttribute('title');
        n.classList.toggle('cartella', !!v.c);
      }
      if (nomeInCorso && nomeInCorso.p === v.p) return;
      n._nome.textContent = '';
      if (o.iniziale && v.n) n._nome.append(el('b', 'file-iniziale', [...v.n][0]), [...v.n].slice(1).join(''));
      else n._nome.append(v.n);
      if (o.ricerca) n._nome.appendChild(sotto(v));
      if (mini) return;
      n._data.textContent = A().quando(v.d);
      n._peso.textContent = v.c ? '–' : A().peso(v.s);
    }
    function sotto(v) {
      const s = el('span', 'file-sotto', v.dove || '');
      if (v.frase) {
        const em = el('em', '', 'nel testo');
        em.title = NEL_TESTO;
        s.append(v.dove ? ', ' : '', em, `: «${v.frase}»`);
      }
      return s;
    }

    // ── La selezione ──
    const lista = () => [...scelti].map((p) => voci[posto.get(p)]).filter(Boolean);
    function metti(ps, { motivo = 'clic', cede = false } = {}) {
      const prima = scelti;
      scelti = new Set(ps);
      if (prima.size === scelti.size && [...prima].every((p) => scelti.has(p))) { disegna(); return; }
      if (cede && prima.size > 1) su.persa([...prima]);
      disegna();
      su.scelta(lista(), motivo);
    }
    function scegli(p, e = {}) {
      const i = posto.get(p);
      if (i == null) return;
      if (e.shiftKey && ancora != null && posto.has(ancora)) {
        const j = posto.get(ancora);
        const tratto = voci.slice(Math.min(i, j), Math.max(i, j) + 1).map((v) => v.p);
        fuoco = p;
        metti(e.ctrlKey || e.metaKey ? [...scelti, ...tratto] : tratto);
        return;
      }
      fuoco = p; ancora = p;
      if (e.ctrlKey || e.metaKey || e.aggiungi) {
        const s = new Set(scelti);
        if (s.has(p)) s.delete(p); else s.add(p);
        metti(s);
      } else metti([p], { cede: true });
    }
    function vedi(p, { centro = false } = {}) {
      const i = posto.get(p);
      if (i == null) return;
      const h = passo();
      const y = Math.floor(i / colonne()) * h + tela.offsetTop;
      if (centro) host.scrollTop = Math.max(0, y - host.clientHeight / 2 + h / 2);
      else if (y < host.scrollTop + tela.offsetTop) host.scrollTop = y - tela.offsetTop;
      else if (y + h > host.scrollTop + host.clientHeight) host.scrollTop = y + h - host.clientHeight + 8;
      disegna();
    }
    function muovi(tasto, { esteso = false } = {}) {
      if (!voci.length) return null;
      const c = colonne();
      const pagina = Math.max(1, Math.floor(host.clientHeight / passo()) - 1) * c;
      const qui = posto.has(fuoco) ? posto.get(fuoco) : -1;
      const di = { ArrowDown: c, ArrowUp: -c, ArrowRight: 1, ArrowLeft: -1, PageDown: pagina, PageUp: -pagina };
      let i = tasto === 'Home' ? 0 : tasto === 'End' ? voci.length - 1 : qui < 0 ? 0 : qui + di[tasto];
      i = Math.max(0, Math.min(voci.length - 1, i));
      const p = voci[i].p;
      if (esteso) { if (ancora == null || !posto.has(ancora)) ancora = fuoco || p; scegli(p, { shiftKey: true }); } else { fuoco = p; ancora = p; metti([p], { motivo: 'tasti', cede: true }); }
      vedi(p);
      return voci[i];
    }

    // ── Cosa si mostra ──
    // Chi non cambia non si tocca: la selezione e il punto restano anche se l'elenco si rilegge.
    function mostra(nuove, opz = {}) {
      const forma = `${o.vista}|${o.ricerca}|${o.colonna}|${o.iniziale}`;
      o = { ...o, ...opz };
      if (forma !== `${o.vista}|${o.ricerca}|${o.colonna}|${o.iniziale}`) svuotaNodi();
      host.dataset.ordine = o.ricerca ? '' : o.chiave;
      host.classList.toggle('a-miniature', o.vista === 'miniature');
      host.style.setProperty('--file-mini-alta', `${Math.round(o.lato * 0.72)}px`);
      voci = nuove;
      posto = new Map(voci.map((v, i) => [v.p, i]));
      const restano = [...scelti].filter((p) => posto.has(p));
      const cambiati = restano.length !== scelti.size;
      if (cambiati) scelti = new Set(restano);
      if (fuoco && !posto.has(fuoco)) fuoco = restano[0] || null;
      disegna();
      if (cambiati) su.scelta(lista(), 'sparite');
    }
    function svuotaNodi() { for (const n of nodi.values()) n.remove(); nodi.clear(); }

    // ── Il nome in riga ──
    function rinomina(p) {
      vedi(p);
      const n = nodi.get(p);
      if (!n || nomeInCorso) return;
      const v = n._v;
      const campo = el('input', 'file-rinomina');
      campo.value = v.n;
      campo.spellcheck = false;
      campo.setAttribute('aria-label', 'Nome nuovo');
      nomeInCorso = { p, campo };
      n.draggable = false;
      n._nome.textContent = '';
      n._nome.appendChild(campo);
      campo.focus({ preventScroll: true });
      const punto = v.c ? -1 : v.n.lastIndexOf('.');
      campo.setSelectionRange(0, punto > 0 ? punto : v.n.length);
      let finito = false;
      const fine = (salva) => {
        if (finito) return;
        finito = true;
        nomeInCorso = null;
        n.draggable = true;
        const nome = campo.value.trim();
        riempi(n, n._v);
        su.rinominata(v, salva && nome && nome !== v.n ? nome : null);
      };
      campo.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.isComposing) return;
        if (e.key === 'Enter') { e.preventDefault(); fine(true); } else if (e.key === 'Escape') { e.preventDefault(); fine(false); }
      });
      campo.addEventListener('blur', () => fine(true));
      for (const t of ['pointerdown', 'click', 'dblclick']) campo.addEventListener(t, (e) => e.stopPropagation());
    }

    // ── I gesti ──
    const diNodo = (t) => { const n = t && t.closest && t.closest('.file-riga, .file-mini'); return n && tela.contains(n) ? n._v : null; };
    host.addEventListener('click', (e) => {
      const v = diNodo(e.target);
      if (!v) return;
      if (e.target.closest('.file-scegli')) { scegli(v.p, { aggiungi: true, shiftKey: e.shiftKey }); su.rimettiFuoco(); return; }
      su.clic(v, e);
    });
    host.addEventListener('dblclick', (e) => { const v = diNodo(e.target); if (v && !e.target.closest('.file-scegli')) su.doppio(v); });
    host.addEventListener('scroll', () => { requestAnimationFrame(disegna); su.scorso(); }, { passive: true });
    // Il nome intero solo se non ci sta.
    host.addEventListener('pointerover', (e) => {
      const n = e.target.closest && e.target.closest('.file-riga, .file-mini');
      if (!n || !n._nome || e.target.closest('em, .file-scegli')) return;
      const s = n._nome;
      const sub = s.querySelector('.file-sotto');
      const taglia = s.scrollWidth > s.clientWidth + 1 || s.scrollHeight > s.clientHeight + 2 || (sub && sub.scrollWidth > sub.clientWidth + 1);
      if (taglia) s.title = [n._v.n, n._v.dove, n._v.frase].filter(Boolean).join('\n'); else s.removeAttribute('title');
    });
    // Dal fondo vuoto si disegna il riquadro che sceglie.
    host.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || diNodo(e.target) || e.target.closest('button, a, input') || (e.target !== host && e.target !== tela)) return;
      const base = e.ctrlKey || e.metaKey || e.shiftKey ? new Set(scelti) : new Set();
      const z = () => host.getBoundingClientRect().width / Math.max(1, host.offsetWidth) || 1;
      const punto = (ev) => { const r = tela.getBoundingClientRect(); return { x: (ev.clientX - r.left) / z(), y: (ev.clientY - r.top) / z() }; };
      const da = punto(e);
      const riq = el('div', 'file-riquadro-scelta');
      let mosso = false;
      const muove = (ev) => {
        const a = punto(ev);
        if (!mosso && Math.hypot(a.x - da.x, a.y - da.y) < 5) return;
        if (!mosso) { mosso = true; tela.appendChild(riq); host.setPointerCapture(e.pointerId); }
        const r = { x1: Math.min(da.x, a.x), y1: Math.min(da.y, a.y), x2: Math.max(da.x, a.x), y2: Math.max(da.y, a.y) };
        Object.assign(riq.style, { left: `${r.x1}px`, top: `${r.y1}px`, width: `${r.x2 - r.x1}px`, height: `${r.y2 - r.y1}px` });
        metti([...base, ...dentro(r)], { motivo: 'riquadro' });
        const vr = host.getBoundingClientRect();
        if (ev.clientY > vr.bottom - 20) host.scrollTop += 14; else if (ev.clientY < vr.top + 20) host.scrollTop -= 14;
      };
      const fine = () => {
        host.removeEventListener('pointermove', muove);
        host.removeEventListener('pointerup', fine);
        host.removeEventListener('pointercancel', fine);
        riq.remove();
        if (!mosso && !base.size) metti([], { cede: true, motivo: 'vuoto' });
        su.rimettiFuoco();
      };
      host.addEventListener('pointermove', muove);
      host.addEventListener('pointerup', fine);
      host.addEventListener('pointercancel', fine);
    });
    function dentro(r) {
      const c = colonne();
      const h = passo();
      const largaUna = (larga() - SPAZIO * (c - 1)) / c;
      const out = [];
      for (let riga = Math.max(0, Math.floor(r.y1 / h)); riga <= Math.floor(r.y2 / h); riga++) {
        for (let k = 0; k < c; k++) {
          const v = voci[riga * c + k];
          const x = k * (largaUna + SPAZIO);
          if (v && x < r.x2 && x + largaUna > r.x1) out.push(v.p);
        }
      }
      return out;
    }

    // Tagliati e non ancora incollati: si vedono più chiari, come nel sistema.
    let tagliati = new Set();
    new ResizeObserver(() => { if (host.isConnected && voci.length) disegna(); }).observe(host);

    return {
      tela, mostra, disegna, scegli, metti, vedi, muovi, rinomina,
      voci: () => voci, scelti: lista, voce: (p) => voci[posto.get(p)] || null, daNodo: diNodo,
      nodoDi: (p) => nodi.get(p) || null, fuoco: () => fuoco, indice: (p) => posto.get(p),
      tutto: () => metti(voci.map((v) => v.p), { motivo: 'tutto' }),
      inNome: () => !!nomeInCorso,
      tagliati(ps) { tagliati = new Set(ps); disegna(); },
      vuota() { voci = []; posto = new Map(); scelti = new Set(); fuoco = null; ancora = null; disegna(); },
    };
  }

  let contatore = 0;
  global.SN_DASH_FILE_ELENCO = { crea, iconaDi, el, icona };
})(typeof globalThis !== 'undefined' ? globalThis : self);
