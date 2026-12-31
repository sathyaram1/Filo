// L'elenco dei file di un archivio (#3496): cartelle che si aprono sul posto, ricerca, ordine, scelta di più file,
// tastiera. Disegna e basta: cosa succede a un file lo decide contenuto.js.

(function (global) {
  'use strict';

  // Le righe disegnate alla volta: oltre, se ne aggiungono arrivando in fondo.
  const PEZZO = 1500;
  // Un archivio piccolo si vede tutto, senza aprire cartelle.
  const TUTTO_APERTO = 40;
  const ORDINI = Object.freeze({ cartelle: 'Cartelle', nome: 'Nome', data: 'Data', dimensione: 'Dimensione', tipo: 'Tipo' });

  const alfabeto = new Intl.Collator('it', { numeric: true, sensitivity: 'base' });
  const { DENTRO, parole, leHa } = global.SN_CERCA_ARCHIVIO;
  const estensione = (n) => (/\.([^./]+)$/.exec(n) || [])[1] || '';

  /** Le voci piatte dell'archivio come albero: una cartella che nessuno elenca esiste lo stesso. */
  function albero(voci) {
    const nodi = new Map([['', { nome: '', base: '', cartella: true, figli: [], byte: 0, quando: 0, file: 0 }]]);
    const nodo = (nome, cartella) => {
      let n = nodi.get(nome);
      if (n) return n;
      const i = nome.lastIndexOf('/');
      n = { nome, base: nome.slice(i + 1), cartella, figli: cartella ? [] : null, byte: cartella ? 0 : null, quando: 0, file: 0 };
      nodi.set(nome, n);
      const su = nodo(i < 0 ? '' : nome.slice(0, i), true);
      if (!su.figli) { su.figli = []; su.cartella = true; }
      su.figli.push(n);
      return n;
    };
    for (const v of voci) {
      const n = nodo(v.nome.replace(/\/+$/, ''), v.cartella);
      n.quando = v.quando || 0;
      if (v.cartella) continue;
      n.byte = v.byte;
      n.programma = !!v.programma;
      for (let i = n.nome.lastIndexOf('/'); ; i = n.nome.lastIndexOf('/', i - 1)) {
        const su = nodi.get(i < 0 ? '' : n.nome.slice(0, i));
        su.file += 1;
        su.byte = v.byte == null || su.byte == null ? null : su.byte + v.byte;
        if (i < 0) break;
      }
    }
    for (const n of nodi.values()) if (n.figli) n.figli.sort((a, b) => (b.cartella - a.cartella) || alfabeto.compare(a.base, b.base));
    return nodi;
  }

  /** deps: { apri(nome), menu(e, nomi, riga), trascina(nomi), cambiata() }. */
  function crea(corpo, deps) {
    const N = global.SN_NUMERI;
    let nodi = albero([]);
    let radice = '';
    let aperte = new Set();
    let ordine = 'cartelle';
    let verso = 1;
    let frase = '';
    let brani = new Map();
    const scelti = new Set();
    const rotti = new Set();
    const attese = new Set();
    let visto = '';
    let righe = [];
    let limite = PEZZO;
    let ancora = '';
    let nota = '';
    let soloCollegamenti = false;
    // Cosa la ricerca non ha guardato: { testo, titolo, niente }, `niente` è la frase di quando non trova.
    let fuori = null;

    const lista = document.createElement('div');
    lista.setAttribute('role', 'tree');
    lista.setAttribute('aria-multiselectable', 'true');
    const fine = document.createElement('div');
    fine.style.height = '1px';
    new IntersectionObserver((v) => { if (v[0].isIntersecting && limite < righe.length) { limite += PEZZO; disegna(); } }, { root: corpo, rootMargin: '600px' }).observe(fine);

    const dentro = (nome) => !radice || nome.startsWith(`${radice}/`);
    function confronta(a, b) {
      if (ordine === 'data') return (a.quando || 0) - (b.quando || 0);
      if (ordine === 'dimensione') return (a.byte || 0) - (b.byte || 0);
      if (ordine === 'tipo') return alfabeto.compare(estensione(a.base), estensione(b.base));
      return alfabeto.compare(a.base, b.base);
    }

    function calcola() {
      const cercate = parole(frase);
      if (cercate.length) {
        const out = [];
        for (const n of nodi.values()) {
          if (!n.nome) continue;
          const nelNome = leHa(n.nome, cercate);
          if (nelNome || brani.has(n.nome)) out.push({ n, livello: 0, piatta: true, brano: brani.get(n.nome) || '', nelNome });
        }
        for (const [nome, brano] of brani) {
          if (!nodi.has(nome)) out.push({ n: { nome, base: nome.split(DENTRO).pop().split('/').pop(), byte: null, quando: 0, dentro: true }, livello: 0, piatta: true, brano, nelNome: !brano });
        }
        // Prima chi ha le parole nel nome del file, poi nella cartella, poi nel testo.
        const peso = (r) => (leHa(r.n.base, cercate) ? 0 : r.nelNome ? 1 : 2);
        return out.sort((a, b) => peso(a) - peso(b) || (ordine === 'cartelle' ? alfabeto.compare(a.n.nome, b.n.nome) : verso * confronta(a.n, b.n)));
      }
      if (ordine !== 'cartelle') {
        return [...nodi.values()].filter((n) => !n.cartella && dentro(n.nome))
          .sort((a, b) => verso * confronta(a, b) || alfabeto.compare(a.nome, b.nome)).map((n) => ({ n, livello: 0, piatta: true }));
      }
      const out = [];
      const scendi = (n, livello) => {
        for (const f of n.figli) {
          out.push({ n: f, livello });
          if (f.cartella && aperte.has(f.nome)) scendi(f, livello + 1);
        }
      };
      scendi(nodi.get(radice) || nodi.get(''), 0);
      return out;
    }

    const pezzo = (classe, testo = '') => { const s = document.createElement('span'); s.className = classe; if (testo) s.textContent = testo; return s; };
    const giorno = (ms) => (ms ? new Date(ms).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

    function riga({ n, livello, piatta, brano }) {
      const d = document.createElement('div');
      d.className = `ct-riga${n.cartella ? ' ct-cartella' : ''}`;
      d.dataset.nome = n.nome;
      d.tabIndex = -1;
      d.draggable = true;
      d.setAttribute('role', 'treeitem');
      d.setAttribute('aria-level', String(livello + 1));
      d.style.setProperty('--livello', String(livello));
      const cosa = pezzo('ct-cosa');
      if (n.cartella) {
        d.setAttribute('aria-expanded', String(aperte.has(n.nome) && !piatta));
        const f = pezzo('ct-segno ct-freccia');
        f.innerHTML = global.SN_ICONS.expand(14);
        cosa.appendChild(f);
      } else cosa.appendChild(pezzo('ct-segno ct-tondo'));
      cosa.appendChild(pezzo('ct-nome', n.base));
      if (n.programma) cosa.appendChild(pezzo('ct-marca', 'Programma'));
      if (rotti.has(n.nome)) cosa.appendChild(pezzo('ct-marca', 'Rovinato'));
      if (piatta) cosa.appendChild(pezzo('ct-dove', n.nome.slice(0, n.nome.length - n.base.length).replace(/[/\s›]+$/, '')));
      d.append(cosa, pezzo('ct-quando', n.cartella || n.dentro ? '' : giorno(n.quando)), pezzo('ct-byte', n.dentro ? '' : n.byte == null ? '—' : N.byte(n.byte)));
      if (brano) { const b = document.createElement('div'); b.className = 'ct-brano'; b.textContent = brano; d.appendChild(b); }
      d.title = n.dentro ? n.nome : `${n.nome}\n${n.byte == null ? '—' : N.byte(n.byte)}${n.cartella ? `, ${n.file} file` : ''}`;
      segna(d);
      return d;
    }
    function segna(d) {
      const n = d.dataset.nome;
      d.classList.toggle('ct-scelta', scelti.has(n));
      d.setAttribute('aria-selected', String(scelti.has(n)));
      d.classList.toggle('ct-visto', n === visto);
      d.classList.toggle('ct-attesa', attese.has(n));
    }
    const segnaTutte = () => { for (const d of lista.children) if (d.dataset.nome) segna(d); };

    function disegna({ fuoco = '' } = {}) {
      righe = calcola();
      const aveva = fuoco || (lista.contains(document.activeElement) ? document.activeElement.dataset.nome : '');
      const scorri = corpo.scrollTop;
      const f = document.createDocumentFragment();
      if (nota) { const p = document.createElement('div'); p.className = 'ct-nota'; p.textContent = nota; f.appendChild(p); }
      for (const r of righe.slice(0, limite)) f.appendChild(riga(r));
      const cerca = !!frase.trim();
      if (!righe.length) {
        const p = document.createElement('div');
        p.className = 'ct-niente';
        p.textContent = cerca ? (fuori ? fuori.niente : 'Nessun file con queste parole.')
          : soloCollegamenti ? 'Dentro ci sono solo collegamenti ad altri file, che Filo non segue.' : 'L\'archivio è vuoto.';
        f.appendChild(p);
      }
      if (cerca && fuori) { const p = document.createElement('div'); p.className = 'ct-nota ct-fuori'; p.textContent = fuori.testo; p.title = fuori.titolo; f.appendChild(p); }
      lista.replaceChildren(f);
      if (!lista.isConnected) corpo.replaceChildren(lista, fine);
      corpo.scrollTop = scorri;
      const primo = nodoRiga(aveva) || lista.querySelector('.ct-riga');
      if (primo) { primo.tabIndex = 0; if (aveva) primo.focus({ preventScroll: true }); }
    }
    const nodoRiga = (nome) => (nome ? [...lista.children].find((d) => d.dataset.nome === nome) : null) || null;

    function apriCartella(nome, si = !aperte.has(nome)) {
      if (si) aperte.add(nome); else aperte.delete(nome);
      disegna({ fuoco: nome });
      deps.cambiata();
    }
    // Da un risultato piatto una cartella si mostra al suo posto nell'albero.
    function mostraCartella(nome) {
      for (let i = nome.length; i > 0; i = nome.lastIndexOf('/', i - 1)) aperte.add(nome.slice(0, i));
      deps.esciDaRicerca();
      ordine = 'cartelle';
      disegna({ fuoco: nome });
      nodoRiga(nome)?.scrollIntoView({ block: 'nearest' });
      deps.cambiata();
    }

    function scegli(nome, { intervallo = false } = {}) {
      if (intervallo && ancora) {
        const i = righe.findIndex((r) => r.n.nome === ancora);
        const j = righe.findIndex((r) => r.n.nome === nome);
        if (i >= 0 && j >= 0) { for (const r of righe.slice(Math.min(i, j), Math.max(i, j) + 1)) scelti.add(r.n.nome); segnaTutte(); deps.cambiata(); return; }
      }
      if (scelti.has(nome)) scelti.delete(nome); else scelti.add(nome);
      ancora = nome;
      segnaTutte();
      deps.cambiata();
    }
    function attiva(nome, piatta) {
      const n = nodi.get(nome);
      if (n && n.cartella) { if (piatta) mostraCartella(nome); else apriCartella(nome); return; }
      deps.apri(nome);
    }
    // Ciò su cui agisce un gesto fatto su una riga: tutte le scelte, se la riga è fra loro.
    const suQuali = (nome) => (scelti.has(nome) ? [...scelti] : [nome]);

    lista.addEventListener('click', (e) => {
      const d = e.target.closest('.ct-riga');
      if (!d) return;
      const { nome } = d.dataset;
      if (e.shiftKey) scegli(nome, { intervallo: true });
      else if (e.ctrlKey || e.metaKey || e.target.closest('.ct-tondo')) scegli(nome);
      else if (e.detail < 2) attiva(nome, !!frase.trim());
      // Un doppio clic vuol dire «apri»: un file una volta sola, e una cartella resta aperta.
      else if (e.detail === 2 && !frase.trim() && nodi.get(nome)?.cartella && !aperte.has(nome)) apriCartella(nome, true);
    });
    lista.addEventListener('contextmenu', (e) => {
      const d = e.target.closest('.ct-riga');
      if (!d) return;
      e.preventDefault();
      deps.menu(e, suQuali(d.dataset.nome), d);
    });
    lista.addEventListener('dragstart', (e) => {
      const d = e.target.closest && e.target.closest('.ct-riga');
      e.preventDefault();
      if (d) deps.trascina(suQuali(d.dataset.nome));
    });
    lista.addEventListener('focusin', (e) => {
      const d = e.target.closest('.ct-riga');
      for (const x of lista.querySelectorAll('.ct-riga[tabindex="0"]')) if (x !== d) x.tabIndex = -1;
      if (d) d.tabIndex = 0;
    });
    lista.addEventListener('keydown', (e) => {
      const d = e.target.closest('.ct-riga');
      if (!d || e.altKey) return;
      const { nome } = d.dataset;
      const n = nodi.get(nome);
      const vai = (x) => { if (x && x.classList.contains('ct-riga')) { x.focus(); x.scrollIntoView({ block: 'nearest' }); } };
      const ctrl = e.ctrlKey || e.metaKey;
      const albero = ordine === 'cartelle' && !frase.trim();
      const fatto = {
        ArrowDown: () => { const x = d.nextElementSibling; if (e.shiftKey && x && x.dataset.nome) scegli(x.dataset.nome); vai(x); },
        ArrowUp: () => { const x = d.previousElementSibling; if (e.shiftKey && x && x.dataset.nome) scegli(x.dataset.nome); vai(x); },
        Home: () => vai(lista.querySelector('.ct-riga')),
        End: () => vai([...lista.querySelectorAll('.ct-riga')].pop()),
        Enter: () => attiva(nome, !albero),
        ' ': () => scegli(nome),
        ArrowRight: () => { if (albero && n && n.cartella) { if (aperte.has(nome)) vai(d.nextElementSibling); else apriCartella(nome, true); } },
        ArrowLeft: () => {
          if (!albero) return;
          if (n && n.cartella && aperte.has(nome)) apriCartella(nome, false);
          else vai(nodoRiga(nome.slice(0, Math.max(0, nome.lastIndexOf('/')))));
        },
      }[e.key];
      if (ctrl && e.key.toLowerCase() === 'a') { e.preventDefault(); for (const r of righe) if (!r.n.cartella) scelti.add(r.n.nome); segnaTutte(); deps.cambiata(); return; }
      if (!fatto || ctrl) return;
      e.preventDefault();
      fatto();
    });

    return {
      metti(voci, { da = '', posto = null, avviso = '', collegamenti = 0 } = {}) {
        nodi = albero(voci);
        soloCollegamenti = !voci.length && collegamenti > 0;
        radice = da;
        nota = avviso;
        if (posto) {
          aperte = new Set(posto.aperte.filter((n) => nodi.has(n)));
          if (ORDINI[posto.ordine]) ordine = posto.ordine;
          verso = posto.verso === -1 ? -1 : 1;
          visto = posto.visto || '';
          limite = Math.max(PEZZO, Math.ceil((posto.scorri || 0) / 30) + 200);
        } else if (voci.length <= TUTTO_APERTO) aperte = new Set([...nodi.values()].filter((n) => n.cartella && n.nome).map((n) => n.nome));
        disegna();
        if (posto) corpo.scrollTop = posto.scorri || 0;
      },
      daRadice(da) { radice = da; disegna(); },
      /** `trovati`: nome → brano; senza, restano quelli di prima. `resta`: ciò che la ricerca non ha guardato. */
      cerca(testo, trovati = null, resta = null) { frase = testo; fuori = resta; if (trovati) brani = trovati; if (!testo.trim()) brani = new Map(); limite = PEZZO; disegna(); },
      ordina(per) { verso = per === ordine && per !== 'cartelle' ? -verso : per === 'data' || per === 'dimensione' ? -1 : 1; ordine = per; corpo.scrollTop = 0; disegna(); deps.cambiata(); },
      ordine: () => ordine,
      scelti: () => [...scelti],
      deseleziona() { const n = scelti.size; scelti.clear(); segnaTutte(); if (n) deps.cambiata(); return n > 0; },
      attesa(nome, si) { if (si) attese.add(nome); else attese.delete(nome); const d = nodoRiga(nome); if (d) segna(d); },
      visto(nome) { visto = nome; segnaTutte(); deps.cambiata(); },
      rotti(nomi) { for (const n of nomi) rotti.add(n); disegna(); },
      nodo: (nome) => nodi.get(nome) || null,
      file: () => [...nodi.values()].filter((n) => !n.cartella),
      posto: () => ({ aperte: [...aperte], scorri: Math.round(corpo.scrollTop), ordine, verso, visto }),
      fuoco() { (lista.querySelector('.ct-riga[tabindex="0"]') || lista.querySelector('.ct-riga'))?.focus({ preventScroll: true }); },
    };
  }

  global.SN_CONTENUTO_ELENCO = { crea, albero, ORDINI };
})(typeof globalThis !== 'undefined' ? globalThis : self);
