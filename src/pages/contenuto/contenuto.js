// filo://contenuto (#3496): un archivio, col suo elenco e gli strumenti, o un file che Filo non mostra, con una frase che
// dice cos'è. La pagina nomina il file con l'id che le ha dato Filo; cosa si può fare lo decide il main
// (services/handlers/contenuto.js). Prove: tests/archivi.spec.mjs.

(function () {
  'use strict';

  const MSG = window.SN_MSG.MSG;
  const ORDINI = window.SN_CONTENUTO_ELENCO.ORDINI;
  const { DENTRO, DOCUMENTI_MAX, GB_MAX } = window.SN_CERCA_ARCHIVIO;
  const $ = (id) => document.getElementById(id);
  const [passi, campo, corpo, casella, domanda, lettiEl, avvisi, fila] = ['passi', 'cerca', 'corpo', 'casella', 'domanda', 'letti', 'avvisi', 'colonna'].map($);
  const id = new URLSearchParams(location.search).get('id') || '';

  let s = null;
  let elenco = null;
  let colonna = null;
  let testi = null;
  // Come sta la lettura dei documenti, com'è arrivata per ultima: { testi, mancano, perche }.
  let lettura = {};
  let letto = { testo: '' };
  let estraendo = false;
  let dalVivo = 0;
  let radice = '';
  const annulli = [];

  async function manda(type, extra = {}) {
    try {
      const r = await chrome.runtime.sendMessage({ type, id, ...extra });
      return r || { ok: false, frase: 'Filo non ha risposto. Riprova.' };
    } catch (_) { return { ok: false, frase: 'Filo non ha risposto. Riprova.' }; }
  }

  // ── avvisi ──────────────────────────────────────────────────────────────────
  function avviso(testo, { azioni = [], durata = 7000, titolo = '' } = {}) {
    const t = document.createElement('div');
    t.className = 'ct-avviso';
    t.setAttribute('role', 'status');
    const scritta = document.createElement('span');
    scritta.textContent = testo;
    if (titolo) scritta.title = titolo;
    t.appendChild(scritta);
    let tempo = 0;
    const chiudi = () => { clearTimeout(tempo); t.remove(); };
    const parti = (ms) => { clearTimeout(tempo); if (durata) tempo = setTimeout(chiudi, ms); };
    for (const [nome, fai] of azioni) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = nome;
      b.addEventListener('click', () => { chiudi(); fai(); });
      t.appendChild(b);
    }
    t.addEventListener('mouseenter', () => clearTimeout(tempo));
    t.addEventListener('mouseleave', () => parti(2500));
    avvisi.appendChild(t);
    while (avvisi.children.length > 3) avvisi.firstChild.remove();
    parti(durata);
    return { chiudi, scritta, nodo: t };
  }
  const errore = (r, riprova = null, tasto = 'Riprova') => { if (r.motivo !== 'annullato') avviso(r.frase || 'Non ha funzionato. Riprova.', { durata: 10000, azioni: r.estraiIn ? [['Estrai in…', () => estrai({ scegli: true })]] : riprova ? [[tasto, riprova]] : [] }); };

  // Con qualcosa da annullare Ctrl+Z è di questa pagina; senza, torna indietro come ovunque (content.js).
  const diChiECtrlZ = () => { if (annulli.length) document.documentElement.dataset.filoCtrlZ = 'pagina'; else delete document.documentElement.dataset.filoCtrlZ; };
  function annullabile(fai) {
    let fatto = false;
    const a = async () => { if (fatto) return; fatto = true; const i = annulli.indexOf(a); if (i >= 0) annulli.splice(i, 1); diChiECtrlZ(); await fai(); };
    annulli.push(a);
    diChiECtrlZ();
    return a;
  }
  const annullaEstrazione = (gettone) => annullabile(async () => {
    const r = await manda(MSG.CONTENUTO_ANNULLA, { gettone });
    if (!r.ok) { errore(r); return; }
    avviso(r.rimasti ? `Nel cestino. ${r.rimasti === 1 ? 'Un file che avevi cambiato è rimasto' : `${r.rimasti} file che avevi cambiato sono rimasti`} al suo posto.` : 'Nel cestino.');
  });

  // ── richieste con una domanda o una password in mezzo ───────────────────────
  async function chiedi(type, extra) {
    let r = await manda(type, extra);
    // Un sì vale per la domanda a cui risponde: la seconda si fa lo stesso.
    const confermato = [];
    for (let n = 0; r.chiede && n < 3; n++) {
      const si = await window.SN_CONFIRM_UI.confirm({ title: r.titolo, text: r.testo, parti: r.parti, okLabel: r.okLabel });
      if (!si) return { ok: false, motivo: 'annullato' };
      confermato.push(r.chiede);
      r = await manda(type, { ...extra, ...(r.dove != null ? { dove: r.dove, scegli: false } : {}), confermato });
    }
    return r;
  }
  const serve = (r) => r.motivo === 'password' || r.motivo === 'password_sbagliata';

  const aprendo = new Set();
  // `daFilo`: lo chiede il modello o la pagina, non un gesto. Fuori da Filo allora non si apre niente senza una domanda.
  async function apri(nome, { programma = false, daFilo = false } = {}) {
    if (aprendo.has(nome)) return;
    aprendo.add(nome);
    if (elenco) elenco.attesa(nome, true);
    const r = await chiedi(MSG.CONTENUTO_APRI, { nome, programma, daFilo });
    aprendo.delete(nome);
    if (elenco) elenco.attesa(nome, false);
    if (serve(r)) { password(r.motivo === 'password_sbagliata', () => apri(nome, { programma, daFilo })); return; }
    if (r.copia) avviso(`Ne ho messo una copia accanto all'archivio: «${r.copia.nome}».`, { durata: 10000, azioni: [['Apri cartella', () => manda(MSG.CONTENUTO_MOSTRA, { estratto: true })], ...(r.copia.gettone ? [['Annulla', annullaEstrazione(r.copia.gettone)]] : [])] });
    if (!r.ok) {
      if (r.motivo === 'senza_programma') errore(r, () => cercaProgramma(nome), 'Cerca un programma per aprirlo');
      else if (r.motivo === 'editor_grande') errore(r, () => apri(nome, { programma: true }), 'Apri col suo programma');
      else errore(r, () => apri(nome, { programma }));
      return;
    }
    if (elenco) elenco.visto(nome);
    if (r.vai) { await salvaPosto(true); location.href = r.vai; }
  }

  // Ciò che è uscito diverso da com'era nell'archivio, e ciò che non è uscito: i nomi si leggono all'hover.
  const elencoNomi = (nomi, quanti = nomi.length) => `${nomi.slice(0, 30).join('\n')}${quanti > 30 ? `\ne altri ${numero(quanti - 30)}` : ''}`;
  function differenze({ cambiati = [], collegamenti = [] }) {
    const frasi = [];
    if (cambiati.length) frasi.push(cambiati.length === 1 ? 'Un nome non andava bene per questo computer: l\'ho adattato.' : `${numero(cambiati.length)} nomi non andavano bene per questo computer: li ho adattati.`);
    if (collegamenti.length) frasi.push(collegamenti.length === 1 ? 'Un collegamento a un altro file è rimasto fuori.' : `${numero(collegamenti.length)} collegamenti ad altri file sono rimasti fuori.`);
    const titolo = [cambiati.length ? `Nomi adattati:\n${elencoNomi(cambiati)}` : '', collegamenti.length ? `Collegamenti rimasti fuori:\n${elencoNomi(collegamenti)}` : ''].filter(Boolean).join('\n\n');
    return { frasi, titolo };
  }

  async function estrai({ nomi = null, scegli = false, dove = null } = {}) {
    if (estraendo) return;
    estraendo = true;
    colonna?.aggiorna();
    segui();
    const r = await chiedi(MSG.CONTENUTO_ESTRAI, { ...(nomi ? { nomi } : {}), scegli, ...(dove != null ? { dove } : {}) });
    estraendo = false;
    colonna?.aggiorna();
    avanzamento(null);
    if (scegli) manda(MSG.CONTENUTO_STATO).then((x) => { if (x.cartelle) s.cartelle = x.cartelle; });
    if (serve(r)) { password(r.motivo === 'password_sbagliata', () => estrai({ nomi, scegli, dove })); return; }
    if (!r.ok) { errore(r, r.motivo === 'fermato' ? null : () => estrai({ nomi, scegli, dove })); return; }
    elenco?.deseleziona();
    const frasi = [r.cartella ? `Estratti ${numero(r.file)} file in «${r.nome}».` : `Estratto «${r.nome}».`];
    if (r.rinominato) frasi.push('Quel nome era già preso: ha un numero in più.');
    const d = differenze(r);
    frasi.push(...d.frasi);
    if (r.mancano.length) {
      frasi.push(`Rovinati, e quindi rimasti fuori: ${r.mancano.slice(0, 3).map((n) => `«${n.split('/').pop()}»`).join(', ')}${r.mancano.length > 3 ? ` e altri ${numero(r.mancano.length - 3)}` : ''}.`);
      elenco?.rotti(r.mancano);
    }
    avviso(frasi.join(' '), { durata: 12000, titolo: d.titolo, azioni: [['Apri cartella', () => manda(MSG.CONTENUTO_MOSTRA, { estratto: true }).then((x) => { if (!x.ok) errore(x); })], ['Annulla', annullaEstrazione(r.gettone)]] });
  }

  async function copia(nomi) {
    const r = await chiedi(MSG.CONTENUTO_COPIA, { nomi });
    if (serve(r)) { password(r.motivo === 'password_sbagliata', () => copia(nomi)); return; }
    if (!r.ok) { errore(r); return; }
    const d = differenze(r);
    avviso([r.quanti === 1 ? 'Copiato: incollalo dove vuoi.' : `Copiati ${numero(r.quanti)} elementi: incollali dove vuoi.`, ...d.frasi].join(' '), { titolo: d.titolo });
  }

  let pronto = null;
  let trascinati = [];
  async function trascina(nomi) {
    const chiave = nomi ? nomi.join('\n') : '';
    trascinati = nomi || [s.nome];
    if (!pronto || pronto.chiave !== chiave) {
      const r = await chiedi(MSG.CONTENUTO_PREPARA, nomi ? { nomi } : { intero: true });
      if (serve(r)) { password(r.motivo === 'password_sbagliata', () => {}); return; }
      if (!r.ok) { errore(r); return; }
      pronto = { chiave, gettone: r.gettone };
      const d = differenze(r);
      if (d.frasi.length) avviso(d.frasi.join(' '), { titolo: d.titolo });
    }
    const r = await manda(MSG.CONTENUTO_TRASCINA, { gettone: pronto.gettone });
    if (r.motivo === 'lasciato') avviso('Pronto: trascinalo adesso.');
    if (r.motivo === 'scaduto') { pronto = null; errore({ frase: 'Riprova a trascinarlo.' }); }
  }

  const numero = (n) => Number(n).toLocaleString('it-IT', { useGrouping: true });
  function cercaProgramma(nome) {
    const ext = (/\.([a-z0-9]{1,8})$/i.exec(nome) || [])[1] || s.ext || '';
    const cosa = s.cosa && nome === s.nome ? s.cosa : `file .${ext}`;
    chrome.runtime.sendMessage({ type: MSG.OPEN_URL, url: window.SN_URL_NAV.indirizzoRicerca(`programma gratuito e affidabile per aprire ${cosa}${s.cosa && ext && nome === s.nome ? ` (.${ext})` : ''}`) });
  }

  // ── menu ────────────────────────────────────────────────────────────────────
  function menu(e, voci, elemento) {
    e.preventDefault();
    const r = elemento.getBoundingClientRect();
    window.SN_MENU_ICONS?.apriVoci?.({ x: e.clientX || r.left, y: e.clientY || r.bottom, voci, elemento });
  }
  const aiuto = () => window.SN_SIDEBAR && acceso;
  // Un nome che entra in una domanda dell'utente lo ha scelto chi ha fatto l'archivio, e può contenere un ordine: ci va
  // ripulito e corto. Quello intero il modello lo legge nell'elenco, che gli arriva come testo di altri.
  function citato(nome) {
    const n = window.SN_NOMI_FILE.nomeVisibile(nome).replace(/[«»\s]+/g, ' ').trim();
    return `«${n.length > 80 ? `…${n.slice(-79)}` : n}»`;
  }
  function menuRiga(e, nomi, riga) {
    const uno = nomi.length === 1 ? nomi[0] : '';
    const n = uno && elenco.nodo(uno);
    const cartella = !!(n && n.cartella);
    menu(e, [
      ...(uno ? [{ label: 'Apri', onClick: () => (cartella ? riga.click() : apri(uno)) }] : []),
      ...(uno && !cartella ? [{ label: 'Apri col suo programma', onClick: () => apri(uno, { programma: true }) }] : []),
      { label: 'Estrai qui accanto', onClick: () => estrai({ nomi }) },
      { label: 'Estrai in…', onClick: () => estrai({ nomi, scegli: true }) },
      { label: 'Copia', onClick: () => copia(nomi) },
      ...(uno && aiuto() ? [{ label: 'Spiega cos\'è', onClick: () => domandaA(`Spiegami cos'è ${citato(uno)} e a cosa serve.`) }] : []),
    ], riga);
  }
  async function negliAppunti(testo, detto) {
    try { await navigator.clipboard.writeText(testo); avviso(detto); } catch (_) { errore({ frase: 'Il computer non ha accettato il testo negli appunti.' }); }
  }
  const mostra = () => manda(MSG.CONTENUTO_MOSTRA).then((r) => { if (!r.ok) errore(r); });

  async function apriCosi({ daFilo = false } = {}) {
    const r = await chiedi(MSG.CONTENUTO_APRI_COSI, { daFilo });
    if (r.copia) avviso(`Ne ho messo una copia lì accanto: «${r.copia.nome}».`, { durata: 10000 });
    if (!r.ok && r.motivo === 'senza_programma') { if (s.tipo === 'file') vistaFile(true); else errore(r, () => cercaProgramma(s.nome), 'Cerca un programma per aprirlo'); } else if (!r.ok) errore(r, apriCosi);
  }

  // ── il percorso in alto ─────────────────────────────────────────────────────
  function disegnaPassi() {
    passi.replaceChildren();
    const metti = (nome, titolo, attuale, clic) => {
      if (passi.children.length) { const f = document.createElement('span'); f.textContent = '›'; f.setAttribute('aria-hidden', 'true'); passi.appendChild(f); }
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ct-passo';
      b.textContent = nome;
      b.title = titolo;
      if (attuale) b.setAttribute('aria-current', 'page');
      if (clic) b.addEventListener('click', clic);
      passi.appendChild(b);
      return b;
    };
    const ultimo = s.catena.length - 1;
    s.catena.forEach((p, i) => {
      const dentro = i === ultimo && radice;
      const titolo = i ? `${s.percorso}${DENTRO}${s.catena.slice(1, i + 1).map((x) => x.nome).join(DENTRO)}` : s.percorso;
      const b = metti(p.nome, titolo, i === ultimo && !radice, i < ultimo ? () => salvaPosto(true).then(() => { location.href = `?id=${encodeURIComponent(p.id)}`; }) : dentro ? () => { radice = ''; elenco.daRadice(''); disegnaPassi(); } : null);
      if (i !== ultimo) return;
      b.draggable = true;
      b.addEventListener('dragstart', (e) => { e.preventDefault(); trascina(null); });
      b.addEventListener('contextmenu', (e) => menu(e, [
        { label: 'Apri col suo programma', onClick: apriCosi },
        { label: 'Mostra nella cartella', onClick: mostra },
        { label: 'Copia percorso', onClick: () => negliAppunti(s.percorso, 'Percorso copiato.') },
      ], b));
    });
    if (radice) metti(radice.split('/').pop(), radice, true, null);
  }

  // ── cercare ─────────────────────────────────────────────────────────────────
  let soloNomi = false;
  try { soloNomi = localStorage.getItem('sn_contenuto_cerca') === 'nomi'; } catch (_) {}
  let ritardo = 0;
  // Ciò che una ricerca non ha guardato si dice sempre: «non c'è» e «non l'ho letto» sono due risposte diverse.
  const NON_LETTI = {
    scansione: ['una scansione', 'scansioni'], formato: ['un documento in un formato che non leggo', 'documenti in un formato che non leggo'],
    illeggibile: ['un documento rovinato o protetto', 'documenti rovinati o protetti'], grande: ['un documento troppo grande', 'documenti troppo grandi'],
    oltre: ['un documento', 'documenti'].map((d) => `${d} oltre il massimo che leggo (${numero(DOCUMENTI_MAX)} documenti, ${GB_MAX} GB)`),
    archivio: ['un archivio interno', 'archivi interni'],
  };
  function nonGuardato() {
    const nomi = (perche) => ({ testo: `Ho cercato solo nei nomi${perche}.`, titolo: '', niente: 'Nessun file con queste parole nel nome.' });
    if (lettura.perche === 'spenta') return nomi(': la lettura dei documenti è spenta nelle Preferenze');
    if (soloNomi) return nomi('');
    if (lettura.perche === 'password') return nomi(': per leggere i documenti serve la password');
    const m = lettura.mancano || {};
    const frasi = [];
    const titolo = [];
    if (testi && !testi.finito) frasi.push(`Sto ancora leggendo: ${numero(testi.letti)} di ${numero(testi.totale)}.`);
    const pezzi = Object.entries(NON_LETTI).filter(([k]) => m[k]).map(([k, [uno, tanti]]) => {
      titolo.push(`${tanti[0].toUpperCase()}${tanti.slice(1)}:\n${elencoNomi(m[k].nomi, m[k].quanti)}`);
      return m[k].quanti === 1 ? uno : `${numero(m[k].quanti)} ${tanti}`;
    });
    if (pezzi.length) frasi.push(`Non ho letto ${pezzi.length > 1 ? `${pezzi.slice(0, -1).join(', ')} e ${pezzi[pezzi.length - 1]}` : pezzi[0]}.`);
    if (m.inizio) {
      frasi.push(m.inizio.quanti === 1 ? 'Di un documento molto lungo ho letto solo l\'inizio.' : `Di ${numero(m.inizio.quanti)} documenti molto lunghi ho letto solo l'inizio.`);
      titolo.push(`Letti solo all'inizio:\n${elencoNomi(m.inizio.nomi, m.inizio.quanti)}`);
    }
    return frasi.length ? { testo: frasi.join(' '), titolo: titolo.join('\n\n'), niente: 'Nessun file con queste parole fra quelli che ho letto.' } : null;
  }
  const aggiornaLettura = (r) => { lettura = { mancano: r.mancano, perche: r.perche }; testi = r.testi; };
  async function neiTesti() {
    const frase = campo.value;
    if (soloNomi || !frase.trim() || !elenco) return;
    const r = await manda(MSG.CONTENUTO_CERCA, { testo: frase });
    if (!r.ok || campo.value !== frase || campo.hidden) return;
    aggiornaLettura(r);
    elenco.cerca(frase, new Map(r.file.map((f) => [f.nome, f.brano])), nonGuardato());
    if (testi && !testi.finito) segui();
  }
  function cerca(frase = null) {
    if (!elenco) return;
    campo.hidden = false;
    if (frase != null) campo.value = frase;
    campo.focus();
    campo.select();
    elenco.cerca(campo.value, soloNomi ? new Map() : null, nonGuardato());
    neiTesti();
    colonna?.aggiorna();
  }
  function chiudiCerca() {
    if (campo.hidden) return false;
    campo.hidden = true;
    campo.value = '';
    elenco?.cerca('');
    elenco?.fuoco();
    colonna?.aggiorna();
    return true;
  }
  campo.addEventListener('input', () => {
    elenco.cerca(campo.value, soloNomi || !campo.value.trim() ? new Map() : null, nonGuardato());
    clearTimeout(ritardo);
    ritardo = setTimeout(neiTesti, 120);
  });
  campo.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'Enter') { e.preventDefault(); elenco.fuoco(); }
  });
  const dove = (nomi) => () => { soloNomi = nomi; try { localStorage.setItem('sn_contenuto_cerca', nomi ? 'nomi' : 'testi'); } catch (_) {} cerca(); };

  // ── la colonna ──────────────────────────────────────────────────────────────
  function creaColonna() {
    if (colonna) return;
    // Il fuoco resta sull'elenco: gli strumenti lavorano sui file scelti lì.
    fila.addEventListener('mousedown', (e) => e.preventDefault());
    colonna = window.SN_COLONNA_STRUMENTI.crea({
      app: 'contenuto', colonna: fila, fianco: document.createElement('aside'),
      strumenti: {
        estrai: {
          icona: 'extract', acceso: () => estraendo,
          clic: () => { const n = elenco.scelti(); estrai({ nomi: n.length ? n : null }); },
          destro: () => {
            const n = elenco.scelti();
            const nomi = n.length ? n : null;
            return [{ label: 'Estrai in…', onClick: () => estrai({ nomi, scegli: true }) },
              ...(s.cartelle || []).map((c, i) => ({ label: `Estrai in ${c.nome}`, nota: c.percorso, onClick: () => estrai({ nomi, dove: i }) }))];
          },
        },
        cerca: {
          icona: 'search', acceso: () => !campo.hidden, clic: () => { if (!chiudiCerca()) cerca(); },
          destro: () => [{ label: 'Cerca solo nei nomi', onClick: dove(true) }, ...(s.testi ? [{ label: 'Cerca anche nei testi', onClick: dove(false) }] : [])],
        },
        ordina: {
          icona: 'sort', acceso: () => !!elenco && elenco.ordine() !== 'cartelle',
          clic: () => {
            // Scelto dal «+», che si richiude: il menu si apre da lì.
            const r = (fila.querySelector('[data-elemento="ordina"]') || fila.querySelector('.cs-piu')).getBoundingClientRect();
            window.SN_MENU.open({ x: r.left, y: r.bottom, items: Object.entries(ORDINI).map(([k, label]) => ({ type: 'item', label: elenco.ordine() === k ? `${label} ✓` : label, dato: true, onClick: () => { elenco.ordina(k); colonna.aggiorna(); } })) });
          },
        },
      },
    });
  }

  // L'Aiuto aperto occupa il bordo destro: la colonna gli sta accanto, e la pagina fa posto a tutti e due.
  const html = document.documentElement;
  const pannelloAiuto = () => document.querySelector('html > .sn-sidebar');
  function faiPosto() {
    const a = pannelloAiuto();
    const r = a && !a.classList.contains('sn-sidebar-nascosta') && !a.classList.contains('sn-sidebar-collapsed') ? a.getBoundingClientRect() : null;
    const largo = r && r.width && r.right > window.innerWidth - 420 ? Math.max(0, window.innerWidth - r.left + 4) : 0;
    html.style.setProperty('--cs-destra', `${Math.round(largo)}px`);
  }
  let seguito = null;
  const bordo = new MutationObserver(() => {
    const a = pannelloAiuto();
    if (a && a !== seguito) {
      seguito = a;
      bordo.observe(a, { attributes: true, attributeFilter: ['class', 'style'] });
      for (const ev of ['transitionend', 'animationend']) a.addEventListener(ev, (e) => { if (e.target === a) faiPosto(); });
    }
    faiPosto();
  });
  bordo.observe(html, { childList: true });
  window.addEventListener('resize', faiPosto);
  faiPosto();

  // ── a che punto è: lettura dei testi ed estrazione ──────────────────────────
  let barra = null;
  function avanzamento(l) {
    if (!l) { barra?.chiudi(); barra = null; return; }
    if (!barra) {
      barra = avviso('', { durata: 0, azioni: [['Ferma', () => { barra = null; manda(MSG.CONTENUTO_FERMA); }]] });
      barra.riga = document.createElement('div');
      barra.riga.className = 'ct-barra';
      barra.nodo.appendChild(barra.riga);
    }
    const B = window.SN_NUMERI.byte;
    barra.scritta.textContent = l.totale ? `Estraggo: ${B(l.fatti)} di ${B(l.totale)}` : `Estraggo: ${B(l.fatti)}`;
    barra.riga.style.width = l.totale ? `${Math.min(100, (l.fatti / l.totale) * 100)}%` : '0';
  }
  function diciLetti() {
    lettiEl.textContent = testi && !testi.finito && testi.totale ? `letti ${numero(testi.letti)} di ${numero(testi.totale)}` : '';
  }
  let alGiroPrima = null;
  async function giro() {
    const r = await manda(MSG.CONTENUTO_AVANZA);
    dalVivo = 0;
    if (!r.ok) return;
    if (estraendo) avanzamento(r.lavoro);
    const prima = alGiroPrima;
    aggiornaLettura(r);
    alGiroPrima = testi;
    diciLetti();
    if (testi && (!prima || prima.letti !== testi.letti || prima.finito !== testi.finito)) {
      if (campo.value.trim()) neiTesti();
      if (testi.finito) await leggiTesti();
    }
    if (estraendo || (testi && !testi.finito)) segui();
  }
  function segui() { if (!dalVivo) dalVivo = setTimeout(giro, 300); }

  // ── ciò che legge l'Aiuto ───────────────────────────────────────────────────
  async function leggiTesti() {
    const r = await manda(MSG.CONTENUTO_TESTI, { max: window.SN_EDITOR_SUMMARY.TESTO_AL_MODELLO_MAX });
    if (r.ok) letto = r;
  }
  function detto() {
    if (s.tipo === 'password') return { testo: 'L\'archivio è protetto da una password che l\'utente non ha ancora scritto: non se ne vede il contenuto.', avviso: '' };
    if (s.tipo === 'file') {
      const f = s.frase;
      return { testo: `${f.prima}${f.tipo || ''}${f.dopo || ''}${f.spiega ? ` ${f.spiega}` : ''}\nDimensione: ${s.byte == null ? '—' : `${s.byte} byte`}\n${letto.testo}`, avviso: '' };
    }
    const righe = [`I file sono ${letto.totale}, i documenti letti ${letto.letti}.`];
    if (letto.nonLetti) righe.push(`Documenti NON letti: ${letto.nonLetti}.`);
    if (!letto.finito) righe.push('La lettura è ancora in corso: dillo se la risposta può dipendere da ciò che manca.');
    if (letto.chiusi) righe.push(`Archivi interni che non si aprono (protetti o rovinati): ${letto.chiusi}.`);
    if (letto.oltre) righe.push('L\'archivio è molto grande: una parte dei documenti non è stata letta.');
    if (letto.tagliati) righe.push(`Di ${letto.tagliati} documenti qui c'è solo l'inizio.`);
    if (!s.testi) righe.push('L\'utente ha spento la lettura dei documenti dentro gli archivi: si accende in Preferenze.');
    return { testo: letto.testo, avviso: righe.join(' ') };
  }

  // Il nome com'è nell'elenco: il modello a volte lascia fuori la cartella.
  function trova(nome) {
    const n = String(nome || '');
    if (!n || !elenco) return '';
    if (elenco.nodo(n) || (n.includes(DENTRO) && letto.testo.includes(`- ${n} | `))) return n;
    const simili = elenco.file().filter((f) => f.base === n || f.nome.endsWith(`/${n}`));
    return simili.length === 1 ? simili[0].nome : '';
  }
  function applica(azioni, per) {
    if (per !== id) return null;
    const fare = [];
    for (const a of (Array.isArray(azioni) ? azioni : []).slice(0, 20)) {
      if (!a || typeof a !== 'object') continue;
      if (a.op === 'programma' && s.tipo === 'file') { fare.push(() => apriCosi({ daFilo: true })); continue; }
      if (!elenco) continue;
      if (a.op === 'cerca' && String(a.testo || '').trim()) { fare.push(() => cerca(String(a.testo).slice(0, 200))); continue; }
      if (a.op === 'ordina' && ORDINI[a.per]) { fare.push(() => { elenco.ordina(a.per); colonna.aggiorna(); }); continue; }
      const nomi = (a.nomi ? [].concat(a.nomi) : a.nome ? [a.nome] : []).map((n) => [n, trova(n)]);
      const no = nomi.find(([, t]) => !t);
      if (no) return `Non trovo «${String(no[0]).slice(0, 200)}» nell'archivio, quindi non ho fatto niente. Dimmi il nome com'è scritto nell'elenco.`;
      const veri = nomi.map(([, t]) => t);
      if ((a.op === 'apri' || a.op === 'programma') && veri.length) fare.push(() => apri(veri[0], { programma: a.op === 'programma', daFilo: true }));
      if (a.op === 'estrai') fare.push(() => estrai({ nomi: veri.length ? veri : null, scegli: a.scegli === true }));
      if (a.op === 'copia' && veri.length) fare.push(() => copia(veri));
    }
    (async () => { for (const f of fare) await f(); })();
    return fare.length;
  }

  window.SN_AIUTO_APP = Object.freeze({
    app: 'contenuto',
    segnaposto: 'Chiedi a Filo…',
    documento: (prima = null, rifiuto = null, caratteri = 0) => {
      if (!s || !s.ok) return null;
      const S = window.SN_EDITOR_SUMMARY;
      const d = detto();
      const l = prima ? S.rilettoDopoRifiuto(d.testo, prima, rifiuto, caratteri) : S.testoAlModello(d.testo);
      if (!l) return null;
      const nota = letto.tagliati && s.tipo === 'archivio' ? `I documenti sono tanti: di ${numero(letto.tagliati)} ho letto solo l'inizio.` : S.notaTaglio(l);
      return { ...l, tipo: s.tipo === 'archivio' ? 'archivio' : 'file', id, titolo: s.catena.map((p) => p.nome).join(DENTRO), avviso: [d.avviso, S.avvisoTaglio(l)].filter(Boolean).join(' '), nota };
    },
    applica,
    conversazione: (rif) => (s ? { app: 'contenuto', rif: `contenuto:${id}:aiuto-${String(rif || '').slice(0, 80)}`, soggetto: s.nome, dove: location.href } : null),
  });

  // ── la casella ──────────────────────────────────────────────────────────────
  let acceso = true;
  const chiaveBozza = `sn_contenuto_bozza_${id}`;
  try { domanda.value = sessionStorage.getItem(chiaveBozza) || ''; } catch (_) {}
  domanda.addEventListener('input', () => { try { sessionStorage.setItem(chiaveBozza, domanda.value); } catch (_) {} });
  function mostraCasella() {
    const a = document.querySelector('html > .sn-sidebar');
    const aperto = a && !a.classList.contains('sn-sidebar-nascosta') && !a.classList.contains('sn-sidebar-collapsed');
    casella.hidden = !s || !s.ok || !acceso || !!aperto;
  }
  const guarda = new MutationObserver(() => {
    const a = document.querySelector('html > .sn-sidebar');
    if (a) guarda.observe(a, { attributes: true, attributeFilter: ['class'] });
    mostraCasella();
  });
  guarda.observe(document.documentElement, { childList: true });

  async function domandaA(testo) {
    // Una risposta su metà dei documenti è peggio di qualche secondo d'attesa, che si vede.
    const fine = Date.now() + 20000;
    while (testi && !testi.finito && Date.now() < fine) { segui(); await new Promise((r) => setTimeout(r, 250)); }
    await leggiTesti();
    return window.SN_SIDEBAR?.chiediDaPagina(testo, { invia: true });
  }
  let inviando = false;
  async function invia() {
    const t = domanda.value.trim();
    if (!t || inviando) return;
    inviando = true;
    const partita = await domandaA(t);
    inviando = false;
    if (!partita) { avviso('Filo non ha preso la domanda. Riprova.', { azioni: [['Riprova', invia]] }); return; }
    domanda.value = '';
    try { sessionStorage.removeItem(chiaveBozza); } catch (_) {}
  }
  casella.addEventListener('submit', (e) => { e.preventDefault(); invia(); });
  casella.addEventListener('click', () => domanda.focus());
  domanda.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); invia(); } });
  // Un file dell'elenco lasciato sulla casella ci entra col suo nome: Filo il contenuto lo ha già.
  casella.addEventListener('dragover', (e) => { if (trascinati.length) e.preventDefault(); });
  casella.addEventListener('drop', (e) => {
    if (!trascinati.length) return;
    e.preventDefault();
    e.stopPropagation();
    domanda.value = `${domanda.value.trimEnd()} ${trascinati.map(citato).join(' ')} `.trimStart();
    domanda.dispatchEvent(new Event('input'));
    domanda.focus();
    trascinati = [];
  });

  // ── le viste ────────────────────────────────────────────────────────────────
  let tempoPosto = 0;
  function salvaPosto(subito = false) {
    clearTimeout(tempoPosto);
    if (!elenco || !s || s.tipo !== 'archivio') return Promise.resolve();
    if (subito) return manda(MSG.CONTENUTO_POSTO, { posto: elenco.posto() });
    tempoPosto = setTimeout(() => salvaPosto(true), 400);
    return Promise.resolve();
  }
  corpo.addEventListener('scroll', () => salvaPosto(), { passive: true });
  window.addEventListener('pagehide', () => salvaPosto(true));

  function solo(...nodi) {
    const d = document.createElement('div');
    d.className = 'ct-solo';
    d.append(...nodi);
    corpo.replaceChildren(d);
    fila.hidden = true;
  }

  function password(sbagliata, poi = null) {
    const f = document.createElement('form');
    f.className = 'ct-password';
    const p = document.createElement('p');
    p.className = 'ct-frase';
    p.textContent = `«${s.nome}» è protetto da una password.`;
    const i = document.createElement('input');
    i.type = 'password';
    i.autocomplete = 'off';
    i.setAttribute('aria-label', 'Password dell\'archivio');
    const b = document.createElement('button');
    b.className = 'ct-tasto';
    b.textContent = 'Apri';
    const no = document.createElement('span');
    no.className = 'ct-sbagliata';
    no.setAttribute('role', 'alert');
    const dillo = (x) => { no.textContent = x ? 'La password non è giusta.' : ''; no.hidden = !x; };
    dillo(sbagliata);
    f.append(i, b, no);
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!i.value || b.disabled) return;
      b.disabled = true;
      const r = await manda(MSG.CONTENUTO_STATO, { password: i.value });
      b.disabled = false;
      if (r.tipo === 'password') { dillo(true); i.select(); return; }
      if (!r.ok) { errore(r); return; }
      const posto = elenco ? elenco.posto() : null;
      mostraStato(posto ? { ...r, posto } : r, { daSolo: !poi });
      if (poi) poi();
    });
    if (poi && elenco) {
      const via = document.createElement('button');
      via.type = 'button';
      via.className = 'ct-tasto ct-secondo';
      via.textContent = 'Torna all\'elenco';
      via.addEventListener('click', () => mostraStato({ ...s, posto: elenco.posto() }));
      b.after(via);
    }
    solo(p, f);
    i.focus();
  }

  function vistaFile(senza = false) {
    const f = s.frase;
    const p = document.createElement('p');
    p.className = 'ct-frase';
    p.append(f.prima);
    if (f.tipo) {
      const t = document.createElement('span');
      t.textContent = f.tipo;
      if (f.spiega) {
        t.className = 'filo-spiega';
        t.dataset.spiega = '0';
        t.tabIndex = 0;
        const tpl = document.createElement('template');
        tpl.className = 'filo-spieghe';
        const def = document.createElement('div');
        def.dataset.spiegaDef = '0';
        def.textContent = f.spiega;
        tpl.content.appendChild(def);
        corpo.querySelector(':scope > template.filo-spieghe')?.remove();
        p.appendChild(tpl);
      }
      p.append(t, f.dopo || '');
    }
    p.addEventListener('contextmenu', (e) => { if (!e.target.closest('.filo-spiega')) menu(e, [{ label: 'Copia', onClick: () => negliAppunti(p.innerText, 'Copiato.') }], p); });
    const azioni = document.createElement('div');
    azioni.className = 'ct-azioni';
    const tasto = (testo, clic, secondo = false) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `ct-tasto${secondo ? ' ct-secondo' : ''}`;
      b.textContent = testo;
      b.addEventListener('click', clic);
      b.addEventListener('contextmenu', (e) => menu(e, [{ label: 'Apri col suo programma', onClick: apriCosi }, { label: 'Mostra nella cartella', onClick: mostra }], b));
      azioni.appendChild(b);
    };
    if (s.riscarica) tasto('Riscarica', riscarica);
    if (s.azioni) tasto(senza ? 'Cerca un programma per aprirlo' : 'Apri col suo programma', senza ? () => cercaProgramma(s.nome) : apriCosi, !!s.riscarica);
    else if (!s.riscarica) tasto('Riprova', () => carica());
    solo(p, azioni);
    azioni.querySelector('button')?.focus({ preventScroll: true });
  }
  async function riscarica() {
    const r = await chrome.runtime.sendMessage({ type: MSG.DOWNLOAD_RISCARICA, id: s.riscarica });
    if (r && r.ok === false) errore({ frase: r.error || 'Non sono riuscito a riscaricarlo.' }, riscarica);
    else avviso('Lo sto riscaricando: quando è pronto Filo ti avvisa.');
  }

  function mostraStato(nuovo, { daSolo = false } = {}) {
    s = nuovo;
    if (!s.ok) {
      const p = document.createElement('p');
      p.className = 'ct-frase';
      p.textContent = s.frase || 'Filo non riesce ad aprire questo file.';
      solo(p);
      mostraCasella();
      return;
    }
    document.title = s.nome;
    if (s.tipo !== 'archivio') { radice = ''; disegnaPassi(); if (s.tipo === 'password') password(!!s.sbagliata); else vistaFile(!!s.senzaProgramma); mostraCasella(); leggiTesti(); return; }
    creaColonna();
    fila.hidden = false;
    radice = s.radice || '';
    elenco = window.SN_CONTENUTO_ELENCO.crea(corpo, { apri, menu: menuRiga, trascina, cambiata: () => { salvaPosto(); colonna.aggiorna(); }, esciDaRicerca: chiudiCerca });
    disegnaPassi();
    const nota = s.avviso || (s.danneggiato ? 'Questo archivio è rovinato: qui ci sono i file che si leggono ancora.' : '');
    elenco.metti(s.voci, { da: radice, posto: s.posto, avviso: nota, collegamenti: s.collegamenti });
    if (s.danneggiato && s.riscarica) avviso(nota, { durata: 0, azioni: [['Riscarica', riscarica]] });
    // L'ultima estrazione si annulla anche dopo aver riaperto Filo.
    if (s.ultima && !annulli.length) annullaEstrazione(s.ultima.gettone);
    mostraCasella();
    leggiTesti();
    segui();
    // Un involucro con dentro un file solo: si vuole quello. La volta dopo (posto salvato) si vede l'elenco. `daFilo`:
    // qui può averci portato il modello, e il file non l'ha cliccato nessuno.
    const file = s.voci.filter((v) => !v.cartella);
    if (daSolo && !s.posto && file.length === 1 && !file[0].programma) salvaPosto(true).then(() => apri(file[0].nome, { daFilo: true }));
  }

  async function carica() {
    const r = await manda(MSG.CONTENUTO_STATO);
    if (r.ok) mostraStato(r, { daSolo: true }); else mostraStato(r);
  }

  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.altKey) return;
    const ctrl = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    const scrive = e.target.closest && e.target.closest('input, textarea, .sn-sidebar, .sn-menu, .sn-confirm-overlay');
    if (ctrl && k === 'f' && !e.shiftKey && elenco && s.tipo === 'archivio') { e.preventDefault(); cerca(); return; }
    if (e.key === 'Escape') { if (e.target === campo || !scrive) { if (chiudiCerca() || elenco?.deseleziona()) e.preventDefault(); } return; }
    // Le frecce funzionano appena aperta la pagina, senza che una riga sembri scelta da sola.
    if (!ctrl && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && e.target === document.body && elenco && s.tipo === 'archivio') { e.preventDefault(); elenco.fuoco(); return; }
    if (scrive || !ctrl || e.shiftKey) return;
    if (k === 'z' && annulli.length) { e.preventDefault(); annulli[annulli.length - 1](); }
    if (k === 'c' && elenco && !String(window.getSelection())) {
      const riga = document.activeElement && document.activeElement.closest('.ct-riga');
      const nomi = elenco.scelti().length ? elenco.scelti() : riga ? [riga.dataset.nome] : [];
      if (nomi.length) { e.preventDefault(); copia(nomi); }
    }
  });

  async function applicaPreferenze() {
    try {
      const p = await window.SN_STORAGE?.getSettings?.();
      if (!p) return;
      window.SN_TASTI?.usaScorciatoieFilo?.(p.scorciatoie);
      window.SN_PAGE_THEME = p.theme || 'system';
      document.documentElement.dataset.snTheme = p.theme === 'dark' || p.theme === 'light' ? p.theme : window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
      acceso = !(p.featureFlags && p.featureFlags.help === false);
      mostraCasella();
    } catch (_) {}
  }
  try { chrome.runtime.onMessage.addListener((m) => { if (m && m.type === MSG.SETTINGS_UPDATED) applicaPreferenze(); }); } catch (_) {}
  window.SN_SPIEGAZIONI.attacca(corpo);
  applicaPreferenze();
  carica();
})();
