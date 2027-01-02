// Sezione Domande di Gestione (SPEC-DOMANDE §3): elenco, domanda aperta e risposte; scheda, ordine ed etichette da
// SN_DOMANDE, mai dal testo di chi chiede. Non decide l'apertura né i contatori (manage.js). Il testo degli agenti
// passa sempre dal formattatore che toglie l'HTML o da textContent. Prove: tests/manage-domande.spec.mjs.

(function () {
  'use strict';

  const MSG = (window.SN_MSG && window.SN_MSG.MSG) || {};
  const T = {
    elenco: MSG.DOMANDE_ELENCO || 'domande_elenco',
    mostra: MSG.DOMANDA_MOSTRA || 'domanda_mostra',
    rispondi: MSG.DOMANDA_RISPONDI || 'domanda_rispondi',
    consiglio: MSG.DOMANDE_CONSIGLIO || 'domande_consiglio',
    archivia: MSG.DOMANDA_ARCHIVIA || 'domanda_archivia',
    riapri: MSG.DOMANDA_RIAPRI || 'domanda_riapri',
    annulla: MSG.DOMANDA_ANNULLA || 'domanda_annulla',
    fiducia: MSG.DOMANDA_FIDUCIA || 'domanda_fiducia',
    rimedio: MSG.DOMANDE_RIMEDIO || 'domande_rimedio',
    rimedioSana: MSG.DOMANDE_RIMEDIO_SANA || 'domande_rimedio_sana',
    discuti: MSG.DISCUTIAMONE_COPIA || 'discutiamone_copia',
    radici: MSG.FIDUCIA_RADICI || 'fiducia_radici',
    timbro: MSG.FIDUCIA_SEGNA || 'fiducia_segna',
  };
  const MR = window.SN_MANAGE_REVIEW;
  const D = window.SN_DOMANDE;
  const { rimetti, evidenzia } = window.SN_MG_DOMANDE_RIGHE;
  const $ = (id) => document.getElementById(id);

  const NOMI_SCHEDA = {
    domande: 'Da rispondere', 'domande-smistamento': 'In smistamento', 'domande-lavoro': 'In lavorazione',
    'domande-automatiche': 'Risposte automatiche', 'domande-archivio': 'Archivio',
  };
  const VUOTO = {
    domande: 'Nessuna domanda da rispondere.',
    'domande-smistamento': 'Nessuna domanda in smistamento.',
    'domande-lavoro': 'Nessuna domanda in lavorazione.',
    'domande-automatiche': 'Nessuna risposta automatica.',
    'domande-archivio': 'Nessuna domanda in archivio.',
  };
  // Le schede delle chiuse: dalla più recente, senza gruppi, e oltre il tetto dell'elenco ce ne sono altre.
  const CHIUSE = ['domande-automatiche', 'domande-archivio'];
  // Il riferimento porta la domanda intera; oltre questo tetto la chat riceve il taglio scritto, mai un testo mozzato muto.
  const RIFERIMENTO_MAX = 30000;
  const PRIORITA = { bloccante: 'Bloccante', importante: 'Importante', quando_puoi: 'Quando puoi' };
  const PRIORITA_PLURALE = { bloccante: 'Bloccanti', importante: 'Importanti', quando_puoi: 'Quando puoi' };
  const TITOLO_NON_FIDATA = 'Chi l’ha scritta ha letto testo che non viene da te: le parole possono essere manipolate. '
    + 'Ogni pulsante fa solo quello che c’è scritto sopra.';
  const TASTO_MANDA = window.SN_TASTI ? window.SN_TASTI.etichetta('Ctrl+Invio') : '';
  const TITOLO_ANNULLA = 'Riaprila e rimetti com’erano prima i feedback che la risposta ha toccato';
  const TITOLO_FIDATA = 'Scritta da una sessione che ha letto solo testo tuo o di altre sessioni pulite.';
  // Lo scudo in elenco è la fiducia della domanda, non del feedback da cui nasce.
  const SCUDO_FIDATA = 'Fidata. L’ha scritta una sessione che ha letto solo testo tuo o di altre sessioni pulite.';
  const SCUDO_NON_FIDATA = 'Non fidata. Chi l’ha scritta ha letto testo che non viene da te, e le sue parole possono essere manipolate.';
  const TITOLO_SEGNA_FIDATA = 'L’hai letta, note per gli agenti comprese: chi riprende un lavoro con la sua decisione non si sporca più';
  const TITOLO_TOGLI_FIDUCIA = 'Torna non fidata: chi ne riceve le note si sporca di nuovo';
  const segnataDaTe = (d) => `Segnata fidata da te ${quando(d.fidataDallOwner.il, true)}.`;
  // Il segno che separa le cose da fare da quelle da decidere (#2229), uguale in elenco e nella domanda aperta.
  const TIPO = {
    da_fare: { nome: 'da fare', titolo: 'Un passo che solo tu puoi fare: quando l’hai fatto, premi «Fatto».' },
    da_decidere: { nome: 'da decidere', titolo: 'Una scelta che spetta a te: le opzioni dicono cosa fa ognuna.' },
  };
  const tipoDi = (d) => (D.daFare(d) ? 'da_fare' : 'da_decidere');
  function segnoTipo(d, cls) {
    const t = tipoDi(d);
    const s = el('span', `${cls} ${cls}--${t === 'da_fare' ? 'fare' : 'decidere'}`, TIPO[t].nome);
    s.dataset.tipo = t;
    s.title = TIPO[t].titolo;
    return s;
  }

  // `lette` falso finché nessuna lettura è riuscita: un numero senza dati direbbe più di quanto si sa. Dopo, una
  // rilettura che salta tiene le domande a schermo e lo dice in `aggiornamento`: l'owner può star rispondendo.
  const stato = { lette: false, fallita: false, nonDisponibile: false, soloOwner: false, errore: '', aggiornamento: '', domande: [], riferimenti: {}, adesso: 0, altre: false };
  let finte = false;
  let inVolo = null;
  let scheda = 'domande';
  // Come l'ordine dei feedback si ricorda, con una chiave sua: i criteri non sono gli stessi.
  const ORDINI = {
    smart: 'Ordine predefinito',
    num: 'Per numero (recenti prima)',
    numVecchie: 'Per numero (vecchie prima)',
    priority: 'Per priorità',
    fare: 'Prima le da fare',
  };
  const CHIAVE_ORDINE = 'filo_manage_sort_domande';
  let ordine = 'smart';
  let ordineScelto = false;
  // Quello che il dettaglio mostra: una domanda o un gruppo, per id fissati al clic, così una domanda appena risposta
  // resta a schermo col suo esito anche se lascia la scheda.
  let aperta = null;
  // La domanda appena risposta: resta nel dettaglio finché non si cambia scheda o se ne apre un'altra.
  let tieni = null;
  const scelte = new Set();
  // La risposta scritta e non mandata resta come bozza della sua domanda anche a una ricarica (#1331), come la frase
  // per chi ha segnalato: si toglie solo all'invio riuscito.
  const CHIAVE_BOZZE = 'filo.gestione.bozzeDomande';
  const BOZZE_MAX = 200;
  const bozze = leggiBozze();
  // Gli allegati della risposta, per domanda: partono col testo come righe d'allegato, che il server apre per chi
  // riprende (immagini `rK.j`).
  const allegati = window.SN_MG_ALLEGATI.crea({
    alCambio: () => disegnaDettaglio(),
    alMessaggio: (id, testo) => {
      if (testo) avvisi.set(id, { testo, tipo: 'err' });
      else if (avvisi.has(id) && avvisi.get(id).tipo === 'err') avvisi.delete(id);
      disegnaDettaglio();
    },
  });
  // Le domande riscritte di cui l'owner ha aperto o chiuso il testo originale in cima: id → aperto. Senza una sua scelta sta
  // aperto solo dove le opzioni riscritte da un non fidato non corrispondono a quelle di partenza (#3798).
  const originali = new Map();
  const perChiLavora = (d) => (daRispondere(d) ? D.testiPerChiLavora(d) : null);
  function originaleAperto(d) {
    if (originali.has(d.id)) return originali.get(d.id);
    const p = perChiLavora(d);
    return !!p && !p.allineate;
  }
  // Le domande chiuse chieste a parte per leggerne il principio (una risposta automatica che lo cita): id → esito.
  const fontiChieste = new Map();
  const avvisi = new Map();
  const inCorso = new Set();
  const inAttesa = window.SN_MG_DOMANDE_IN_ATTESA.crea({
    chiedi, avvisi, allegati, scriviBozza,
    bozza: (id) => bozze.get(id) || '',
    partita: (id) => { if (aperta && aperta.ids.includes(id)) tieni = id; carica(); },
    ridisegna: () => cambia(),
  });
  let conferma = null;
  // La lente aperta da qui (#2976.1): i risultati prendono il posto della lista come una scheda in più, e `prima` è ciò
  // che si ritrova chiudendola. { testo, prima: { scheda, aperta, tieni }, su, trovate, chiesto, nuova }
  const TROVATE = 'trovate';
  const PER_CHIEDERE_MS = 250;
  let ricerca = null;
  const ascoltatori = [];
  const dip = { apriFeedback: null, descriviFeedback: null, apriScheda: null, apriBozza: null, soloNonFidate: null, impostaSoloNonFidate: null, cercaFraFeedback: null };
  let firmaLista = '';
  let firmaDettaglio = '';

  // Chiamato a ogni invio: le prove sostituiscono window.filo.message dopo il caricamento.
  function send(m) {
    if (window.filo && window.filo.message) return window.filo.message(m);
    if (window.chrome && chrome.runtime && chrome.runtime.sendMessage) return chrome.runtime.sendMessage(m);
    return Promise.reject(new Error('canale main non disponibile'));
  }
  async function chiedi(m) {
    try { return (await send(m)) || { ok: false, error: 'nessuna risposta' }; } catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
  }

  // Messaggio che il main non conosce ancora, o funzione del server non pubblicata: non è un guasto da riprovare.
  function nonPubblicata(err) {
    return /sconosciut|ancora pubblicat|not[ _-]?found/i.test(String(err || ''));
  }

  function leggiBozze() {
    try {
      const v = JSON.parse(localStorage.getItem(CHIAVE_BOZZE) || '{}');
      const voci = v && typeof v === 'object' && !Array.isArray(v) ? Object.entries(v) : [];
      return new Map(voci.filter(([id, t]) => D && D.numeroDi(id) !== null && typeof t === 'string' && t.trim()));
    } catch (_) { return new Map(); }
  }
  function salvaBozze() {
    // Oltre il tetto restano le più recenti: una Map ricorda l'ordine in cui sono state toccate.
    while (bozze.size > BOZZE_MAX) bozze.delete(bozze.keys().next().value);
    try {
      const piene = [...bozze].filter(([, t]) => String(t || '').trim());
      if (piene.length) localStorage.setItem(CHIAVE_BOZZE, JSON.stringify(Object.fromEntries(piene)));
      else localStorage.removeItem(CHIAVE_BOZZE);
    } catch (_) {}
  }
  function scriviBozza(id, testo) {
    bozze.delete(id);
    if (String(testo || '').trim()) bozze.set(id, testo);
    salvaBozze();
  }

  function cambia() {
    disegna();
    for (const fn of ascoltatori) {
      try { fn(); } catch (e) { console.error('[manage] domande:', e); }
    }
  }

  // Le non fidate si mostrano coi caratteri invisibili scritti per esteso (#1502): la resa è quella delle fusioni.
  const vista = (d) => D.testiVisibili(d, window.SN_MERGE_APPROVALS && window.SN_MERGE_APPROVALS.caratteriVisibili);
  function fondi(vecchie, nuove) {
    const per = new Map(vecchie.map((d) => [d.id, d]));
    for (const d of nuove || []) if (d && d.id) per.set(d.id, vista(d));
    return Array.from(per.values());
  }
  function trova(id) { return stato.domande.find((d) => d.id === id) || null; }
  function aggiorna(d) {
    if (!d || !d.id) return;
    stato.domande = fondi(stato.domande, [d]);
  }

  // La prima lettura le chiede tutte (l'archivio compreso), poi solo le cambiate: il delta del server.
  function carica() {
    if (finte) return Promise.resolve(stato);
    if (inVolo) return inVolo;
    inVolo = (async () => {
      let delta = stato.lette && stato.adesso > 0;
      let r = await chiedi(Object.assign({ type: T.elenco }, delta ? { dopo: stato.adesso } : { tutte: true }));
      // Un delta che sfora il tetto non è «tutto quello che è cambiato»: si rilegge da capo.
      if (delta && r.ok && r.altre) { delta = false; r = await chiedi({ type: T.elenco, tutte: true }); }
      // Oltre il tetto «tutte» sono le più recenti: quelle che aspettano l'owner si chiedono a parte, intere.
      const aperte = !delta && r.ok && r.altre ? await chiedi({ type: T.elenco }) : null;
      if (finte) return stato;
      const guasto = !r.ok || !Array.isArray(r.domande) ? r : (aperte && !aperte.ok ? aperte : null);
      if (!guasto) {
        let domande = delta ? fondi(stato.domande, r.domande) : r.domande.map(vista);
        if (aperte) domande = fondi(domande, aperte.domande);
        Object.assign(stato, {
          lette: true, fallita: false, nonDisponibile: false, soloOwner: false, errore: '', aggiornamento: '',
          domande,
          riferimenti: Object.assign({}, delta ? stato.riferimenti : {}, aperte ? aperte.riferimenti : {}, r.riferimenti || {}),
          adesso: Number(r.adesso) || stato.adesso,
          altre: delta ? stato.altre : r.altre === true,
        });
        caricaRimedio();
      } else {
        const errore = String(guasto.error || 'nessuna risposta');
        const soloOwner = guasto.code === 'not_admin';
        const nonDisponibile = nonPubblicata(errore);
        // Chi non è più owner, o un server che non le pubblica più, le toglie; un guasto qualunque no, e la lettura
        // dopo riparte dallo stesso `adesso`.
        if (stato.lette && !soloOwner && !nonDisponibile) stato.aggiornamento = errore;
        else {
          Object.assign(stato, {
            lette: false, fallita: true, nonDisponibile, soloOwner,
            errore, aggiornamento: '', domande: [], riferimenti: {}, adesso: 0, altre: false,
          });
        }
      }
      cambia();
      return stato;
    })().finally(() => { inVolo = null; });
    return inVolo;
  }

  // ── Elenco ────────────────────────────────────────────────────────────────
  function quando(ms, conOra) {
    const n = Number(ms);
    if (!Number.isFinite(n) || n <= 0) return '';
    const o = conOra ? { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short' };
    try { return new Date(n).toLocaleString('it-IT', o); } catch (_) { return ''; }
  }
  // «l’11 ott», «il 12 ott»: l'articolo segue il numero.
  function ilGiorno(ms) {
    const t = quando(ms, true);
    return /^(1|8|11)\D/.test(t) ? `l’${t}` : `il ${t}`;
  }
  function idDi(d) { return d.id || (Number.isInteger(d.numero) ? D.idDi(d.numero) : ''); }
  function chiaveDi(b) { return `${b.priorita}|${String(b.gruppo || '').toLocaleLowerCase('it')}`; }

  // «Solo non fidate» è della pagina (#1575): lo stesso filtro dei feedback, chiesto a chi lo possiede.
  function soloNonFidate() { return !!(dip.soloNonFidate && dip.soloNonFidate()); }
  function tutteDiScheda(tab) { return stato.domande.filter((d) => MR.schedaDomanda(d) === tab); }
  function diScheda(tab) { return MR.filtraFiducia(tutteDiScheda(tab), soloNonFidate()); }

  // Le schede che aspettano seguono §3.7 (priorità, gruppo, età); le chiuse vanno dalla più recente. In smistamento
  // l'ordine è lo stesso ma senza gruppi: lì non si risponde, e un gruppo serve a rispondere insieme.
  function blocchiPredefiniti(tab, mie) {
    if (CHIUSE.includes(tab)) {
      const t = (d) => Number(d.modificataIl) || Number(d.creataIl) || 0;
      return mie.slice().sort((a, b) => (t(b) - t(a)) || ((b.numero || 0) - (a.numero || 0)))
        .map((d) => ({ priorita: '', gruppo: '', domande: [d] }));
    }
    if (tab === 'domande-smistamento') return D.ordina(mie).map((d) => ({ priorita: d.priorita, gruppo: '', domande: [d] }));
    return D.raggruppa(mie);
  }
  // Un ordine scelto dal ⇅ (#2976) vale per tutte le schede e scioglie i gruppi: il gruppo è un blocco dell'ordine
  // predefinito. Il sort è stabile, quindi a parità resta l'ordine predefinito, come nei feedback.
  function blocchi(tab) {
    if (tab === TROVATE) return trovate().ids.map(trova).filter(Boolean).map((d) => ({ priorita: '', gruppo: '', domande: [d] }));
    const base = blocchiPredefiniti(tab, diScheda(tab));
    if (ordine === 'smart') return base;
    const lista = base.flatMap((b) => b.domande);
    const num = (d) => (Number.isInteger(d.numero) ? d.numero : D.numeroDi(d.id));
    const perNumero = (verso) => (a, b) => {
      const na = num(a), nb = num(b);
      if (na === null || nb === null) return (na === null) - (nb === null);
      return verso * (na - nb);
    };
    const rango = (d) => { const i = Object.keys(PRIORITA).indexOf(d.priorita); return i < 0 ? 3 : i; };
    if (ordine === 'num') lista.sort(perNumero(-1));
    else if (ordine === 'numVecchie') lista.sort(perNumero(1));
    else if (ordine === 'priority') lista.sort((a, b) => rango(a) - rango(b));
    else if (ordine === 'fare') lista.sort((a, b) => Number(D.daFare(b)) - Number(D.daFare(a)));
    return lista.map((d) => ({ priorita: ordine === 'priority' ? d.priorita : '', gruppo: '', domande: [d] }));
  }
  // Le intestazioni di priorità solo dove la lista è davvero divisa per priorità.
  function conTeste(tab) { return tab !== TROVATE && (ordine === 'priority' || (ordine === 'smart' && !CHIUSE.includes(tab))); }
  function inOrdine(tab) { return blocchi(tab).flatMap((b) => b.domande); }

  function el(tag, cls, testo) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (testo !== undefined && testo !== null) e.textContent = String(testo);
    return e;
  }

  function casella(ids, titolo) {
    const c = el('input', 'mg-dom-sel');
    c.type = 'checkbox';
    c.checked = ids.length > 0 && ids.every((id) => scelte.has(id));
    c.indeterminate = !c.checked && ids.some((id) => scelte.has(id));
    c.dataset.ids = ids.join(' ');
    c.setAttribute('aria-label', titolo);
    c.title = titolo;
    return c;
  }

  // Lo scudo della fiducia, come sulle righe dei feedback: pieno se fidata, vuoto se no; il bordo destro ne ripete il colore.
  function scudo(d) {
    const s = MR.segnoFiducia(d);
    const span = el('span', `mg-fiducia-segno mg-fiducia-segno--${s.classe}`);
    span.title = s.classe !== 'fidata' ? SCUDO_NON_FIDATA : d.fidataDallOwner ? `Fidata. ${segnataDaTe(d)}` : SCUDO_FIDATA;
    span.setAttribute('aria-label', s.parola);
    span.setAttribute('role', 'img');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', MR.FORME_SVG.scudo);
    svg.appendChild(path);
    span.appendChild(svg);
    return span;
  }

  // Il numero del lavoro che la domanda tiene fermo, o '' se non ne ferma nessuno.
  function lavoroFermo(d) {
    if (!d.blocca || !d.legata || d.attesa) return '';
    const r = stato.riferimenti && stato.riferimenti[d.legata];
    return r && typeof r.num === 'string' && r.num ? r.num : 'un lavoro';
  }

  function riga(d, qui, nelGruppo) {
    // Fra i risultati ogni riga dice ciò che direbbe nella sua sezione, e il nome di quella.
    const tab = qui === TROVATE ? MR.schedaDomanda(d) : qui;
    const li = el('li', `mg-domanda mg-fiducia--${MR.segnoFiducia(d).classe}`);
    li.dataset.id = idDi(d);
    li.dataset.priorita = String(d.priorita || '');
    li.tabIndex = 0;
    li.draggable = true;
    if (nelGruppo) li.classList.add('mg-domanda--gruppo');
    if (aperta && aperta.ids.includes(li.dataset.id)) li.classList.add('mg-domanda--aperta');
    if (qui === 'domande') li.appendChild(casella([li.dataset.id], `Scegli ${li.dataset.id} per «Applica il consiglio»`));
    li.dataset.tipo = tipoDi(d);
    li.appendChild(el('span', 'mg-domanda-num', li.dataset.id));
    li.appendChild(segnoTipo(d, 'mg-domanda-tipo'));
    const titolo = el('span', 'mg-domanda-titolo', d.illeggibile ? 'Non si legge' : String(d.titolo || '(senza titolo)'));
    // Sotto il titolo quello che la scheda deve dire senza aprire: la scelta e il principio di un'automatica,
    // il lavoro che una in smistamento tiene fermo, chi ha risposto fuori da qui (#2011).
    const sotto = qui === TROVATE && NOMI_SCHEDA[tab] ? [NOMI_SCHEDA[tab]] : [];
    const scelta = tab === 'domande-automatiche' || qui === TROVATE ? (d.opzioni || [])[sceltaFatta(d)] : null;
    if (scelta && scelta.testo) sotto.push(`scelta: ${scelta.testo}`);
    if (tab === 'domande-automatiche') {
      const da = principioUsato(d);
      if (da) sotto.push(`principio di ${da}`);
      else if (fuoriElenco(d)) sotto.push('fuori dall’elenco');
      const attuata = attuataDa(d);
      if (attuata) sotto.push(`attuata da ${attuata.num || 'un lavoro fuso'}`);
    } else if (tab === 'domande-smistamento') {
      const fermo = lavoroFermo(d);
      if (fermo) sotto.push(`ferma ${fermo}`);
    }
    if (rispostaDaChiave(d)) sotto.push(`risposta da «${rispostaDaChiave(d).slug}»`);
    else if (rispostaDaSessione(d)) sotto.push('risposta da una sessione');
    if (sotto.length) titolo.appendChild(el('span', 'mg-domanda-sotto', sotto.join(' · ')));
    li.appendChild(titolo);
    if (CHIUSE.includes(tab)) li.appendChild(el('span', 'mg-domanda-prio', PRIORITA[d.priorita] || ''));
    // In smistamento conta da quanto: un agente la tiene minuti, non giorni.
    const data = CHIUSE.includes(tab) ? quando(d.modificataIl || d.creataIl) : quando(d.creataIl, tab === 'domande-smistamento');
    if (data) {
      const t = el('span', 'mg-domanda-data', tab === 'domande-smistamento' ? `da ${data}` : data);
      if (tab === 'domande-smistamento') t.title = `Nata ${quando(d.creataIl, true)}`;
      li.appendChild(t);
    }
    li.appendChild(scudo(d));
    return li;
  }

  function listaCheScorre() {
    const lista = $('mgDomandeLista');
    return [lista && lista.parentElement, lista].find((x) => x && x.scrollHeight > x.clientHeight) || null;
  }

  function disegnaLista() {
    const lista = $('mgDomandeLista');
    if (!lista) return;
    const bl = blocchi(scheda);
    const firma = JSON.stringify([scheda, ordine, aperta && aperta.ids, [...scelte],
      bl.map((b) => [b.priorita, b.gruppo, b.domande.map((d) => [d.id, d.titolo, d.stato, d.modificataIl, d.illeggibile, d.fiducia,
        d.priorita, d.blocca, d.legata, lavoroFermo(d), principioUsato(d), sceltaFatta(d), tipoDi(d)])])]);
    if (firma === firmaLista && !lista.hidden) return;
    firmaLista = firma;
    const nuove = [];
    let prio = null;
    for (const b of bl) {
      if (conTeste(scheda) && b.priorita !== prio) {
        prio = b.priorita;
        nuove.push(el('li', 'mg-domande-prio', PRIORITA_PLURALE[prio] || 'Senza priorità'));
      }
      const gruppo = b.gruppo && b.domande.length > 1;
      if (gruppo) {
        const ids = b.domande.map(idDi);
        const g = el('li', 'mg-domande-gruppo');
        g.dataset.gruppo = chiaveDi(b);
        g.dataset.ids = ids.join(' ');
        g.tabIndex = 0;
        g.title = 'Apri tutto il gruppo';
        if (aperta && aperta.gruppo === g.dataset.gruppo) g.classList.add('mg-domande-gruppo--aperto');
        if (scheda === 'domande') g.appendChild(casella(ids, `Scegli tutto il gruppo «${b.gruppo}»`));
        g.appendChild(el('span', 'mg-domande-gruppo-nome', b.gruppo));
        g.appendChild(el('span', 'mg-domande-gruppo-n', b.domande.length));
        nuove.push(g);
      }
      for (const d of b.domande) nuove.push(riga(d, scheda, gruppo));
    }
    // La riga sotto il puntatore, o col fuoco, resta dov'è anche se ne arriva o se ne chiude una più su. Una ricerca nuova
    // no: è un'altra lista, e si guarda dalla prima.
    const PAG = window.SN_FEEDBACK_LIVE_PAGINA;
    if (ricerca && ricerca.disegnata !== ricerca.testo) {
      ricerca.disegnata = ricerca.testo;
      rimetti(lista, nuove);
      lista.parentElement.scrollTop = 0;
      lista.scrollTop = 0;
    } else if (PAG && typeof PAG.alSuoPosto === 'function') PAG.alSuoPosto({ lista, voci: '.mg-domanda', scorre: listaCheScorre }, () => rimetti(lista, nuove));
    else rimetti(lista, nuove);
  }

  function disegnaTesta() {
    const titolo = $('mgDomandeTitolo');
    if (titolo) titolo.textContent = scheda === TROVATE ? `Ricerca${stato.lette ? ` (${inOrdine(TROVATE).length})` : ''}` : (NOMI_SCHEDA[scheda] || '');
    const tutte = $('mgDomandeTutte');
    const btn = $('mgDomandeConsiglioSel');
    // La ricerca guarda tutte le domande: filtro, ordine e scelta di più d'una restano della sezione, com'erano.
    if (scheda === TROVATE) {
      for (const x of [tutte, btn, $('mgDomandeFiduciaFiltro'), $('mgDomandeSortBtn')]) if (x) x.hidden = true;
      return;
    }
    const ids = stato.lette && scheda === 'domande' ? inOrdine('domande').map(idDi) : [];
    for (const id of [...scelte]) if (!ids.includes(id)) scelte.delete(id);
    if (tutte) {
      tutte.hidden = !ids.length;
      tutte.checked = ids.length > 0 && ids.every((id) => scelte.has(id));
      tutte.indeterminate = !tutte.checked && scelte.size > 0;
    }
    if (btn) {
      btn.hidden = !scelte.size;
      btn.textContent = `Applica il consiglio (${scelte.size})`;
      btn.disabled = !!(conferma && conferma.inviando);
    }
    // Il numero dice quante ne resterebbero col filtro acceso, come quello della lista dei feedback.
    const filtro = $('mgDomandeFiduciaFiltro');
    if (filtro) {
      filtro.hidden = !stato.lette;
      filtro.setAttribute('aria-pressed', soloNonFidate() ? 'true' : 'false');
      filtro.title = soloNonFidate() ? 'Mostra anche le domande fidate' : 'Mostra solo le domande non fidate';
      const c = filtro.querySelector('.mg-livello-count');
      if (c) c.textContent = stato.lette ? ` (${MR.contaNonFidate(tutteDiScheda(scheda))}${stato.altre && CHIUSE.includes(scheda) ? '+' : ''})` : '';
    }
    const ordina = $('mgDomandeSortBtn');
    if (ordina) {
      ordina.hidden = !stato.lette;
      ordina.classList.toggle('mg-sort-btn--active', ordine !== 'smart');
      ordina.title = ordine !== 'smart' ? `Ordinamento: ${ORDINI[ordine]}. Clic o tasto destro per cambiare` : 'Riordina le domande: clic o tasto destro';
    }
  }

  // ── Domanda aperta ────────────────────────────────────────────────────────
  function md(testo) {
    const box = el('div', 'mg-dq-md');
    if (window.SN_MARKDOWN) {
      box.classList.add('filo-md');
      box.innerHTML = window.SN_MARKDOWN.render(String(testo || ''));
    } else {
      box.textContent = String(testo || '');
    }
    return box;
  }

  function sezione(cls, titolo, ...figli) {
    const s = el('section', `mg-dq-sez ${cls || ''}`.trim());
    if (titolo) s.appendChild(el('h3', 'mg-dq-h', titolo));
    for (const f of figli) if (f) s.appendChild(f);
    return s;
  }

  function rif(id) {
    const r = stato.riferimenti && Object.prototype.hasOwnProperty.call(stato.riferimenti, id) ? stato.riferimenti[id] : null;
    return r && typeof r.num === 'string' ? r : null;
  }

  // Origine e collegamenti: un feedback noto al server si apre in Gestione, una domanda nel dettaglio. Il feedback si
  // apre per id, e accanto al numero stanno stato e mittente di quel documento: un numero può essere di più (#1517).
  function legame(tipo, id) {
    if (tipo === 'feedback') {
      const r = rif(id);
      if (!r) return el('span', 'mg-dq-legame mg-dq-legame--muto', 'un feedback');
      const a = el('button', 'mg-dq-legame', r.num);
      a.type = 'button';
      a.dataset.feedback = r.num;
      a.dataset.feedbackId = String(id);
      a.title = `Apri ${r.num} nei Feedback`;
      const info = dip.descriviFeedback ? dip.descriviFeedback(String(id), r.num, r) : null;
      if (!info) return a;
      const box = el('span', 'mg-dq-legame-fb');
      box.appendChild(a);
      if (info.testo) {
        const t = el('span', 'mg-dq-legame-info', info.testo);
        t.title = `Stato e mittente di ${r.num}, letti dal documento.`;
        box.appendChild(t);
      }
      if (info.doppi > 1) {
        const w = el('span', 'mg-dq-legame-doppio', 'numero doppio');
        w.title = `${r.num} è il numero di ${info.doppi} segnalazioni: il collegamento apre quella di questa domanda.`;
        box.appendChild(w);
      }
      return box;
    }
    if (tipo === 'domanda' && D.numeroDi(id) !== null) {
      const a = el('button', 'mg-dq-legame', id);
      a.type = 'button';
      a.dataset.domanda = id;
      a.title = `Apri ${id}`;
      return a;
    }
    return el('span', 'mg-dq-legame mg-dq-legame--muto', tipo === 'ramo' ? `ramo ${id}` : String(id || tipo));
  }

  // Stato e mittente dei feedback nominati cambiano con la lista dei Feedback, non con la domanda: anche loro ridisegnano.
  function firmaLegami(d) {
    if (!dip.descriviFeedback) return [];
    const legati = [d.origine, ...(Array.isArray(d.collegamenti) ? d.collegamenti : [])].filter((c) => c && c.tipo === 'feedback');
    return legati.map((c) => {
      const r = rif(c.id);
      return r ? dip.descriviFeedback(String(c.id), r.num, r) : null;
    });
  }

  function testata(d) {
    const meta = el('div', 'mg-dq-meta');
    meta.appendChild(el('span', 'mg-dq-num', idDi(d)));
    meta.appendChild(segnoTipo(d, 'mg-dq-tipo'));
    if (PRIORITA[d.priorita]) {
      const p = el('span', 'mg-dq-prio', PRIORITA[d.priorita]);
      p.dataset.priorita = d.priorita;
      meta.appendChild(p);
    }
    const fidata = d.fiducia === 'fidato';
    const f = el('span', `mg-dq-fiducia${fidata ? '' : ' mg-dq-fiducia--no'}`, fidata ? 'Fidata' : 'Non fidata');
    f.title = !fidata ? TITOLO_NON_FIDATA : d.fidataDallOwner ? segnataDaTe(d) : TITOLO_FIDATA;
    meta.appendChild(f);
    // Il perché in una riga, composto dal server (#2982); il gesto per sanarla è «Segna fidata» o il timbro qui accanto.
    const motivo = !fidata && typeof d.motivoNonFidata === 'string' ? d.motivoNonFidata.trim() : '';
    if (motivo) meta.appendChild(el('span', 'mg-dq-motivo', motivo.charAt(0).toUpperCase() + motivo.slice(1)));
    // Anche da fidata, se lo è per timbri dati: come sui feedback, il timbro si toglie da dove si è messo.
    if (!fidata || (Array.isArray(d.radici) && d.radici.length)) meta.appendChild(cartellinoRadici(d));
    const nata = quando(d.creataIl, true);
    if (nata) meta.appendChild(el('span', 'mg-dq-data', `chiesta ${nata}`));
    if (Number(d.modificataIl) > Number(d.creataIl || 0) + 60000) meta.appendChild(el('span', 'mg-dq-data', `aggiornata ${quando(d.modificataIl, true)}`));
    const legami = [];
    if (d.origine && d.origine.tipo) legami.push(['da', d.origine.tipo, d.origine.id]);
    for (const c of Array.isArray(d.collegamenti) ? d.collegamenti : []) {
      if (!(d.origine && c.tipo === d.origine.tipo && c.id === d.origine.id)) legami.push(['', c.tipo, c.id]);
    }
    // L'origine e gli altri legami stanno in due gruppi: «da #902 #813» farebbe sembrare origine anche il secondo.
    for (const gruppo of [legami.filter((x) => x[0]), legami.filter((x) => !x[0])]) {
      if (!gruppo.length) continue;
      const l = el('span', 'mg-dq-legami');
      for (const [pre, tipo, id] of gruppo) {
        if (pre) l.appendChild(el('span', 'mg-dq-legami-pre', pre));
        l.appendChild(legame(tipo, id));
      }
      meta.appendChild(l);
    }
    const ferma = fermaIlLavoro(d);
    if (ferma) meta.appendChild(ferma);
    if (d.smistamento === 'fallito') {
      const s = el('span', 'mg-dq-segno', 'non riscritta');
      s.title = 'L’agente che la smista non è riuscito a riscriverla: la leggi come l’ha scritta chi chiedeva.';
      meta.appendChild(s);
    }
    if (D.riscritta(d)) {
      const aperto = originaleAperto(d);
      const b = el('button', 'mg-dq-originale-btn', 'Testo originale');
      b.type = 'button';
      b.dataset.fai = 'originale';
      b.setAttribute('aria-expanded', aperto ? 'true' : 'false');
      b.title = aperto ? 'Chiudi il testo di chi aveva chiesto' : 'Il testo di chi aveva chiesto, prima che un agente lo riscrivesse per te';
      meta.appendChild(b);
    }
    const h = el('h2', 'mg-dq-titolo', d.illeggibile ? 'Questa domanda non si legge' : String(d.titolo || '(senza titolo)'));
    const head = el('header', 'mg-dq-testa');
    head.append(meta, h);
    return head;
  }

  // L'owner risponde anche mentre la smista un agente: la sua risposta chiude lo smistamento (#2702).
  function daRispondere(d) {
    return d.stato === 'aperta' || d.stato === 'in_smistamento';
  }

  // Cosa fa al suo lavoro una domanda aperta o in smistamento (#1577): lo ferma, o lo lascia andare con la consigliata.
  function fermaIlLavoro(d) {
    if ((d.stato !== 'aperta' && d.stato !== 'in_smistamento') || !d.legata || d.attesa) return null;
    const r = stato.riferimenti && stato.riferimenti[d.legata];
    const num = r && typeof r.num === 'string' && r.num ? r.num : 'il lavoro';
    const s = el('span', `mg-dq-ferma${d.blocca ? ' mg-dq-ferma--si' : ''}`, d.blocca ? `ferma ${num}` : `${num} va avanti`);
    s.title = d.blocca
      ? 'Nessuna routine lo prende finché non rispondi.'
      : 'Il lavoro va avanti con la consigliata; se scegli altro riparte con la tua scelta, anche se è già fuso.';
    return s;
  }

  // L'ultima scelta fatta su questa domanda, per segnarla nell'archivio: dalla conversazione, o dall'esito.
  function sceltaFatta(d) {
    const turni = Array.isArray(d.conversazione) ? d.conversazione : [];
    for (let i = turni.length - 1; i >= 0; i--) if (Number.isInteger(turni[i].scelta)) return turni[i].scelta;
    return d.esito && Number.isInteger(d.esito.scelta) ? d.esito.scelta : null;
  }

  // La domanda chiusa di cui una risposta automatica ha usato il principio (§3.6): dall'esito, o dal testo che la cita.
  function principioUsato(d) {
    const e = d.esito && typeof d.esito === 'object' ? d.esito : null;
    if (!e || !e.automatica || attuataDa(d) || fuoriElenco(d)) return '';
    if (typeof e.principio === 'string' && D.numeroDi(e.principio) !== null) return e.principio.trim();
    const turni = Array.isArray(d.conversazione) ? d.conversazione : [];
    for (let i = turni.length - 1; i >= 0; i--) {
      for (const m of String(turni[i].testo || '').matchAll(/\bD-[1-9]\d{0,8}\b/g)) if (m[0] !== d.id) return m[0];
    }
    return '';
  }

  // Non toccava l'elenco chiuso di SPEC-DOMANDE §3.1 (#3412): ha risposto il consiglio, senza un principio da leggere.
  function fuoriElenco(d) { return !!(d.esito && d.esito.automatica && d.esito.fuoriElenco === true); }

  function etichettaDi(o) { return o ? D.etichettaAzione(o.azione, stato.riferimenti) : null; }
  // In un «da fare» il contesto dice perché serve, le opzioni sono i pulsanti per chiuderlo; quelli di prima dei `passi`
  // (#1972) hanno la guida nel problema.
  function nomiSezioni(d) {
    if (D.daFare(d)) return { contesto: 'Perché serve', problema: D.passiPerOpzione(d).length ? 'Problema' : 'Cosa fare', opzioni: 'Quando hai finito', consiglio: 'Consiglio' };
    // Opzioni e consiglio sono nati per il caso di questa: chi ne assorbe altre lo dice prima del clic (§3.6).
    const solo = d.proposta || assorbiteDi(d).length ? ', solo per questo caso' : '';
    return { contesto: 'Contesto', problema: 'Problema', opzioni: `Opzioni${solo}`, consiglio: `Consiglio${solo}` };
  }
  const NOME_PROPOSTA = 'Proposta per tutti i casi';
  const ACCETTA = 'Accetta la proposta';
  const ACCETTO = 'Accetto la proposta per tutti i casi.';
  const TITOLO_ACCETTA = 'Affida tutti i casi a un agente, insieme a quello che hai scritto nella risposta';
  function proposta(d) {
    if (!d.proposta) return null;
    const s = sezione('mg-dq-proposta', NOME_PROPOSTA, md(d.proposta));
    if (daRispondere(d)) {
      const b = el('button', 'sn-btn mg-dq-applica', ACCETTA);
      b.type = 'button';
      b.dataset.fai = 'proposta';
      b.title = TITOLO_ACCETTA;
      b.disabled = inCorso.has(d.id);
      s.appendChild(b);
    }
    return s;
  }
  function consigliata(d) {
    return d.consiglio && Number.isInteger(d.consiglio.opzione) ? (d.opzioni || [])[d.consiglio.opzione] || null : null;
  }

  function rigaChiLavora(testo) {
    const r = el('div', 'mg-dq-chi-lavora', `${D.CHI_LAVORA} `);
    r.appendChild(el('span', 'mg-dq-chi-lavora-testo', testo));
    return r;
  }

  function opzioni(d) {
    const ops = Array.isArray(d.opzioni) ? d.opzioni : [];
    if (!ops.length) return null;
    const diPartenza = (perChiLavora(d) || { testi: [] }).testi;
    const rispondibile = daRispondere(d);
    const occupata = inCorso.has(d.id);
    const fatta = rispondibile ? null : sceltaFatta(d);
    const lista = el('ol', 'mg-dq-opzioni');
    ops.forEach((o, i) => {
      const li = el('li', 'mg-dq-opzione');
      li.dataset.indice = String(i);
      const consigli = d.consiglio && d.consiglio.opzione === i;
      if (consigli) li.classList.add('mg-dq-opzione--consigliata');
      const testa = el('div', 'mg-dq-opzione-testa');
      testa.appendChild(el('span', 'mg-dq-opzione-n', `${i + 1}.`));
      testa.appendChild(el('span', 'mg-dq-opzione-testo', o.testo));
      if (consigli) testa.appendChild(el('span', 'mg-dq-badge', 'Consigliata'));
      if (fatta === i) testa.appendChild(el('span', 'mg-dq-badge mg-dq-badge--scelta', 'Scelta'));
      li.appendChild(testa);
      if (diPartenza[i]) li.appendChild(rigaChiLavora(diPartenza[i]));
      if (o.bozza && dip.apriBozza) {
        const img = el('img', 'mg-dq-bozza mg-img-loading');
        img.alt = `Bozza dell’opzione ${i + 1}`;
        img.dataset.url = o.bozza;
        dip.apriBozza(img);
        li.appendChild(img);
      }
      if (o.pro || o.contro) {
        const pc = el('div', 'mg-dq-procontro');
        if (o.pro) { const p = el('div', 'mg-dq-pro'); p.append(el('span', 'mg-dq-pc', 'Pro'), md(o.pro)); pc.appendChild(p); }
        if (o.contro) { const c = el('div', 'mg-dq-contro'); c.append(el('span', 'mg-dq-pc', 'Contro'), md(o.contro)); pc.appendChild(c); }
        li.appendChild(pc);
      }
      if (rispondibile) {
        const etichetta = D.etichettaOpzione(d, i, stato.riferimenti);
        if (etichetta) {
          const b = el('button', 'sn-btn mg-dq-azione', etichetta);
          b.type = 'button';
          b.dataset.scelta = String(i);
          b.disabled = occupata;
          if ((bozze.get(d.id) || '').trim()) b.title = 'Con la scelta parte anche il testo che hai scritto';
          li.appendChild(b);
        } else {
          const n = el('span', 'mg-dq-senza-azione', 'Da qui non si applica');
          n.title = 'Il tipo d’azione o il feedback a cui punta non tornano coi dati del server: puoi rispondere a parole.';
          li.appendChild(n);
        }
      }
      lista.appendChild(li);
    });
    return sezione('mg-dq-opz', nomiSezioni(d).opzioni, lista);
  }

  function passi(d) {
    const corpo = window.SN_MG_PASSI.disegna(d, {
      chiedi,
      avvisa: (testo, tipo) => { avvisi.set(d.id, { testo, tipo }); disegnaDettaglio(); },
    });
    return corpo && sezione('mg-dq-passi-sez', D.INTESTAZIONE_PASSI, corpo);
  }
  // Sotto le opzioni; in un «da fare» sopra i suoi pulsanti, che si premono a passi finiti.
  const opzioniEPassi = (d) => (D.daFare(d) ? [passi(d), opzioni(d)] : [opzioni(d), passi(d)]);

  function consiglio(d) {
    const o = consigliata(d);
    if (!o) return null;
    const corpo = el('div', 'mg-dq-consiglio-corpo');
    corpo.appendChild(el('span', 'mg-dq-consiglio-n', `Opzione ${d.consiglio.opzione + 1}`));
    if (d.consiglio.perche) corpo.appendChild(md(d.consiglio.perche));
    const s = sezione('mg-dq-consiglio', nomiSezioni(d).consiglio, corpo);
    // Con un'opzione sola il pulsante dell'opzione è già il consiglio: due pulsanti uguali non servono (#1640).
    const doppio = (d.opzioni || []).length === 1;
    const etichetta = daRispondere(d) && !doppio ? etichettaDi(o) : null;
    if (etichetta) {
      const b = el('button', 'sn-btn mg-dq-applica', `Applica il consiglio: ${etichetta}`);
      b.type = 'button';
      b.dataset.fai = 'consiglio';
      b.disabled = inCorso.has(d.id);
      s.appendChild(b);
    }
    return s;
  }

  // Chi l'ha superata: la domanda che l'ha assorbita (§3.6) o quella nata al suo posto.
  function superataDa(d) {
    const dentro = D.assorbitaIn(d);
    if (dentro) return { id: dentro, assorbita: true };
    const e = d.esito && typeof d.esito === 'object' ? d.esito : {};
    return D.numeroDi(e.superataDa) !== null ? { id: String(e.superataDa), assorbita: false } : null;
  }

  // Le domande che questa ha assorbito restano visibili dentro di lei (§3.6), col titolo quando si conosce.
  function assorbiteDi(d) {
    return (Array.isArray(d.assorbite) ? d.assorbite : []).filter((id) => D.numeroDi(id) !== null)
      .map((id) => { const x = trova(id); return { id, titolo: x && !x.illeggibile ? String(x.titolo || '') : '' }; });
  }
  function assorbite(d) {
    const ids = assorbiteDi(d);
    if (!ids.length) return null;
    const l = el('ul', 'mg-dq-assorbite');
    for (const { id, titolo } of ids) {
      const li = el('li');
      li.appendChild(legame('domanda', id));
      if (titolo) li.appendChild(el('span', 'mg-dq-assorbita-titolo', titolo));
      // Oltre il tetto dell'elenco le più vecchie non arrivano: come un principio citato, si chiede una volta.
      else if (!trova(id)) chiediFonte(id);
      l.appendChild(li);
    }
    return sezione('mg-dq-assorbite-sez', ids.length === 1 ? 'Assorbe la domanda' : `Assorbe ${ids.length} domande`, l);
  }

  function esito(d) {
    const e = d.esito && typeof d.esito === 'object' ? d.esito : null;
    let testo = '';
    let tipo = '';
    if (d.stato === 'superata') {
      const da = superataDa(d);
      if (!da) testo = 'Superata da un’altra domanda.';
      else {
        const p = el('p', 'mg-dq-esito');
        p.append(da.assorbita ? 'Assorbita in ' : 'Superata da ', legame('domanda', da.id), '.');
        return p;
      }
    }
    // Il compito «Gestisci la domanda» (§3.5) la tiene prima che arrivi a te: si dice cosa sta succedendo e com'è finita.
    else if (d.stato === 'in_smistamento') testo = 'La sta smistando un agente: ti arriva riscritta, o si chiude da sola se è un guasto, se ripete una domanda ancora aperta, se una decisione già presa la copre o se non è una scelta che spetta a te. Se rispondi adesso, vale la tua risposta.';
    else if (e && e.smistata === 'guasto' && D.daFare(d)) testo = `Questo passo lo fa un agente: l’ha preso ${e.difetto ? `il feedback ${e.difetto}` : 'un feedback'}.`;
    else if (e && e.smistata === 'guasto') testo = 'Era un guasto: l’ha preso un feedback del difetto, e il lavoro fermo lo aspetta.';
    // Chiusa sulla domanda viva che chiedeva la stessa scelta (#1928): si risponde una volta, là.
    else if (e && e.smistata === 'doppione') {
      const p = el('p', 'mg-dq-esito');
      if (D.numeroDi(e.doppioneDi) !== null) p.append('Chiedeva la stessa scelta di ', legame('domanda', e.doppioneDi), ': rispondi lì.');
      else p.textContent = 'Chiedeva la stessa scelta di un’altra domanda: rispondi lì.';
      return p;
    }
    else if (e && e.smistata === 'ricevuti') testo = 'Era una richiesta per te: il lavoro è nei Ricevuti.';
    else if (e && e.smistata === 'manutentore') testo = 'Non toccava a te: l’ha presa il manutentore.';
    else if (e && e.archiviata) testo = `Archiviata senza azioni${e.applicataIl ? ` ${ilGiorno(e.applicataIl)}` : ''}.`;
    else if (e && e.automatica) return null;
    else if (e && e.ok === false && e.errore === 'in_corso') testo = 'Risposta in corso sul server…';
    else if (e && e.ok === false) { testo = 'L’ultima risposta non è stata applicata: il motivo è nella conversazione.'; tipo = 'err'; }
    else if (d.stato === 'in_lavorazione') testo = e && e.compito && e.compito.da ? `Affidata a un agente ${ilGiorno(e.compito.da)}.` : 'Affidata a un agente.';
    // Una domanda riaperta da un chiarimento può portarsi dietro l'esito di prima: «fatto» solo se è chiusa.
    else if (e && e.ok && d.stato === 'chiusa') testo = ripresaDetta(d) || `Fatto${e.applicataIl ? ` ${ilGiorno(e.applicataIl)}` : ''}.`;
    if (!testo) return null;
    return el('p', `mg-dq-esito${tipo ? ` mg-dq-esito--${tipo}` : ''}`, testo);
  }

  // Una ripresa che non ha spostato il lavoro lo dice (#1577), anche nella risposta automatica (#2149.1): '' se è
  // ripartito come dice la scelta.
  function ripresaDetta(d) {
    const e = d.esito && typeof d.esito === 'object' ? d.esito : null;
    if (!e || !e.ok || d.stato !== 'chiusa') return '';
    const il = e.applicataIl ? ` ${ilGiorno(e.applicataIl)}` : '';
    if (e.nonServiva) return 'Non serviva: il lavoro è già fuso con questa scelta.';
    if (e.chiedeFiducia) return `Fatto${il}: il lavoro è nei Ricevuti, parte quando lo segni fidato.`;
    if (e.accodata) return `Fatto${il}: la prende il prossimo giro di lavoro.`;
    if (e.rimandata) return `Fatto${il}: il lavoro torna in verifica con la ${e.automatica ? '' : 'tua '}risposta.`;
    if (e.lavoroArchiviato) return 'Il lavoro è archiviato: la risposta non lo riapre.';
    return '';
  }

  // Chiusa dalla revisione perché un lavoro fuso l'ha attuata (#2006): { id, num }, o null.
  function attuataDa(d) {
    const a = d.esito && d.esito.automatica && d.esito.attuataDa;
    return a && typeof a === 'object' ? a : null;
  }

  // Una risposta automatica dice quale principio ha usato e lo fa leggere; la riapertura lo segna da rivedere (§3.6).
  function automatica(d) {
    if (!(d.esito && d.esito.automatica)) return null;
    const attuata = attuataDa(d);
    if (attuata) {
      const p = el('p', 'mg-dq-esito');
      // Nella frase basta il numero da aprire: stato e mittente di un lavoro già fuso qui non servono.
      const l = rif(attuata.id) ? legame('feedback', attuata.id) : null;
      const numero = l ? (l.matches('.mg-dq-legame') ? l : l.querySelector('.mg-dq-legame')) : null;
      p.append('Chiusa dalla revisione: l’ha attuata ', numero || String(attuata.num || 'un lavoro fuso'), '.');
      return p;
    }
    const da = principioUsato(d);
    const frase = el('p', 'mg-dq-esito');
    if (da) frase.append('Risposta automatica col principio di ', legame('domanda', da), '.');
    else if (fuoriElenco(d)) frase.append('Risposta automatica col consiglio: la domanda è fuori dall’elenco di quelle che decidi tu.');
    else frase.textContent = 'Risposta automatica.';
    const ripresa = ripresaDetta(d);
    if (ripresa) frase.append(' ', ripresa);
    if (!da) return frase;
    const fonte = trova(da);
    if (!fonte) chiediFonte(da);
    const box = el('div', 'mg-dq-auto');
    box.appendChild(frase);
    let testo;
    if (fonte && fonte.principio) testo = md(fonte.principio);
    else if (fonte) testo = el('p', 'mg-dq-esito', `${da} non ha più un principio scritto.`);
    else if (fontiChieste.get(da) === 'fallita') testo = el('p', 'mg-dq-esito mg-dq-esito--err', `Non riesco a leggere il principio di ${da}: aprila dal collegamento qui sopra.`);
    else testo = el('p', 'mg-dq-esito', `Leggo il principio di ${da}…`);
    const s = sezione('mg-dq-principio', `Principio di ${da}`, testo);
    if (fonte && fonte.principioContestato) s.querySelector('.mg-dq-h').appendChild(segnoContestato());
    box.appendChild(s);
    return box;
  }

  function segnoContestato() {
    const c = el('span', 'mg-dq-segno', 'da rivedere');
    c.title = 'L’hai contestato riaprendo una risposta automatica: nessuno lo riusa finché non rispondi alla domanda riaperta.';
    return c;
  }

  // Una domanda nominata da un'altra (il principio di un'automatica, un'assorbita) può mancare dall'elenco: la si chiede una volta.
  async function chiediFonte(id) {
    if (finte || fontiChieste.has(id)) return;
    fontiChieste.set(id, 'in_corso');
    const m = await chiedi({ type: T.mostra, id });
    fontiChieste.set(id, m.ok && m.domanda ? 'letta' : 'fallita');
    if (!m.ok || !m.domanda) { firmaDettaglio = ''; disegnaDettaglio(); return; }
    aggiorna(m.domanda);
    if (m.riferimenti && typeof m.riferimenti === 'object') Object.assign(stato.riferimenti, m.riferimenti);
    cambia();
  }

  function autoreDi(a) {
    const t = a && a.tipo;
    if (t === 'owner') return 'Tu';
    if (t === 'server') return 'Server';
    // La chiave owner-non-fidato (#2011): tu da una sede che legge testo di chiunque, non da qui.
    if (t === 'chiave') return a.chiave ? `Tu, da «${a.chiave}»` : 'Tu, da fuori';
    return a && a.ruolo ? `Agente (${a.ruolo})` : 'Agente';
  }

  // Il segno della risposta registrata dalla chiave owner-non-fidato (#2011), o null.
  function rispostaDaChiave(d) {
    const r = d && d.rispostaDaChiave;
    return r && typeof r === 'object' && typeof r.slug === 'string' ? r : null;
  }

  // Il segno della risposta registrata da una sessione locale con la sua parola d'ordine (#1924), o null.
  function rispostaDaSessione(d) {
    const r = d && d.registrataDa === 'sessione' ? d.rispostaDaSessione : null;
    return r && typeof r === 'object' ? r : null;
  }
  // Senza com'erano i feedback (una risposta di prima del server che li salva) il server non annulla: resta Riapri.
  const annullabile = (d) => !!rispostaDaSessione(d) && d.annullabile !== false;

  function daChiave(d) {
    if (rispostaDaSessione(d)) {
      const p = el('p', 'mg-dq-esito mg-dq-esito--chiave', 'Risposta registrata da una sessione locale, non da qui.');
      p.title = 'L’ha registrata una sessione dalla chat. Se non è quello che volevi, annullala: i feedback che ha toccato tornano com’erano.';
      return p;
    }
    const r = rispostaDaChiave(d);
    if (!r) return null;
    // La data la dice già l'esito sopra: qui solo chi, e che non è passata da qui.
    const p = el('p', 'mg-dq-esito mg-dq-esito--chiave', `${r.archiviata ? 'Archiviata' : 'Risposta registrata'} da «${r.slug}», non da qui.`);
    p.title = `L’ha registrata una sessione con la chiave «${r.slug}», che legge testo di chiunque. Se non la ricordi, riaprila.`;
    return p;
  }

  function conversazione(d) {
    const turni = Array.isArray(d.conversazione) ? d.conversazione : [];
    const attesa = inAttesa.turno(d.id, window.SN_MG_ALLEGATI.testoConAllegati);
    if (!turni.length && !attesa) return null;
    const ol = el('ol', 'mg-dq-turni');
    for (const t of turni) {
      const li = el('li', 'mg-dq-turno');
      const tipoAutore = (t.autore && t.autore.tipo) || '';
      // Dalla chat vale come tua (§3.6): «Tu», col segno di chi l'ha registrata al posto di quello della fiducia.
      const daSessione = D.mittenteRisposta(t) === 'sessione';
      li.dataset.autore = daSessione ? 'sessione' : tipoAutore;
      const head = el('div', 'mg-dq-turno-testa');
      head.appendChild(el('span', 'mg-dq-turno-chi', daSessione ? 'Tu' : autoreDi(t.autore)));
      if (daSessione) {
        const s = el('span', 'mg-dq-segno mg-dq-segno--sessione', 'registrata da una sessione');
        s.title = `L’ha registrata una sessione dalla chat${t.autore && t.autore.fiducia === 'fidato' ? '' : ', che aveva letto testo non tuo'}. `
          + 'Vale come tua: se non è quello che volevi, riapri la domanda.';
        head.appendChild(s);
      } else if (tipoAutore !== 'owner' && tipoAutore !== 'server' && !(t.autore && t.autore.fiducia === 'fidato')) {
        const f = el('span', 'mg-dq-fiducia mg-dq-fiducia--no', 'non fidato');
        f.title = TITOLO_NON_FIDATA;
        head.appendChild(f);
      }
      if (Number.isInteger(t.scelta)) head.appendChild(el('span', 'mg-dq-turno-scelta', `opzione ${t.scelta + 1}${t.consiglio ? ', il consiglio' : ''}`));
      const ora = quando(t.ora, true);
      if (ora) head.appendChild(el('span', 'mg-dq-data', ora));
      li.appendChild(head);
      if (t.testo) li.appendChild(tipoAutore === 'owner' ? window.SN_MG_ALLEGATI.testoConAllegati(t.testo) : md(t.testo));
      ol.appendChild(li);
    }
    if (attesa) ol.appendChild(attesa);
    return sezione('mg-dq-conv', 'Conversazione', ol);
  }

  function risposta(d) {
    const box = el('div', 'mg-dq-risposta');
    const occupata = inCorso.has(d.id);
    const rispondibile = daRispondere(d) || d.stato === 'in_lavorazione';
    // In smistamento una sessione non ci arriva da «Discutiamone»: il server risponde solo all'owner.
    const inSmistamento = d.stato === 'in_smistamento';
    if (rispondibile && !d.illeggibile) {
      const ta = el('textarea', 'mg-dq-testo');
      ta.rows = 3;
      ta.placeholder = daRispondere(d) ? 'Rispondi a parole…' : 'Aggiungi qualcosa…';
      ta.value = bozze.get(d.id) || '';
      ta.dataset.id = d.id;
      ta.disabled = occupata;
      allegati.collega(ta, d.id);
      box.appendChild(ta);
      // D-186: l'azione parte solo dal pulsante di un'opzione, le parole le legge un agente.
      if (daRispondere(d) && (d.opzioni || []).length) {
        box.appendChild(el('p', 'mg-dq-parole', d.proposta
          ? 'Le parole le legge un agente, per tutti i casi: un’opzione decide solo questo'
          : 'Le parole non riprendono il lavoro: per riprenderlo scegli un’opzione'));
      }
      box.appendChild(allegati.riga(d.id, { disabilitata: occupata }));
    }
    const tasti = el('div', 'mg-dq-tasti');
    const tasto = (testo, fai, cls, titolo) => {
      const b = el('button', `sn-btn ${cls || ''}`.trim(), testo);
      b.type = 'button';
      b.dataset.fai = fai;
      b.disabled = occupata;
      if (titolo) b.title = titolo;
      tasti.appendChild(b);
    };
    if (rispondibile && !d.illeggibile) tasto(daRispondere(d) ? 'Rispondi' : 'Aggiungi', 'testo', '', TASTO_MANDA ? `Manda il testo (${TASTO_MANDA})` : 'Manda il testo');
    if (!inSmistamento) tasto('Discutiamone', 'discuti', 'sn-btn-secondary', titoloDiscuti(idDi(d)));
    if (rispondibile) tasto('Archivia', 'chiudi', 'sn-btn-secondary', 'Chiudi la domanda senza applicare niente; si può riaprire');
    else if (riapribile(d)) {
      if (annullabile(d)) tasto('Annulla', 'annulla', 'sn-btn-secondary', TITOLO_ANNULLA);
      tasto('Riapri', 'riapri', 'sn-btn-secondary', titoloRiapri(d));
    }
    if (fidabile(d)) tasto('Segna fidata', 'fidata', 'sn-btn-secondary', TITOLO_SEGNA_FIDATA);
    else if (sfidabile(d)) tasto('Togli fiducia', 'sfidata', 'sn-btn-secondary', TITOLO_TOGLI_FIDUCIA);
    box.appendChild(tasti);
    const a = avvisi.get(d.id) || inAttesa.avviso(d.id);
    const msg = el('p', `mg-dq-msg${a && a.tipo ? ` mg-dq-msg--${a.tipo}` : ''}`, a ? a.testo : '');
    msg.setAttribute('role', 'status');
    box.appendChild(msg);
    return box;
  }

  // Quale domanda si può segnare fidata lo dice il server (#2078); la pagina serve solo a leggerla prima.
  function fidabile(d) {
    return d.fidabile === true && !d.illeggibile;
  }
  function sfidabile(d) {
    return d.fiducia === 'fidato' && !!d.fidataDallOwner;
  }

  // Si riapre un'archiviata senza azioni, una risposta automatica che non torna (§3.6), una data dalla chiave
  // owner-non-fidato (#2011), una registrata da una sessione locale (#1924) e una che la revisione ha assorbito (§3.6).
  function riapribile(d) {
    if (D.assorbitaIn(d)) return true;
    return !!(d.stato === 'chiusa' && d.esito && (d.esito.archiviata || d.esito.automatica || rispostaDaChiave(d) || rispostaDaSessione(d)));
  }
  function titoloRiapri(d) {
    const dentro = D.assorbitaIn(d);
    if (dentro) return `Rimettila fra quelle da rispondere: la revisione l’aveva assorbita in ${dentro}, che non la elenca più`;
    if (rispostaDaSessione(d)) return 'Rimettila fra quelle da rispondere: quello che ha applicato si disfa dove si può, e un lavoro che la domanda ferma torna fermo finché non rispondi';
    const r = rispostaDaChiave(d);
    if (r && !r.archiviata) return `Rimettila fra quelle da rispondere: quello che la risposta da «${r.slug}» ha applicato resta finché non rispondi`;
    if (!(d.esito && d.esito.automatica)) return 'Rimettila fra quelle da rispondere';
    const attuata = attuataDa(d);
    if (attuata) return `Rimettila fra quelle da rispondere: la revisione l’aveva chiusa come attuata da ${attuata.num || 'un lavoro fuso'}`;
    if (fuoriElenco(d)) return 'Rimettila fra quelle da rispondere: quello che la risposta automatica ha applicato resta finché non rispondi';
    const da = principioUsato(d);
    return `Rimettila fra quelle da rispondere: ${da ? `il principio di ${da}` : 'il principio usato'} resta da rivedere finché non rispondi`;
  }

  function blocco(d) {
    const art = el('article', 'mg-dq');
    art.dataset.id = idDi(d);
    art.appendChild(testata(d));
    // «Testo originale» lo apre qui, sotto il titolo: chi lo chiede non deve scorrere fino in fondo.
    const originaleInCima = D.riscritta(d) && originaleAperto(d);
    if (originaleInCima) art.appendChild(sezione('mg-dq-originale', 'Testo originale', md(d.notePerAgenti)));
    if (d.illeggibile) {
      art.appendChild(el('p', 'mg-dq-esito mg-dq-esito--err', 'Il server non riesce ad aprire il testo di questa domanda.'));
      art.appendChild(risposta(d));
      return art;
    }
    const nomi = nomiSezioni(d);
    // In cima: contesto e problema raccontano solo il caso di questa, la proposta anche quelli assorbiti (§3.6).
    if (d.proposta) art.appendChild(proposta(d));
    if (d.contesto) art.appendChild(sezione('', nomi.contesto, md(d.contesto)));
    if (d.problema) art.appendChild(sezione('', nomi.problema, md(d.problema)));
    // Il principio (§3.6) lo scrive chi ha gestito la risposta: è la regola che entra nel registro, e l'owner la vede.
    const principio = d.principio ? sezione('mg-dq-principio', 'Principio', md(d.principio)) : null;
    if (principio && d.principioContestato) principio.querySelector('.mg-dq-h').appendChild(segnoContestato());
    let note = null;
    if (d.notePerAgenti && !originaleInCima) {
      note = el('details', 'mg-dq-note');
      note.appendChild(el('summary', '', 'Note per gli agenti'));
      note.appendChild(md(d.notePerAgenti));
    }
    // Su una chiusa da fidare le note stanno aperte sopra i tasti: si leggono prima di «Segna fidata» (#2078).
    const primaDeiTasti = !!note && fidabile(d);
    if (primaDeiTasti) note.open = true;
    for (const parte of [assorbite(d), ...opzioniEPassi(d), consiglio(d), esito(d), daChiave(d), automatica(d), principio, conversazione(d),
      primaDeiTasti ? note : null, risposta(d), primaDeiTasti ? null : note]) if (parte) art.appendChild(parte);
    return art;
  }

  function disegnaDettaglio() {
    ridisegnaDettaglio();
    segnaParole();
  }
  function ridisegnaDettaglio() {
    const box = $('mgDomandaDettaglio');
    if (!box) return;
    const ds = aperta ? aperta.ids.map(trova).filter(Boolean) : [];
    const fonti = ds.map((d) => principioUsato(d)).filter(Boolean).map((id) => { const f = trova(id); return f ? [id, f.principio, f.principioContestato] : [id]; });
    const firma = JSON.stringify([ds.map((d) => [d.id, d.stato, d.modificataIl, d.fiducia, d.fidabile, d.fidataDallOwner, d.motivoNonFidata, d.esito, d.titolo, d.illeggibile, d.smistamento,
      d.principioContestato, ...(d.opzioni || []).map((o) => etichettaDi(o)), firmaLegami(d), assorbiteDi(d), lavoroFermo(d),
      allegati.di(d.id).map((a) => a.url), allegati.caricando(d.id), originaleAperto(d), inAttesa.avviso(d.id), inAttesa.voce(d.id)]), [...inCorso], [...avvisi], stato.lette, fonti,
      parolaSalvata()]);
    if (firma === firmaDettaglio) return;
    firmaDettaglio = firma;
    // Chi stava scrivendo ritrova il cursore dov'era: il dettaglio si ridisegna anche per un esito altrui.
    const att = document.activeElement;
    const fuoco = att && att.classList && att.classList.contains('mg-dq-testo') && box.contains(att)
      ? { id: att.dataset.id, a: att.selectionStart, b: att.selectionEnd } : null;
    const aperte = new Set([...box.querySelectorAll('details.mg-dq-note[open]')].map((x) => x.closest('.mg-dq').dataset.id));
    const scorre = box.scrollTop;
    box.replaceChildren();
    if (!stato.lette || !ds.length) {
      box.appendChild(el('p', 'mg-dq-vuoto', stato.lette && inOrdine(scheda).length ? 'Scegli una domanda.' : ''));
      return;
    }
    if (aperta.gruppo && ds.length > 1) box.appendChild(el('p', 'mg-dq-gruppo', `${String(ds[0].gruppo || '')} · ${ds.length} domande`));
    for (const d of ds) {
      const b = blocco(d);
      if (aperte.has(b.dataset.id)) { const n = b.querySelector('details.mg-dq-note'); if (n) n.open = true; }
      box.appendChild(b);
    }
    box.scrollTop = scorre;
    if (fuoco) {
      const ta = box.querySelector(`.mg-dq[data-id="${fuoco.id}"] .mg-dq-testo`);
      if (ta) { ta.focus(); try { ta.setSelectionRange(fuoco.a, fuoco.b); } catch (_) {} }
    }
  }

  // ── Conferma di «applica il consiglio» su più domande ───────────────────
  function piano(ids) {
    const voci = [];
    const fuori = [];
    const tante = ids.length > 1;
    for (const id of ids) {
      const d = trova(id);
      if (!d || !daRispondere(d)) { fuori.push({ id, perche: 'non aspetta più una risposta' }); continue; }
      if (tante && d.proposta) { fuori.push({ id, perche: 'porta una proposta per più casi: leggila e rispondi da sola' }); continue; }
      const o = consigliata(d);
      const etichetta = etichettaDi(o);
      if (!etichetta) {
        fuori.push({ id, perche: D.daFare(d) ? 'da fare: la segni tu, con «Fatto», quando l’hai fatta' : o ? 'il consiglio da qui non si applica' : 'nessun consiglio' });
        continue;
      }
      const v = D.validaAzione(o.azione);
      if (tante && v.ok && !D.TIPI[v.azione.tipo].bulk) { fuori.push({ id, perche: `una per una: ${etichetta}` }); continue; }
      const p = perChiLavora(d);
      if (tante && p && !p.allineate) { fuori.push({ id, perche: 'riscritta da un agente non fidato con altre opzioni: leggi l’originale e rispondi da sola' }); continue; }
      voci.push({ id, etichetta, chiLavora: (p && p.testi[d.consiglio.opzione]) || '' });
    }
    return { voci, fuori };
  }

  const STATI_LAVORO = { todo: 'in coda', working: 'in lavorazione', revision_capability: 'in verifica', revision_security: 'al controllo di sicurezza', done: 'risolto', design: 'fermo su un\'altra domanda' };
  const statoDetto = (s) => STATI_LAVORO[s] || `«${String(s || '?')}»`;

  function disegnaConferma() {
    const box = $('mgDomandeConferma');
    if (!box) return;
    box.hidden = !conferma;
    box.replaceChildren();
    if (!conferma) return;
    const elenco = (righe) => {
      const ul = el('ul', 'mg-dom-conferma-lista');
      for (const r of righe) {
        const li = el('li');
        const cosa = el('span', '', r.testo);
        if (r.chiLavora) cosa.appendChild(rigaChiLavora(r.chiLavora));
        li.append(el('span', 'mg-domanda-num', r.id), cosa);
        ul.appendChild(li);
      }
      return ul;
    };
    const { voci, fuori, esiti, inviando } = conferma;
    if (esiti) {
      // Una ripresa che non ha spostato il lavoro sta a parte, come nella risposta singola (#1790.1).
      const accodata = (e) => !!(e.ok && e.esito && e.esito.accodata);
      const ok = esiti.filter((e) => e.ok && !accodata(e) && !e.inAttesa);
      const attese = esiti.filter((e) => e.ok && e.inAttesa);
      const acc = esiti.filter(accodata);
      const ko = esiti.filter((e) => !e.ok);
      const conNota = (e) => [e.etichetta, e.nota].filter(Boolean).join('. ');
      if (ok.length) box.appendChild(el('p', 'mg-dom-conferma-ok', `Applicato a ${ok.length === 1 ? 'una domanda' : `${ok.length} domande`}:`));
      if (ok.length) box.appendChild(elenco(ok.map((e) => ({ id: e.id, testo: conNota(e) }))));
      if (attese.length) {
        box.appendChild(el('p', 'mg-dom-conferma-fuori', `Il server è in manutenzione: ${attese.length === 1 ? 'questo parte da solo' : 'questi partono da soli'} appena torna.`));
        box.appendChild(elenco(attese.map((e) => ({ id: e.id, testo: e.etichetta }))));
      }
      if (acc.length) box.appendChild(el('p', 'mg-dom-conferma-fuori', `Decisione accodata per ${acc.length === 1 ? 'una domanda' : `${acc.length} domande`}, il lavoro resta dov'è:`));
      if (acc.length) box.appendChild(elenco(acc.map((e) => ({ id: e.id, testo: e.nota || [e.etichetta, e.esito.chiedeFiducia ? 'il lavoro è nei Ricevuti, parte quando lo segni fidato' : `non era fermo: è ${statoDetto(e.esito.statoLavoro)}, la decisione resta accodata`].filter(Boolean).join(', ') }))));
      if (ko.length) box.appendChild(el('p', 'mg-dom-conferma-err', `Non applicato a ${ko.length === 1 ? 'una domanda' : `${ko.length} domande`}:`));
      if (ko.length) box.appendChild(elenco(ko.map((e) => ({ id: e.id, testo: e.dettaglio || e.errore || 'errore' }))));
    } else if (voci.length) {
      box.appendChild(el('p', '', `Applico il consiglio a ${voci.length === 1 ? 'una domanda' : `${voci.length} domande`}:`));
      box.appendChild(elenco(voci.map((v) => ({ id: v.id, testo: v.etichetta, chiLavora: v.chiLavora }))));
    } else {
      box.appendChild(el('p', '', 'Nessuna delle domande scelte ha un consiglio da applicare così.'));
    }
    if (!esiti && fuori.length) {
      box.appendChild(el('p', 'mg-dom-conferma-fuori', 'Restano fuori:'));
      box.appendChild(elenco(fuori.map((f) => ({ id: f.id, testo: f.perche }))));
    }
    if (conferma.errore) box.appendChild(el('p', 'mg-dom-conferma-err', conferma.errore));
    const tasti = el('div', 'mg-dq-tasti');
    const tasto = (testo, cosa, cls) => {
      const b = el('button', `sn-btn ${cls || ''}`.trim(), testo);
      b.type = 'button';
      b.dataset.conferma = cosa;
      b.disabled = !!inviando;
      tasti.appendChild(b);
    };
    if (!esiti && voci.length) tasto(inviando ? 'Applico…' : 'Applica', 'si');
    tasto(esiti || !voci.length ? 'Chiudi' : 'Annulla', 'no', 'sn-btn-secondary');
    box.appendChild(tasti);
  }

  async function applicaConferma() {
    if (!conferma || conferma.inviando || !conferma.voci.length) return;
    conferma.inviando = true;
    disegnaConferma();
    disegnaTesta();
    const ids = conferma.voci.map((v) => v.id);
    const r = await chiedi({ type: T.consiglio, ids });
    conferma.inviando = false;
    const attese = (r.ok && r.esiti || []).filter((e) => e.inAttesa).map((e) => e.id);
    if (r.ok && Array.isArray(r.esiti)) {
      const etichette = new Map(conferma.voci.map((v) => [v.id, v.etichetta]));
      conferma.esiti = r.esiti.map((e) => Object.assign({}, e, { etichetta: e.etichetta || etichette.get(e.id) || '' }));
      for (const e of r.esiti) if (e.ok) scelte.delete(e.id);
    } else {
      conferma.errore = `Non riuscito: ${r.error || 'nessuna risposta'}`;
    }
    disegnaConferma();
    // Rileggere l'elenco a server in manutenzione darebbe solo un errore.
    if (attese.length) await inAttesa.aspetta(...attese); else carica();
    cambia();
  }

  // ── Il rimedio di #2982 ───────────────────────────────────────────────────
  // Le domande abbassate solo dal guasto della fiducia: l'elenco lo prepara il server a secco, e le segna fidate solo
  // il gesto dell'owner che le ha davanti. Lo stesso riquadro di «Applica il consiglio».
  let rimedio = null;
  let rimedioChiesto = false;

  async function caricaRimedio() {
    if (finte || rimedioChiesto) return;
    rimedioChiesto = true;
    const r = await chiedi({ type: T.rimedio });
    // Un server di prima non lo conosce: come un elenco vuoto, il riquadro non c'è.
    if (r && r.ok && Array.isArray(r.voci) && r.voci.length) rimedio = { voci: r.voci, esito: null, errore: '', inviando: false };
    disegnaRimedio();
  }

  // Chi ha letto anche principi che l'owner non ha confermato non è «solo il guasto»: fuori dal gesto in blocco.
  const nonConfermatiDi = (v) => (Array.isArray(v.nonConfermati) ? v.nonConfermati : []);
  const soloGuasto = (v) => !nonConfermatiDi(v).length;

  function causaRimedio(v) {
    const cause = Array.isArray(v.cause) ? v.cause : [];
    const altri = nonConfermatiDi(v);
    const principi = (Array.isArray(v.principi) ? v.principi : []).filter((p) => !altri.includes(p));
    const lavori = Array.isArray(v.lavori) ? v.lavori : [];
    const lette = [principi.join(', '), altri.length ? `${altri.join(', ')}, che non hai confermato` : ''].filter(Boolean);
    return [
      cause.includes('principio') ? `aveva letto ${lette.length ? lette.join(' e ') : 'un principio confermato'}` : '',
      cause.includes('revisione') ? 'riga «attuata» della revisione' : '',
      lavori.length ? `la sua risposta ha toccato ${lavori.join(', ')}` : '',
    ].filter(Boolean).join('; ');
  }

  function disegnaRimedio() {
    const box = $('mgDomandeRimedio');
    if (!box) return;
    box.hidden = !rimedio;
    box.replaceChildren();
    if (!rimedio) return;
    const { voci, esito, inviando, errore } = rimedio;
    const elenco = (righe) => {
      const ul = el('ul', 'mg-dom-conferma-lista');
      for (const r of righe) {
        const li = el('li');
        const num = el('button', 'mg-dq-legame', r.id);
        num.type = 'button';
        num.dataset.apri = r.id;
        num.title = `Apri ${r.id}`;
        li.append(num, el('span', '', r.testo));
        ul.appendChild(li);
      }
      return ul;
    };
    const riga = (v) => ({ id: v.id, testo: [v.titolo, causaRimedio(v)].filter(Boolean).join(': ') });
    const guasto = voci.filter(soloGuasto);
    const altre = voci.filter((v) => !soloGuasto(v));
    const n = guasto.length;
    if (esito) {
      box.appendChild(el('p', 'mg-dom-conferma-ok', esito.sanate.length === 1 ? 'Segnata fidata una domanda.' : `Segnate fidate ${esito.sanate.length} domande.`));
      if (esito.saltate.length) {
        box.appendChild(el('p', 'mg-dom-conferma-fuori', 'Restano come sono:'));
        box.appendChild(elenco(esito.saltate.map((s) => ({ id: s.id, testo: s.perche }))));
      }
    } else {
      if (n) {
        box.appendChild(el('p', '', n === 1
          ? 'Questa domanda è non fidata solo per un guasto della fiducia, già corretto:'
          : `Queste ${n} domande sono non fidate solo per un guasto della fiducia, già corretto:`));
        box.appendChild(elenco(guasto.map(riga)));
      }
      if (altre.length) {
        box.appendChild(el('p', 'mg-dom-conferma-fuori', altre.length === 1
          ? 'Questa ha letto anche principi che non hai confermato: aprila e decidi tu.'
          : `Queste ${altre.length} hanno letto anche principi che non hai confermato: aprile e decidi tu.`));
        box.appendChild(elenco(altre.map(riga)));
      }
    }
    if (errore) box.appendChild(el('p', 'mg-dom-conferma-err', errore));
    const tasti = el('div', 'mg-dq-tasti');
    const tasto = (testo, cosa, cls, titolo) => {
      const b = el('button', `sn-btn ${cls || ''}`.trim(), testo);
      b.type = 'button';
      b.dataset.rimedio = cosa;
      b.disabled = !!inviando;
      if (titolo) b.title = titolo;
      tasti.appendChild(b);
    };
    if (!esito && n) {
      tasto(inviando ? 'Segno…' : n === 1 ? 'Segna fidata' : `Segna fidate queste ${n}`, 'si', '',
        'Chi riprende un lavoro con le loro decisioni non si sporca più; le togli una per una dal tasto «Togli fiducia»');
    }
    tasto(esito ? 'Chiudi' : 'Non ora', 'no', 'sn-btn-secondary');
    box.appendChild(tasti);
  }

  async function sanaRimedio() {
    if (!rimedio || rimedio.inviando || rimedio.esito) return;
    rimedio.inviando = true;
    rimedio.errore = '';
    disegnaRimedio();
    const r = await chiedi({ type: T.rimedioSana, ids: rimedio.voci.filter(soloGuasto).map((v) => v.id) });
    rimedio.inviando = false;
    if (r && r.ok) rimedio.esito = { sanate: Array.isArray(r.sanate) ? r.sanate : [], saltate: Array.isArray(r.saltate) ? r.saltate : [] };
    else rimedio.errore = `Non riuscito: ${(r && r.error) || 'nessuna risposta'}. Riprova.`;
    disegnaRimedio();
    if (r && r.ok) carica();
  }

  // ── Le radici di una domanda non fidata (#1918, SPEC-DOMANDE.md §1.8) ─────
  // Accanto a «Non fidata»: i testi esterni da cui viene. Un clic timbra la radice, e il server ricalcola tutto ciò che
  // la porta; le dice e le timbra solo il server. I chip sono gli stessi dei feedback (manageRadici.js).
  const radiciLette = new Map();
  const radiciInVolo = new Set();
  const firmaRadici = (d) => `${window.SN_MANAGE_RADICI ? window.SN_MANAGE_RADICI.firma(idDi(d), d.fiducia) : ''}|${Number(d.modificataIl) || 0}`;

  function cartellinoRadici(d) {
    const box = el('span', 'mg-radici mg-dq-radici');
    box.hidden = true;
    const RAD = window.SN_MANAGE_RADICI;
    if (!RAD || finte) return box;
    const gia = radiciLette.get(idDi(d));
    if (gia && gia.firma === firmaRadici(d)) RAD.disegna(box, gia.lista, (x) => timbraRadice(d, x));
    else chiediRadici(d);
    return box;
  }

  async function chiediRadici(d) {
    const firma = firmaRadici(d);
    if (radiciInVolo.has(firma)) return;
    radiciInVolo.add(firma);
    const r = await chiedi({ type: T.radici, domandaId: idDi(d) });
    radiciInVolo.delete(firma);
    // Un server di prima non le sa dire: il cartellino resta vuoto, e non si richiede a ogni disegno.
    radiciLette.set(idDi(d), { firma, lista: r && r.ok && Array.isArray(r.radici) ? r.radici : [] });
    if (r && r.ok && Array.isArray(r.radici) && r.radici.length) { firmaDettaglio = ''; disegnaDettaglio(); }
  }

  async function timbraRadice(d, x) {
    if (!x || x.timbrabile === false) return;
    const id = idDi(d);
    const togli = x.timbrata === true;
    const nome = window.SN_MANAGE_RADICI.etichetta(x);
    const r = await manda(id, Object.assign({ type: T.timbro, radice: x.radice }, togli ? { fidato: false } : {}),
      togli ? `Tolgo il timbro a «${nome}»…` : `Timbro «${nome}»…`);
    if (!r) return;
    // Il ricalcolo tocca altre domande e altri feedback: le radici lette prima, anche dalla sezione dei feedback, non valgono più.
    window.SN_MANAGE_RADICI.invalida();
    const n = Object.values((r && r.cambiati) || {}).reduce((a, v) => a + (Number(v) || 0), 0);
    dopo(id, r, `${togli ? `Timbro tolto a «${nome}»` : `«${nome}» timbrata`}: ${n === 1 ? 'una cosa ha cambiato fiducia' : `${n} cose hanno cambiato fiducia`}.`);
  }

  // ── Risposte su una domanda ───────────────────────────────────────────────
  async function manda(id, richiesta, attesa) {
    if (inCorso.has(id)) return null;
    inCorso.add(id);
    avvisi.set(id, { testo: attesa, tipo: '' });
    disegnaDettaglio();
    const r = await chiedi(richiesta);
    inCorso.delete(id);
    return r;
  }

  function dopo(id, r, fatto) {
    if (r.ok) {
      if (r.domanda) aggiorna(r.domanda);
      avvisi.set(id, { testo: fatto, tipo: 'ok' });
      tieni = id;
      carica();
    } else {
      avvisi.set(id, { testo: `Non riuscito: ${r.error || 'nessuna risposta'}`, tipo: 'err' });
    }
    cambia();
  }

  async function rispondi(id, scelta, premessa = '') {
    if (allegati.caricando(id)) {
      avvisi.set(id, { testo: 'Aspetta che gli allegati finiscano di caricarsi.', tipo: 'err' });
      disegnaDettaglio();
      return;
    }
    const testo = [premessa, (bozze.get(id) || '').trim(), allegati.righe(id)].filter(Boolean).join('\n');
    const req = { type: T.rispondi, id };
    if (Number.isInteger(scelta)) req.scelta = scelta;
    if (testo) req.testo = testo;
    if (req.scelta === undefined && !req.testo) {
      avvisi.set(id, { testo: 'Scrivi qualcosa o scegli un’opzione.', tipo: 'err' });
      disegnaDettaglio();
      return;
    }
    const r = await manda(id, req, 'Invio…');
    if (!r) return;
    if (r.ok) { scriviBozza(id, ''); allegati.svuota(id); }
    // Il server è in manutenzione: rileggere l'elenco adesso darebbe solo un errore.
    if (r.inAttesa) { await inAttesa.aspetta(id); tieni = id; cambia(); return; }
    if (r.ok) inAttesa.togli(id);
    const d = r.domanda || trova(id);
    dopo(id, r, d && d.stato === 'in_lavorazione' ? 'Mandata: la prende un agente.' : 'Mandata.');
  }

  async function consiglioUna(id) {
    // Col testo scritto, o già in attesa, il consiglio è una scelta come le altre: le parole partono con lei.
    const d = trova(id);
    if (((bozze.get(id) || '').trim() || allegati.di(id).length || (inAttesa.voce(id) || {}).testo) && d && d.consiglio) return rispondi(id, d.consiglio.opzione);
    if (inCorso.has(id)) return;
    inCorso.add(id);
    avvisi.set(id, { testo: 'Applico il consiglio…', tipo: '' });
    disegnaDettaglio();
    const r = await chiedi({ type: T.consiglio, ids: [id] });
    const e = r.ok && Array.isArray(r.esiti) ? r.esiti.find((x) => x.id === id) : null;
    if (e && e.inAttesa) { inCorso.delete(id); await inAttesa.aspetta(id); tieni = id; cambia(); return; }
    if (e && e.ok) inAttesa.togli(id);
    let fine;
    if (!r.ok) fine = r;
    else if (!e) fine = { ok: false, error: 'il server non ha detto com’è andata' };
    else if (!e.ok) fine = { ok: false, error: e.dettaglio || e.errore };
    else {
      // L'esito del consiglio non porta la domanda: la si rilegge prima di riaccendere i pulsanti.
      const m = await chiedi({ type: T.mostra, id });
      if (m.ok && m.riferimenti) Object.assign(stato.riferimenti, m.riferimenti);
      fine = { ok: true, domanda: m.ok ? m.domanda : null };
    }
    inCorso.delete(id);
    dopo(id, fine, 'Mandata.');
  }

  // La parola d'ordine non passa da qui: il testo lo compone e lo copia il main (services/parolaOwner.js).
  function parolaSalvata() { return !!(window.SN_MANAGE_PAROLA && window.SN_MANAGE_PAROLA.salvata()); }
  function titoloDiscuti(id) {
    return parolaSalvata()
      ? `Copia la parola d’ordine «owner non fidato» e «${D.rigaDiscuti(id)}», da incollare nella sessione dal telefono`
      : `Copia «${D.rigaDiscuti(id)}» da incollare in una sessione locale`;
  }
  function voceDiscuti(id) {
    return parolaSalvata() ? `Copia parola d’ordine e «${D.rigaDiscuti(id)}»` : `Copia «${D.rigaDiscuti(id)}»`;
  }

  async function discuti(id) {
    const riga = D.rigaDiscuti(id);
    const r = await chiedi({ type: T.discuti, id });
    if (r.ok) {
      if (window.SN_MANAGE_PAROLA) window.SN_MANAGE_PAROLA.vista(r.conParola);
      avvisi.set(id, { testo: r.conParola ? `Copiato: la parola d’ordine e «${riga}»` : `Copiato: «${riga}»`, tipo: 'ok' });
    } else {
      avvisi.set(id, { testo: `Non riesco a copiare. La riga è: ${riga}`, tipo: 'err' });
    }
    disegnaDettaglio();
  }

  async function archivia(id, riapri) {
    const r = await manda(id, { type: riapri ? T.riapri : T.archivia, id }, riapri ? 'Riapro…' : 'Archivio…');
    // Quello che la riapertura non ha potuto disfare lo dice il server (§3.6): resta accanto alla conferma.
    const resto = riapri && r && typeof r.resoconto === 'string' ? r.resoconto.trim() : '';
    if (r) dopo(id, r, riapri ? `Riaperta: ora è fra quelle da rispondere.${resto ? ` ${resto}` : ''}` : 'Archiviata.');
  }

  // Una risposta di una sessione si disfa intera (#1926): riaperta, e i feedback che ha toccato com'erano prima.
  async function annulla(id) {
    const r = await manda(id, { type: T.annulla, id }, 'Annullo…');
    if (!r) return;
    const restati = Array.isArray(r.ripristino) ? r.ripristino.filter((x) => x && x.ok === false) : [];
    const feedback = restati.length
      ? `Non sono tornati com’erano ${restati.map((x) => x.num || 'un feedback').join(', ')}: il perché è nella conversazione.`
      : 'I feedback sono com’erano.';
    // Quello che ha fatto il compito nato dalla risposta non torna indietro: si dice, con dove guardarlo.
    const compito = r.compito ? ` Il compito ${r.compito}, nato da quella risposta, non si annulla da qui: quello che ha fatto resta, lo trovi in Compiti.` : '';
    dopo(id, r, `Annullata: è di nuovo fra quelle da rispondere. ${feedback}${compito}`);
  }

  async function segnaFidata(id, fidata) {
    const r = await manda(id, { type: T.fiducia, id, fidata }, fidata ? 'Segno fidata…' : 'Tolgo la fiducia…');
    if (r) dopo(id, r, fidata ? 'Fidata: chi riprende il lavoro riceve le note senza sporcarsi.' : 'Non è più fidata.');
  }

  // ── La ricerca fra le domande (#2976.1) ───────────────────────────────────
  const CERCA = window.SN_MANAGE_SEARCH;
  // I risultati si rifanno solo se cambiano il testo o le domande: un ridisegno li chiede più volte.
  function trovate() {
    if (ricerca.su !== stato.domande) {
      ricerca.su = stato.domande;
      ricerca.trovate = CERCA.cercaDomande(stato.domande, ricerca.testo) || { ids: [], parole: [], numero: null };
    }
    return ricerca.trovate;
  }

  // Un numero che qui non c'è può essere di una chiusa oltre il tetto dell'elenco: si chiede al main, a scrittura ferma.
  function chiediNumero() {
    const r = ricerca;
    const n = trovate().numero;
    if (n == null || finte || !stato.lette || trova(D.idDi(n))) return;
    r.chiesto = true;
    setTimeout(async () => {
      if (ricerca !== r) return;
      const d = await leggiUna(D.idDi(n));
      if (ricerca !== r) return;
      r.chiesto = false;
      if (d) apri([d.id]);
      disegna();
    }, PER_CHIEDERE_MS);
  }

  /**
   * Cerca fra tutte le domande, aperte e chiuse, e apre la prima (o `id`, tornando a una ricerca di prima). Un testo in
   * cui non c'è ancora niente da cercare rimette la sezione com'era. Dice se ha cercato.
   */
  function cerca(testo, { id = '' } = {}) {
    const t = String(testo || '').trim();
    if (!CERCA.cercaDomande([], t)) { finisciRicerca(); disegna(); return false; }
    ricerca = { testo: t, prima: ricerca ? ricerca.prima : { scheda, aperta, tieni }, su: null, trovate: null, chiesto: false, disegnata: false };
    // I risultati di un altro testo sono un'altra lista, anche se le righe sono le stesse: si riparte dalla prima.
    firmaLista = '';
    scheda = TROVATE;
    const ids = trovate().ids;
    apri(ids.length ? [ids.includes(id) ? id : ids[0]] : null);
    chiediNumero();
    disegna();
    return true;
  }
  /** Chiude la ricerca e rimette sezione e domanda aperta di prima, da disegnare. */
  function finisciRicerca() {
    if (!ricerca) return;
    ({ scheda, aperta, tieni } = ricerca.prima);
    ricerca = null;
  }

  // ── Disegno e scelta di cosa mostrare ─────────────────────────────────────
  function apri(ids, gruppo) {
    const nuove = ids && ids.length ? ids.slice() : [];
    // Un esito vale per la domanda su cui si è agito: aprendone un'altra se ne va. Cercando resta, perché si torna lì.
    if (!ricerca) for (const id of [...avvisi.keys()]) if (!nuove.includes(id) && !inCorso.has(id)) avvisi.delete(id);
    if (tieni && !nuove.includes(tieni)) tieni = null;
    aperta = nuove.length ? { ids: nuove, gruppo: gruppo || null } : null;
  }

  // Si apre da sé la prima della scheda: la più urgente. Quella appena risposta resta finché non se ne sceglie un'altra.
  function scegliSeServe() {
    const visibili = inOrdine(scheda).map(idDi);
    if (aperta && aperta.ids.some((id) => trova(id))) {
      if (aperta.ids.some((id) => visibili.includes(id) || id === tieni)) return;
    }
    apri(visibili.length ? [visibili[0]] : null);
  }

  function disegna() {
    const el0 = $('mgDomandeStato');
    const lista = $('mgDomandeLista');
    const riprova = $('mgDomandeRiprova');
    const altre = $('mgDomandeAltre');
    if (!el0 || !lista || !MR) return;
    const fraFeedback = $('mgDomandeFraFeedback');
    if (riprova) riprova.hidden = true;
    if (altre) altre.hidden = true;
    if (fraFeedback) fraFeedback.hidden = true;
    el0.hidden = false;
    if (!stato.lette || !D) {
      lista.hidden = true;
      lista.replaceChildren();
      firmaLista = '';
      if (!D) el0.textContent = 'Le domande non si possono mostrare: manca il modulo delle domande.';
      else if (stato.nonDisponibile) el0.textContent = 'Le domande non sono ancora disponibili: il server non le pubblica ancora.';
      else if (stato.soloOwner) el0.textContent = 'Le domande le vede solo l’owner: accedi col suo account.';
      else if (stato.fallita) {
        el0.textContent = `Non riesco a leggere le domande: ${stato.errore}`;
        if (riprova) riprova.hidden = false;
      } else el0.textContent = 'Caricamento…';
      conferma = null;
      disegnaConferma();
      disegnaTesta();
      aperta = null;
      disegnaDettaglio();
      return;
    }
    scegliSeServe();
    const n = inOrdine(scheda).length;
    const nascoste = !n && soloNonFidate() && tutteDiScheda(scheda).length > 0;
    let vuoto = n ? '' : (nascoste ? 'Qui sono tutte fidate.' : (VUOTO[scheda] || ''));
    if (!n && scheda === TROVATE) {
      vuoto = ricerca.chiesto ? 'Cerco…' : `Nessuna domanda con «${ricerca.testo}».`;
      if (fraFeedback) fraFeedback.hidden = ricerca.chiesto;
    }
    if (stato.aggiornamento) {
      el0.textContent = `Non riesco ad aggiornare le domande: ${stato.aggiornamento}. Restano quelle dell’ultima lettura.${vuoto ? ` ${vuoto}` : ''}`;
      if (riprova) riprova.hidden = false;
    } else el0.textContent = vuoto;
    el0.hidden = !el0.textContent;
    lista.hidden = !n;
    disegnaLista();
    if (altre && stato.altre && (CHIUSE.includes(scheda) || scheda === TROVATE)) {
      altre.hidden = false;
      altre.textContent = scheda === TROVATE ? 'Fra le chiuse cerco nelle più recenti: una più vecchia si trova col suo numero.' : scheda === 'domande-archivio' ? 'In archivio ci sono altre domande, più vecchie: qui si vedono le più recenti.'
        : 'Ci sono altre risposte automatiche, più vecchie: qui si vedono le più recenti.';
    }
    disegnaTesta();
    disegnaConferma();
    disegnaDettaglio();
  }
  function segnaParole() { evidenzia([$('mgDomandeLista'), $('mgDomandaDettaglio')], ricerca && stato.lette ? trovate().parole : null); }

  // La domanda come la vede l'owner, in testo: è quello che Filo legge di una riga trascinata in chat.
  function riferimentoDi(d) {
    const id = idDi(d);
    const nomi = nomiSezioni(d);
    const righe = [`Domanda ${id} (${[TIPO[tipoDi(d)].nome, PRIORITA[d.priorita], NOMI_SCHEDA[MR.schedaDomanda(d)]].filter(Boolean).join(', ').toLowerCase()})`];
    if (d.illeggibile) righe.push('Il server non riesce ad aprire il testo di questa domanda.');
    if (d.proposta) righe.push('', `${NOME_PROPOSTA}:`, String(d.proposta));
    if (d.contesto) righe.push('', `${nomi.contesto}:`, String(d.contesto));
    if (d.problema) righe.push('', `${nomi.problema}:`, String(d.problema));
    const dentro = assorbiteDi(d);
    if (dentro.length) righe.push('', 'Assorbe:', ...dentro.map((x) => `${x.id} ${x.titolo}`.trim()));
    const ops = Array.isArray(d.opzioni) ? d.opzioni : [];
    const diPartenza = (perChiLavora(d) || { testi: [] }).testi;
    if (ops.length) {
      righe.push('', `${nomi.opzioni}:`);
      ops.forEach((o, i) => {
        const segni = [d.consiglio && d.consiglio.opzione === i ? 'consigliata' : '', sceltaFatta(d) === i && d.stato !== 'aperta' ? 'scelta' : ''].filter(Boolean);
        righe.push(`${i + 1}. ${o.testo}${segni.length ? ` (${segni.join(', ')})` : ''}`);
        if (diPartenza[i]) righe.push(`   ${D.CHI_LAVORA} ${diPartenza[i]}`);
        if (o.pro) righe.push(`   Pro: ${o.pro}`);
        if (o.contro) righe.push(`   Contro: ${o.contro}`);
        if (o.bozza) righe.push('   Bozza: ha una schermata, che si vede in Gestione');
      });
    }
    const guida = D.righePassi(d);
    if (guida.length) righe.push('', `${D.INTESTAZIONE_PASSI}:`, ...guida);
    if (d.consiglio && d.consiglio.perche) righe.push('', `${nomi.consiglio}: opzione ${d.consiglio.opzione + 1}, ${d.consiglio.perche}`);
    const e = esito(d);
    if (e) righe.push('', `Esito: ${e.textContent}`);
    const da = principioUsato(d);
    if (da) righe.push('', `Risposta automatica col principio di ${da}${trova(da) && trova(da).principio ? `: ${trova(da).principio}` : ''}`);
    else if (fuoriElenco(d)) righe.push('', 'Risposta automatica col consiglio: domanda fuori dall’elenco di quelle che decide l’owner');
    if (d.principio) righe.push('', `Principio: ${d.principio}`);
    if (d.notePerAgenti) righe.push('', D.riscritta(d) ? 'Testo originale di chi aveva chiesto:' : 'Note per gli agenti:', String(d.notePerAgenti));
    let testo = righe.join('\n');
    if (testo.length > RIFERIMENTO_MAX) testo = `${testo.slice(0, RIFERIMENTO_MAX)}\n[… tagliato qui: altri ${testo.length - RIFERIMENTO_MAX} caratteri]`;
    return { titolo: `${id} ${d.illeggibile ? '' : String(d.titolo || '')}`.trim(), testo };
  }

  // ── Eventi ────────────────────────────────────────────────────────────────
  const riprova = $('mgDomandeRiprova');
  if (riprova) riprova.addEventListener('click', () => { carica(); });

  const lista = $('mgDomandeLista');
  if (lista) {
    lista.addEventListener('change', (e) => {
      const c = e.target.closest('.mg-dom-sel');
      if (!c) return;
      for (const id of c.dataset.ids.split(' ').filter(Boolean)) { if (c.checked) scelte.add(id); else scelte.delete(id); }
      disegnaLista();
      disegnaTesta();
    });
    const apriDaRiga = (t) => {
      const g = t.closest('.mg-domande-gruppo');
      if (g) { apri(g.dataset.ids.split(' '), g.dataset.gruppo); return true; }
      const r = t.closest('.mg-domanda[data-id]');
      if (r) { apri([r.dataset.id]); return true; }
      return false;
    };
    lista.addEventListener('click', (e) => {
      if (e.target.closest('.mg-dom-sel')) return;
      if (!apriDaRiga(e.target)) return;
      disegnaLista();
      disegnaDettaglio();
      const box = $('mgDomandaDettaglio');
      if (box) box.scrollTop = 0;
    });
    lista.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      if (e.target.closest('.mg-dom-sel')) return;
      if (!apriDaRiga(e.target)) return;
      e.preventDefault();
      disegnaLista();
      disegnaDettaglio();
    });
    lista.addEventListener('contextmenu', (e) => {
      const r = e.target.closest('.mg-domanda[data-id]');
      const d = r && trova(r.dataset.id);
      const menu = window.SN_MANAGE_MENU;
      if (!d || !menu) return;
      e.preventDefault();
      const copia = (testo, fatto) => () => {
        navigator.clipboard.writeText(testo).then(() => menu.toast(fatto), () => menu.toast('Gli appunti non hanno accettato la copia', 'err'));
      };
      const voci = [
        { testo: 'Apri', azione: () => { apri([d.id]); disegna(); } },
        { testo: 'Copia il numero', azione: copia(idDi(d), `${idDi(d)} copiato`) },
        { testo: 'Copia domanda e risposta', azione: () => { const r = riferimentoDi(d); copia(`${r.titolo}\n\n${r.testo}`, 'Copiata')(); } },
      ];
      // Su un «da fare» l'azione principale è il suo pulsante, «Fatto» (#2229.1): le stesse voci del dettaglio.
      if (daRispondere(d) && D.daFare(d) && !inCorso.has(d.id)) {
        (d.opzioni || []).forEach((o, i) => {
          const nome = D.etichettaOpzione(d, i, stato.riferimenti);
          if (nome) voci.push({ testo: nome, azione: () => { apri([d.id]); disegna(); rispondi(d.id, i); } });
        });
      }
      if (d.proposta && daRispondere(d)) voci.push({ testo: ACCETTA, titolo: TITOLO_ACCETTA, azione: () => { apri([d.id]); disegna(); rispondi(d.id, undefined, ACCETTO); } });
      const et = daRispondere(d) ? etichettaDi(consigliata(d)) : null;
      if (et) voci.push({ testo: `Applica il consiglio: ${et}`, azione: () => { apri([d.id]); disegna(); consiglioUna(d.id); } });
      if (d.stato !== 'in_smistamento') voci.push({ testo: voceDiscuti(d.id), titolo: titoloDiscuti(d.id), azione: () => { apri([d.id]); disegna(); discuti(d.id); } });
      if (['aperta', 'in_lavorazione', 'in_smistamento'].includes(d.stato)) voci.push({ testo: 'Archivia senza azioni', azione: () => { apri([d.id]); disegna(); archivia(d.id, false); } });
      else if (riapribile(d)) {
        if (annullabile(d)) voci.push({ testo: 'Annulla la risposta', titolo: TITOLO_ANNULLA, azione: () => { apri([d.id]); disegna(); annulla(d.id); } });
        voci.push({ testo: 'Riapri', titolo: titoloRiapri(d), azione: () => { apri([d.id]); disegna(); archivia(d.id, true); } });
      }
      // Il menu non mostra le note: apre la domanda con le note aperte, e la fiducia si dà dal tasto, dopo averle lette.
      if (fidabile(d)) voci.push({ testo: 'Segna fidata…', titolo: 'Apre la domanda con le note per gli agenti: la segni fidata dopo averle lette', azione: () => { apri([d.id]); disegna(); } });
      else if (sfidabile(d)) voci.push({ testo: 'Togli fiducia', titolo: TITOLO_TOGLI_FIDUCIA, azione: () => { apri([d.id]); disegna(); segnaFidata(d.id, false); } });
      menu.apri(e.clientX, e.clientY, voci);
    });
    lista.addEventListener('dragstart', (e) => {
      const r = e.target.closest && e.target.closest('.mg-domanda[data-id]');
      const d = r && trova(r.dataset.id);
      if (!d || !e.dataTransfer) return;
      const rif = riferimentoDi(d);
      // Arriva come riferimento nella chat dell'Aiuto (src/content/sidebar.js), che ne chiede il contenuto al main.
      window.SN_TRASCINO_INTERNO?.parte(e.dataTransfer, 'riferimento', rif);
      // Una chat che non conosce il riferimento riceve il testo: anche lì Filo ne legge il contenuto.
      e.dataTransfer.setData('text/plain', `${rif.titolo}\n\n${rif.testo}`);
      e.dataTransfer.effectAllowed = 'copy';
    });
  }

  function scegliOrdine(o) {
    if (!ORDINI[o] || o === ordine) return;
    ordine = o;
    ordineScelto = true;
    disegna();
    try { chrome.storage.local.set({ [CHIAVE_ORDINE]: o }).catch(() => {}); } catch (_) {}
  }
  function menuOrdine(x, y) {
    const menu = window.SN_MANAGE_MENU;
    if (!menu) return;
    menu.apri(x, y, ['num', 'numVecchie', 'priority', 'fare', 'smart'].map((o) => ({
      testo: ORDINI[o], acceso: o === ordine, radio: true, azione: () => scegliOrdine(o),
    })));
  }
  const ordinaBtn = $('mgDomandeSortBtn');
  if (ordinaBtn) {
    ordinaBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const r = ordinaBtn.getBoundingClientRect();
      menuOrdine(r.left, r.bottom + 4);
    });
  }
  const testa = document.querySelector('#mgDomandeCol .mg-dom-head');
  if (testa) {
    testa.addEventListener('contextmenu', (e) => {
      if (!stato.lette || ricerca) return;
      e.preventDefault();
      menuOrdine(e.clientX, e.clientY);
    });
  }
  (async () => {
    try {
      const v = (await chrome.storage.local.get(CHIAVE_ORDINE))[CHIAVE_ORDINE];
      // Una scelta fatta mentre la lettura era in volo vince su quella ricordata.
      if (ORDINI[v] && v !== ordine && !ordineScelto) { ordine = v; disegna(); }
    } catch (_) { /* resta l'ordine predefinito */ }
  })();

  const tutte = $('mgDomandeTutte');
  if (tutte) {
    tutte.addEventListener('change', () => {
      const ids = inOrdine('domande').map(idDi);
      if (tutte.checked) ids.forEach((id) => scelte.add(id)); else scelte.clear();
      disegnaLista();
      disegnaTesta();
    });
  }
  const selBtn = $('mgDomandeConsiglioSel');
  if (selBtn) {
    selBtn.addEventListener('click', () => {
      const ids = inOrdine('domande').map(idDi).filter((id) => scelte.has(id));
      if (!ids.length) return;
      conferma = Object.assign({ esiti: null, errore: '', inviando: false }, piano(ids));
      disegnaConferma();
    });
  }
  const rimedioBox = $('mgDomandeRimedio');
  if (rimedioBox) {
    rimedioBox.addEventListener('click', (e) => {
      const apriId = e.target.closest('[data-apri]');
      if (apriId) { apriDomanda(apriId.dataset.apri); return; }
      const b = e.target.closest('[data-rimedio]');
      if (!b || b.disabled) return;
      if (b.dataset.rimedio === 'si') { sanaRimedio(); return; }
      rimedio = null;
      disegnaRimedio();
    });
  }
  const confBox = $('mgDomandeConferma');
  if (confBox) {
    confBox.addEventListener('click', (e) => {
      const b = e.target.closest('[data-conferma]');
      if (!b || b.disabled) return;
      if (b.dataset.conferma === 'si') { applicaConferma(); return; }
      conferma = null;
      disegnaConferma();
      disegnaTesta();
    });
  }
  // L'hover di «Discutiamone» dice se copia anche la parola d'ordine.
  if (window.SN_MANAGE_PAROLA) window.SN_MANAGE_PAROLA.alCambio(() => disegnaDettaglio());

  const det = $('mgDomandaDettaglio');
  if (det) {
    det.addEventListener('input', (e) => {
      const ta = e.target.closest('.mg-dq-testo');
      if (!ta) return;
      const pieno = !!ta.value.trim();
      const prima = !!(bozze.get(ta.dataset.id) || '').trim();
      scriviBozza(ta.dataset.id, ta.value);
      if (avvisi.has(ta.dataset.id) && avvisi.get(ta.dataset.id).tipo === 'err') avvisi.delete(ta.dataset.id);
      inAttesa.togli(ta.dataset.id, { soloErrore: true });
      // Il titolo dei pulsanti delle opzioni dice se il testo parte con la scelta.
      if (pieno !== prima) {
        const art = ta.closest('.mg-dq');
        art.querySelectorAll('.mg-dq-azione').forEach((b) => {
          if (pieno) b.title = 'Con la scelta parte anche il testo che hai scritto'; else b.removeAttribute('title');
        });
      }
    });
    det.addEventListener('keydown', (e) => {
      const ta = e.target.closest('.mg-dq-testo');
      if (!ta || e.key !== 'Enter' || !(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      rispondi(ta.dataset.id);
    });
    det.addEventListener('click', (e) => {
      const fb = e.target.closest('[data-feedback]');
      if (fb) { if (dip.apriFeedback) dip.apriFeedback(fb.dataset.feedbackId, fb.dataset.feedback); return; }
      const dom = e.target.closest('[data-domanda]');
      if (dom) { apriDomanda(dom.dataset.domanda); return; }
      const b = e.target.closest('button[data-scelta], button[data-fai]');
      if (!b || b.disabled) return;
      const id = b.closest('.mg-dq').dataset.id;
      if (b.dataset.scelta !== undefined) { rispondi(id, Number(b.dataset.scelta)); return; }
      const fai = b.dataset.fai;
      if (fai === 'testo') rispondi(id);
      else if (fai === 'proposta') rispondi(id, undefined, ACCETTO);
      else if (fai === 'consiglio') consiglioUna(id);
      else if (fai === 'ritira') inAttesa.ritira(id);
      else if (fai === 'discuti') discuti(id);
      else if (fai === 'chiudi') archivia(id, false);
      else if (fai === 'riapri') archivia(id, true);
      else if (fai === 'annulla') annulla(id);
      else if (fai === 'fidata') segnaFidata(id, true);
      else if (fai === 'sfidata') segnaFidata(id, false);
      else if (fai === 'originale') {
        originali.set(id, b.getAttribute('aria-expanded') !== 'true');
        disegnaDettaglio();
      }
    });
  }

  // La domanda, chiesta al main se la pagina non l'ha ancora letta; null se non c'è.
  async function leggiUna(chiave) {
    if (!trova(chiave) && !finte) {
      const m = await chiedi({ type: T.mostra, id: chiave });
      if (m && m.ok && m.domanda) {
        aggiorna(m.domanda);
        Object.assign(stato.riferimenti, (m.riferimenti && typeof m.riferimenti === 'object') ? m.riferimenti : {});
      }
    }
    return trova(chiave);
  }

  const fraFeedback = $('mgDomandeFraFeedback');
  if (fraFeedback) fraFeedback.addEventListener('click', () => { if (ricerca && dip.cercaFraFeedback) dip.cercaFraFeedback(ricerca.testo); });

  /**
   * Una domanda per id, da qualunque sezione (il segno «aspetta una domanda» di un feedback): si accende la sua scheda
   * con lei aperta. Una domanda che la pagina non ha ancora letto si chiede al main. @returns {Promise<boolean>}
   */
  async function apriDomanda(id) {
    const chiave = String(id || '').trim();
    if (D.numeroDi(chiave) === null) return false;
    const d = await leggiUna(chiave);
    if (!d) return false;
    // Aprire una domanda precisa la deve far vedere anche col filtro della fiducia acceso.
    if (soloNonFidate() && MR.isFidato(d) && dip.impostaSoloNonFidate) dip.impostaSoloNonFidate(false);
    // Prima di cambiare scheda: la scheda nuova apre da sé la prima, se quella aperta non è fra le sue. Da una ricerca
    // il cambio di scheda la chiude e rimette ciò che c'era prima: lì va la domanda nuova.
    if (ricerca) ricerca.prima = { scheda: ricerca.prima.scheda, aperta: { ids: [d.id], gruppo: null }, tieni: null };
    else apri([d.id]);
    const tab = MR.schedaDomanda(d) || 'domande';
    if (dip.apriScheda) dip.apriScheda(tab); else { scheda = tab; disegna(); }
    return true;
  }

  window.SN_MG_DOMANDE = {
    carica,
    apriDomanda,
    cerca,
    finisciRicerca,
    // La domanda a schermo durante una ricerca: tornando indietro si ritrova quella.
    mostrata: () => (ricerca && aperta ? aperta.ids[0] : ''),
    fuocoAiRisultati() { const r = lista && !lista.hidden && lista.querySelector('.mg-domanda'); if (r) r.focus(); },
    stato: () => stato,
    mostra(tab) {
      if (VUOTO[tab] === undefined) return;
      finisciRicerca();
      if (tab !== scheda) { scheda = tab; conferma = null; tieni = null; }
      disegna();
    },
    alCambio(fn) { if (typeof fn === 'function') ascoltatori.push(fn); },
    // Un filtro della pagina è cambiato: lista, testa e numeri si rifanno.
    ridisegna() { cambia(); },
    // Quello che la pagina possiede: aprire un feedback nella sua scheda, accendere una scheda di Domande.
    collega(d) { Object.assign(dip, d || {}); },
    // Solo per le prove: domande finte (o un guasto finto) al posto del main, che da lì non le rimpiazza più.
    imposta(lista, opts) {
      finte = true;
      const errore = opts && opts.errore ? String(opts.errore) : '';
      Object.assign(stato, errore
        ? { lette: false, fallita: true, nonDisponibile: nonPubblicata(errore), soloOwner: !!(opts && opts.soloOwner), errore, aggiornamento: '', domande: [], riferimenti: {}, altre: false }
        : {
          lette: true, fallita: false, nonDisponibile: false, soloOwner: false, errore: '', aggiornamento: '',
          domande: Array.isArray(lista) ? lista.map(vista) : [], riferimenti: (opts && opts.riferimenti) || {}, altre: !!(opts && opts.altre),
        });
      cambia();
    },
  };
})();
