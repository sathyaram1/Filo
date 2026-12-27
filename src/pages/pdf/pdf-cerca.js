// Il testo del documento e la sua ricerca (#3490): l'indice si fa in sottofondo appena si vede la prima pagina, e l'elenco
// dei risultati cresce mentre si cerca. Da qui escono anche i titoli, per i PDF che non hanno un indice loro.

(function (global) {
  'use strict';

  const T = global.SN_TESTO_PDF;
  // Quante righe si disegnano per volta: le altre arrivano scorrendo, un elenco di migliaia non ferma la pagina.
  const RIGHE = 150;
  const el = (tag, classe, testo) => { const e = document.createElement(tag); if (classe) e.className = classe; if (testo !== undefined) e.textContent = testo; return e; };

  // opts: { foglio (SN_PDF_FOGLIO.crea), citazione(p, testo) → { titolo, testo, piano, html }, trascina(e, cosa), menuPunto(e, p, da, testo) }
  function crea(opts) {
    const F = opts.foglio;
    const testi = [];
    const normali = [];
    const titoli = [];
    let letti = 0;
    let totale = 0;
    let finito = null;
    const attese = new Set();
    let priorita = 0;

    // ── l'indice ──
    function indicizza() {
      if (finito) return finito;
      totale = F.quante();
      finito = (async () => {
        const ordine = Array.from({ length: totale }, (_, i) => i + 1);
        const lavora = async () => {
          for (;;) {
            // Chi sta cercando aspetta dalla pagina che guarda in avanti.
            if (priorita) { const da = priorita; priorita = 0; ordine.sort((a, b) => ((a - da + totale) % totale) - ((b - da + totale) % totale)); }
            const n = ordine.shift();
            if (!n) return;
            try {
              const t = await F.testoDi(n);
              testi[n - 1] = t.testo;
              titoli[n - 1] = righeGrandi(t.pezzi);
            } catch (_) { testi[n - 1] = ''; titoli[n - 1] = []; }
            normali[n - 1] = T.normalizza(testi[n - 1]);
            letti += 1;
            for (const f of attese) f(n);
            // Un respiro ogni tanto: chi scorre intanto non deve sentirlo.
            if (letti % 8 === 0) await new Promise((ok) => setTimeout(ok, 0));
          }
        };
        await Promise.all([lavora(), lavora(), lavora(), lavora()]);
        return testi;
      })();
      return finito;
    }

    // Le righe scritte più grandi: { testo, alto, da }, con quanto testo c'è a ogni altezza per sapere qual è il corpo.
    function righeGrandi(pezzi) {
      const out = [];
      let riga = null;
      let i = 0;
      for (const p of pezzi) {
        const alto = Math.round((p.height || 0) * 2) / 2;
        if (p.str.trim()) {
          if (riga && riga.alto === alto) riga.testo += p.str;
          else { if (riga) out.push(riga); riga = { testo: p.str, alto, da: i }; }
        } else if (riga) riga.testo += ' ';
        i += p.str.length + (p.hasEOL ? 1 : 0);
        if (p.hasEOL && riga) riga.testo += ' ';
      }
      if (riga) out.push(riga);
      return out;
    }

    // L'indice di un documento che non ne ha uno: i titoli si riconoscono perché sono più grandi del testo.
    async function titoliDelDocumento() {
      await indicizza();
      const quanto = new Map();
      for (const l of titoli) for (const r of l) quanto.set(r.alto, (quanto.get(r.alto) || 0) + r.testo.length);
      const corpo = [...quanto].sort((a, b) => b[1] - a[1])[0];
      if (!corpo) return [];
      const voci = [];
      titoli.forEach((l, i) => l.forEach((r) => {
        const testo = r.testo.replace(/\s+/g, ' ').trim();
        if (r.alto >= corpo[0] * 1.15 && testo.length > 2 && testo.length < 140 && /\p{L}{2}/u.test(testo)) voci.push({ testo, alto: r.alto, p: i + 1, da: r.da });
      }));
      const misure = [...new Set(voci.map((v) => v.alto))].sort((a, b) => b - a).slice(0, 3);
      return voci.filter((v) => misure.includes(v.alto)).map((v) => ({ testo: v.testo, livello: misure.indexOf(v.alto), p: v.p, da: v.da }));
    }

    // ── l'elenco dei risultati ──
    const nodo = el('div', 'pdf-elenco pdf-cerca');
    const testa = el('div', 'pdf-cerca-testa');
    const campo = el('input', 'pdf-cerca-campo');
    campo.type = 'text';
    campo.placeholder = 'Cerca nel documento';
    campo.setAttribute('aria-label', 'Cerca nel documento');
    campo.spellcheck = false;
    const conto = el('div', 'pdf-cerca-conto');
    conto.setAttribute('role', 'status');
    testa.append(campo, conto);
    const lista = el('div', 'pdf-lista');
    nodo.append(testa, lista);

    let risultati = [];
    let cosa = '';
    let scelto = -1;
    let disegnati = 0;
    let partenza = null;
    let giro = 0;

    // In una scansione la parola si vede e non si trova: «nessun risultato» da solo direbbe che non c'è.
    function nessuno() {
      const mute = normali.filter((x) => !x.testo).length;
      if (mute === totale) return 'Le pagine sono immagini: non c\'è testo da cercare';
      return mute ? `Nessun risultato. ${mute === 1 ? 'Una pagina non ha' : `${mute.toLocaleString('it-IT', { useGrouping: true })} pagine non hanno`} testo da cercare` : 'Nessun risultato';
    }
    function scriviConto() {
      const n = risultati.length;
      if (!cosa) { conto.textContent = ''; return; }
      const parte = letti < totale ? `cercate ${letti} pagine su ${totale}` : '';
      const quanti = n ? `${scelto >= 0 ? `${scelto + 1} di ` : ''}${n.toLocaleString('it-IT', { useGrouping: true })}` : letti < totale ? '' : nessuno();
      conto.textContent = [quanti, parte].filter(Boolean).join(', ');
    }
    function rigaDi(r, i) {
      const b = el('button', 'pdf-voce pdf-risultato');
      b.type = 'button';
      b.draggable = true;
      b.dataset.i = i;
      const { prima, qui, dopo } = T.rigaAttorno(testi[r.p - 1], r.da, r.a);
      const t = el('span', 'pdf-voce-testo');
      t.append(prima, el('mark', '', qui), dopo);
      b.append(t, el('span', 'pdf-voce-pagina', opts.numero(r.p)));
      return b;
    }
    function disegnaAltre(fino = disegnati + RIGHE) {
      const f = document.createDocumentFragment();
      for (; disegnati < Math.min(fino, risultati.length); disegnati++) f.append(rigaDi(risultati[disegnati], disegnati));
      lista.append(f);
    }
    lista.addEventListener('scroll', () => { if (lista.scrollTop + lista.clientHeight > lista.scrollHeight - 300) disegnaAltre(); }, { passive: true });

    // Le pagine già lette si cercano subito; le altre appena arrivano, senza spostare le righe che si stanno guardando.
    let nuove = [];
    let ridisegna = 0;
    function cercaIn(n) {
      const p = normali[n - 1];
      return p ? T.trova(p, cosa).map((r) => ({ p: n, ...r })) : [];
    }
    function aggiungi(n) {
      if (!cosa) return;
      nuove.push(...cercaIn(n));
      if (!ridisegna) ridisegna = setTimeout(() => { ridisegna = 0; unisci(); }, 60);
    }
    function unisci() {
      if (nuove.length) {
        const attuale = risultati[scelto];
        risultati = [...risultati, ...nuove].sort((a, b) => a.p - b.p || a.da - b.da);
        nuove = [];
        scelto = attuale ? risultati.indexOf(attuale) : -1;
        const alto = lista.scrollTop;
        const quante = Math.max(RIGHE, disegnati);
        lista.replaceChildren();
        disegnati = 0;
        disegnaAltre(quante);
        lista.scrollTop = alto;
        if (scelto < 0 && !attuale) vicino();
        else segnaScelto(false);
        evidenzia();
      }
      scriviConto();
    }
    attese.add(aggiungi);

    let batte = 0;
    function cerca(v) {
      const k = T.chiave(v);
      if (k === cosa) return;
      cosa = k;
      const mio = ++giro;
      nuove = [];
      scelto = -1;
      risultati = [];
      if (cosa) for (let n = 1; n <= totale; n++) risultati.push(...cercaIn(n));
      if (mio !== giro) return;
      lista.replaceChildren();
      disegnati = 0;
      lista.scrollTop = 0;
      disegnaAltre();
      if (letti < totale) priorita = F.corrente();
      evidenzia();
      if (cosa) vicino(); else if (partenza) { F.mettiti(partenza); scriviConto(); }
      if (!cosa) scriviConto();
    }
    campo.addEventListener('input', () => { clearTimeout(batte); batte = setTimeout(() => cerca(campo.value), 80); });

    // Il primo risultato da dove si stava leggendo, non il primo del libro.
    function vicino() {
      if (!risultati.length) { scriviConto(); return; }
      const p = partenza ? partenza.p : F.corrente();
      const i = risultati.findIndex((r) => r.p >= p);
      vai(i < 0 ? 0 : i, { salto: false });
    }
    function segnaScelto(scorri = true) {
      for (const x of lista.querySelectorAll('.pdf-scelto')) x.classList.remove('pdf-scelto');
      if (scelto >= disegnati) disegnaAltre(scelto + 20);
      const b = lista.children[scelto];
      if (b) { b.classList.add('pdf-scelto'); if (scorri) b.scrollIntoView({ block: 'nearest' }); }
    }
    async function vai(i, { salto = false } = {}) {
      if (!risultati.length) return;
      scelto = (i + risultati.length) % risultati.length;
      segnaScelto();
      scriviConto();
      const r = risultati[scelto];
      const dove = await F.vaiA(r.p, r.da, r.a, { salto });
      if (risultati[scelto] === r) F.segna('pdf-trovato', [dove]);
    }

    // Tutti i risultati delle pagine disegnate, più quello scelto in un colore pieno.
    async function evidenzia() {
      const mio = giro;
      const visti = [];
      if (cosa && aperta) for (const v of document.querySelectorAll('.page .textLayer')) {
        const n = Number(v.closest('.page').dataset.pageNumber);
        for (const r of risultati.filter((x) => x.p === n)) visti.push(await F.intervallo(n, r.da, r.a));
      }
      if (mio !== giro) return;
      F.segna('pdf-trovati', visti);
      if (!cosa || !aperta) F.segna('pdf-trovato', []);
    }

    campo.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        clearTimeout(batte);
        const k = T.chiave(campo.value);
        if (k !== cosa) { cerca(campo.value); return; }
        vai(scelto + (e.key === 'ArrowUp' || (e.key === 'Enter' && e.shiftKey) ? -1 : 1));
      }
    });
    lista.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      vai(scelto + (e.key === 'ArrowUp' ? -1 : 1)).then(() => {});
      const b = lista.children[scelto];
      if (b) b.focus({ preventScroll: true });
    });
    const risultatoDi = (e) => { const b = e.target.closest && e.target.closest('.pdf-risultato'); return b ? risultati[Number(b.dataset.i)] : null; };
    lista.addEventListener('click', (e) => { const b = e.target.closest('.pdf-risultato'); if (b) vai(Number(b.dataset.i)); });
    const fraseDi = (r) => { const x = T.rigaAttorno(testi[r.p - 1], r.da, r.a, 160); return `${x.prima}${x.qui}${x.dopo}`; };
    lista.addEventListener('dragstart', (e) => { const r = risultatoDi(e); if (r) opts.trascina(e, opts.citazione(r.p, fraseDi(r), T.rigaAttorno(testi[r.p - 1], r.da, r.a, 0).qui)); });
    lista.addEventListener('contextmenu', (e) => { const r = risultatoDi(e); if (r) { e.preventDefault(); opts.menuPunto(e, r.p, fraseDi(r), e.target.closest('.pdf-risultato')); } });

    let aperta = false;
    function apri(testo = '') {
      if (!aperta) partenza = F.posto();
      aperta = true;
      if (testo) { campo.value = testo; cerca(testo); }
      else if (cosa) evidenzia();
      // Subito, non al prossimo giro: chi scrive senza pausa dopo la scorciatoia perderebbe le prime lettere.
      campo.focus({ preventScroll: true });
      campo.select();
    }
    // Esc riporta al punto di prima; chi ha chiuso in un altro modo resta su ciò che ha trovato.
    function chiudi({ torna = false } = {}) {
      if (!aperta) return;
      aperta = false;
      evidenzia();
      F.segna('pdf-trovato', []);
      if (torna && partenza) F.mettiti(partenza);
      partenza = null;
    }

    F.bus.on('textlayerrendered', () => { if (aperta && cosa) setTimeout(evidenzia, 0); });

    // Quanti sono in tutto il documento, finito di leggerlo.
    const quanti = async () => { await indicizza(); return risultati.length + nuove.length; };

    return { nodo, campo, indicizza, quanti, apri, chiudi,aperta: () => aperta, testi, normali, titoliDelDocumento, letto: () => totale > 0 && letti >= totale };
  }

  global.SN_PDF_CERCA = { crea };
})(window);
