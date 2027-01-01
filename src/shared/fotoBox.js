// Il riquadro del tasto destro sugli strumenti e sui segni di una foto (#3489): file di icone, colori e passi, col nome in
// una riga fissa. Non decide niente: chi lo apre dà le file e cosa fa ognuna. Le icone degli strumenti stanno qui.

(function (global) {
  'use strict';

  const DISEGNI = {
    // «Ruota» di Filo allo specchio: un foglio che gira, che accanto ad Annulla non si confonde.
    ruotaSx: '<rect x="11.500" y="9" width="9" height="11.500" rx="1.500"/><path d="M13 4.500h-2.500a6 6 0 0 0-6 6V14"/><path d="M7.700 11.200l-3.200 3.200L2 11.200"/>',
    specchiaH: '<path d="m3 7 5 5-5 5V7"/><path d="m21 7-5 5 5 5V7"/><path d="M12 3v2M12 9v2M12 15v2M12 21v-1"/>',
    specchiaV: '<path d="m7 3 5 5 5-5H7"/><path d="m7 21 5-5 5 5H7"/><path d="M3 12h2M9 12h2M15 12h2M21 12h-1"/>',
    ritaglia: '<path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/>',
    copri: '<path d="M4 6h16"/><rect x="4" y="10" width="11" height="5" rx="0.8" fill="currentColor"/><path d="M19 12.5h1"/><path d="M4 19h10"/>',
    penna: '<path d="M4 17c2.500-6 5-9.500 6.500-8.500S8 15.500 10 16s4-7 6-6.500-.5 5.500 1.500 6 2-.5 2.500-1"/>',
    freccia: '<path d="M5 19 18.500 5.500"/><path d="M10 5h9v9"/>',
    riquadro: '<rect x="4" y="6" width="16" height="12" rx="1"/>',
    testo: '<path d="M5 7V5h14v2"/><path d="M12 5v14"/><path d="M9 19h6"/>',
    sottile: '<path d="M4 12h16" stroke-width="1.2"/>',
    medio: '<path d="M4 12h16" stroke-width="3"/>',
    grosso: '<path d="M4 12h16" stroke-width="6"/>',
    linea: '<path d="M3 16.500 21 9"/><path d="M3 20h18" stroke-dasharray="2 3"/><circle cx="3.500" cy="16.300" r="1.200"/><circle cx="20.500" cy="9.200" r="1.200"/>',
    libera: '<path d="M4 9V6a2 2 0 0 1 2-2h3M15 4h3a2 2 0 0 1 2 2v3M20 15v3a2 2 0 0 1-2 2h-3M9 20H6a2 2 0 0 1-2-2v-3"/>',
    '1:1': '<rect x="6" y="6" width="12" height="12" rx="1"/>',
    '4:3': '<rect x="4" y="6" width="16" height="12" rx="1"/>',
    '16:9': '<rect x="2.500" y="7" width="19" height="10.700" rx="1"/>',
    luce: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.900 4.900l1.400 1.400M17.700 17.700l1.400 1.400M2 12h2M20 12h2M4.900 19.100l1.400-1.400M17.700 6.300l1.400-1.400"/>',
    contrasto: '<circle cx="12" cy="12" r="8.500"/><path d="M12 3.500v17M12 8h7M12 12h8.500M12 16h7"/>',
    saturazione: '<path d="M12 3.500c4 4.500 6 7.300 6 10.500a6 6 0 0 1-12 0c0-3.200 2-6 6-10.500z"/>',
    calore: '<path d="M10 13.500V5a2 2 0 0 1 4 0v8.500a4 4 0 1 1-4 0z"/>',
    dati: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.500M12 7.600v.1"/>',
    confronta: '<rect x="3" y="5" width="18" height="14" rx="1.500"/><path d="M12 3v18"/><path d="M12 6h8v12h-8z" fill="currentColor" stroke="none" opacity="0.45"/>',
    spostaPrima: '<path d="M11 6l-6 6 6 6M5 12h9M19 5v14"/>',
    spostaDopo: '<path d="M13 6l6 6-6 6M19 12h-9M5 5v14"/>',
    piuGrande: '<path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/>',
    piuPiccola: '<path d="M20 10h-6V4M14 10l7-7M4 14h6v6M10 14l-7 7"/>',
    peso: '<path d="M6 8h12l2.500 11.500a1 1 0 0 1-1 1.200H4.500a1 1 0 0 1-1-1.200z"/><path d="M9 8a3 3 0 1 1 6 0"/>',
    filtri: '<circle cx="9" cy="10" r="5.500"/><circle cx="15" cy="10" r="5.500"/><circle cx="12" cy="15" r="5.500"/>',
    spunta: '<path d="m5 12.500 4.500 4.500L19 7.500"/>',
    azzera: '<circle cx="12" cy="12" r="8"/><path d="M12 8v8M8 12h8" stroke-width="0"/><path d="M8.500 15.500l7-7"/>',
    numero: '<path d="M9 4 7 20M17 4l-2 16M4 9h16M3.500 15h16"/>',
    // Gli stessi due della casella della home (dashboard.html).
    invia: '<path d="M5 12l14-7-4 14-3-6-7-1z"/>',
    ferma: '<rect x="6" y="6" width="12" height="12" rx="2.500" fill="currentColor" stroke="none"/>',
    cerca: '<path d="M4 6h9M4 10h6M4 14h5"/><circle cx="15.500" cy="14.500" r="4"/><path d="m18.500 17.500 3 3"/>',
  };
  const DI_FILO = { segna: 'pencil', luogo: 'location', condividi: 'share', tornaOriginale: 'history', piu: 'plus', annulla: 'undo', rifai: 'redo', copia: 'copy', togli: 'trash', salva: 'download', chiudi: 'close', cartella: 'folder', originale: 'putBack', sostituisci: 'replace', rimetti: 'retry', viaDallaColonna: 'eyeOff' };

  function icona(nome, n = 18) {
    if (DISEGNI[nome]) return global.SN_ICONS_UTIL && global.SN_ICONS_UTIL.wrap ? global.SN_ICONS_UTIL.wrap(DISEGNI[nome], { size: n }) : '';
    const k = DI_FILO[nome] || nome;
    return global.SN_ICONS && global.SN_ICONS[k] ? global.SN_ICONS[k](n) : '';
  }

  let aperto = null;
  function chiudi() {
    if (!aperto) return;
    const a = aperto;
    aperto = null;
    document.removeEventListener('pointerdown', a.fuori, true);
    window.removeEventListener('keydown', a.tasti, true);
    window.removeEventListener('blur', chiudi);
    a.el.remove();
    if (a.alChiudere) a.alChiudere();
  }

  // righe: file di { nome, icona | colore, acceso?, spento?, fa }, o { elenco: [{ nome, acceso?, fa, passa?(si) }] } per i passi.
  function apri({ x, y, righe, alChiudere = null, sinistra = false }) {
    chiudi();
    const piene = (righe || []).filter((r) => r && (Array.isArray(r) ? r.length : r.elenco && r.elenco.length));
    if (!piene.length) return false;
    const el = document.createElement('div');
    el.className = 'fc-box';
    el.setAttribute('role', 'menu');
    const nome = document.createElement('div');
    nome.className = 'fc-box-nome';
    for (const r of piene) {
      const fila = document.createElement('div');
      fila.className = Array.isArray(r) ? 'fc-box-fila' : 'fc-box-elenco';
      for (const v of Array.isArray(r) ? r : r.elenco) {
        const b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('role', 'menuitem');
        b.setAttribute('aria-label', v.nome);
        b.dataset.tip = '';
        b.disabled = !!v.spento;
        if (v.acceso) b.classList.add('fc-acceso');
        if (!Array.isArray(r)) b.textContent = v.nome;
        else if (v.colore) { b.className += ' fc-colore'; b.style.setProperty('--fc-tinta', v.colore); }
        else b.innerHTML = icona(v.icona, 18);
        const mostra = () => { nome.textContent = v.nome; if (v.passa) v.passa(true); };
        b.addEventListener('pointerenter', mostra);
        b.addEventListener('focus', mostra);
        b.addEventListener('pointerleave', () => { nome.textContent = ''; if (v.passa) v.passa(false); });
        b.addEventListener('click', () => { chiudi(); v.fa(); });
        fila.appendChild(b);
      }
      el.appendChild(fila);
    }
    if (piene.some(Array.isArray)) el.appendChild(nome);
    document.body.appendChild(el);
    const P = global.SN_PUNTI_FINESTRA;
    P.posa(el, sinistra ? x - P.misura(el).w : x, y, 6);
    const fuori = (e) => { if (!el.contains(e.target)) chiudi(); };
    const tasti = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); chiudi(); return; }
      const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!d) return;
      e.preventDefault();
      e.stopPropagation();
      const b = [...el.querySelectorAll('button:not(:disabled)')];
      const i = b.indexOf(document.activeElement);
      b[(i + d + b.length) % b.length].focus();
    };
    aperto = { el, fuori, tasti, alChiudere };
    document.addEventListener('pointerdown', fuori, true);
    // Su window: la foto sotto ascolta prima di lui sul documento, e il suo Esc chiuderebbe la barra o la foto intera.
    window.addEventListener('keydown', tasti, true);
    window.addEventListener('blur', chiudi);
    return true;
  }

  const M = () => global.SN_FOTO_MODIFICHE;
  const colori = (adesso, cambia) => M().COLORI.map((c) => ({ nome: c.nome, colore: c.id, acceso: c.id === adesso, fa: () => cambia({ colore: c.id }) }));
  const spessori = (adesso, cambia) => M().SPESSORI.map((s) => ({ nome: s.nome, icona: s.id, acceso: s.id === adesso, fa: () => cambia({ spessore: s.id }) }));
  const forme = (adesso, cambia) => M().FORME.map((f) => ({ nome: f.nome, icona: f.id, acceso: f.id === adesso, fa: () => cambia({ forma: f.id }) }));

  global.SN_FOTO_BOX = Object.freeze({ apri, chiudi, aperto: () => !!aperto, icona, colori, spessori, forme });
})(typeof globalThis !== 'undefined' ? globalThis : this);
