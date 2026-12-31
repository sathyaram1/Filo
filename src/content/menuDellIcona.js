// Il menu di un'icona del tasto destro (#2556): varianti e valori, combinazione di tasti, blocca, che cosa fa, la chat.
// Solo il disegno, dentro il menu aperto: chi scrive è il main, dal ponte che installa lo strato (src/pages/menu/menu.js).
// Regole: patterns/il-tasto-destro-e-a-icone.md

(function (global) {
  'use strict';

  const C = () => global.SN_COMBINAZIONI;

  // Gli attrezzi di menu.js: `apriLista`/`apriCronologia` aprono il sottomenu, `chiudi` il menu, `riposa` rimette a posto
  // il sottomenu cresciuto, `alChiudersi(fn)` quando quel sottomenu sparisce, `usata` conta l'uso.
  function crea({ apriLista, apriCronologia, chiudi, riposa, alChiudersi, nomeDi, usata, tieniIlFuoco }) {
    // { combinazioni(), assegna(azione, valore, chiudendo) → { ok, testo }, registra(attivo), blocca(id, si) }.
    let ponte = null;

    function voce(testo, fa) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sn-menu-item';
      // Uguale per ogni icona: chi legge le varianti di questa la salta.
      b.dataset.snComune = '1';
      tieniIlFuoco(b);
      const l = document.createElement('span');
      l.className = 'sn-menu-label';
      b.appendChild(l);
      const scrivi = (t) => { l.textContent = t; };
      scrivi(testo);
      // Il menu resta aperto: chi assegna o blocca vede l'esito qui.
      b.addEventListener('click', (e) => { e.stopPropagation(); fa(); });
      return { el: b, scrivi };
    }
    function riga(testo) {
      const el = document.createElement('div');
      el.className = 'sn-menu-info';
      el.textContent = testo;
      el.hidden = !testo;
      return el;
    }

    // ── la combinazione di tasti ──
    function combinazione(azione) {
      const scatola = document.createElement('div');
      const adesso = () => (ponte.combinazioni() || {})[azione] || '';
      let ascolta = null;
      const detto = () => {
        const v = adesso();
        return v ? `Combinazione: ${C().etichetta(v)}` : 'Assegna una combinazione di tasti';
      };
      const no = riga('');
      no.classList.add('sn-menu-combinazione-no');
      no.setAttribute('role', 'alert');
      const spiega = (testo) => { no.textContent = testo || ''; no.hidden = !testo; riposa(); };
      const togli = voce('Togli la combinazione', () => { ferma({ annulla: true }); assegna(''); });
      const scegli = voce(detto(), () => { if (ascolta) ferma(); else avvia(); });
      scegli.el.classList.add('sn-menu-combinazione');
      const disegna = () => {
        scegli.el.classList.toggle('sn-menu-combinazione-ascolta', !!ascolta);
        scegli.scrivi(ascolta ? 'Premi i tasti, insieme o uno dopo l\'altro' : detto());
        togli.el.hidden = !!ascolta || !adesso();
        riposa();
      };
      async function assegna(valore, chiudendo = false) {
        const r = await ponte.assegna(azione, valore, chiudendo);
        // Il menu si può essere chiuso mentre il main scriveva.
        if (!scatola.isConnected) return;
        if (r && r.ok) { ferma({ annulla: true }); spiega(''); return; }
        spiega((r && r.testo) || 'Non sono riuscito a salvarla: riprova.');
        disegna();
      }
      // Un menu chiuso, o un clic altrove, non buttano i tasti già scritti sulla riga: solo Esc lascia perdere.
      function ferma({ annulla = false, chiudendo = false } = {}) {
        if (!ascolta) return;
        const a = ascolta;
        ascolta = null;
        const premuta = a.reg.prendi();
        a.chiudi();
        if (premuta && !annulla) assegna(premuta, chiudendo);
        if (!chiudendo) disegna();
      }
      function avvia() {
        const reg = C().registratore({
          id: azione, mappa: () => ponte.combinazioni(),
          // Il perché di un rifiuto resta fino al tasto dopo.
          cambia: (t) => { if (!no.hidden) spiega(''); scegli.scrivi(t); },
          fine: (v) => assegna(v),
          rifiuta: (r) => { spiega(C().testoRifiuto(r)); disegna(); },
        });
        ascolta = {
          reg,
          chiudi: global.SN_ASCOLTO_TASTI.apri({
            chiedi: (attivo) => ponte.registra(attivo),
            tasto: (e) => reg.tasto(e),
            esci: () => { spiega(''); ferma({ annulla: true }); },
          }),
        };
        spiega('');
        disegna();
      }
      scatola.append(scegli.el, togli.el, no);
      togli.el.hidden = !adesso();
      return { el: scatola, chiudi: () => ferma({ chiudendo: true }) };
    }

    function blocco(it) {
      let ferma = !!it.bloccata;
      // Dice cosa farà il clic, come ogni voce che mette e toglie.
      const detto = () => (ferma ? 'Sblocca' : 'Blocca qui');
      const v = voce(detto(), async () => {
        const si = !ferma;
        const r = await ponte.blocca(it.id, si);
        if (!r || !r.ok) return;
        ferma = si;
        v.scrivi(detto());
        riposa();
      });
      return v.el;
    }

    // Le voci comuni a ogni icona, dopo quelle sue. `chiedi`: apre la chat con l'azione come contesto.
    function comuni(it, chiedi) {
      const nodi = [];
      const azione = ponte && C() ? C().chiave({ id: it.id, verbo: it.verbo }) : '';
      const tasti = azione ? combinazione(azione) : null;
      if (tasti) nodi.push(tasti.el);
      if (ponte && it.id && it.draggable) nodi.push(blocco(it));
      const spiegazione = global.SN_SPIEGAZIONI_AZIONI ? global.SN_SPIEGAZIONI_AZIONI.di(it) : '';
      // Dove l'icona non si sposta né si blocca, chi cerca come farlo legge perché (#2556).
      const fermo = it.id || it.draggable ? '' : 'Questa icona ha un posto fisso.';
      if (spiegazione || fermo) nodi.push(riga([spiegazione, fermo].filter(Boolean).join(' ')));
      if (typeof chiedi === 'function' && it.verbo !== 'help' && it.id !== 'help') {
        nodi.push(voce('Altro: chiedi a Filo', () => {
          chiudi();
          try { chiedi({ nome: String(it.nome || it.label || ''), oggetto: String(it.oggetto || ''), spiegazione }); } catch (e) { console.error(e); }
        }).el);
      }
      return { nodi, chiudi: () => tasti && tasti.chiudi() };
    }

    // Vero se il menu si è aperto. `chiedi` e `contesto` sono della griglia che contiene l'icona.
    function apri(b, it, { contesto = '', chiedi = null } = {}) {
      const usa = () => usata(contesto, it.id);
      const coda = comuni(it, chiedi);
      const c = it.cronologia && typeof it.cronologia === 'object' ? it.cronologia : null;
      if (c) {
        apriCronologia(b, Array.isArray(c.history) ? c.history : [], {
          onPick: (e) => { usa(); c.onPick(e); }, onRemove: c.onRemove, onRestore: c.onRestore, onClear: c.onClear, coda: coda.nodi,
          forme: c.forme, onForma: typeof c.onForma === 'function' ? (f) => { usa(); c.onForma(f); } : null,
        });
      } else {
        const varianti = (Array.isArray(it.varianti) ? it.varianti : []).filter((x) => x && typeof x.onClick === 'function')
          .map((x) => ({ label: x.label || nomeDi(x), onClick: () => { usa(); x.onClick(); }, bersaglio: x.bersaglio, verbo: x.verbo || it.verbo, schedaNuova: !!x.schedaNuova, disabled: !!x.disabled }));
        const voci = [...varianti, ...valori(it, usa)];
        if (!voci.length && !coda.nodi.length) return false;
        apriLista(b, [...voci, ...(voci.length && coda.nodi.length ? [{ type: 'separator' }] : []), ...coda.nodi.map((el) => ({ type: 'nodo', el }))]);
      }
      alChiudersi(coda.chiudi);
      return true;
    }

    const valori = (it, usa) => (it.valore && Array.isArray(it.valore.valori) ? it.valore.valori : [])
      .map((x) => ({ label: `${x.scelto ? '✓ ' : ''}${x.label}`, onClick: () => { usa(); x.onClick(); } }));
    // Il clic su un'icona con un valore apre solo i valori.
    function apriValori(b, it, contesto) {
      const voci = valori(it, () => usata(contesto, it.id));
      if (!voci.length) return false;
      apriLista(b, voci);
      return true;
    }

    return { apri, apriValori, setPonte: (p) => { ponte = p && typeof p === 'object' ? p : null; } };
  }

  global.SN_MENU_DELL_ICONA = { crea };
})(typeof globalThis !== 'undefined' ? globalThis : self);
