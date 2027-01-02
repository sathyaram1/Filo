// Gestione → Utenti → «Inviti e utenti», solo owner (#598, #3148 § 8): stato dei posti, freno comune e credito
// Anthropic, le manopole (manageUtentiManopole.js), i posti con la settimana in percentuale e il limite personale, i
// codici salta-fila, installazioni e account anonimi. Nessuna cifra in crediti. Chi non è owner legge una riga.

(function () {
  'use strict';

  const { MSG } = window.SN_MSG;
  const Storage = window.SN_STORAGE;
  const W = window.SN_WALLET;
  const ML = window.SN_MANOPOLE_LIMITE;

  function $(id) { return document.getElementById(id); }

  // Un numero scritto in una manopola parte anche dalle uscite che non toccano il campo: pausa, Ctrl+W, ricarica, scheda
  // chiusa (#666). Pattern «un testo scritto in una casella si salva da solo, o lo perdi».
  const caselle = window.SN_CASELLE.crea();

  let overviewLoaded = false;
  // La prima lettura riempie i campi delle manopole; quelle dopo rispettano quello che l'owner sta scrivendo.
  let primaLettura = true;
  let ultimaConfig = {};
  function renderOwner(w) {
    const owner = Boolean(w && w.ok && w.isOwner);
    $('ownerSection').hidden = !owner;
    $('ownerDenied').hidden = owner;
    if (!owner || overviewLoaded) return;
    overviewLoaded = true;
    loadOverview().catch(() => {});
    loadInstallazioni().catch(() => {});
    loadAnonimi().catch(() => {});
  }

  async function load() {
    const settings = await Storage.getSettings();
    window.SN_PAGE_THEME = settings.theme;
    window.SN_PAGE_BOOTSTRAP.applyTheme(settings.theme);
    const w = await chrome.runtime.sendMessage({ type: MSG.WALLET_STATE }).catch(() => null);
    renderOwner(w);
  }

  // Le manopole prendono solo l'ultima lettura chiesta: una partita prima di un salvataggio riporterebbe il valore vecchio.
  let letturaOverview = 0;
  async function loadOverview() {
    const mia = ++letturaOverview;
    const r = await chrome.runtime.sendMessage({ type: MSG.WALLET_OWNER_OVERVIEW });
    const o = r && r.ok && r.overview;
    if (!o) {
      guastoVista(r && r.error);
      return;
    }
    manopole.mostra(true);
    $('ownerTotals').textContent = '';
    ultimaConfig = o.config || {};
    const users = (o.users || []).slice().sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    attiviLetti = new Set(users.filter((u) => u && u.attivo).map((u) => u.pseudonym));
    window.SN_MANAGE_SCHEDA.scriviConto('utenti', { testo: String(users.length) });
    renderNumeri(o);
    renderCredito(o.credito);
    if (mia === letturaOverview) {
      manopole.riempi(o, { primaLettura });
      primaLettura = false;
    }
    // I codici dell'owner li conserva il server: si rileggono a ogni apertura, con quelli usati barrati.
    renderOwnerCodes(o.ownerInvites || []);
    const table = $('ownerUsers');
    table.hidden = users.length === 0;
    aggiornaRighe(table.querySelector('tbody'), users);
    applicaFiltro();
    renderGiro(o.giro);
  }

  // ── Le righe dei posti ─────────────────────────────────────────────────────
  // La vista si rilegge dopo ogni salvataggio: le righe si ritrovano per pseudonimo invece di rifarsi
  // (patterns/una-lista-che-si-rilegge-da-sola-aggiorna-le-righe-al-loro-posto.md, #1087.4).
  const righe = new Map();

  function limiteTesto(u) {
    const v = soldi(u.limiteUsd);
    return u.limitePersonaleUsd != null ? `${v} personale` : v;
  }

  function celleDi(u) {
    return [
      u.pseudonym, '', limiteTesto(u), u.attivo ? 'sì' : 'no', ML.entrataDi(u), formatDate(u.createdAt) || '—',
      u.ultimoUsoAt ? formatDate(u.ultimoUsoAt) : '—',
    ];
  }

  // La settimana: percentuale e barra; ignota (il giro non l'ha letta) è un trattino, mai uno zero.
  function settimana(u) {
    const pct = ML.percentualeSettimana(u);
    const box = document.createElement('span');
    box.className = 'sn-wallet-settimana';
    box.textContent = pct == null ? '—' : `${pct}%`;
    if (pct != null) {
      const b = document.createElement('span');
      b.className = 'sn-wallet-numero-barra';
      const dentro = document.createElement('span');
      dentro.style.width = `${Math.max(0, Math.min(100, pct))}%`;
      b.appendChild(dentro);
      box.appendChild(b);
    }
    box.title = pct == null ? 'Uso della settimana non ancora letto'
      : `${soldi(u.usoSettimanaUsd)} di ${soldi(u.limiteUsd)} questa settimana`;
    return box;
  }

  function scriviRiga(r, u) {
    r.u = u;
    r.impronta = JSON.stringify(u);
    celleDi(u).forEach((c, i) => { if (i !== 1) r.celle[i].textContent = c; });
    r.celle[1].replaceChildren(settimana(u));
    r.tr.classList.toggle('is-used', Boolean(u.disabled));
  }

  function nuovaRiga(u) {
    const tr = document.createElement('tr');
    tr.className = 'sn-wallet-user';
    tr.dataset.pseudonym = u.pseudonym;
    tr.title = 'Apri la scheda di questa persona';
    tr.tabIndex = 0;
    tr.setAttribute('role', 'button');
    tr.setAttribute('aria-expanded', 'false');
    const celle = celleDi(u).map(() => tr.appendChild(document.createElement('td')));
    celle[0].className = 'sn-wallet-pseudonym';
    celle[0].title = 'Copia';

    // La scheda della persona sta in una riga sotto, che si apre al clic sulla riga.
    const detail = document.createElement('tr');
    detail.className = 'sn-wallet-user-detail';
    detail.dataset.pseudonym = u.pseudonym;
    detail.hidden = true;
    const td = document.createElement('td');
    td.colSpan = celle.length;
    detail.appendChild(td);

    const r = { u, impronta: '', tr, celle, detail, td, scheda: null, rileggi: false };
    r.apriChiudi = (aperta = detail.hidden) => {
      detail.hidden = !aperta;
      tr.classList.toggle('is-open', aperta);
      tr.setAttribute('aria-expanded', aperta ? 'true' : 'false');
      if (aperta) {
        if (!td.firstChild) td.replaceChildren(schedaPersona(r));
        caricaScheda(r).catch(() => {});
      }
    };
    celle[0].addEventListener('click', (ev) => {
      ev.stopPropagation();
      copia(r.u.pseudonym);
    });
    tr.addEventListener('click', () => r.apriChiudi());
    // Il tasto destro su una persona: quello che si vorrebbe fare proprio a lei. Vale anche dal tasto menu della tastiera.
    tr.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      apriMenuPersona(r, ev.clientX, ev.clientY);
    });
    tr.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      ev.preventDefault();
      r.apriChiudi();
    });
    scriviRiga(r, u);
    return r;
  }

  // I numeri di una persona sono cambiati: la scheda aperta si riscrive, tenendo quello che l'owner sta scrivendo.
  function cambiaRiga(r, u) {
    scriviRiga(r, u);
    if (!r.detail.hidden) aggiornaScheda(r);
  }

  function aggiornaRighe(tbody, users) {
    const elenco = [];
    const viste = new Map();
    for (const u of users) {
      const n = viste.get(u.pseudonym) || 0;
      viste.set(u.pseudonym, n + 1);
      elenco.push({ chiave: n ? `${u.pseudonym}#${n}` : String(u.pseudonym), u });
    }
    const chiavi = new Set(elenco.map((e) => e.chiave));
    // Prima via chi non c'è più, così le righe che restano non si spostano: una riga spostata perde il fuoco.
    for (const [chiave, r] of righe) {
      if (chiavi.has(chiave)) continue;
      if (menuDi === r) chiudiMenuPersona();
      r.tr.remove();
      r.detail.remove();
      righe.delete(chiave);
    }
    let posto = tbody.firstChild;
    for (const { chiave, u } of elenco) {
      let r = righe.get(chiave);
      if (!r) {
        r = nuovaRiga(u);
        righe.set(chiave, r);
      } else if (JSON.stringify(u) !== r.impronta) {
        cambiaRiga(r, u);
      }
      if (posto !== r.tr) tbody.insertBefore(r.tr, posto);
      if (r.tr.nextSibling !== r.detail) tbody.insertBefore(r.detail, r.tr.nextSibling);
      posto = r.detail.nextSibling;
    }
  }

  // ── Quando il server non risponde ──────────────────────────────────────────
  // Il messaggio grezzo va nella console; qui resta una frase e un modo di riprovare. Senza punto in fondo.
  function fraseGuasto(raw) {
    const t = String(raw || '');
    if (/not_admin/i.test(t)) return 'questo computer non ti riconosce come proprietario, rientra col tuo account';
    if (/sessione scaduta/i.test(t)) return 'la sessione è scaduta, rifai l’accesso';
    if (/PERMISSION_DENIED|non autorizzat|\b40[13]\b/i.test(t)) return 'il server non ha accettato la richiesta, rientra col tuo account e riprova';
    return 'il server dei posti non risponde';
  }
  function conMaiuscola(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

  // Il server ha risposto con un numero d'errore, o la richiesta non è mai partita: quello che si chiedeva di sicuro non
  // è successo. Il resto (connessione caduta a metà) lascia l'esito ignoto.
  function guastoCerto(raw) {
    return /not_admin|not_signed_in|sessione scaduta|callable \w+ \d{3}|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ENETUNREACH/i.test(String(raw || ''));
  }

  function bottoneRiprova(azione, titolo, testo = 'Riprova') {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sn-btn sn-btn-secondary';
    b.textContent = testo;
    b.title = titolo;
    b.addEventListener('click', () => {
      if (b.disabled) return;
      b.disabled = true;
      Promise.resolve().then(azione).catch(() => {});
    });
    return b;
  }

  function guastoVista(errore, frase = '') {
    if (errore) console.warn('[gestione/utenti] vista non arrivata:', errore);
    const p = $('ownerTotals');
    p.textContent = `${frase || conMaiuscola(fraseGuasto(errore))}. `;
    // Una sessione che il server rifiuta anche rinnovata non si sblocca riprovando (#1970): il tasto rifà l'accesso.
    if (/sessione scaduta|not_signed_in/i.test(String(errore || ''))) {
      p.appendChild(bottoneRiprova(async () => {
        p.textContent = 'Completa l’accesso nella pagina di Google che si è aperta.';
        const a = await chrome.runtime.sendMessage({ type: MSG.AUTH_SIGNIN }).catch(() => null);
        if (!a || !a.ok) { guastoVista(errore, String((a && a.error) || 'L’accesso non è riuscito').replace(/[.\s]+$/, '')); return; }
        p.textContent = 'Chiedo al server…';
        await loadOverview();
      }, 'Rientra col tuo account Google e rileggi la vista', 'Accedi di nuovo'));
    } else {
      p.appendChild(bottoneRiprova(() => {
        p.textContent = 'Chiedo al server…';
        return loadOverview();
      }, 'Richiedi la vista al server'));
    }
    // Senza la vista del server non c'è niente da mettere nei campi.
    if (!manopole.haCampi()) manopole.mostra(false);
  }

  // ── I numeri che il giro dei posti calcola ─────────────────────────────────
  // Sola lettura: un riquadro che non si può toccare si vede diverso da un campo. Valore grande, nome sotto.
  function riquadro(valore, nome, spiega, { barra = null, nota = '', allarme = false, menu = true } = {}) {
    const li = document.createElement('li');
    li.className = 'sn-wallet-numero' + (allarme ? ' is-allarme' : '');
    if (spiega) li.title = spiega;
    const v = document.createElement('span');
    v.className = 'sn-wallet-numero-valore';
    v.textContent = valore;
    const n = document.createElement('span');
    n.className = 'sn-wallet-numero-nome';
    n.textContent = nome;
    li.append(v, n);
    if (nota) {
      const s = document.createElement('span');
      s.className = 'sn-wallet-numero-nota';
      s.textContent = nota;
      li.appendChild(s);
    }
    if (barra != null && Number.isFinite(barra)) {
      const b = document.createElement('span');
      b.className = 'sn-wallet-numero-barra';
      const dentro = document.createElement('span');
      dentro.style.width = `${Math.max(0, Math.min(100, barra * 100))}%`;
      b.appendChild(dentro);
      li.appendChild(b);
    }
    // Ogni numero si copia e si spiega dal tasto destro; chi ha un menu suo passa `menu: false`.
    if (menu) {
      li.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        apriMenu([...(valore === '—' ? [] : [['Copia il numero', () => copia(valore)]]), ['Rileggi', () => { loadOverview().catch(() => {}); }]],
          ev.clientX, ev.clientY, null, { spiegazione: spiega, elemento: li });
      });
    }
    return li;
  }

  const numero = (n) => (n == null || !Number.isFinite(Number(n)) ? '—' : formatInt(n));

  // I limiti dati superano il tetto di tutti insieme (#3460): il server li ha abbassati, e i numeri della tabella non
  // tornano con la manopola finché non lo si dice.
  const fattoreLimiti = (l) => (l && Number(l.fattore) > 0 && Number(l.fattore) < 1 ? Number(l.fattore) : 1);
  const abbassati = (l) => (fattoreLimiti(l) < 1
    ? ` I limiti dati sommano ${soldi(l.sommaUsd)} e il tetto è ${soldi(l.tettoUsd)} (budget della settimana × moltiplicatore): il server li abbassa tutti in proporzione, anche i personali.`
    : '');

  function renderNumeri(o) {
    const lista = $('ownerNumeri');
    lista.innerHTML = '';
    const p = o.posti || {};
    const massimi = Number(p.massimi);
    lista.appendChild(riquadroAttivi(p, massimi));
    lista.appendChild(riquadro(numero(p.totali), Number(p.totali) === 1 ? 'installazione con un posto' : 'installazioni con un posto',
      `Chi ha un posto. Uno fermo oltre i giorni della manopola si libera e la sua chiave si spegne.${abbassati(o.limiti)}`,
      { nota: fattoreLimiti(o.limiti) < 1 ? `limiti abbassati al ${Math.min(99, Math.round(fattoreLimiti(o.limiti) * 100))}%` : '' }));
    lista.appendChild(riquadro(numero(p.inAttesa), 'in lista d’attesa',
      'Installazioni che aspettano un posto. Entrano da sole, in ordine di arrivo, quando un posto si libera.'));
    const f = o.freno;
    const acceso = Boolean(f && f.acceso);
    lista.appendChild(riquadro(!f ? '—' : (acceso ? 'acceso' : 'spento'), 'freno comune',
      'Col freno comune acceso tutti usano la modalità leggera, fino al prossimo rinnovo del credito Anthropic.',
      { nota: acceso && f.fino ? `fino al ${formatDate(f.fino)}` : '', allarme: acceso }));
  }

  // Il riquadro dei posti attivi si apre sulle persone che ha contato (pattern «un numero si apre su cosa ha contato»).
  let filtro = false;
  let attiviLetti = new Set();
  function riquadroAttivi(p, massimi) {
    const n = Number(p.attivi);
    const noto = Number.isFinite(n);
    const li = riquadro(numero(p.attivi), `${n === 1 ? 'posto attivo' : 'posti attivi'} su ${numero(p.massimi)}`,
      'Chi ha usato i modelli negli ultimi giorni (la manopola dei giorni per un posto attivo), contro i posti massimi.',
      { barra: noto && massimi > 0 ? n / massimi : null, menu: false });
    li.dataset.filtro = 'attivi';
    if (!attiviLetti.size) return li;
    li.classList.add('is-apribile');
    li.tabIndex = 0;
    li.setAttribute('role', 'button');
    li.title = `${li.title} Clic per vedere solo loro nella tabella.`;
    const scegli = () => (filtro ? togliFiltro() : (filtro = true, applicaFiltro()));
    li.addEventListener('click', scegli);
    li.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      ev.preventDefault();
      scegli();
    });
    li.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      apriMenu([
        [filtro ? 'Mostra tutte le persone' : 'Mostra solo i posti attivi', scegli],
        ...(noto ? [['Copia il numero', () => copia(String(n))]] : []),
      ], ev.clientX, ev.clientY, null, { elemento: li });
    });
    return li;
  }

  function togliFiltro() {
    filtro = false;
    applicaFiltro();
    // Il fuoco torna sul numero da cui si era partiti, come alla chiusura di ogni elenco aperto da un numero.
    const torna = $('ownerNumeri').querySelector('[data-filtro="attivi"]');
    if (torna && typeof torna.focus === 'function') torna.focus();
  }

  function applicaFiltro() {
    if (filtro && !attiviLetti.size) filtro = false;
    for (const tr of $('ownerUsers').querySelectorAll('tbody tr[data-pseudonym]')) {
      tr.classList.toggle('is-fuori', Boolean(filtro && !attiviLetti.has(tr.dataset.pseudonym)));
    }
    const li = $('ownerNumeri').querySelector('[data-filtro="attivi"].is-apribile');
    if (li) {
      li.classList.toggle('is-attivo', filtro);
      li.setAttribute('aria-pressed', filtro ? 'true' : 'false');
    }
    const riga = $('ownerFiltro');
    riga.textContent = '';
    riga.hidden = !filtro;
    if (!filtro) return;
    riga.append(`Solo ${attiviLetti.size === 1 ? 'il posto attivo' : `i ${formatInt(attiviLetti.size)} posti attivi`}. `);
    const tutte = document.createElement('button');
    tutte.type = 'button';
    tutte.className = 'sn-btn sn-btn-secondary';
    tutte.id = 'ownerFiltroTogli';
    tutte.textContent = 'Mostra tutte';
    tutte.addEventListener('click', togliFiltro);
    riga.appendChild(tutte);
  }

  // La stima del credito Anthropic del mese, chiave per chiave (la fa il giro del server).
  function renderCredito(c) {
    const lista = $('ownerCredito');
    lista.innerHTML = '';
    lista.hidden = false;
    if (!c) {
      lista.appendChild(riquadro('—', 'credito Anthropic rimasto', 'Il giro dei posti non ha ancora stimato il credito.', { nota: 'non ancora stimato' }));
      return;
    }
    const tot = Number(c.totaleUsd);
    lista.appendChild(riquadro(soldi(c.rimastoUsd), `credito Anthropic rimasto su ${soldi(c.totaleUsd)}`,
      'Stima: il credito delle chiavi Anthropic meno la spesa da ogni rinnovo. Sbaglia per difetto, così il freno arriva presto.',
      { barra: tot > 0 ? Number(c.rimastoUsd) / tot : null, nota: c.prossimoRinnovo ? `prossimo rinnovo ${formatDate(c.prossimoRinnovo)}` : '' }));
    (Array.isArray(c.chiavi) ? c.chiavi : []).forEach((k, i) => {
      const imp = Number(k.importoUsd);
      lista.appendChild(riquadro(soldi(k.rimastoUsd), `chiave ${i + 1}, rimasti su ${soldi(k.importoUsd)}`,
        `Spesi ${soldi(k.spesoUsd)} dall’ultimo rinnovo; si rinnova il ${k.prossimo ? giornoBreve(k.prossimo) : '—'}.`,
        { barra: imp > 0 ? Number(k.rimastoUsd) / imp : null, nota: `spesi ${soldi(k.spesoUsd)}` }));
    });
  }

  function renderGiro(g) {
    const p = $('ownerRuns');
    p.replaceChildren();
    if (!g || !g.at) { p.textContent = 'Il giro dei posti non ha ancora girato.'; return; }
    const errori = Array.isArray(g.errori) ? g.errori : [];
    p.append(`Ultimo giro dei posti: ${formatDateTime(g.at)}, ${errori.length ? `${errori.length === 1 ? 'un errore' : `${formatInt(errori.length)} errori`}:` : 'senza errori.'}`);
    if (!errori.length) return;
    const ul = document.createElement('ul');
    ul.className = 'sn-wallet-scheda-elenco';
    ul.id = 'ownerGiroErrori';
    for (const e of errori) {
      const li = document.createElement('li');
      li.textContent = String(e);
      ul.appendChild(li);
    }
    p.appendChild(ul);
  }

  // ── Le installazioni attive, dai contatori giornalieri (#969) ──────────────
  // Copie di Filo che hanno spedito i numeri di ieri e del mese in corso: pseudonimi distinti, e uno pseudonimo vale un
  // mese. Chi ha spento i contatori non c'è. Non letti: un trattino, mai uno zero; dietro il tasto destro si rilegge.
  const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre',
    'novembre', 'dicembre'];
  let letturaInstallazioni = 0;

  async function loadInstallazioni() {
    const mia = ++letturaInstallazioni;
    const r = await chrome.runtime.sendMessage({ type: MSG.CONTATORI_INSTALLAZIONI })
      .catch((e) => ({ ok: false, error: String((e && e.message) || e) }));
    if (mia !== letturaInstallazioni) return;
    const i = r && r.ok ? r.installazioni : null;
    if (!i) console.warn('[gestione/utenti] contatori non letti:', r && r.error);
    const lista = $('ownerInstallazioni');
    lista.innerHTML = '';
    const ieri = i && i.ieri;
    const mese = i && i.mese;
    // Senza risposta il mese è quello di oggi, qui: è lo stesso che il main avrebbe chiesto.
    const nomeMese = (m) => MESI[m ? Number(String(m).slice(5, 7)) - 1 : new Date().getMonth()] || MESI[new Date().getMonth()];
    const quando = ieri ? giornoBreve(ieri.giorno) : 'ieri';
    lista.append(
      riquadroInstallazioni(ieri, (n) => `${n === 1 ? 'installazione attiva' : 'installazioni attive'} ieri`,
        `Le copie di Filo che hanno mandato i contatori di ieri (${quando}). Chi li ha spenti non c'è.`, r),
      riquadroInstallazioni(mese, (n) => `${n === 1 ? 'installazione attiva' : 'installazioni attive'} a ${nomeMese(mese && mese.mese)}`,
        `Le copie di Filo che hanno mandato i contatori di almeno un giorno di ${nomeMese(mese && mese.mese)}, fino a ieri: `
        + 'ognuna conta una volta. Chi li ha spenti non c\'è.', r),
    );
  }

  // Prima che le regole coi contatori siano pubblicate il server nega la lettura: lo si dice, non «rientra».
  function fraseContatori(raw) {
    const t = String(raw || '');
    if (/not_admin|sessione scaduta|not_signed_in/i.test(t)) return fraseGuasto(t);
    if (/PERMISSION_DENIED|contatori 40[13]/i.test(t)) {
      return 'il server li ha negati; se le regole coi contatori non sono ancora pubblicate, si pubblicano con npm run regole:pubblica';
    }
    return 'il server non risponde';
  }

  // La scheda Contatori dice la stessa cosa e chiede la stessa soglia; la sua frase per un guasto è questa.
  window.SN_MG_FRASE_CONTATORI = fraseContatori;

  // Sotto le cinque copie il main manda `sotto` e niente numero (#1462). Il riquadro si apre sulla scheda Contatori.
  function riquadroInstallazioni(v, nome, spiega, r) {
    const pochi = Boolean(v && v.sotto === true);
    const noto = pochi || Boolean(v && v.n != null && Number.isFinite(Number(v.n)));
    const n = noto && !pochi ? Number(v.n) : null;
    const valore = !noto ? '—' : (pochi ? 'meno di 5' : `${v.completo === false ? 'almeno ' : ''}${formatInt(n)}`);
    const title = !noto ? `I contatori non si sono letti: ${fraseContatori(r && r.error)}.`
      : (pochi ? `${spiega} Meno di cinque: il numero esatto non si mostra, per non leggere il comportamento di un tester.` : spiega);
    const li = riquadro(valore, nome(n), title, { nota: noto ? '' : 'non letti', menu: false });
    const apriContatori = () => { location.hash = 'contatori'; };
    if (noto) {
      li.classList.add('is-apribile');
      li.tabIndex = 0;
      li.setAttribute('role', 'button');
      li.addEventListener('click', apriContatori);
      li.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); apriContatori(); }
      });
    }
    li.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      apriMenu([
        ...(n != null ? [['Copia il numero', () => copia(String(n))]] : []),
        ...(noto ? [['Apri i contatori', apriContatori]] : []),
        ['Rileggi', () => { loadInstallazioni().catch(() => {}); }],
      ], ev.clientX, ev.clientY, null, { elemento: li });
    });
    return li;
  }

  // ── Gli account anonimi (#2067) ────────────────────────────────────────────
  // Il server li conta una volta al giorno e mette le nascite contro le corse delle prove su GitHub. La pulizia dei mai
  // tornati senza posto parte solo da qui, dopo un secondo sì, e la fa il server a fette.
  const PULIZIA_OGNI_MS = 30 * 1000;
  const NOMI_WORKFLOW = { 'suite.yml': 'suite delle prove', 'verifica-linux.yml': 'verifica Linux', 'release.yml': 'rilasci' };
  let letturaAnonimi = 0;
  let giroPulizia = null;
  let anonimi = null;

  async function loadAnonimi(op = { op: 'stato' }) {
    const mia = ++letturaAnonimi;
    const r = await chrome.runtime.sendMessage({ type: MSG.ACCOUNT_ANONIMI, ...op })
      .catch((e) => ({ ok: false, error: String((e && e.message) || e) }));
    if (mia !== letturaAnonimi) return r;
    if (r && r.ok) anonimi = { censimento: r.censimento || null, pulizia: r.pulizia || null };
    else console.warn('[gestione/utenti] account anonimi:', op.op, r && r.error);
    renderAnonimi(r && r.ok ? null : { op: op.op, error: (r && r.error) || 'nessuna risposta' });
    return r;
  }

  function riquadroAnonimi(valore, nome, spiega, copiabile, opz) {
    const li = riquadro(valore, nome, spiega, { ...opz, menu: false });
    li.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      apriMenu([
        ...(copiabile != null ? [['Copia il numero', () => copia(String(copiabile))]] : []),
        ['Rileggi', () => { loadAnonimi().catch(() => {}); }],
      ], ev.clientX, ev.clientY, null, { elemento: li });
    });
    return li;
  }

  function bottone(etichetta, classe, titolo, azione) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `sn-btn ${classe}`;
    b.textContent = etichetta;
    if (titolo) b.title = titolo;
    b.addEventListener('click', () => { if (!b.disabled) azione(b); });
    return b;
  }

  function testo(t) {
    const s = document.createElement('span');
    s.textContent = t;
    return s;
  }

  function renderAnonimi(guasto) {
    const lista = $('ownerAnonimi');
    const riga = $('ownerAnonimiPulizia');
    lista.innerHTML = '';
    riga.replaceChildren();
    const c = anonimi && anonimi.censimento;
    const p = anonimi && anonimi.pulizia;
    if (c) {
      const almeno = c.completo === false ? 'almeno ' : '';
      lista.appendChild(riquadroAnonimi(`${almeno}${formatInt(c.anonimi)}`, 'account anonimi',
        `Senza accesso Google né email, su ${formatInt(c.totale)} account in tutto. Contati ${formatDateTime(c.at)}.`, c.anonimi));
      lista.appendChild(riquadroAnonimi(`${almeno}${formatInt(c.maiRientrati)}`, 'mai tornati, senza posto',
        `Nessun accesso dopo ${finestraRientro(c)} e nessun posto in Filo: account che nessuno usa.`, c.maiRientrati));
      const o = c.origine || null;
      if (o) {
        const per = o.perWorkflow || {};
        const inCorsa = Object.values(per).reduce((a, n) => a + (Number(n) || 0), 0);
        const tot = Number(o.totale) || 0;
        const corseLette = Object.entries(c.corse || {}).filter(([, v]) => v && v.completo === false)
          .map(([f]) => NOMI_WORKFLOW[f] || f);
        // Le corse coprono una parte grande del tempo: la quota dentro si legge solo accanto a quella del tempo coperto.
        const copre = Number.isFinite(o.copertura) ? Math.round(o.copertura * 100) : null;
        const orari = o.natiPerOra || {};
        const spiega = [
          ...(copre != null ? [`Le corse coprono il ${copre}% del tempo: con le nascite slegate dalle prove la quota dentro sarebbe circa quella.`] : []),
          ...(orari.dentro != null || orari.fuori != null
            ? [`Nati all'ora: ${orari.dentro != null ? formatInt(Math.round(orari.dentro)) : '—'} durante le corse, ${orari.fuori != null ? formatInt(Math.round(orari.fuori)) : '—'} fuori.`] : []),
          ...Object.entries(per).map(([f, n]) => `${conMaiuscola(NOMI_WORKFLOW[f] || f)}: ${formatInt(n)}`),
          `Fuori dalle prove: ${formatInt(o.fuori)}`,
          ...(corseLette.length ? [`Corse lette in parte: ${corseLette.join(', ')}.`] : []),
        ].join('\n');
        lista.appendChild(riquadroAnonimi(tot ? `${Math.round((inCorsa * 100) / tot)}%` : '—',
          `nati dentro le prove in ${o.giorni} giorni`, spiega, tot ? inCorsa : null,
          { nota: `${formatInt(inCorsa)} su ${formatInt(tot)}${copre != null ? `, corse sul ${copre}% del tempo` : ''}` }));
        const giorni = (Array.isArray(o.perGiorno) ? o.perGiorno : []).slice(-7).reverse()
          .map((g) => `${giornoBreve(g.giorno)}: ${formatInt(g.nati)}, ${formatInt(g.inCorsa)} nelle prove`
            + (Number.isFinite(g.copertura) ? ` (corse sul ${Math.round(g.copertura * 100)}% del giorno)` : ''));
        lista.appendChild(riquadroAnonimi(formatInt(o.ultime24h), 'nati nel giorno prima del conto',
          ['Account anonimi nati nelle 24 ore prima del conto.', ...giorni].join('\n'), o.ultime24h));
      }
    }

    if (p && p.stato === 'in_corso') {
      riga.append(
        testo(`Cancellati ${formatInt(p.cancellati)} su circa ${formatInt(p.attesi)}…`),
        bottone('Ferma', 'sn-btn-secondary', 'Ferma la pulizia: quelli già cancellati restano cancellati',
          (b) => { b.disabled = true; loadAnonimi({ op: 'ferma' }).catch(() => {}); }),
      );
    } else {
      if (p && p.stato === 'finita') riga.appendChild(testo(`Cancellati ${formatInt(p.cancellati)} il ${formatDateTime(p.finitaIl)}.`));
      if (p && p.stato === 'fermata') {
        riga.appendChild(testo(p.motivo === 'portafogli'
          ? `Pulizia fermata dal server dopo ${formatInt(p.cancellati)}: ha letto ${formatInt(p.portafogliLetti)} posti invece di ${formatInt(p.portafogli)}, e non sapeva più chi salvare.`
          : `Pulizia fermata dopo ${formatInt(p.cancellati)}.`));
      }
      if (c && c.superato) riga.appendChild(testo('Il server li riconta a breve.'));
      else if (c && Number(c.cancellabili) > 0) riga.appendChild(bottoneCancella(c));
    }
    if (!c && !guasto) riga.appendChild(testo('Il server non li ha ancora contati.'));
    if (guasto) {
      const certo = guastoCerto(guasto.error);
      const prima = guasto.op === 'cancella' ? (certo ? 'Pulizia non partita' : 'Non so se la pulizia è partita')
        : guasto.op === 'ferma' ? (certo ? 'Pulizia non fermata' : 'Non so se la pulizia si è fermata') : '';
      // Un rifiuto motivato del server (conto da rifare, numero mancante) si dice con le sue parole.
      const motivo = (/callable \w+ 400: (.+)$/.exec(String(guasto.error)) || [])[1] || fraseGuasto(guasto.error);
      riga.append(
        testo(prima ? `${prima}: ${motivo}.` : `${conMaiuscola(motivo)}.`),
        bottoneRiprova(() => loadAnonimi(), 'Rileggi gli account anonimi dal server'),
      );
    }
    pianificaPulizia();
  }

  // I criteri si dicono coi numeri che il server ha applicato: l'owner conferma una cancellazione che non si disfa.
  function finestraRientro(c) {
    const ore = Number(c && c.criteri && c.criteri.rientroOre);
    if (!(ore > 0)) return 'la finestra di rientro del server';
    return ore === 1 ? 'la prima ora' : `le prime ${formatInt(ore)} ore`;
  }

  // Il tasto chiede un secondo sì nello stesso posto: la cancellazione non si disfa.
  function bottoneCancella(c) {
    const n = Number(c.cancellabili);
    const soglia = c.criteri && c.criteri.natiPrimaDi ? ` e nati prima del ${formatDate(c.criteri.natiPrimaDi)}` : '';
    return bottone(`Cancella ${formatInt(n)} account`, 'sn-btn-danger',
      `Anonimi, senza posto, mai tornati dopo ${finestraRientro(c)}${soglia}. Non si torna indietro.`, () => {
        const riga = $('ownerAnonimiPulizia');
        const no = bottone('No', 'sn-btn-secondary', '', () => renderAnonimi(null));
        const si = bottone('Cancella', 'sn-btn-danger', '', (b) => {
          b.disabled = true; no.disabled = true;
          riga.replaceChildren(testo('Cancello…'));
          loadAnonimi({ op: 'cancella', attesi: n }).catch(() => {});
        });
        riga.replaceChildren(
          testo(`Cancellare ${formatInt(n)} account anonimi? Non si torna indietro: chi tornasse ripartirebbe da un account nuovo.`),
          si, no,
        );
        riga.addEventListener('keydown', function esc(ev) {
          if (ev.key !== 'Escape') return;
          ev.preventDefault();
          riga.removeEventListener('keydown', esc);
          if (!no.disabled) renderAnonimi(null);
        });
        no.focus();
      });
  }

  // Mentre la pulizia va, il conto si rilegge ogni mezzo minuto, solo con la scheda davanti.
  function pianificaPulizia() {
    clearTimeout(giroPulizia);
    giroPulizia = null;
    const p = anonimi && anonimi.pulizia;
    if (!p || p.stato !== 'in_corso') return;
    giroPulizia = setTimeout(() => {
      if (mostrata() && paginaInVista) loadAnonimi().catch(() => {});
      else pianificaPulizia();
    }, PULIZIA_OGNI_MS);
  }

  // ── Il tasto destro ────────────────────────────────────────────────────────
  // Il menu proprio di una pagina filo:// si apre con preventDefault, e quello generale si fa da parte (pattern «menu
  // contestuale proprio nelle pagine filo://»).
  let menuAperto = null;
  let menuDi = null;
  let menuAIcone = false;

  function chiudiMenuPersona() {
    if (menuAIcone) {
      menuAIcone = false;
      menuDi = null;
      try { window.SN_MENU?.close?.(); } catch (_) {}
    }
    if (!menuAperto) return;
    menuAperto.remove();
    menuAperto = null;
    menuDi = null;
    document.removeEventListener('mousedown', fuoriDalMenu, true);
    document.removeEventListener('keydown', tastoSulMenu, true);
    window.removeEventListener('wheel', fuoriDalMenu, true);
    window.removeEventListener('resize', chiudiMenuPersona);
  }
  // Si chiude a un clic o a una rotella fuori, non a ogni scorrimento: il browser scorre da solo per portare in vista
  // quello su cui si sta per cliccare, e chiudeva il menu proprio mentre lo si usava.
  function fuoriDalMenu(ev) { if (menuAperto && !menuAperto.contains(ev.target)) chiudiMenuPersona(); }
  function tastoSulMenu(ev) { if (ev.key === 'Escape') { ev.preventDefault(); chiudiMenuPersona(); } }

  function copia(t) { try { navigator.clipboard.writeText(t); } catch (_) {} }

  function apriMenuPersona(r, x, y) {
    const personale = r.u.limitePersonaleUsd != null;
    apriMenu([
      [r.detail.hidden ? 'Apri la scheda' : 'Chiudi la scheda', () => r.apriChiudi()],
      ['Copia lo pseudonimo', () => copia(r.u.pseudonym)],
      [personale ? 'Cambia il limite personale' : 'Dai un limite personale', () => {
        r.apriChiudi(true);
        const campo = r.td.querySelector('.sn-wallet-limite-input');
        if (campo) {
          campo.focus();
          campo.scrollIntoView({ block: 'center', behavior: window.SN_THEME_TOKENS?.scrollBehavior(document) || 'smooth' });
        }
      }],
      ...(personale ? [['Torna al limite di tutti', () => salvaLimite(r, null)]] : []),
    ], x, y, r, { elemento: r.tr });
  }

  // `di` è la riga a cui il menu appartiene: se la riga sparisce in una rilettura, il menu se ne va con lei.
  // `spiegazione`: una riga sotto le voci, come le spiegazioni del tasto destro.
  function apriMenu(voci, x, y, di = null, { spiegazione = '', elemento = null } = {}) {
    chiudiMenuPersona();
    const I = window.SN_MENU_ICONS;
    if (I && I.apriVoci && I.apriVoci({
      x, y, spiegazione, elemento, alChiudere: () => { menuAIcone = false; menuDi = null; },
      voci: voci.map(([t, azione]) => ({ label: t, onClick: azione })),
    })) { menuAIcone = true; menuDi = di; return; }
    const menu = document.createElement('div');
    menu.className = 'sn-select-pop sn-wallet-ctxmenu sn-wallet-ctx';
    menu.setAttribute('role', 'menu');
    for (const [t, azione] of voci) {
      const voce = document.createElement('div');
      voce.className = 'sn-select-option';
      voce.setAttribute('role', 'menuitem');
      voce.tabIndex = 0;
      voce.textContent = t;
      const fai = () => { chiudiMenuPersona(); azione(); };
      voce.addEventListener('click', fai);
      voce.addEventListener('keydown', (ev) => {
        if (ev.key !== 'Enter' && ev.key !== ' ') return;
        ev.preventDefault();
        fai();
      });
      menu.appendChild(voce);
    }
    if (spiegazione) {
      const s = document.createElement('p');
      s.className = 'sn-muted sn-wallet-ctx-spiega';
      s.textContent = spiegazione;
      menu.appendChild(s);
    }
    document.body.appendChild(menu);
    // Il menu rientra sempre nella finestra, anche se il clic è in fondo.
    const w = menu.offsetWidth; const h = menu.offsetHeight;
    menu.style.left = `${Math.max(4, Math.min(x, window.innerWidth - w - 4))}px`;
    menu.style.top = `${Math.max(4, Math.min(y, window.innerHeight - h - 4))}px`;
    menuAperto = menu;
    menuDi = di;
    document.addEventListener('keydown', tastoSulMenu, true);
    setTimeout(() => {
      if (menuAperto !== menu) return;
      document.addEventListener('mousedown', fuoriDalMenu, true);
      window.addEventListener('wheel', fuoriDalMenu, true);
      window.addEventListener('resize', chiudiMenuPersona);
    }, 0);
  }

  const manopole = window.SN_UTENTI_MANOPOLE.crea({
    apriMenu, copia, fraseGuasto, caselle,
    dopoSalva: () => { loadOverview().catch(() => {}); },
  });

  // ── La scheda di una persona ───────────────────────────────────────────────
  // La riga del server (WALLET_OWNER_USER_DETAIL) e il limite personale. Si mostra subito con quello che la vista sa
  // già, e si riscrive quando arriva la riga fresca.
  async function caricaScheda(r) {
    if (r.scheda === 'chiesta') return;
    r.scheda = 'chiesta';
    const res = await chrome.runtime
      .sendMessage({ type: MSG.WALLET_OWNER_USER_DETAIL, pseudonym: r.u.pseudonym })
      .catch(() => null);
    r.scheda = null;
    const d = res && res.ok && res.detail;
    if (d && d.found !== false) {
      const { found, ...riga } = d;
      if (JSON.stringify({ ...r.u, ...riga }) !== r.impronta) scriviRiga(r, { ...r.u, ...riga });
      aggiornaScheda(r);
      return;
    }
    if (res && res.error) console.warn('[gestione/utenti] scheda non arrivata:', res.error);
    esitoScheda(r, d && d.found === false ? 'Questa persona non ha più un posto.'
      : `Scheda non aggiornata: ${fraseGuasto(res && res.error)}. Richiudi e riapri per riprovare.`, true);
  }

  function esitoScheda(r, t, errore = false) {
    const msg = r.td.querySelector('.sn-wallet-limite-msg');
    if (!msg) return;
    msg.hidden = !t;
    msg.textContent = t;
    msg.classList.toggle('is-error', errore);
    msg.classList.toggle('is-ok', !errore);
  }

  function elencoSemplice(voci) {
    const ul = document.createElement('ul');
    ul.className = 'sn-wallet-scheda-elenco';
    for (const [sinistra, destra] of voci) {
      const li = document.createElement('li');
      const a = document.createElement('span'); a.textContent = sinistra;
      const b = document.createElement('span'); b.textContent = destra;
      li.append(a, b);
      ul.appendChild(li);
    }
    return ul;
  }

  function vociPersona(u) {
    const pct = ML.percentualeSettimana(u);
    const abbassato = u.limitePersonaleUsd != null && Number(u.limiteUsd) < Number(u.limitePersonaleUsd);
    return [
      ['Questa settimana', pct == null ? '—' : `${pct}% (${soldi(u.usoSettimanaUsd)} di ${soldi(u.limiteUsd)})`],
      ['Limite', u.limitePersonaleUsd == null ? `${soldi(u.limiteUsd)}, quello di tutti`
        : `${soldi(u.limiteUsd)}, personale${abbassato ? ` (abbassato da ${soldi(u.limitePersonaleUsd)})` : ''}`],
      ['Posto', `${u.attivo ? 'attivo' : 'fermo'}${u.disabled ? ', chiave spenta' : ''}${u.chiaveDaRitirare ? ', chiave da ritirare' : ''}`],
      ['Entrata', ML.entrataDi(u)],
      ['Con un posto dal', formatDate(u.createdAt) || '—'],
      ['Ultimo uso', formatDate(u.ultimoUsoAt) || '—'],
    ];
  }

  function schedaPersona(r) {
    const wrap = document.createElement('div');
    wrap.className = 'sn-wallet-scheda';
    const info = document.createElement('div');
    info.className = 'sn-wallet-scheda-blocco sn-wallet-scheda-info';
    info.appendChild(elencoSemplice(vociPersona(r.u)));

    const blocco = document.createElement('div');
    blocco.className = 'sn-wallet-scheda-blocco';
    const h = document.createElement('h4');
    h.textContent = 'Limite personale';
    const form = document.createElement('div');
    form.className = 'sn-wallet-scheda-limite';
    const input = document.createElement('input');
    input.type = 'number';
    input.className = 'sn-wallet-limite-input';
    input.min = '0';
    input.max = '10000';
    input.step = 'any';
    input.setAttribute('aria-label', 'Limite personale in dollari a settimana');
    window.SN_CAMPO_NUMERO.virgolaComePunto(input);
    const unita = document.createElement('span');
    unita.className = 'sn-manopola-unita';
    unita.textContent = '$ a settimana';
    const salva = bottone('Salva', '', 'Dai a questa persona questo limite; vuoto torna al limite di tutti', () => salvaDalCampo(r));
    salva.classList.add('sn-wallet-limite-salva');
    const togli = bottone('Torna al limite di tutti', 'sn-btn-secondary sn-wallet-limite-togli', 'Togli il limite personale', () => salvaLimite(r, null));
    input.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Enter') return;
      ev.preventDefault();
      salvaDalCampo(r);
    });
    form.append(input, unita, salva, togli);
    const msg = document.createElement('p');
    msg.className = 'sn-wallet-msg sn-wallet-limite-msg';
    msg.setAttribute('role', 'status');
    msg.hidden = true;
    blocco.append(h, form, msg);
    wrap.append(info, blocco);
    r.limite = { input, togli, scritto: null };
    riempiLimite(r);
    return wrap;
  }

  // Il campo segue il server solo se l'owner non ci sta scrivendo.
  function riempiLimite(r) {
    const l = r.limite;
    if (!l) return;
    const p = r.u.limitePersonaleUsd;
    if (l.scritto === null || String(l.input.value) === l.scritto) {
      l.input.value = p == null ? '' : String(p);
      l.scritto = l.input.value;
    }
    l.input.placeholder = `vuoto = limite di tutti (${soldi(ultimaConfig.limiteSettimanaleUsd)})`;
    l.togli.hidden = p == null;
  }

  function aggiornaScheda(r) {
    const info = r.td.querySelector('.sn-wallet-scheda-info');
    if (info) info.replaceChildren(elencoSemplice(vociPersona(r.u)));
    riempiLimite(r);
  }

  function salvaDalCampo(r) {
    const input = r.limite.input;
    if (input.validity && input.validity.badInput) return esitoScheda(r, 'Limite personale: ci vuole un numero di dollari, o vuoto per il limite di tutti.', true);
    const t = String(input.value).trim();
    if (!t) return salvaLimite(r, null);
    const e = window.SN_CAMPO_NUMERO.controlla(t, { min: 0, max: 10000, intero: false, etichetta: 'Limite personale' });
    if (!e.ok) { esitoScheda(r, e.testo, true); input.focus(); return null; }
    return salvaLimite(r, e.valore);
  }

  async function salvaLimite(r, usd) {
    const p = r.u.pseudonym;
    esitoScheda(r, 'Salvo…');
    const res = await chrome.runtime.sendMessage({ type: MSG.WALLET_OWNER_LIMITE_PERSONALE, pseudonym: p, usd }).catch(() => null);
    const x = res && res.ok && res.result;
    if (x && x.ok) {
      const arrivo = x.applicato ? 'arrivato alla sua chiave' : 'alla sua chiave arriva col giro dell’ora';
      // Coi limiti di tutti insieme oltre il tetto vale un numero più basso di quello scritto, e scendono anche gli altri:
      // è qui che l'owner decide se tenerlo (#3460.1).
      const tetto = usd != null && Number(x.tettoUsd) > 0 ? ` I limiti insieme superano il tetto di ${soldi(x.tettoUsd)}: vale questo invece di ${soldi(usd)}.` : '';
      const c = x.comune;
      const comune = c ? ` Quello di tutti ${c.dopo < c.prima ? 'scende' : 'risale'} da ${soldi(c.prima)} a ${soldi(c.dopo)}.` : '';
      esitoScheda(r, `${usd == null ? 'Torna al limite di tutti,' : 'Limite personale'} ${soldi(x.limiteUsd)}: ${arrivo}.${tetto}${comune}`);
      if (r.limite) { r.limite.input.value = usd == null ? '' : String(usd); r.limite.scritto = r.limite.input.value; }
      scriviRiga(r, { ...r.u, limitePersonaleUsd: usd, limiteUsd: x.limiteUsd });
      aggiornaScheda(r);
      loadOverview().catch(() => {});
      return;
    }
    if (res && res.error) console.warn('[gestione/utenti] limite personale non salvato:', res.error);
    const why = x ? ({ no_wallet: 'questa persona non ha più un posto', bad_value: 'il limite è un numero di dollari fra 0 e 10.000' }[x.reason]
      || 'il server non l’ha accettato') : fraseGuasto(res && res.error);
    esitoScheda(r, `Non salvato: ${why}.`, true);
    const msg = r.td.querySelector('.sn-wallet-limite-msg');
    if (msg && !x) {
      msg.append(' ');
      msg.appendChild(bottoneRiprova(() => salvaLimite(r, usd), 'Rimanda lo stesso limite'));
    }
  }

  // ── I codici salta-fila dell'owner ─────────────────────────────────────────
  // Un invito si dà come LINK (#651): uno da tre posti con uno occupato è ancora da dare. Riletti uguali, i codici
  // restano quelli: un pulsante col fuoco o appena copiato non si rifà sotto le dita (#1087.4).
  let codiciScritti = null;
  function renderOwnerCodes(invites) {
    const impronta = JSON.stringify(invites);
    if (impronta === codiciScritti) return;
    codiciScritti = impronta;
    const list = $('ownerCodes');
    list.innerHTML = '';
    $('ownerCodesTitle').hidden = invites.length === 0;
    const views = invites.map((inv) => ({ view: W.inviteView(inv), createdAt: inv && inv.createdAt }));
    views.sort((a, b) => Number(a.view.exhausted || a.view.revoked) - Number(b.view.exhausted || b.view.revoked)
      || String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    for (const v of views) list.appendChild(inviteItem(v.view, v.createdAt));
  }

  // L'etichetta si legge alla nascita del pulsante e l'attesa in corso si annulla: presa al clic, due clic attaccati
  // lasciavano «Copiato» per sempre (#651).
  function copiaCon(btn, t) {
    const etichetta = btn.textContent;
    btn.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(t); } catch (_) {}
      btn.textContent = 'Copiato';
      btn.classList.add('is-copied');
      window.SN_AVVISI.conferma(btn, () => {
        btn.textContent = etichetta;
        btn.classList.remove('is-copied');
      });
    });
  }

  // `inv` è già una vista (`W.inviteView`), o il dato grezzo del server (i codici appena generati arrivano come stringa).
  function inviteItem(inv, createdAt, { stato = true } = {}) {
    const view = inv && inv.max ? inv : W.inviteView(inv);
    const spento = view.exhausted || view.revoked;
    const li = document.createElement('li');
    li.className = 'sn-wallet-invite' + (spento ? ' is-used' : '');
    li.dataset.code = view.code;

    const row = document.createElement('div');
    row.className = 'sn-wallet-invite-row';

    const link = document.createElement('button');
    link.type = 'button';
    link.className = 'sn-wallet-invite-link';
    link.textContent = view.link;
    link.disabled = spento || !view.link;
    link.title = view.revoked ? 'Annullato' : (view.exhausted ? 'Nessun posto libero' : 'Copia il link');
    copiaCon(link, view.link);

    const code = document.createElement('button');
    code.type = 'button';
    code.className = 'sn-wallet-code';
    code.textContent = view.code;
    code.disabled = spento;
    code.title = view.revoked ? 'Annullato' : (view.exhausted ? 'Nessun posto libero' : 'Copia il codice');
    copiaCon(code, view.code);

    row.append(link, code);
    if (stato) {
      const state = document.createElement('span');
      state.className = 'sn-wallet-invite-state';
      state.textContent = W.inviteStateLine(view);
      row.appendChild(state);
    }
    li.appendChild(row);

    if (view.uses.length) {
      const chi = document.createElement('ul');
      chi.className = 'sn-wallet-invite-uses';
      for (const u of view.uses) {
        const item = document.createElement('li');
        const who = document.createElement('span');
        who.className = 'sn-wallet-invite-who';
        who.textContent = u.pseudonym || 'qualcuno';
        who.title = 'Come si chiama in Filo chi è entrato con questo invito';
        const when = document.createElement('span');
        when.className = 'sn-wallet-invite-when';
        when.textContent = formatDate(u.at);
        item.append(who, when);
        chi.appendChild(item);
      }
      li.appendChild(chi);
    }
    if (createdAt) li.dataset.createdAt = String(createdAt);
    return li;
  }

  // La riga sotto il modulo: un esito, e quando qualcosa non è andato un «Riprova» che rifà la stessa richiesta.
  function esitoModulo(t, { errore = false, riprova = null, titolo = '' } = {}) {
    const msg = $('ownerMsg');
    msg.hidden = false;
    msg.classList.toggle('is-error', errore);
    msg.classList.toggle('is-ok', !errore);
    msg.textContent = t;
    if (riprova) {
      msg.append(' ');
      msg.appendChild(bottoneRiprova(riprova, titolo));
    }
  }

  function ownerInvites(ev) {
    ev.preventDefault();
    // Il controllo lo fa Filo, con una frase sua: la bolla del browser parlava al posto della pagina.
    const count = numeroIntero($('ownerInviteCount'));
    if (count == null || count < 1 || count > 200) {
      return rifiuta($('ownerMsg'), $('ownerInviteCount'), 'Quanti codici? Un numero da 1 a 200.');
    }
    return generaCodici(count);
  }

  async function generaCodici(count) {
    const btn = $('ownerInvitesBtn');
    btn.disabled = true;
    const r = await chrome.runtime.sendMessage({ type: MSG.WALLET_OWNER_INVITES, count }).catch(() => null);
    btn.disabled = false;
    if (!(r && r.ok)) {
      if (r && r.error) console.warn('[gestione/utenti] codici non generati:', r.error);
      esitoModulo(`Codici non generati: ${fraseGuasto(r && r.error)}.`, {
        errore: true,
        riprova: () => generaCodici(count),
        titolo: `Chiedi di nuovo ${count === 1 ? 'un codice' : `${formatInt(count)} codici`}`,
      });
      return;
    }
    esitoModulo(`${r.codes.length} codici nuovi. Li ritrovi qui sotto anche dopo.`);
    const list = $('ownerCodes');
    $('ownerCodesTitle').hidden = false;
    // Quanti posti abbia un invito lo sa il server: la vista si rilegge prima di mostrarli. Se non riesce, i codici
    // compaiono lo stesso col loro link, senza inventare un numero di posti.
    let riletta = true;
    try { await loadOverview(); } catch (_) { riletta = false; }
    const comparsi = r.codes.every((code) => list.querySelector(`li[data-code="${W.formatCode(code)}"]`));
    if (!riletta || !comparsi) {
      for (const code of r.codes.slice().reverse()) list.prepend(inviteItem({ code }, null, { stato: false }));
    }
  }

  // Il numero intero scritto in un campo, o null (vuoto, testo, decimali): niente arrotondamenti muti.
  function numeroIntero(input) {
    if (!input || (input.validity && input.validity.badInput)) return null;
    const esito = window.SN_CAMPO_NUMERO.leggi(input.value, { intero: true });
    return esito.ok ? esito.valore : null;
  }
  function rifiuta(msg, input, t) {
    msg.hidden = false;
    msg.classList.remove('is-ok');
    msg.classList.add('is-error');
    msg.textContent = t;
    if (input) { input.focus(); if (typeof input.select === 'function') input.select(); }
  }

  // I dollari coi decimali che servono, al più due: i limiti e le stime sono cifre tonde.
  function soldi(n) {
    const v = Number(n);
    if (n == null || !Number.isFinite(v)) return '—';
    return `${new Intl.NumberFormat('it-IT', { useGrouping: true, maximumFractionDigits: 2 }).format(v)} $`;
  }
  // Un giorno ('2026-09-17', UTC come lo scrive il server) letto come quel giorno ovunque si sia.
  function giornoBreve(giorno) {
    const [a, m, g] = String(giorno).split('-').map(Number);
    try {
      return new Date(Date.UTC(a, m - 1, g)).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', timeZone: 'UTC' });
    } catch (_) { return String(giorno); }
  }
  function formatDateTime(ts) {
    if (!ts) return '';
    try { return new Date(ts).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch (_) { return ''; }
  }
  function formatInt(n) {
    return new Intl.NumberFormat('it-IT', { useGrouping: true }).format(Math.round(Number(n) || 0));
  }
  function formatDate(ts) {
    if (!ts) return '';
    try {
      return new Date(ts).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
    } catch (_) { return ''; }
  }

  $('ownerInvitesForm').addEventListener('submit', (ev) => { Promise.resolve(ownerInvites(ev)).catch(() => {}); });
  window.SN_CAMPO_NUMERO.virgolaComePunto($('ownerInviteCount'));

  // Si legge quando la scheda si mostra, e di nuovo solo dopo una porta chiusa: l'accesso può essere arrivato nel frattempo.
  let letta = false;
  function aMostra() {
    if (letta && $('ownerDenied').hidden) return;
    letta = true;
    load().catch((e) => { letta = false; console.error('[gestione/utenti] load fallito', e); });
  }
  const mostrata = () => window.SN_MANAGE_SCHEDA.attiva() === 'utenti';

  let paginaInVista = true;
  if (chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg && msg.type === MSG.TAB_IN_VISTA) paginaInVista = msg.inVista !== false;
    });
    Promise.resolve(chrome.runtime.sendMessage({ type: MSG.TAB_IN_VISTA_GET }))
      .then((r) => { if (r && r.ok) paginaInVista = r.inVista !== false; }, () => {});
  }
  document.addEventListener('mg-scheda', (e) => {
    if (!e.detail || e.detail.tab !== 'utenti') return;
    aMostra();
  });
  if (window.filo && window.filo.onBroadcast) {
    window.filo.onBroadcast((m) => {
      if (m && m.type === (MSG.AUTH_CHANGED || 'auth_changed') && mostrata()) aMostra();
      if (m && m.type === MSG.GESTIONE_CAMBIATA && m.scheda === 'utenti' && letta) loadOverview().catch(() => {});
    });
  }
  if (mostrata()) aMostra();
  window.__mgUtenti = { carica: loadOverview };
})();
