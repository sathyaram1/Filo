// Il lettore dei fogli di calcolo (#3495): un file del computer visto come tabella. Qui stanno il file, la vista di ogni
// foglio coi suoi annulla, la riga di stato e i menu; disegna griglia.js, legge e conta lavoratore.js.

(function () {
  'use strict';

  const MSG = (window.SN_MSG && window.SN_MSG.MSG) || {};
  const N = window.SN_NUMERI;
  const { quante } = window.SN_FOGLIO_STRUMENTI;
  const $ = (id) => document.getElementById(id);
  const icona = (nome, n = 16) => (window.SN_ICONS && window.SN_ICONS[nome] ? window.SN_ICONS[nome](n) : '');
  const id = new URLSearchParams(location.search).get('f') || '';
  const manda = (type, m = {}) => { try { return Promise.resolve(chrome.runtime.sendMessage({ type, id, ...m })).catch(() => null); } catch (_) { return Promise.resolve(null); } };
  const avvisa = (t, o) => { try { window.SN_POPUP.showToast(t, o); } catch (_) {} };
  const tabella = $('tabella');

  let file = null;
  let lavoratore = null;
  let fogli = [];
  let i = 0;
  let v = null;
  let colonna = null;
  // Per nome di foglio: { stato, larghezze, titoli, riga }. È ciò che si ritrova riaprendo il file.
  let tenuti = {};
  let indietro = [];
  let avanti = [];
  // I fogli già allineati al file com'è adesso: ogni lettura ricomincia da capo.
  let allineati = new Set();
  let pannello = null;

  // ── il lavoratore ───────────────────────────────────────────────────────────
  function nuovoLavoratore() {
    if (lavoratore) lavoratore.chiudi();
    const w = new Worker('lavoratore.js');
    const attese = new Map();
    let n = 0;
    w.onmessage = ({ data }) => {
      if (data.avanza != null) { statoLettura(data.avanza); return; }
      const a = attese.get(data.n);
      if (!a) return;
      attese.delete(data.n);
      if (data.errore) a.no(Object.assign(new Error(data.errore), { motivo: data.errore })); else a.si(data.esito);
    };
    // Finita la memoria il lavoratore muore zitto: chi aspettava lo deve sapere.
    w.onerror = () => { for (const a of attese.values()) a.no(Object.assign(new Error('memoria'), { motivo: 'memoria' })); attese.clear(); };
    lavoratore = {
      chiedi: (op, dati, passa = []) => new Promise((si, no) => { attese.set(++n, { si, no }); w.postMessage({ n, op, dati }, passa); }),
      chiudi: () => { w.terminate(); attese.clear(); },
    };
  }
  const chiedi = (op, dati) => lavoratore.chiedi(op, dati);

  // ── aprire ──────────────────────────────────────────────────────────────────
  const GUAI = {
    ignoto: ['Questo foglio non è più fra quelli aperti in Filo: riaprilo dal computer.', []],
    assente: ['Il file non è più al suo posto: forse è stato spostato, rinominato o cancellato.', ['riprova']],
    permessi: ['Il computer non lascia leggere questo file a Filo.', ['riprova', 'programma']],
    occupato: ['Un altro programma sta usando il file e non lo lascia leggere.', ['riprova', 'programma']],
    password: ['Questo file è protetto da una password, e Filo non sa ancora aprirlo. Il suo programma te la chiede.', ['programma']],
    vecchio: ['Questo file è di una versione di Excel di prima del 1997, che Filo non sa leggere.', ['programma']],
    rovinato: ['Il file è rovinato e Filo non riesce a leggerlo. Il suo programma a volte recupera qualcosa.', ['programma', 'riprova']],
    memoria: ['Questo foglio è troppo grande per la memoria libera adesso.', ['programma', 'riprova']],
    altro: ['Filo non è riuscito a leggere il file.', ['riprova', 'programma']],
  };
  const AZIONI = {
    riprova: ['Riprova', () => apri()],
    programma: ['Apri col suo programma', () => colProgramma()],
  };
  function avviso(testo, azioni = []) {
    const a = $('avviso');
    a.hidden = !testo;
    a.textContent = '';
    if (!testo) return;
    const p = document.createElement('p');
    p.textContent = testo;
    a.appendChild(p);
    for (const k of azioni) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'fg-azione';
      b.textContent = AZIONI[k][0];
      b.addEventListener('click', AZIONI[k][1]);
      a.appendChild(b);
    }
  }
  function guaio(motivo, r = {}) {
    tabella.hidden = true;
    v = null;
    $('piede').hidden = true;
    if (motivo === 'grande' && r.byte) avviso(`Questo file è di ${N.byte(r.byte)}: Filo apre come tabella quelli fino a ${N.byte(r.massimo)}.`, ['programma']);
    else if (motivo === 'grande') avviso('Dentro questo file c\'è più di quanto Filo riesca ad aprire come tabella.', ['programma']);
    else { const [t, a] = GUAI[motivo] || GUAI.altro; avviso(t, a); }
  }
  // Un file piccolo si apre prima che la rotella serva: compare solo se c'è da aspettare.
  let giroLettura = null;
  function aspetta(si) {
    clearTimeout(giroLettura);
    document.body.classList.remove('fg-legge');
    if (si) giroLettura = setTimeout(() => { document.body.classList.add('fg-legge'); if (!v) statoLettura(0); }, 300);
  }
  function statoLettura(righe) {
    if (!document.body.classList.contains('fg-legge')) return;
    $('piede').hidden = false;
    $('stato').textContent = righe ? `Sto leggendo: ${N.cifra(righe)} righe finora` : 'Sto leggendo il file';
  }

  let apertura = 0;
  async function apri({ diNuovo = false } = {}) {
    const mia = ++apertura;
    avviso('');
    aspetta(true);
    const r = await manda(MSG.FOGLIO_LEGGI);
    if (mia !== apertura) return;
    if (!r || !r.ok) { aspetta(false); if (r && r.nome) document.title = r.nome; guaio((r && r.motivo) || 'altro', r || {}); return; }
    document.title = r.nome;
    file = { nome: r.nome, percorso: r.percorso, mtimeMs: r.mtimeMs, diTesto: r.diTesto };
    if (!diNuovo) {
      const salvata = r.vista && typeof r.vista === 'object' ? r.vista : {};
      tenuti = salvata.fogli && typeof salvata.fogli === 'object' ? salvata.fogli : {};
      i = 0;
      file.foglio = salvata.foglio;
    } else file.foglio = fogli[i] && fogli[i].nome;
    nuovoLavoratore();
    const mio = lavoratore;
    try {
      const dati = r.dati || r.testo || '';
      const e = await mio.chiedi('apri', { dati, nome: r.nome }, typeof dati === 'string' ? [] : [dati.buffer]);
      if (mia !== apertura) return;
      fogli = e.fogli;
      allineati = new Set();
      const j = fogli.findIndex((f) => f.nome === file.foglio);
      i = j >= 0 ? j : Math.max(0, fogli.findIndex((f) => !f.nascosto && f.righe));
      aspetta(false);
      $('piede').hidden = false;
      if (!pannello) creaPannello();
      await mostraFoglio(i, { riga: (tenuti[fogli[i].nome] || {}).riga || 0 });
      strumenti.daCapo();
    } catch (err) {
      if (mia !== apertura) return;
      aspetta(false);
      guaio(err && err.motivo);
    }
  }

  // Il file scritto da un altro programma mentre era aperto: si rilegge da sé, coi filtri e il punto di prima.
  async function guardaDisco() {
    if (!file || !v) return;
    const r = await manda(MSG.FOGLIO_STATO);
    if (r && r.ok && r.mtimeMs !== file.mtimeMs) await apri({ diNuovo: true });
  }

  // ── la vista di un foglio ───────────────────────────────────────────────────
  const tenuto = (n = i) => { const k = fogli[n].nome; return tenuti[k] || (tenuti[k] = { stato: {}, larghezze: {}, riga: 0 }); };
  const stato = () => tenuto().stato || {};

  // Le colonne si ricordano per posto: se nel file se n'è aggiunta una, filtri e ordine seguono il titolo, non il posto.
  // → `porta` riporta { stato, larghezze } dai titoli di `prima` a quelli di adesso, `nuovo` una colonna; null se sono gli
  // stessi.
  function riporto(prima, titoli) {
    if (!Array.isArray(prima) || JSON.stringify(prima) === JSON.stringify(titoli)) return null;
    // Fra due colonne con lo stesso titolo la seconda resta la seconda.
    const nuovo = (c) => {
      if (!prima[c]) return Number(c) < titoli.length ? Number(c) : -1;
      let n = prima.slice(0, Number(c) + 1).filter((t2) => t2 === prima[c]).length;
      return titoli.findIndex((t2) => t2 === prima[c] && --n === 0);
    };
    const mappa = (o) => Object.fromEntries(Object.entries(o || {}).map(([c, x]) => [nuovo(Number(c)), x]).filter(([c]) => c >= 0));
    const elenco = (l) => (l || []).map((c) => nuovo(c)).filter((c) => c >= 0);
    const porta = ({ stato: s = {}, larghezze }) => ({
      larghezze: mappa(larghezze),
      stato: {
        ...s, filtri: mappa(s.filtri), letture: mappa(s.letture), spente: elenco(s.spente), colonne: elenco(s.colonne),
        ordine: s.ordine && nuovo(s.ordine.c) >= 0 ? { ...s.ordine, c: nuovo(s.ordine.c) } : undefined,
      },
    });
    return { porta, nuovo };
  }

  // Ogni strada che guarda un foglio passa di qui: la prima volta dopo una lettura del file ciò che ne era tenuto, mosse
  // da annullare comprese, va sulle colonne di adesso.
  async function allinea(n) {
    const t = tenuto(n);
    const scelti = (t.stato || {}).titoli ?? null;
    if (allineati.has(n) && t.titoli && t.perTitoli === scelti) return t;
    const nuda = await chiedi('vista', { i: n, stato: { titoli: (t.stato || {}).titoli, nascoste: true } });
    const titoli = [];
    for (const c of nuda.colonne) titoli[c.c] = c.titolo;
    if (!allineati.has(n)) {
      allineati.add(n);
      const r = riporto(t.titoli, titoli);
      if (r) {
        for (const x of [t, ...[...indietro, ...avanti].filter((m) => m.nome === fogli[n].nome)]) Object.assign(x, r.porta(x));
        if (n === i && colonna != null) colonna = r.nuovo(colonna);
        if (n === i && ultimoFiltro != null) ultimoFiltro = r.nuovo(ultimoFiltro);
      }
    }
    t.titoli = titoli;
    t.perTitoli = scelti;
    return t;
  }

  async function mostraFoglio(n, { riga = null, tieni = false } = {}) {
    const t = await allinea(n);
    const nuova = await chiedi('vista', { i: n, stato: t.stato || {} });
    const cambia = n !== i;
    i = n;
    v = nuova;
    if (cambia || !v.colonne.some((c) => c.c === colonna)) { const f = v.colonne.find((c) => c.filtrata); colonna = f ? f.c : null; }
    const vuoto = !v.righe && v.titoli < 0;
    const m = fogli[i].motivo;
    tabella.hidden = vuoto;
    avviso(!vuoto ? '' : m === 'grafico' ? 'Questo foglio è un grafico: si vede aprendo il file col suo programma.'
      : m === 'rovinato' ? 'Questo foglio è rovinato. Gli altri fogli del file si leggono.' : 'Questo foglio è vuoto.', m ? ['programma'] : []);
    disegnaFogli();
    await griglia.mostra(i, v, { larghezze: t.larghezze, riga, tieni });
    strumenti.suFiltra({ daCapo: cambia });
    disegnaStato();
    ricorda();
  }

  /** Ogni mossa passa da qui: cambia lo stato del foglio, si annulla con Ctrl+Z e resta per la prossima volta. */
  function segna() {
    // Il nome e non il posto: nel file riletto i fogli possono essersi spostati.
    indietro.push({ nome: fogli[i].nome, stato: stato(), larghezze: tenuto().larghezze });
    if (indietro.length > 200) indietro.shift();
    avanti = [];
    // Da qui Ctrl+Z è di questa pagina anche a mosse finite: annullando una volta di troppo non si deve uscire dal foglio.
    document.documentElement.dataset.filoCtrlZ = 'pagina';
  }
  async function cambia(fa, opz = {}) {
    segna();
    const s = fa({ ...stato() });
    if (s) tenuto().stato = s;
    await mostraFoglio(i, opz);
    // Subito, non con la pausa dello scorrere: una scheda chiusa appena dopo la mossa non deve perderla.
    scriviVista();
  }
  async function torna(da, a) {
    // Le mosse su un foglio che nel file non c'è più non si possono rifare.
    while (da.length && !fogli.some((f) => f.nome === da[da.length - 1].nome)) da.pop();
    const x = da[da.length - 1];
    if (!x) return false;
    const n = fogli.findIndex((f) => f.nome === x.nome);
    // Prima di toglierla dalla pila: `allinea` riporta anche le mosse che ci stanno dentro.
    const t = await allinea(n);
    if (da[da.length - 1] !== x) return torna(da, a);
    da.pop();
    a.push({ nome: x.nome, stato: t.stato, larghezze: t.larghezze });
    t.stato = x.stato;
    t.larghezze = x.larghezze;
    await mostraFoglio(n, { tieni: n === i });
    scriviVista();
    return true;
  }

  let giroRicorda = null;
  let daRicordare = false;
  // I filtri troppo grandi per essere ricordati: senza di loro il resto del file si ricorda lo stesso.
  const smisurati = new Set();
  function daTenere() {
    const senza = (t) => {
      const f = Object.entries((t.stato || {}).filtri || {});
      return f.some(([, x]) => smisurati.has(x)) ? { ...t, stato: { ...t.stato, filtri: Object.fromEntries(f.filter(([, x]) => !smisurati.has(x))) } } : t;
    };
    return { foglio: fogli[i].nome, fogli: Object.fromEntries(Object.entries(tenuti).map(([k, t]) => [k, senza(t)])) };
  }
  async function scriviVista() {
    clearTimeout(giroRicorda);
    if (!daRicordare || !fogli.length) return;
    daRicordare = false;
    const r = await manda(MSG.FOGLIO_TIENI_VISTA, { vista: daTenere() });
    if (!r || r.motivo !== 'grande') return;
    const filtri = Object.values(daTenere().fogli).flatMap((t) => Object.values((t.stato || {}).filtri || {}));
    if (!filtri.length) return;
    smisurati.add(filtri.map((x) => [JSON.stringify(x).length, x]).sort((a, b) => b[0] - a[0])[0][1]);
    avvisa('Questo filtro sceglie troppi valori uno per uno: vale adesso, ma riaprendo il file non lo ritrovi. Ordine e altri filtri sì.', { duration: 9000 });
    daRicordare = true;
    scriviVista();
  }
  function ricorda() { daRicordare = true; clearTimeout(giroRicorda); giroRicorda = setTimeout(scriviVista, 600); }

  const nomeColonna = (c) => { const x = v.colonne.find((q) => q.c === c); return x ? x.titolo || `Colonna ${x.lettera}` : ''; };

  // Clic sul titolo: in ordine, al contrario, di nuovo come nel file.
  function ordina(c) {
    colonna = c;
    const o = stato().ordine;
    const nuovo = !o || o.c !== c ? { c, verso: 1 } : o.verso === 1 ? { c, verso: -1 } : undefined;
    return cambia((s) => ({ ...s, ordine: nuovo }), { riga: 0 });
  }
  function cambiaFiltro(c, f) {
    return cambia((s) => {
      const filtri = { ...(s.filtri || {}) };
      delete filtri[c];
      if (f) filtri[c] = f;
      return { ...s, filtri };
    }, { riga: 0 });
  }
  function togliFiltri(menoLUltimo = false) {
    return cambia((s) => {
      const k = Object.keys(s.filtri || {});
      const ultimo = ultimoFiltro != null && k.includes(String(ultimoFiltro)) ? ultimoFiltro : k[k.length - 1];
      return { ...s, filtri: menoLUltimo && ultimo != null ? { [ultimo]: s.filtri[ultimo] } : {} };
    }, { riga: 0 });
  }
  let ultimoFiltro = null;
  function sposta(c, primaDi) {
    return cambia((s) => {
      const ora = v.colonne.map((x) => x.c);
      const fuori = [...new Set([...(s.colonne || []), ...tenuto().titoli.keys()])].filter((x) => !ora.includes(x));
      const resto = ora.filter((x) => x !== c);
      const p = primaDi == null ? resto.length : resto.indexOf(primaDi);
      resto.splice(p < 0 ? resto.length : p, 0, c);
      return { ...s, colonne: [...resto, ...fuori] };
    }, { tieni: true });
  }
  // `px` 0: larga quanto il suo testo più lungo, il doppio clic sul bordo.
  async function allarga(c, px) {
    const della = i;
    const w = px || griglia.larghezzaDi(c, await chiedi('piuLungo', { i, c }));
    if (della !== i || !v || (!px && w === griglia.larga(c))) return undefined;
    segna();
    const l = { ...tenuto().larghezze, [c]: w };
    tenuto().larghezze = l;
    ricorda();
    return griglia.mostra(i, v, { larghezze: l, tieni: true });
  }

  // Una riga trovata si mostra anche se un filtro la tiene fuori: si tolgono i filtri di quel foglio, e Ctrl+Z li rimette.
  async function vaiA({ foglio, r, c }) {
    if (foglio !== i) await mostraFoglio(foglio);
    let d = await chiedi('dove', { i, r, c });
    if (d.k < 0 && !d.sopra) {
      const daNascoste = d.nascosta && !stato().nascoste;
      await cambia((s) => ({ ...s, filtri: {}, nascoste: s.nascoste || daNascoste }), {});
      d = await chiedi('dove', { i, r, c });
      avvisa(daNascoste ? 'Era fra le righe nascoste: ora si vedono.' : 'Era fuori dai filtri: li ho tolti.');
    }
    if (d.j < 0 && (stato().spente || []).includes(c)) {
      await cambia((s) => ({ ...s, spente: s.spente.filter((x) => x !== c) }), {});
      d = await chiedi('dove', { i, r, c });
    }
    if (d.k >= 0) griglia.scegli({ k: d.k, j: Math.max(0, d.j) }, { porta: true });
    else tabella.scrollTop = 0;
  }

  // ── fogli e riga di stato ───────────────────────────────────────────────────
  function disegnaFogli() {
    const h = $('fogli');
    h.hidden = fogli.length < 2;
    if (h.hidden) return;
    if (h.children.length !== fogli.length || [...h.children].some((b, n) => b.textContent !== fogli[n].nome)) {
      h.textContent = '';
      fogli.forEach((f, n) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'fg-linguetta';
        b.setAttribute('role', 'tab');
        b.draggable = true;
        b.dataset.n = n;
        b.textContent = f.nome;
        if (f.nascosto) b.classList.add('fg-attenuato');
        b.title = [f.nome.length > 22 ? f.nome : '', f.motivo === 'grafico' ? 'Un grafico' : quante(f.righe, 'riga', 'righe'), f.nascosto ? 'Nel file è nascosto' : ''].filter(Boolean).join('\n');
        h.appendChild(b);
      });
    }
    [...h.children].forEach((b, n) => { b.classList.toggle('fg-ora', n === i); b.setAttribute('aria-selected', String(n === i)); });
    h.children[i].scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  $('fogli').addEventListener('click', (e) => {
    const b = e.target.closest('.fg-linguetta');
    if (b && Number(b.dataset.n) !== i) { griglia.scegli(null); mostraFoglio(Number(b.dataset.n), { riga: tenuto(Number(b.dataset.n)).riga || 0 }).then(() => griglia.fuoco()); }
  });
  $('fogli').addEventListener('contextmenu', (e) => {
    const b = e.target.closest('.fg-linguetta');
    if (!b) return;
    e.preventDefault();
    menu(e, b, [{ label: 'Copia il foglio', onClick: async () => { const t = await foglioIntero(Number(b.dataset.n)); copia(t.testo, t.html); } }]);
  });
  $('fogli').addEventListener('dragstart', (e) => {
    const b = e.target.closest('.fg-linguetta');
    if (!b) return;
    const n = Number(b.dataset.n);
    portaTesto(e.dataTransfer, `${fogli[n].nome}, ${file.nome}`, foglioIntero(n).then((t) => t.testo));
  });
  // Un foglio non ancora aperto ha comunque una vista, quella di partenza: la copia è ciò che si vedrebbe.
  async function foglioIntero(n) {
    const q = n === i ? v : await chiedi('vista', { i: n, stato: (await allinea(n)).stato || {} });
    return chiedi('copia', { i: n, k1: 0, k2: q.righe - 1, j1: 0, j2: q.colonne.length - 1, conTitoli: true });
  }

  const CONTI = { somma: 'somma', media: 'media', quante: 'quante', min: 'minimo', max: 'massimo' };
  const quali = () => { try { const x = JSON.parse(localStorage.getItem('fg-conti')); if (Array.isArray(x)) return x.filter((k) => CONTI[k]); } catch (_) {} return ['somma', 'media', 'quante']; };
  const conDecimali = (n, d) => N.cifra(n, { min: d ? 2 : 0, max: Math.max(2, d) });
  const senzaTotali = (r) => (r.totaliFuori === 1 ? 'Il totale scritto nel file non è contato' : 'I totali scritti nel file non sono contati');
  let conti = null;
  let giroConti = 0;

  function pezzo(testo, { fa = null, titolo = '', cls = '' } = {}) {
    const n = document.createElement(fa ? 'button' : 'span');
    if (fa) { n.type = 'button'; n.addEventListener('click', fa); }
    n.className = `fg-pezzo ${cls}`.trim();
    n.textContent = testo;
    if (titolo) n.title = titolo;
    return n;
  }
  function disegnaStato() {
    const h = $('stato');
    h.textContent = '';
    if (!v) return;
    const s = stato();
    const filtrate = Object.keys(s.filtri || {}).length > 0;
    const righe = document.createElement('span');
    righe.className = 'fg-righe';
    righe.appendChild(pezzo(filtrate ? `${N.cifra(v.viste)} di ${quante(v.totale, 'riga', 'righe')}` : quante(v.viste, 'riga', 'righe')));
    if (filtrate) righe.appendChild(pezzo('Mostra tutte', { fa: () => togliFiltri(), cls: 'fg-link', titolo: 'Toglie i filtri' }));
    const nel = [v.righeNascoste ? quante(v.righeNascoste, 'riga', 'righe') : '', v.colNascoste ? quante(v.colNascoste, 'colonna', 'colonne') : ''].filter(Boolean).join(' e ');
    if (nel) {
      const una = v.righeNascoste + v.colNascoste === 1;
      righe.appendChild(pezzo(`${nel} ${una ? 'nascosta' : 'nascoste'} nel file${v.mostraNascoste ? ', ora in vista' : ''}`, { cls: 'fg-stacco' }));
      righe.appendChild(pezzo(v.mostraNascoste ? 'Nascondi' : 'Mostra', { fa: () => cambia((q) => ({ ...q, nascoste: !q.nascoste }), { tieni: true }), cls: 'fg-link' }));
    }
    if (v.spente) {
      righe.appendChild(pezzo(`${quante(v.spente, 'colonna tolta', 'colonne tolte')} dalla vista`, { cls: 'fg-stacco' }));
      righe.appendChild(pezzo('Rimetti', { fa: () => cambia((q) => ({ ...q, spente: [] }), { tieni: true }), cls: 'fg-link' }));
    }
    h.appendChild(righe);
    const c = document.createElement('span');
    c.className = 'fg-conti';
    h.appendChild(c);
    disegnaConti();
  }
  function disegnaConti() {
    const h = $('stato').querySelector('.fg-conti');
    if (!h) return;
    h.textContent = '';
    if (!conti) return;
    const d = conti.decimali;
    const valori = { somma: conDecimali(conti.somma, d), media: conDecimali(conti.media, d), quante: N.cifra(conti.celle), min: conDecimali(conti.min, d), max: conDecimali(conti.max, d) };
    for (const k of quali()) {
      if (k !== 'quante' && !conti.numeri) continue;
      const fuori = conti.celle - conti.numeri;
      const titolo = k === 'quante' ? '' : [`Su ${quante(conti.numeri, 'numero', 'numeri')}`, fuori ? `, ${quante(fuori, 'cella', 'celle')} senza numeri` : '', conti.totaliFuori ? `\n${senzaTotali(conti)}` : ''].join('');
      const b = pezzo('', { fa: () => copia(valori[k].replace(/\./g, '')), titolo, cls: 'fg-conto' });
      b.draggable = true;
      const nome = document.createElement('span');
      nome.className = 'fg-conto-nome';
      nome.textContent = CONTI[k];
      b.append(nome, ` ${valori[k]}`);
      b.addEventListener('dragstart', (e) => portaTesto(e.dataTransfer, `${CONTI[k]} di ${conti.nome}`, valori[k], valori[k]));
      h.appendChild(b);
    }
  }
  $('stato').addEventListener('contextmenu', (e) => {
    if (!e.target.closest('.fg-conti')) return;
    e.preventDefault();
    const scelti = quali();
    const metti = (l) => { try { localStorage.setItem('fg-conti', JSON.stringify(l)); } catch (_) {} disegnaConti(); };
    menu(e, e.target.closest('.fg-conto'), Object.keys(CONTI).map((k) => (scelti.includes(k)
      ? { label: `Nascondi: ${CONTI[k]}`, onClick: () => metti(scelti.filter((x) => x !== k)) }
      : { label: `Mostra: ${CONTI[k]}`, onClick: () => metti(Object.keys(CONTI).filter((x) => scelti.includes(x) || x === k)) })).filter((x) => scelti.length > 1 || !x.label.startsWith('Nascondi')));
  });

  // Il testo di ciò che è scelto è pronto prima che serva: un trascinamento lo vuole nello stesso istante in cui parte.
  let pronta = null;
  let giroCopia = null;
  const MAX_PRONTA = 200000;
  async function suScelta() {
    const s = griglia.scelta();
    const a = griglia.ancora();
    if (a && v && v.colonne[a.J]) {
      const c = v.colonne[a.j].c;
      if (c !== colonna) { colonna = c; strumenti.suFiltra(); }
    }
    pronta = null;
    clearTimeout(giroCopia);
    const mio = ++giroConti;
    if (!s || (s.k1 === s.k2 && s.j1 === s.j2)) { conti = null; disegnaConti(); }
    if (!s) return;
    if ((s.k2 - s.k1 + 1) * (s.j2 - s.j1 + 1) <= MAX_PRONTA) giroCopia = setTimeout(async () => { const t = await testoScelto(); if (mio === giroConti) pronta = t; }, 60);
    if (s.k1 === s.k2 && s.j1 === s.j2) return;
    const r = a.colonna ? await chiedi('contiColonna', { i, c: v.colonne[s.j1].c }) : await chiedi('conti', { i, ...s });
    if (mio !== giroConti) return;
    conti = r.celle ? { ...r, nome: s.j1 === s.j2 ? nomeColonna(v.colonne[s.j1].c) : quante(r.celle, 'cella', 'celle') } : null;
    disegnaConti();
  }
  // I titoli escono con le righe quando se ne prendono più d'una: incollate altrove le colonne si capiscono.
  function testoScelto() {
    const s = griglia.scelta();
    if (!s) return Promise.resolve(null);
    return chiedi('copia', { i, ...s, conTitoli: s.k2 - s.k1 + 1 >= Math.min(v.righe, 1000) && v.righe > 1 });
  }
  async function copia(testo, html = '') {
    const ok = await window.SN_ACTIONS.scriviNegliAppunti(testo, html);
    if (ok) avvisa(window.SN_I18N.t('toast_copied')); else window.SN_POPUP.toastErrore('appunti_non_scritti');
  }
  async function copiaScelta() { const t = pronta || await testoScelto(); if (t) copia(t.testo, t.html); }

  // ── ciò che si porta via trascinando ────────────────────────────────────────
  function portaTesto(dt, titolo, testo, aVista = '') {
    const T = window.SN_TRASCINO_INTERNO;
    if (T) T.parte(dt, 'riferimento', Promise.resolve(testo).then((t) => ({ titolo, testo: intero(t) })));
    dt.setData('text/plain', aVista || (typeof testo === 'string' ? `${titolo}\n\n${testo}` : titolo));
    dt.effectAllowed = 'copyMove';
  }
  // Un riferimento in chat ha un tetto: le righe oltre si contano, non spariscono.
  function intero(t) {
    const max = 85000;
    if (t.length <= max) return t;
    const taglio = t.lastIndexOf('\n', max);
    const dentro = t.slice(0, taglio > 0 ? taglio : max);
    const fuori = t.slice(dentro.length).split('\n').length - 1;
    return `${dentro}\n[Le altre ${N.cifra(fuori)} righe non ci stanno in un trascinamento: il file intero è ${file.percorso}]`;
  }
  let colonnaPronta = null;
  function preparaColonna(c) {
    colonnaPronta = null;
    const j = v.colonne.findIndex((x) => x.c === c);
    if (j < 0) return;
    const p = chiedi('copia', { i, k1: 0, k2: v.righe - 1, j1: j, j2: j, conTitoli: true });
    colonnaPronta = { c, p, t: null };
    p.then((t) => { if (colonnaPronta && colonnaPronta.p === p) colonnaPronta.t = t; }, () => {});
  }
  function portaVia(dt, cosa) {
    if (cosa.tipo === 'titolo') {
      const q = colonnaPronta && colonnaPronta.c === cosa.c ? colonnaPronta : null;
      if (!q) return false;
      portaTesto(dt, `${nomeColonna(cosa.c)}, ${file.nome}`, q.p.then((t) => t.testo), q.t ? q.t.testo : '');
      if (q.t && q.t.html) dt.setData('text/html', q.t.html);
      return true;
    }
    if (!pronta) return false;
    const s = griglia.scelta();
    const una = s.k1 === s.k2 && s.j1 === s.j2;
    portaTesto(dt, una ? nomeColonna(v.colonne[s.j1].c) || file.nome : `${fogli.length > 1 ? `${fogli[i].nome}, ` : ''}${file.nome}`, pronta.testo, pronta.testo);
    if (pronta.html) dt.setData('text/html', pronta.html);
    return true;
  }

  // ── tasto destro ────────────────────────────────────────────────────────────
  function menu(e, elemento, voci, spiegazione = '') {
    const M = window.SN_MENU_ICONS;
    if (M && M.apriVoci) M.apriVoci({ x: e.clientX, y: e.clientY, voci: voci.filter(Boolean), elemento, spiegazione });
  }
  const conTitoliA = (r) => cambia((s) => ({ nascoste: s.nascoste, titoli: r }), { riga: 0 });
  const titoliQui = (r) => ({ label: 'I titoli sono qui', verbo: 'setAs', onClick: () => conTitoliA(r) });
  async function suMenu(e, b) {
    if (b.tipo === 'sopra') {
      menu(e, b.elemento, [{ label: 'Copia la riga', onClick: () => copia(b.testo) }, titoliQui(b.r)]);
      return;
    }
    if (b.tipo === 'titolo') { menuTitolo(e, b); return; }
    const c = v.colonne[b.j].c;
    const s = griglia.scelta();
    const piu = s && (s.k1 !== s.k2 || s.j1 !== s.j2);
    const f = b.cella.f;
    menu(e, b.elemento, [
      { label: piu ? 'Copia le celle' : 'Copia', onClick: () => copiaScelta(), tasti: window.SN_TASTI.etichetta('Ctrl+C') },
      f && f.trim() ? { label: 'Copia la formula', onClick: () => copia(`=${f.replace(/^=/, '')}`) } : null,
      b.tipo === 'cella' && !piu ? { label: 'Mostra solo questo valore', verbo: 'only', onClick: () => { ultimoFiltro = c; cambiaFiltro(c, { solo: [b.cella.t] }); } } : null,
      (stato().filtri || {})[c] ? { label: 'Togli il filtro da questa colonna', onClick: () => cambiaFiltro(c, null) } : null,
      b.r >= 0 && !Object.keys(stato().filtri || {}).length && !stato().ordine ? titoliQui(b.r) : null,
      ...vociDelFile(),
    ], f ? (f.trim() ? `Formula: =${f.replace(/^=/, '')}` : 'Questo valore lo calcola una formula.') : '');
  }
  const TIPI = { testo: 'Leggi come testo', numero: 'Leggi come numero', data: 'Leggi come data' };
  async function menuTitolo(e, b) {
    const c = b.c;
    const col = v.colonne.find((x) => x.c === c);
    const x = e.clientX;
    const y = e.clientY;
    const r = await chiedi('contiColonna', { i, c });
    const d = r.decimali;
    const leggi = (tipo) => cambia((s) => {
      const letture = { ...(s.letture || {}) };
      if (tipo) letture[c] = tipo; else delete letture[c];
      return { ...s, letture };
    }, { tieni: true });
    menu({ clientX: x, clientY: y }, b.elemento, [
      { label: 'Filtra i valori', verbo: 'only', onClick: () => { colonna = c; strumento('filtra'); } },
      col.filtrata ? { label: 'Togli il filtro', onClick: () => cambiaFiltro(c, null) } : null,
      { label: 'Copia la colonna', onClick: async () => { const t = await chiedi('copia', { i, k1: 0, k2: v.righe - 1, j1: v.colonne.indexOf(col), j2: v.colonne.indexOf(col), conTitoli: true }); copia(t.testo, t.html); } },
      r.numeri ? { label: 'Copia la somma', onClick: () => copia(conDecimali(r.somma, d).replace(/\./g, '')) } : null,
      r.numeri ? { label: 'Copia la media', onClick: () => copia(conDecimali(r.media, d).replace(/\./g, '')) } : null,
      ...Object.keys(TIPI).filter((t) => t !== col.tipo).map((t) => ({ label: TIPI[t], verbo: 'setAs', onClick: () => leggi(t) })),
      (stato().letture || {})[c] ? { label: 'Leggi come sceglie Filo', verbo: 'setAs', onClick: () => leggi('') } : null,
      v.colonne.length > 1 ? { label: 'Nascondi la colonna', onClick: () => cambia((s) => ({ ...s, spente: [...(s.spente || []), c] }), { tieni: true }) } : null,
      v.titoli >= 0 ? { label: 'Questi non sono titoli', verbo: 'putBack', onClick: () => conTitoliA(-1) } : null,
    ], [r.numeri ? `Somma ${conDecimali(r.somma, d)}, media ${conDecimali(r.media, d)}, su ${quante(r.numeri, 'numero', 'numeri')}` : '', r.numeri && r.totaliFuori ? senzaTotali(r) : ''].filter(Boolean).join('. '));
  }
  const vociDelFile = () => [
    file && file.diTesto ? { label: 'Mostra come testo', onClick: () => manda(MSG.FOGLIO_COME_TESTO) } : null,
    { label: 'Apri col suo programma', onClick: () => colProgramma() },
    { label: 'Mostra nella cartella', onClick: () => manda(MSG.FOGLIO_NELLA_CARTELLA) },
  ].filter(Boolean);
  // Dove non c'è una cella (il fondo, il margine) il tasto destro di Filo porta comunque le voci del file.
  window.SN_VOCI_PAGINA = Array.isArray(window.SN_VOCI_PAGINA) ? window.SN_VOCI_PAGINA : [];
  window.SN_VOCI_PAGINA.push((t) => (file && $('foglio').contains(t) ? vociDelFile() : []));

  async function colProgramma() {
    const r = await manda(MSG.FOGLIO_COL_PROGRAMMA);
    const detto = r && r.ok ? r.detto : (r && r.frase) || 'Il programma non si è aperto. Riprova.';
    if (detto) avvisa(detto, { duration: 6000 });
  }

  // ── pannello e tasti ────────────────────────────────────────────────────────
  const parola = (k, val) => {
    try { if (val === undefined) return localStorage.getItem(`fg-${k}`) === '1'; localStorage.setItem(`fg-${k}`, val ? '1' : '0'); } catch (_) {}
    return !!val;
  };
  const strumenti = window.SN_FOGLIO_STRUMENTI.crea({
    icona, chiedi, menu, copia, portaTesto, vaiA, colProgramma,
    foglio: () => i, fogli: () => fogli, colonna: () => colonna, vista: () => v, stato,
    cambiaFiltro: (c, f) => { ultimoFiltro = c; return cambiaFiltro(c, f); },
    togliFiltri, parole: parola,
  });
  function creaPannello() {
    pannello = window.SN_PANNELLO_DESTRO && window.SN_PANNELLO_DESTRO.crea({
      app: 'foglio', elementi: strumenti.elementi, tieniAperto: true, scorrevole: () => tabella,
    });
  }
  async function strumento(quale) {
    if (!pannello) return;
    if (!pannello.elementi().includes(quale)) await pannello.aggiungi(quale);
    pannello.apri('tasto');
    if (quale === 'filtra') strumenti.suFiltra();
    // Subito, o le prime lettere di chi scrive in fretta si perdono; di nuovo dopo, se lo strumento è appena nato.
    if (quale === 'cerca' && strumenti.fuocoCerca()) return;
    requestAnimationFrame(() => (quale === 'cerca' ? strumenti.fuocoCerca() : strumenti.fuocoFiltra()));
  }

  const griglia = window.SN_FOGLIO_GRIGLIA.crea(tabella, {
    chiedi, icona, suScelta, suOrdina: ordina, suSposta: sposta, suLarga: allarga, suMenu, portaVia, preparaColonna,
    suScorri: () => { tenuto().riga = griglia.primaRiga(); ricorda(); },
  });

  const siScrive = (t) => !!(t && t.closest && t.closest('input:not([type="checkbox"]), textarea, [contenteditable]'));
  document.addEventListener('keydown', async (e) => {
    const mod = (e.ctrlKey || e.metaKey) && !e.altKey;
    if (!mod || !v) return;
    const k = e.key.toLowerCase();
    if (k === 'f' && !e.shiftKey) { e.preventDefault(); strumento('cerca'); return; }
    if (siScrive(e.target)) return;
    if (k === 'c' && !e.shiftKey && griglia.scelta() && !String(getSelection())) { e.preventDefault(); copiaScelta(); }
    if (k === 'z' && !e.shiftKey && indietro.length) { e.preventDefault(); torna(indietro, avanti); }
    if ((k === 'y' || (k === 'z' && e.shiftKey)) && avanti.length) { e.preventDefault(); torna(avanti, indietro); }
  });
  // Un altro foglio lasciato qui si apre accanto; un'immagine resta alla chat, che la prende da sé.
  const altroFile = (e) => !e.defaultPrevented && Array.from((e.dataTransfer && e.dataTransfer.items) || []).some((x) => x.kind === 'file' && !/^image\//.test(x.type));
  document.addEventListener('dragover', (e) => { if (altroFile(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
  document.addEventListener('drop', async (e) => {
    if (!altroFile(e)) return;
    e.preventDefault();
    for (const f of Array.from(e.dataTransfer.files)) {
      const percorso = window.filo && window.filo.percorsoDelFile ? window.filo.percorsoDelFile(f) : '';
      const r = percorso ? await manda(MSG.FILE_APRI, { percorso }) : null;
      if (r && r.frase && window.SN_POPUP) window.SN_POPUP.showToast(r.frase);
    }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) scriviVista(); else guardaDisco(); });
  window.addEventListener('focus', guardaDisco);
  window.addEventListener('pagehide', scriviVista);

  apri();
})();
