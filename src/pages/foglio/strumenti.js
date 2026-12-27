// Gli strumenti del lettore dei fogli nel pannello di destra (#3495): Cerca, Filtra, «Apri col suo programma». Lo stato
// della vista lo tiene foglio.js, e qui si chiede con `d`. Il catalogo: src/shared/pannelliApp.js.

(function (global) {
  'use strict';

  // Le righe trovate e i valori disegnati in una volta: gli altri arrivano scorrendo, e quanti sono si legge sopra.
  const ALLA_VOLTA = 200;
  const el = (cls, tag = 'div') => { const n = document.createElement(tag); if (cls) n.className = cls; return n; };
  const quante = (n, una, tante) => `${global.SN_NUMERI.cifra(n)} ${n === 1 ? una : tante}`;

  /**
   * d: { icona(nome, n), chiedi(op, dati), foglio() → i, fogli() → [{ nome }], colonna() → c | null, vista(), stato(),
   *      cambiaFiltro(c, filtro | null), togliFiltri(tranne?), vaiA({ foglio, r, c }), colProgramma(), parole(chiave, valore?) }
   */
  function crea(d) {
    let cerca = null;
    let filtra = null;

    // Un elenco lungo a pezzi: il resto si aggiunge arrivando in fondo.
    function aPezzi(elenco, voci, disegna) {
      elenco.textContent = '';
      let fatte = 0;
      const altre = () => {
        const f = document.createDocumentFragment();
        for (const x of voci.slice(fatte, fatte + ALLA_VOLTA)) f.appendChild(disegna(x));
        fatte += ALLA_VOLTA;
        elenco.appendChild(f);
      };
      altre();
      elenco.onscroll = () => { if (fatte < voci.length && elenco.scrollTop + elenco.clientHeight > elenco.scrollHeight - 200) altre(); };
    }

    // ── Cerca ──
    function disegnaCerca(host) {
      const p = el('fg-el');
      const riga = el('fg-campo');
      riga.innerHTML = d.icona('search', 15);
      const campo = el('', 'input');
      campo.type = 'text';
      campo.placeholder = 'Cerca';
      campo.setAttribute('aria-label', 'Cerca nel file');
      campo.title = `Cerca in tutti i fogli (${global.SN_TASTI.etichetta('Ctrl+F')})`;
      riga.appendChild(campo);
      const detto = el('fg-detto');
      const elenco = el('fg-elenco');
      elenco.setAttribute('role', 'listbox');
      p.append(riga, detto, elenco);
      host.appendChild(p);
      let giro = 0;
      let timer = null;
      let scelto = -1;

      async function parti() {
        const mio = ++giro;
        const frase = campo.value.trim();
        scelto = -1;
        if (!frase) { detto.textContent = ''; elenco.textContent = ''; return; }
        const solo = d.parole('soloQuesto') && d.fogli().length > 1 ? d.foglio() : -1;
        const r = await d.chiedi('cerca', { frase, opzioni: { solo, esatte: d.parole('esatte') } }).catch(() => null);
        if (mio !== giro || !r) return;
        const dove = solo >= 0 ? ' in questo foglio' : '';
        detto.textContent = !r.quante ? `Niente${dove}.`
          : `${r.simili ? 'Niente di uguale. Scritte simili: ' : ''}${quante(r.quante, 'riga', 'righe')}${dove}${r.quante > r.righe.length ? `, ecco le prime ${r.righe.length}` : ''}`;
        aPezzi(elenco, r.righe, (x) => {
          const v = el('fg-trovata');
          v.tabIndex = -1;
          v.setAttribute('role', 'option');
          v.draggable = true;
          const t = el('fg-trovata-testo');
          t.textContent = x.testo;
          const a = el('fg-trovata-accanto');
          a.textContent = [...x.accanto, `${d.fogli().length > 1 ? `${d.fogli()[x.foglio].nome}, ` : ''}riga ${x.r + 1}`].join(' · ');
          v.append(t, a);
          v.title = [x.testo, ...x.accanto].join('\n') + (x.fuori ? '\n\nNon è fra le righe che vedi adesso: il clic la mostra.' : '');
          v._riga = x;
          return v;
        });
      }
      const apri = (v) => {
        for (const n of elenco.querySelectorAll('.fg-ora')) n.classList.remove('fg-ora');
        v.classList.add('fg-ora');
        scelto = [...elenco.children].indexOf(v);
        d.vaiA({ foglio: v._riga.foglio, r: v._riga.r, c: v._riga.c });
      };
      campo.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(parti, 120); });
      campo.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && campo.value) { e.preventDefault(); campo.value = ''; parti(); return; }
        if (e.key !== 'Enter' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        e.preventDefault();
        const su = e.key === 'ArrowUp' || (e.key === 'Enter' && e.shiftKey);
        const n = elenco.children.length;
        if (!n) { clearTimeout(timer); parti().then(() => { if (elenco.firstChild && e.key === 'Enter') apri(elenco.firstChild); }); return; }
        const v = elenco.children[(scelto + (su ? -1 : 1) + n) % n];
        apri(v);
        v.scrollIntoView({ block: 'nearest' });
      });
      elenco.addEventListener('click', (e) => { const v = e.target.closest('.fg-trovata'); if (v) apri(v); });
      elenco.addEventListener('contextmenu', (e) => {
        const v = e.target.closest('.fg-trovata');
        if (!v) return;
        e.preventDefault();
        e.stopPropagation();
        d.menu(e, v, [
          { label: 'Vai alla riga', onClick: () => apri(v) },
          { label: 'Copia la riga', onClick: () => d.copia([v._riga.testo, ...v._riga.accanto].join('\t')) },
        ]);
      });
      elenco.addEventListener('dragstart', (e) => {
        const v = e.target.closest && e.target.closest('.fg-trovata');
        if (v) d.portaTesto(e.dataTransfer, `Riga ${v._riga.r + 1} di ${d.fogli()[v._riga.foglio].nome}`, [v._riga.testo, ...v._riga.accanto].join(' · '));
      });
      cerca = { campo, parti };
    }

    // ── Filtra ──
    function disegnaFiltra(host) {
      const p = el('fg-el');
      const nome = el('fg-el-nome');
      const riga = el('fg-campo');
      riga.innerHTML = d.icona('filter', 15);
      const campo = el('', 'input');
      campo.type = 'text';
      campo.setAttribute('aria-label', 'Trova un valore da filtrare');
      riga.appendChild(campo);
      const tutti = el('fg-valore fg-tutti', 'label');
      tutti.innerHTML = '<input type="checkbox" /><span class="fg-valore-testo">Tutti</span>';
      const elenco = el('fg-elenco');
      p.append(nome, riga, tutti, elenco);
      host.appendChild(p);
      let valori = [];
      let della = null;
      let giro = 0;

      const { piano, prove } = global.SN_FOGLIO_VISTA;
      const passano = () => {
        const f = campo.value.trim();
        if (!f) return valori;
        const modi = prove(f);
        return valori.filter((x) => { const t = piano(x.t); return modi.some((p) => p(t)); });
      };
      function disegna() {
        const voci = passano();
        const spunta = tutti.querySelector('input');
        const accesi = voci.filter((x) => x.si).length;
        tutti.hidden = voci.length < 2;
        spunta.checked = accesi === voci.length;
        spunta.indeterminate = accesi > 0 && accesi < voci.length;
        tutti.querySelector('span').textContent = campo.value.trim() ? 'Questi' : 'Tutti';
        const scorre = elenco.scrollTop;
        aPezzi(elenco, voci, (x) => {
          const v = el('fg-valore', 'label');
          const s = el('', 'input');
          s.type = 'checkbox';
          s.checked = x.si;
          const t = el('fg-valore-testo', 'span');
          t.textContent = x.t || 'Vuota';
          if (!x.t) t.classList.add('fg-vuota');
          const n = el('fg-valore-quante', 'span');
          n.textContent = global.SN_NUMERI.cifra(x.n);
          v.append(s, t, n);
          if (x.t.length > 24) v.title = x.t;
          v._valore = x;
          return v;
        });
        elenco.scrollTop = scorre;
      }
      // Pochi scelti si ricordano come «solo questi», molti come «tutti tranne»: un valore nuovo nel file si comporta come
      // chi ha filtrato si aspetta.
      function applica() {
        const si = valori.filter((x) => x.si);
        const no = valori.filter((x) => !x.si);
        d.cambiaFiltro(della, !no.length ? null : si.length <= no.length ? { solo: si.map((x) => x.t) } : { senza: no.map((x) => x.t) });
      }
      async function aggiorna({ daCapo = false } = {}) {
        const mio = ++giro;
        const c = d.colonna();
        const col = d.vista() && d.vista().colonne.find((x) => x.c === c);
        if (!col) {
          della = null;
          nome.textContent = 'Scegli una colonna';
          riga.hidden = tutti.hidden = elenco.hidden = true;
          return;
        }
        if (daCapo || della !== c) campo.value = '';
        // Con le frecce si attraversano molte celle: si contano i valori quando ci si ferma, dopo le righe da disegnare.
        if (della !== null) await new Promise((ok) => setTimeout(ok, 120));
        if (mio !== giro) return;
        const r = await d.chiedi('valori', { i: d.foglio(), c }).catch(() => []);
        if (mio !== giro) return;
        della = c;
        valori = r;
        nome.textContent = col.titolo || `Colonna ${col.lettera}`;
        campo.placeholder = `Fra ${quante(valori.length, 'valore', 'valori')}`;
        riga.hidden = elenco.hidden = false;
        disegna();
      }
      campo.addEventListener('input', disegna);
      campo.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && campo.value) { e.preventDefault(); campo.value = ''; disegna(); }
        // Invio dopo aver scritto: resta solo quello che si vede in elenco.
        if (e.key === 'Enter' && campo.value.trim()) { e.preventDefault(); const p2 = new Set(passano()); for (const x of valori) x.si = p2.has(x); applica(); }
      });
      tutti.querySelector('input').addEventListener('change', (e) => { for (const x of passano()) x.si = e.target.checked; applica(); });
      elenco.addEventListener('change', (e) => { const v = e.target.closest('.fg-valore'); if (v) { v._valore.si = e.target.checked; applica(); } });
      elenco.addEventListener('contextmenu', (e) => {
        const v = e.target.closest('.fg-valore');
        if (!v) return;
        e.preventDefault();
        e.stopPropagation();
        d.menu(e, v, [
          { label: 'Solo questo valore', onClick: () => { for (const x of valori) x.si = x === v._valore; applica(); } },
          { label: 'Nascondi questo valore', onClick: () => { v._valore.si = false; applica(); } },
          { label: 'Copia', onClick: () => d.copia(v._valore.t) },
        ]);
      });
      filtra = { campo, aggiorna };
      aggiorna();
    }

    const elementi = {
      cerca: {
        icona: (n) => d.icona('search', n),
        disegna: disegnaCerca,
        voci: () => [
          ...(d.fogli().length > 1 ? [{ etichetta: d.parole('soloQuesto') ? 'Cerca in tutti i fogli' : 'Solo questo foglio', fa: () => { d.parole('soloQuesto', !d.parole('soloQuesto')); if (cerca) cerca.parti(); } }] : []),
          { etichetta: d.parole('esatte') ? 'Accetta parole simili' : 'Solo parole esatte', fa: () => { d.parole('esatte', !d.parole('esatte')); if (cerca) cerca.parti(); } },
        ],
      },
      filtra: {
        icona: (n) => d.icona('filter', n),
        disegna: disegnaFiltra,
        voci: () => {
          const n = Object.keys(d.stato().filtri || {});
          return [
            ...(n.length ? [{ etichetta: n.length > 1 ? 'Togli tutti i filtri' : 'Togli il filtro', fa: () => d.togliFiltri() }] : []),
            ...(n.length > 1 ? [{ etichetta: 'Tieni solo l\'ultimo filtro', fa: () => d.togliFiltri(true) }] : []),
          ];
        },
      },
      programma: {
        icona: (n) => d.icona('openTab', n),
        disegna: (host) => {
          const b = el('fg-azione', 'button');
          b.type = 'button';
          b.innerHTML = `${d.icona('openTab', 15)}<span>Apri col suo programma</span>`;
          b.addEventListener('click', () => d.colProgramma());
          host.appendChild(b);
        },
      },
    };

    return {
      elementi,
      suFiltra: (o) => { if (filtra) filtra.aggiorna(o); },
      fuocoCerca: () => { if (cerca && cerca.campo.isConnected) { cerca.campo.focus(); cerca.campo.select(); return true; } return false; },
      fuocoFiltra: () => { if (filtra && filtra.campo.isConnected) { filtra.campo.focus(); return true; } return false; },
      daCapo: () => { if (cerca && cerca.campo.value.trim()) cerca.parti(); },
    };
  }

  global.SN_FOGLIO_STRUMENTI = Object.freeze({ crea, quante });
})(window);
