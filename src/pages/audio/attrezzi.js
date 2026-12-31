// Gli attrezzi della pagina del lettore audio (#3492): menu, avvisi con «Annulla», appunti, file che escono, la pila
// dell'annulla e la decodifica. Nessuno sa cosa sta suonando.

(function (global) {
  'use strict';

  const L = global.SN_LETTORE_AUDIO;

  // ── menu ───────────────────────────────────────────────────────────────────
  // Le azioni a icone come il tasto destro di Filo; una scelta fra valori (le velocità, i segni) resta testo, perché il
  // testo è il dato.
  let elenco = null;
  function chiudi() {
    if (!elenco) return;
    const e = elenco;
    elenco = null;
    e.remove();
    document.removeEventListener('pointerdown', fuori, true);
    document.removeEventListener('keydown', tasti, true);
  }
  const fuori = (e) => { if (elenco && !elenco.contains(e.target)) chiudi(); };
  function tasti(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); chiudi(); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    e.stopPropagation();
    const v = [...elenco.children];
    const i = v.indexOf(document.activeElement);
    v[(i + (e.key === 'ArrowDown' ? 1 : -1) + v.length) % v.length].focus();
  }
  function menu(x, y, voci, nodo = null) {
    chiudi();
    if (!voci.length) return;
    if (!voci.some((v) => v.valore)) {
      const I = global.SN_MENU_ICONS;
      if (I && I.apriVoci && I.apriVoci({ x, y, voci, elemento: nodo })) return;
    }
    elenco = document.createElement('div');
    elenco.className = 'sn-select-pop au-menu';
    elenco.setAttribute('role', 'menu');
    for (const v of voci) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sn-select-option';
      b.setAttribute('role', v.valore && v.scelto !== undefined ? 'menuitemradio' : 'menuitem');
      if (v.scelto !== undefined) b.setAttribute('aria-checked', String(!!v.scelto));
      b.textContent = v.label;
      b.addEventListener('click', () => { chiudi(); v.onClick(); });
      elenco.appendChild(b);
    }
    document.body.appendChild(elenco);
    const r = elenco.getBoundingClientRect();
    elenco.style.left = `${Math.max(8, Math.min(x, innerWidth - r.width - 8))}px`;
    elenco.style.top = `${Math.max(8, Math.min(y, innerHeight - r.height - 8))}px`;
    document.addEventListener('pointerdown', fuori, true);
    document.addEventListener('keydown', tasti, true);
    (elenco.querySelector('[aria-checked="true"]') || elenco.firstChild).focus();
  }

  // ── avvisi e appunti ───────────────────────────────────────────────────────
  function avviso(testo, azione = null, opzioni = {}) {
    const P = global.SN_POPUP;
    if (P && P.showToast) P.showToast(testo, { ...opzioni, ...(azione ? { azione: { etichetta: azione.label, fa: azione.fn }, duration: 9000 } : {}) });
  }
  async function copia(testo, detto = 'Copiato') {
    try { await navigator.clipboard.writeText(testo); avviso(detto); } catch (_) { avviso('Non sono riuscito a copiare: riprova'); }
  }

  // ── la pila dell'annulla ───────────────────────────────────────────────────
  function pila() {
    let indietro = [];
    let avanti = [];
    return {
      // Ogni gesto si fa e si disfa con la stessa coppia: «Annulla» dell'avviso, Ctrl+Z e Filo passano da qui.
      fai(g) { g.fa(); indietro.push(g); avanti = []; return g; },
      annulla(g = null) {
        const x = g || indietro[indietro.length - 1];
        const i = indietro.lastIndexOf(x);
        if (i < 0) return false;
        indietro.splice(i, 1);
        avanti.push(x);
        x.disfa();
        return true;
      },
      rifai() { const x = avanti.pop(); if (!x) return false; x.fa(); indietro.push(x); return true; },
      ultimo: () => indietro[indietro.length - 1] || null,
      vuota() { indietro = []; avanti = []; },
    };
  }

  // ── suono ──────────────────────────────────────────────────────────────────
  // Sopra questi numeri i campioni non stanno in memoria: l'onda resta piatta e tutto il resto funziona.
  const ONDA_MAX_S = 3 * 3600;
  const ONDA_MAX_BYTE = 150 * 1024 * 1024;
  const RATE_ONDA = 8000;
  const CAMPIONI_MAX = 100e6;

  // Decodificare un'ora di audio costa secondi; l'inizio basta a dire se è musica, e si decodifica in un attimo.
  const LUNGO_S = 600;
  const ASSAGGIO_BYTE = 4 * 1024 * 1024;

  // Il main serve i byte solo a chi porta la sua chiave: la dà alla pagina insieme al file.
  let chiave = '';
  const usaChiave = (k) => { chiave = k || chiave; };
  const indirizzo = (id) => `filo://audio-file/${id}?k=${chiave}`;
  const troppo = ({ durata, peso }) => durata > ONDA_MAX_S || peso > ONDA_MAX_BYTE;
  const lungo = ({ durata, peso }) => durata > LUNGO_S || peso > 4 * ASSAGGIO_BYTE;

  const campioniDi = async (r, rate) => new OfflineAudioContext(1, 1, rate).decodeAudioData(await r.arrayBuffer());
  async function decodifica(id, rate) {
    const r = await fetch(indirizzo(id));
    if (!r.ok) throw new Error(`audio ${r.status}`);
    return campioniDi(r, rate);
  }

  /** Falso per una diretta: un audio del web che non dice quanto è lungo e non smette di arrivare. */
  async function finisce(id) {
    const r = await fetch(indirizzo(id));
    if (!r.ok || r.headers.get('content-length')) { r.body?.cancel().catch(() => {}); return true; }
    try { await L.byteDi(r); return true; } catch (e) { return !(e && e.diretta); }
  }

  /** Vero se il main ha rifiutato un audio che arrivava da un altro paese, per non chiederlo dalla connessione vera. */
  const altroPaese = async (id) => { try { const r = await fetch(indirizzo(id)); r.body?.cancel().catch(() => {}); return r.status === 451; } catch (_) { return false; } };

  /** «Musica o parlato» dai primi minuti. 'incerto' se il file non si legge a pezzi (un m4a con l'indice in fondo). */
  async function assaggia(id, { nome, etichette = {} }) {
    try {
      const r = await fetch(indirizzo(id), { headers: { Range: `bytes=0-${ASSAGGIO_BYTE - 1}` } });
      if (r.status !== 206) { r.body?.cancel().catch(() => {}); return 'incerto'; }
      const b = await campioniDi(r, RATE_ONDA);
      return L.musicaOParlato(canaliDi(b), b.sampleRate, { nome, ...etichette });
    } catch (_) { return 'incerto'; }
  }

  /** Falso solo se il file non si suona davvero: uno che non si decodifica intero può suonare lo stesso. */
  function siSuona(id) {
    return new Promise((ok) => {
      const a = new Audio();
      const fine = (x) => { clearTimeout(tempo); a.removeAttribute('src'); ok(x); };
      const tempo = setTimeout(() => fine(true), 8000);
      a.preload = 'metadata';
      a.addEventListener('loadedmetadata', () => fine(true), { once: true });
      a.addEventListener('error', () => fine(false), { once: true });
      a.src = indirizzo(id);
    });
  }
  const canaliDi = (b) => Array.from({ length: Math.min(2, b.numberOfChannels) }, (_, i) => b.getChannelData(i));

  /** Onda e «musica o parlato» di un file: ciò che la pagina prepara appena lo apre, e per il brano dopo. */
  async function ascolta(id, { nome, etichette = {} }) {
    const b = await decodifica(id, RATE_ONDA);
    const canali = canaliDi(b);
    const o = L.ondaDi(canali, b.sampleRate);
    return { onda: o, durata: b.duration, tipo: L.musicaOParlato(canali, b.sampleRate, { nome, ...etichette }) };
  }

  /** Il WAV di un pezzo, alla qualità migliore che sta in memoria. */
  async function wavDi(id, durata, da, a) {
    const rate = [48000, 32000, 24000, 16000, RATE_ONDA].find((r) => r * durata * 2 <= CAMPIONI_MAX) || RATE_ONDA;
    const b = await decodifica(id, rate);
    return new Blob([L.wav(canaliDi(b), b.sampleRate, da, a)], { type: 'audio/wav' });
  }

  const inBase64 = (u) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  const daBase64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));

  function scarica(blob, nome) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = nome;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  global.SN_AUDIO_ATTREZZI = { menu, chiudiMenu: chiudi, avviso, copia, pila, indirizzo, usaChiave, finisce, altroPaese, troppo, lungo, assaggia, siSuona, ascolta, wavDi, inBase64, daBase64, scarica };
})(window);
