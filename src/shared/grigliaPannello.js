// La griglia di app dentro la barra destra (#4298): celle e widget, trascinamenti, riga col nome, elenco di tutte le app.
// Non sa di che pagina è: le app le dà chi la usa, i posti li calcola grigliaApp.js, bordo e lucchetto li tiene
// pannelloDestro.js. Regole: patterns/globale-nella-barra-contestuale-nel-tasto-destro.md

(function (global) {
  'use strict';

  // Cella e distanza: lo stile le riceve da qui.
  const CELLA = 76;
  const GAP = 8;
  const PASSO = CELLA + GAP;
  const LARGHEZZA = CELLA * 3 + GAP * 2 + 32;
  const SOGLIA_TRASCINA = 5;
  const ENTRA_MS = 260;

  const G = () => global.SN_GRIGLIA_APP;
  const P = () => global.SN_PANNELLI_APP;
  const nodo = (tag, classe, testo) => { const n = document.createElement(tag); if (classe) n.className = classe; if (testo) n.textContent = testo; return n; };
  const scrive = (t) => !!(t && t.nodeType === 1 && t.closest('input:not([type="range"]):not([type="checkbox"]), textarea'));
  const moto = () => { const v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sn-motion')); return Number.isFinite(v) ? v : 1; };

  // opts: { pannello (dove sta), app, definizione(id) → com'è fatta, o null,
  //         mossa(m) → promessa (pannelliApp.js § mossaGriglia), bloccato(), blocca(si), preferenze(), tieni() (la barra resta
  //         aperta anche se il puntatore è altrove), cambiata() (elenco o pagina aperti o chiusi), chiudi(),
  //         menu: { apri, aperto, icona }, avviso(testo, { azione }), lasciata?(id, x, y) → vero se l'ha presa un altro }
  // Una definizione: { icona, nome?() (cosa dice la riga), usa?(), premi?(si), acceso?(), spento?() (perché adesso non va),
  //         manca?() (perché qui non può andare: fuori dall'elenco), voci?() → righe del menu, vociDaSpento?() → voci,
  //         apre? (il clic apre la pagina anche dal widget), disegna?(host, misura | 'pagina', aiuti) → come si aggiorna }:
  //         con `disegna` l'app ha una pagina sua.
  // Un'app che si apre nella pagina e non nella barra (Gestione, #4302) ha `fuori`: la disegna `disegna` a ogni misura e il
  //         clic chiama `usa`. `titolo?()`: il nome di un'app che il catalogo non conosce; `conto?()`: il suo numero nell'elenco.
  // In più opts.elenco, per l'elenco di tutte le app: { testa?, coda?: nodi di chi la usa, altre?() → voci fuori dal catalogo }.
  function crea(opts) {
    const { pannello, menu } = opts;
    const extra = opts.elenco || {};
    const cat = P().catalogo(opts.app);
    let posti = [];
    let elenco = false;
    let pagina = null;
    let presa = null;
    let saltaClic = false;
    let sopra = null;
    const nodi = new Map();

    const corpo = nodo('div', 'gp-corpo');
    const griglia = nodo('div', 'gp-griglia');
    griglia.style.setProperty('--gp-cella', `${CELLA}px`);
    griglia.style.setProperty('--gp-distanza', `${GAP}px`);
    griglia.setAttribute('role', 'group');
    griglia.setAttribute('aria-label', cat.etichetta);
    const mira = nodo('div', 'gp-mira');
    mira.hidden = true;
    const foglio = nodo('div', 'gp-pagina');
    foglio.hidden = true;
    corpo.append(griglia, foglio);
    const piede = nodo('div', 'gp-piede');
    const lucchetto = nodo('button', 'gp-tasto gp-lucchetto');
    const nomeEl = nodo('div', 'gp-nome');
    const nomeTesto = nomeEl.appendChild(nodo('span'));
    nomeEl.setAttribute('aria-live', 'polite');
    const piu = nodo('button', 'gp-tasto gp-piu');
    for (const b of [lucchetto, piu]) { b.type = 'button'; b.dataset.tip = ''; }
    piede.append(lucchetto, nomeEl, piu);
    pannello.append(corpo, piede);
    const elencoEl = nodo('section', 'gp-elenco');
    elencoEl.hidden = true;
    elencoEl.setAttribute('aria-label', 'Tutte le app');
    document.body.appendChild(elencoEl);
    elencoEl.addEventListener('mousedown', (e) => { if (!scrive(e.target)) e.preventDefault(); });

    const def = (id) => opts.definizione(id);
    const nomeDi = (id) => { const d = def(id); return (d && d.titolo && d.titolo()) || P().nome(opts.app, id); };
    const perche = (d) => (d.manca && d.manca()) || (d.spento && d.spento()) || '';
    const inGriglia = (id) => posti.some((p) => p.id === id);

    // ── la riga col nome: ciò che sta sotto il puntatore, o sotto la tastiera ──
    function dici() { const t = sopra ? sopra.testo() : ''; if (nomeTesto.textContent !== t) nomeTesto.textContent = t; }
    function nomina(el, testo) {
      const io = { testo };
      // Accorciato coi puntini, l'intero si legge nel riquadro accanto al puntatore.
      const si = () => { sopra = io; dici(); el.dataset.tip = nomeTesto.scrollHeight > nomeTesto.clientHeight + 1 ? testo() : ''; };
      const no = () => { if (sopra === io) { sopra = null; dici(); } };
      el.addEventListener('pointerenter', si);
      el.addEventListener('pointerleave', no);
      el.addEventListener('focusin', (e) => { if (e.target === el || !el.matches('.gp-app')) si(); });
      el.addEventListener('focusout', no);
    }
    const etichettaDi = (id) => {
      const d = def(id);
      const motivo = perche(d);
      if (motivo) return `${nomeDi(id)}: ${motivo}`;
      return (d.nome && d.nome()) || nomeDi(id);
    };

    // ── usare un'app ──
    function usa(id, daFuori = false) {
      const d = def(id);
      if (!d || perche(d)) return;
      if (d.disegna && !d.fuori) { apriPagina(id); if (daFuori) opts.tieni(); return; }
      if (d.usa) d.usa();
      aggiorna();
    }

    // ── il menu del tasto destro: prima le opzioni dell'app, poi il suo posto ──
    function apriMenu(el, righe, e) {
      const r = el.getBoundingClientRect();
      const dentro = pannello.contains(el);
      menu.apri({ x: dentro ? r.left - 8 : (e ? e.clientX : r.left), y: dentro ? r.top : (e ? e.clientY : r.bottom), sinistra: dentro, righe });
    }
    function vociPosto(id) {
      const p = posti.find((x) => x.id === id);
      if (!p) return [{ nome: 'Metti nella barra', icona: 'piu', fa: () => mossa({ op: 'posa', id }) }];
      const voci = [];
      for (const [verso, nome, icona] of [['prima', 'Sposta prima', 'spostaPrima'], ['dopo', 'Sposta dopo', 'spostaDopo']]) {
        if (G().cellaNelVerso(posti, id, verso) !== null) voci.push({ nome, icona, fa: () => mossa({ op: 'sposta', id, verso }) });
      }
      for (const [w, h] of P().misure(opts.app, id)) {
        if (w === p.w && h === p.h) continue;
        const grande = w * h > p.w * p.h;
        voci.push({ nome: grande ? 'Più grande' : 'Più piccola', icona: grande ? 'piuGrande' : 'piuPiccola', fa: () => mossa({ op: 'misura', id, misura: [w, h] }) });
      }
      voci.push({ nome: 'Togli dalla barra', icona: 'viaDallaColonna', fa: () => togli(id) });
      return voci;
    }
    const righeDi = (id) => {
      const d = def(id);
      const sue = perche(d) ? (d.vociDaSpento ? [d.vociDaSpento()] : []) : d.voci ? d.voci() : [];
      return [...sue, vociPosto(id)];
    };
    // Ciò che serve ai pezzi dentro un'app: il nome nella riga, il loro menu (col posto dell'app in fondo), la riga da rifare.
    const aiuti = (id) => ({ nomina, dici, destro: (el, righe) => destro(el, () => [...righe(), vociPosto(id)]) });
    const daCapo = () => ({ nome: 'Rimetti la barra com\'era all\'inizio', icona: 'rimetti', fa: rimetti });
    const destro = (el, righe) => el.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); apriMenu(el, righe(), e); });

    // ── le mosse ──
    const copiaPosti = () => posti.map((p) => ({ ...p }));
    function mossa(m) { return opts.mossa(m); }
    async function togli(id) {
      const prima = copiaPosti();
      const r = await mossa({ op: 'togli', id });
      if (!r || !r.ok) return;
      const dopo = JSON.stringify(posti);
      const era = prima.find((p) => p.id === id);
      // Cambiata nel frattempo, la barra non torna tutta indietro: rientra solo lei.
      opts.avviso(`«${nomeDi(id)}» non è più nella barra`, { azione: { etichetta: 'Rimetti', fa: () => {
        if (JSON.stringify(posti) === dopo) mossa({ op: 'disponi', griglia: prima });
        else if (!inGriglia(id)) mossa({ op: 'posa', id, cella: era.c, misura: [era.w, era.h] });
      } } });
    }
    async function rimetti() {
      const prima = copiaPosti();
      const r = await mossa({ op: 'rimetti' });
      if (r && r.ok && r.cambiato) opts.avviso('La barra è com\'era all\'inizio', { azione: { etichetta: 'Annulla', fa: () => mossa({ op: 'disponi', griglia: prima }) } });
    }

    // ── i nodi: chi resta è lo stesso, così un cursore in mano non si stacca ──
    function crea1(p) {
      const d = def(p.id);
      const largo = p.w * p.h > 1;
      const n = nodo(largo && !d.apre ? 'div' : 'button', `gp-app${largo ? ' gp-widget' : ''}`);
      n.dataset.id = p.id;
      n.dataset.tip = '';
      let agg = null;
      if (largo || d.fuori) {
        n.dataset.misura = `${p.w}x${p.h}`;
        agg = d.disegna(n, `${p.w}x${p.h}`, aiuti(p.id));
      } else n.innerHTML = menu.icona(d.icona, 26);
      if (n.tagName === 'DIV') {
        n.setAttribute('role', 'group');
        n.tabIndex = 0;
        // Dentro ci sono cose che si premono da sé (una barra, un campo): il resto del riquadro apre l'app.
        if (d.fuori) {
          n.classList.add('gp-apre');
          n.addEventListener('click', (e) => { if (!saltaClic && !e.target.closest('button, input, .gp-angolo')) usa(p.id); });
        }
      } else {
        n.type = 'button';
        n.addEventListener('click', () => { if (!saltaClic && !d.premi) usa(p.id); });
      }
      if (d.premi && !largo) {
        n.addEventListener('pointerdown', (e) => { if (e.button === 0 && !perche(d)) { d.premi(true); document.addEventListener('pointerup', () => d.premi(false), { once: true, capture: true }); } });
        n.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.repeat) d.premi(true); });
        n.addEventListener('keyup', () => d.premi(false));
      }
      nomina(n, () => etichettaDi(p.id));
      destro(n, () => righeDi(p.id));
      n.addEventListener('pointerdown', (e) => iniziaPresa(e, p.id, n, 'griglia'));
      if (P().misure(opts.app, p.id).length > 1) n.appendChild(angolo(p.id, n));
      return { n, agg, misura: `${p.w}x${p.h}` };
    }
    function disegna(nuovi) {
      posti = nuovi.filter((p) => def(p.id));
      const prima = new Map([...nodi].map(([id, v]) => [id, v.n.getBoundingClientRect()]));
      const scorre = corpo.scrollTop;
      for (const [id, v] of nodi) {
        const p = posti.find((x) => x.id === id);
        if (!p || v.misura !== `${p.w}x${p.h}`) { v.n.remove(); nodi.delete(id); }
      }
      posti.forEach((p, i) => {
        if (!nodi.has(p.id)) nodi.set(p.id, crea1(p));
        const { n } = nodi.get(p.id);
        n.style.gridColumn = `${G().colonna(p.c) + 1} / span ${p.w}`;
        n.style.gridRow = `${G().riga(p.c) + 1} / span ${p.h}`;
        if (griglia.children[i] !== n) griglia.insertBefore(n, griglia.children[i] || null);
      });
      griglia.appendChild(mira);
      corpo.scrollTop = scorre;
      // Ognuna va al suo posto scivolando da dove era.
      const durata = ENTRA_MS * moto();
      if (durata > 20 && griglia.getClientRects().length) {
        for (const [id, v] of nodi) {
          const a = prima.get(id);
          const b = v.n.getBoundingClientRect();
          if (a && a.width && (a.left !== b.left || a.top !== b.top)) v.n.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)` }, { transform: 'none' }], { duration: durata, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' });
        }
      }
      if (elenco) disegnaElenco();
      aggiorna();
    }
    function aggiorna() {
      for (const [id, v] of nodi) {
        const d = def(id);
        const no = !!perche(d);
        v.n.classList.toggle('gp-spenta', no);
        v.n.setAttribute('aria-disabled', String(no));
        v.n.setAttribute('aria-label', etichettaDi(id));
        const acceso = !no && !!(d.acceso && d.acceso());
        v.n.classList.toggle('gp-accesa', acceso);
        if (d.acceso) v.n.setAttribute('aria-pressed', String(acceso));
        if (v.agg) v.agg();
      }
      if (pagina) { if (perche(def(pagina.id))) chiudiPagina(); else if (pagina.agg) pagina.agg(); }
      if (elenco) disegnaElenco();
      dici();
    }

    // ── trascinare: un clic che si muove di poco resta un clic ──
    // Le misure dello schermo, che col testo ingrandito non sono i px dello stile.
    function dove(x, y) {
      const r = griglia.getBoundingClientRect();
      const k = (r.width || 1) / (PASSO * 3 - GAP);
      return { x: (x - r.left) / k, y: (y - r.top) / k, k };
    }
    function mostraMira(c, w, h) {
      mira.hidden = false;
      Object.assign(mira.style, { left: `${G().colonna(c) * PASSO}px`, top: `${G().riga(c) * PASSO}px`, width: `${w * PASSO - GAP}px`, height: `${h * PASSO - GAP}px` });
    }
    function iniziaPresa(e, id, n, da) {
      if (e.button !== 0 || presa || e.target.closest('input, textarea, select, .gp-angolo')) return;
      const p = posti.find((x) => x.id === id);
      const mio = da === 'griglia' ? dove(e.clientX, e.clientY) : null;
      const [w, h] = p ? [p.w, p.h] : P().misure(opts.app, id)[0];
      presa = {
        id, n, da, w, h, x0: e.clientX, y0: e.clientY, fantasma: null, cella: null, su: '',
        // La cella dell'app che ha in mano: un widget si posa da dove lo si è preso, non dal suo angolo.
        dx: mio && p ? Math.floor(mio.x / PASSO) - G().colonna(p.c) : 0, dy: mio && p ? Math.floor(mio.y / PASSO) - G().riga(p.c) : 0,
      };
      document.addEventListener('pointermove', muoviPresa, true);
      document.addEventListener('pointerup', finePresa, true);
      document.addEventListener('pointercancel', finePresa, true);
    }
    function muoviPresa(e) {
      const t = presa;
      if (!t) return;
      if (!t.fantasma) {
        if (Math.hypot(e.clientX - t.x0, e.clientY - t.y0) < SOGLIA_TRASCINA) return;
        t.fantasma = nodo('div', 'gp-fantasma');
        t.fantasma.innerHTML = menu.icona(def(t.id).icona, 26);
        document.body.appendChild(t.fantasma);
        global.SN_PUNTI_FINESTRA.annulla(t.fantasma);
        t.n.classList.add('gp-in-volo');
        document.documentElement.classList.add('gp-trascina');
        if (pagina) chiudiPagina();
      }
      t.fantasma.style.left = `${e.clientX - 28}px`;
      t.fantasma.style.top = `${e.clientY - 28}px`;
      const sotto = document.elementFromPoint(e.clientX, e.clientY);
      t.su = ''; t.cella = null;
      if (sotto && piu.contains(sotto)) t.su = 'piu';
      else if (sotto && pannello.contains(sotto) && !piede.contains(sotto)) {
        const r = corpo.getBoundingClientRect();
        if (e.clientY < r.top + 24) corpo.scrollTop -= 10; else if (e.clientY > r.bottom - 24) corpo.scrollTop += 10;
        const q = dove(e.clientX, e.clientY);
        const righe = Math.max(0, ...posti.map((p) => G().riga(p.c) + p.h));
        const col = Math.max(0, Math.min(G().COLONNE - t.w, Math.floor(q.x / PASSO) - t.dx));
        const rig = Math.max(0, Math.min(righe, Math.floor(q.y / PASSO) - t.dy));
        t.cella = rig * G().COLONNE + col;
      }
      piu.classList.toggle('gp-sotto', t.su === 'piu' && inGriglia(t.id));
      if (t.cella === null) mira.hidden = true; else mostraMira(t.cella, t.w, t.h);
    }
    function finePresa(e) {
      const t = presa;
      presa = null;
      document.removeEventListener('pointermove', muoviPresa, true);
      document.removeEventListener('pointerup', finePresa, true);
      document.removeEventListener('pointercancel', finePresa, true);
      if (!t || !t.fantasma) return;
      t.fantasma.remove();
      t.n.classList.remove('gp-in-volo');
      document.documentElement.classList.remove('gp-trascina');
      piu.classList.remove('gp-sotto');
      mira.hidden = true;
      // Il clic che segue il rilascio non usa l'app appena spostata.
      saltaClic = true;
      setTimeout(() => { saltaClic = false; }, 0);
      if (e.type === 'pointercancel') return;
      if (t.su === 'piu') { if (inGriglia(t.id)) togli(t.id); } else if (t.cella !== null) mossa({ op: 'posa', id: t.id, cella: t.cella });
      else if (opts.lasciata) opts.lasciata(t.id, e.clientX, e.clientY);
      opts.cambiata();
    }

    // Vale anche per ciò che sta dentro un widget, che ha i suoi clic (una miniatura).
    griglia.addEventListener('click', (e) => { if (saltaClic) { e.preventDefault(); e.stopPropagation(); } }, true);

    // L'angolo di un'app che ha più di una misura: trascinato la sceglie, un clic passa all'altra.
    function angolo(id, n) {
      const a = nodo('span', 'gp-angolo');
      a.addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); });
      a.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        e.stopPropagation();
        e.preventDefault();
        const p = posti.find((x) => x.id === id);
        const misure = P().misure(opts.app, id);
        const [x0, y0] = [e.clientX, e.clientY];
        let scelta = null;
        const muovi = (ev) => {
          if (!scelta && Math.hypot(ev.clientX - x0, ev.clientY - y0) < SOGLIA_TRASCINA) return;
          const r = n.getBoundingClientRect();
          const { k } = dove(0, 0);
          const [w, h] = [(ev.clientX - r.left) / k / PASSO, (ev.clientY - r.top) / k / PASSO];
          scelta = misure.slice().sort((a1, b1) => Math.hypot(a1[0] - w, a1[1] - h) - Math.hypot(b1[0] - w, b1[1] - h))[0];
          mostraMira(G().dentro(p.c, scelta[0]), scelta[0], scelta[1]);
        };
        const fine = (ev) => {
          document.removeEventListener('pointermove', muovi, true);
          document.removeEventListener('pointerup', fine, true);
          document.removeEventListener('pointercancel', fine, true);
          mira.hidden = true;
          if (ev.type === 'pointercancel') return;
          mossa({ op: 'misura', id, misura: scelta || misure.find((m) => m[0] !== p.w || m[1] !== p.h) });
        };
        document.addEventListener('pointermove', muovi, true);
        document.addEventListener('pointerup', fine, true);
        document.addEventListener('pointercancel', fine, true);
      });
      return a;
    }

    // ── un'app aperta nella barra, al posto della griglia ──
    function apriPagina(id) {
      if (pagina && pagina.id === id) return;
      if (elenco) mostraElenco(false);
      chiudiPagina(true);
      const torna = nodo('button', 'gp-torna');
      torna.type = 'button';
      torna.innerHTML = menu.icona('back', 18);
      torna.appendChild(nodo('span', '', nomeDi(id)));
      torna.addEventListener('click', () => chiudiPagina());
      torna.addEventListener('pointerdown', (e) => iniziaPresa(e, id, torna, 'pagina'));
      destro(torna, () => [vociPosto(id)]);
      const host = nodo('div', 'gp-pagina-corpo');
      foglio.append(torna, host);
      pagina = { id, agg: def(id).disegna(host, 'pagina', aiuti(id)) };
      griglia.hidden = true;
      foglio.hidden = false;
      if (pagina.agg) pagina.agg();
      sopra = null;
      dici();
      opts.cambiata();
    }
    function chiudiPagina(muta = false) {
      if (!pagina) return;
      const { id } = pagina;
      const conTasti = foglio.contains(document.activeElement);
      pagina = null;
      foglio.replaceChildren();
      foglio.hidden = true;
      griglia.hidden = false;
      if (conTasti && nodi.has(id)) nodi.get(id).n.focus();
      if (!muta) { aggiorna(); opts.cambiata(); }
    }

    // ── l'elenco di tutte le app, al posto di ciò che c'è nella pagina ──
    function mostraElenco(si = true) {
      if (elenco === !!si) return;
      elenco = !!si;
      if (elenco) chiudiPagina(true);
      elencoEl.hidden = !elenco;
      document.documentElement.classList.toggle('gp-con-elenco', elenco);
      if (elenco) { disegnaElenco(); elencoEl.scrollTop = 0; } else elencoEl.replaceChildren();
      disegnaPiede();
      opts.cambiata();
    }
    function disegnaElenco() {
      const voci = [...(extra.altre ? extra.altre() : []), ...cat.elementi].filter((e) => def(e.id) && !(def(e.id).manca && def(e.id).manca()));
      const firma = JSON.stringify(voci.map((e) => [e.id, e.nome]));
      if (elencoEl.dataset.chi !== firma || !elencoEl.firstChild) {
        elencoEl.dataset.chi = firma;
        // Testa e coda restano nel documento: chi sta scrivendo nel campo non perde il cursore.
        for (const n of [...elencoEl.children]) if (n !== extra.testa && n !== extra.coda) n.remove();
        if (extra.testa && !extra.testa.isConnected) elencoEl.prepend(extra.testa);
        if (extra.coda && !extra.coda.isConnected) elencoEl.append(extra.coda);
        const gruppi = Object.entries(cat.gruppi).map(([g, titolo]) => {
          const sue = voci.filter((e) => e.gruppo === g);
          if (!sue.length) return '';
          const s = nodo('div', 'gp-gruppo');
          s.appendChild(nodo('h2', 'gp-gruppo-nome', titolo));
          const righe = nodo('div', 'gp-voci');
          for (const e of sue) {
            const b = nodo('button', 'gp-voce');
            b.type = 'button';
            b.dataset.id = e.id;
            b.innerHTML = `<span class="gp-voce-icona">${menu.icona(def(e.id).icona, 22)}</span><span class="gp-voce-nome"></span><span class="gp-voce-conto"></span><span class="gp-voce-segno">${menu.icona('spunta', 14)}</span>`;
            b.querySelector('.gp-voce-nome').textContent = e.nome;
            b.addEventListener('click', () => { if (saltaClic || perche(def(e.id))) return; mostraElenco(false); usa(e.id, true); });
            destro(b, () => [inGriglia(e.id) ? [{ nome: 'Togli dalla barra', icona: 'viaDallaColonna', fa: () => togli(e.id) }] : vociPosto(e.id)]);
            b.addEventListener('pointerdown', (ev) => iniziaPresa(ev, e.id, b, 'elenco'));
            righe.appendChild(b);
          }
          s.appendChild(righe);
          return s;
        }).filter(Boolean);
        if (extra.coda) extra.coda.before(...gruppi); else elencoEl.append(...gruppi);
      }
      for (const b of elencoEl.querySelectorAll('.gp-voce[data-id]')) {
        const dentro = inGriglia(b.dataset.id);
        const d = def(b.dataset.id);
        b.querySelector('.gp-voce-conto').textContent = (d && d.conto && d.conto()) || '';
        const motivo = perche(def(b.dataset.id));
        b.classList.toggle('gp-dentro', dentro);
        b.classList.toggle('gp-spenta', !!motivo);
        b.setAttribute('aria-disabled', String(!!motivo));
        b.setAttribute('aria-label', `${nomeDi(b.dataset.id)}${dentro ? ', già nella barra' : ''}`);
        b.title = motivo ? motivo.charAt(0).toUpperCase() + motivo.slice(1) : '';
      }
    }

    // ── il piede ──
    function disegnaPiede() {
      const b = opts.bloccato();
      lucchetto.innerHTML = menu.icona(b ? 'lock' : 'lockOpen', 20);
      lucchetto.setAttribute('aria-pressed', String(b));
      lucchetto.setAttribute('aria-label', b ? 'Sblocca la barra' : 'Blocca la barra');
      lucchetto.classList.toggle('gp-acceso', b);
      piu.innerHTML = menu.icona(elenco ? 'chiudi' : 'piu', 20);
      piu.setAttribute('aria-expanded', String(elenco));
      piu.setAttribute('aria-label', elenco ? 'Chiudi l\'elenco' : 'Tutte le app');
      dici();
    }
    for (const b of [lucchetto, piu]) nomina(b, () => b.getAttribute('aria-label'));
    lucchetto.addEventListener('click', () => opts.blocca(!opts.bloccato()));
    piu.addEventListener('click', () => { if (!saltaClic) mostraElenco(!elenco); });
    destro(lucchetto, () => [[{ nome: 'Regola la barra', icona: 'options', fa: () => opts.preferenze() }]]);
    destro(piu, () => [[daCapo()]]);
    corpo.addEventListener('contextmenu', (e) => {
      if (pagina || e.defaultPrevented) return;
      e.preventDefault();
      menu.apri({ x: e.clientX, y: e.clientY, sinistra: true, righe: [[{ nome: 'Aggiungi…', icona: 'piu', fa: () => mostraElenco(true) }, daCapo()]] });
    });

    // ── la tastiera: prima della pagina sotto, che sulle stesse frecce e su Esc ha le sue cose ──
    function tasti(e) {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || (menu.aperto && menu.aperto())) return;
      if (e.key === 'Escape') {
        if (!(elenco || pagina) || e.target.closest && e.target.closest('[data-esc-suo]')) return;
        e.preventDefault();
        e.stopPropagation();
        if (elenco) mostraElenco(false); else chiudiPagina();
        return;
      }
      const qui = e.target.closest && e.target.closest('.gp-app, .gp-voce, .gp-torna, .gp-tasto');
      if (!qui || qui !== e.target) return;
      // Invio col ritaglio aperto lo confermerebbe invece di usare l'app scelta con la tastiera.
      if (e.key === 'Enter' || e.key === ' ') {
        e.stopPropagation();
        if (qui.matches('div.gp-apre')) { e.preventDefault(); usa(qui.dataset.id); }
        return;
      }
      const verso = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key];
      if (!verso) return;
      e.preventDefault();
      e.stopPropagation();
      const a = qui.getBoundingClientRect();
      const [ax, ay] = [a.left + a.width / 2, a.top + a.height / 2];
      let migliore = null;
      for (const n of (elencoEl.contains(qui) ? elencoEl : pannello).querySelectorAll('.gp-app, .gp-voce, .gp-torna, .gp-tasto')) {
        if (n === qui ||!n.getClientRects().length) continue;
        const b = n.getBoundingClientRect();
        // Conta il punto dell'altra più vicino a questa: un widget largo è «sotto» a tutte e tre le icone.
        const dx = Math.max(b.left + 1, Math.min(ax, b.right - 1)) - ax;
        const dy = Math.max(b.top + 1, Math.min(ay, b.bottom - 1)) - ay;
        const avanti = dx * verso[0] + dy * verso[1];
        const lato = Math.abs(dx * verso[1]) + Math.abs(dy * verso[0]);
        if (avanti <= 1) continue;
        const conto = avanti + lato * 3;
        if (!migliore || conto < migliore.conto) migliore = { n, conto };
      }
      if (migliore) migliore.n.focus();
    }
    window.addEventListener('keydown', tasti, true);

    disegnaPiede();
    return {
      LARGHEZZA, disegna, aggiorna, disegnaPiede, mostraElenco, usa,
      apriPagina,
      elencoAperto: () => elenco,
      // Chi chiude la barra la ritrova sulla griglia.
      riposa() { mostraElenco(false); chiudiPagina(); },
      occupata: () => elenco || !!presa || !!(menu.aperto && menu.aperto()),
      contiene: (t) => elencoEl.contains(t) || !!(t.closest && t.closest('.fc-box')),
      via() { document.documentElement.classList.remove('gp-con-elenco'); window.removeEventListener('keydown', tasti, true); for (const n of [corpo, piede, elencoEl]) n.remove(); },
    };
  }

  global.SN_GRIGLIA_PANNELLO = Object.freeze({ crea, LARGHEZZA });
})(typeof globalThis !== 'undefined' ? globalThis : this);
