// Gestione → Automazioni: la chat Telegram col manutentore (#3117), stato, collegamento, tetto del giorno e registro.
// Solo owner, attraverso il main (ownerManutentore). I testi del registro entrano solo come textContent.
// Prove: tests/manage-telegram.spec.mjs.

(function () {
  'use strict';

  const MSG = (window.SN_MSG && window.SN_MSG.MSG) || {};
  const TIPO = MSG.MANUTENTORE_TELEGRAM || 'manutentore_telegram';
  const $ = (id) => document.getElementById(id);
  const blocco = $('mgTelegram');
  if (!blocco) return;
  const statoEl = $('mgTgStato');
  const collega = $('mgTgCollega');
  const collegaBtn = $('mgTgCollegaBtn');
  const codiceEl = $('mgTgCodice');
  const conti = $('mgTgConti');
  const tetto = $('mgTgTetto');
  const contiTesto = $('mgTgContiTesto');
  const lista = $('mgTgRegistro');
  const msg = $('mgTgMsg');

  let owner = false;
  let stato = null;
  let registro = [];
  let collegamento = null;
  let errore = '';
  let tick = 0;
  let occupato = false;

  function send(m) {
    if (window.filo && window.filo.message) return window.filo.message(m);
    if (window.chrome && chrome.runtime && chrome.runtime.sendMessage) return chrome.runtime.sendMessage(m);
    return Promise.reject(new Error('canale main non disponibile'));
  }

  const ORA = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const ORA_SOLA = new Intl.DateTimeFormat('it-IT', { hour: '2-digit', minute: '2-digit' });
  const quando = (ms) => (Number.isFinite(ms) ? ORA.format(new Date(ms)) : '-');
  function durata(ms) {
    if (!Number.isFinite(ms)) return '';
    if (ms < 1000) return 'meno di un secondo';
    const s = Math.round(ms / 1000);
    return s < 120 ? `${s} s` : `${Math.round(s / 60)} min`;
  }

  /** La riga sotto un messaggio: quando, e quanto ci ha messo ad arrivare. */
  function sotto(v) {
    const pezzi = [quando(v.atMs)];
    if (v.tipo === 'entrata' && Number.isFinite(v.latenzaMs)) pezzi.push(`arrivato in ${durata(v.latenzaMs)}`);
    if (v.tipo === 'uscita') {
      if (v.esito === 'mandato' && Number.isFinite(v.latenzaMs)) pezzi.push(`sul telefono ${durata(v.latenzaMs)} dopo l'evento`);
      else if (v.esito === 'raccolto') pezzi.push('sopra il tetto: parte raccolto domattina');
      else if (v.esito === 'raccolta') pezzi.push(`raccolta di ${Number.isFinite(v.numero) ? v.numero : '-'} messaggi`);
      else if (v.esito === 'errore') pezzi.push(`non partito: ${v.errore || 'Telegram non l’ha preso'}`);
    }
    if (v.nonFidato) pezzi.push('scritto da una sessione che poi ha letto testo non fidato');
    return pezzi.join(' · ');
  }

  // Le operazioni del manutentore che una scrittura legata a un messaggio nomina, dette come le direbbe l'owner.
  const OPERAZIONI = {
    priorita: 'priorità', ordine: 'ordine dei lavori', nota: 'nota', sblocca: 'sblocco', attesa: 'attesa', 'attesa.togli': 'attesa tolta',
    archivia: 'archiviazione', pacchetto: 'pacchetto', feedback: 'feedback nuovo', domanda: 'domanda', compito: 'compito nuovo',
    account: 'account', routine: 'routine', sveglia: 'sveglia', passa: 'passaggio', bilanci: 'bilanci', 'l5.approva': 'approvazione L5', 'l4.salta': 'controllo saltato',
  };
  function testoDi(v) {
    if (v.tipo === 'azione') {
      if (v.testo) return `Fatto: ${v.testo}`;
      return `Ha fatto: ${OPERAZIONI[v.op] || v.op || '-'}${v.numero ? ` sul #${v.numero}` : ''}`;
    }
    const t = String(v.testo || '');
    return v.opzioni && v.opzioni.length ? `${t}\n[${v.opzioni.join(' · ')}]` : t;
  }

  function voce(v) {
    const li = document.createElement('li');
    const esito = v.tipo === 'uscita' && v.esito === 'errore' ? ' mg-tg-voce--errore' : '';
    li.className = `mg-tg-voce mg-tg-voce--${String(v.tipo || 'azione').replace(/[^a-z]/g, '')}${esito}`;
    li.dataset.id = String(v.id || '');
    li.appendChild(document.createTextNode(testoDi(v)));
    const q = document.createElement('span');
    q.className = 'mg-tg-quando';
    q.textContent = sotto(v);
    li.appendChild(q);
    return li;
  }

  function rigaStato() {
    const s = stato || {};
    if (!s.token) return { testo: 'Manca il bot sul server', allarme: true };
    if (!s.collegato) return { testo: 'Non collegato', allarme: false };
    return { testo: `Collegato${s.bot ? ` a @${s.bot}` : ''}`, allarme: false };
  }

  function rifletti() {
    blocco.hidden = !owner;
    if (!owner) return;
    const s = stato || {};
    const r = stato ? rigaStato() : { testo: '', allarme: false };
    statoEl.textContent = r.testo;
    statoEl.classList.toggle('is-allarme', r.allarme);
    collega.hidden = !stato || !s.token || (!!s.collegato && !collegamento);
    collegaBtn.hidden = !!collegamento;
    collegaBtn.disabled = occupato;
    codiceEl.textContent = '';
    if (collegamento && collegamento.codice) {
      const scade = Number.isFinite(collegamento.scadeMs) ? ` entro le ${ORA_SOLA.format(new Date(collegamento.scadeMs))}` : '';
      codiceEl.appendChild(document.createTextNode(`Dal telefono apri `));
      const a = document.createElement('a');
      a.href = collegamento.link;
      a.target = '_blank';
      a.rel = 'noopener';
      a.textContent = collegamento.link.replace(/^https:\/\//, '');
      codiceEl.appendChild(a);
      codiceEl.appendChild(document.createTextNode(`, o scrivi al bot @${collegamento.bot} «/start ${collegamento.codice}»${scade}.`));
    }
    conti.hidden = !s.collegato;
    if (document.activeElement !== tetto) tetto.value = Number.isInteger(s.tettoGiorno) ? String(s.tettoGiorno) : '';
    const scartati = Number(s.scartati) || 0;
    const raccolti = Number(s.raccolti) || 0;
    contiTesto.textContent = s.collegato ? [
      `oggi ${Number.isInteger(s.mandatiOggi) ? s.mandatiOggi : '-'}`,
      raccolti ? `${raccolti} ${raccolti === 1 ? 'raccolto' : 'raccolti'} per domattina` : '',
      scartati ? `${scartati === 1 ? '1 messaggio da un altro account scartato' : `${scartati} messaggi da altri account scartati`}, l'ultimo ${quando(s.scartatoUltimoMs)}` : '',
    ].filter(Boolean).join(' · ') : '';
    const id = registro.map((v) => v.id).join(',');
    if (lista.dataset.ids !== id) {
      lista.dataset.ids = id;
      lista.textContent = '';
      // Il registro arriva dal più nuovo; si legge come una chat, dall'alto in basso.
      for (const v of registro.slice().reverse()) lista.appendChild(voce(v));
      lista.scrollTop = lista.scrollHeight;
    }
    let testo = '';
    if (errore) testo = errore;
    else if (stato && !s.token) testo = 'Il segreto TELEGRAM_BOT_TOKEN non è sul server: crealo dal PC, poi ripubblica.';
    else if (stato && s.collegato && !registro.length) testo = 'Nessun messaggio ancora.';
    msg.textContent = testo;
    msg.classList.toggle('is-error', !!errore);
  }

  async function chiedi(azione, extra = {}) {
    const nato = ++tick;
    let r = null;
    try { r = await send(Object.assign({ type: TIPO, azione }, extra)); } catch (e) { r = { ok: false, error: (e && e.message) || 'canale giù' }; }
    if (nato !== tick) return r;
    if (!r || !r.ok) {
      errore = String((r && r.error) || 'Nessuna risposta dal server.');
    } else {
      errore = '';
      stato = r.stato || {};
      registro = (Array.isArray(r.registro) ? r.registro : []).filter((v) => v && typeof v === 'object');
      if (r.collegamento) collegamento = Object.assign({ chiestoMs: Date.now() }, r.collegamento);
      // Registrato l'account dopo la richiesta del codice, o scaduto il codice: non serve più.
      if (collegamento && ((Number(stato.registratoMs) || 0) >= collegamento.chiestoMs - 60 * 1000 && stato.collegato
        || (Number.isFinite(collegamento.scadeMs) && collegamento.scadeMs < Date.now()))) collegamento = null;
    }
    rifletti();
    programma();
    return r;
  }

  // La pagina aperta segue la chat: ogni 5 s mentre aspetta il codice dal telefono, ogni minuto se no.
  let timer = 0;
  function programma() {
    clearTimeout(timer);
    if (!owner) return;
    timer = setTimeout(() => {
      const vista = !blocco.hidden && blocco.offsetParent !== null && document.visibilityState !== 'hidden';
      if (vista) chiedi('leggi'); else programma();
    }, collegamento ? 5000 : 60000);
  }

  async function carica() {
    try {
      const a = await send({ type: 'auth_status' });
      owner = !!(a && a.isAdmin);
    } catch (_) { owner = false; }
    if (!owner) { rifletti(); return; }
    await chiedi('leggi');
  }

  async function avviaCollegamento() {
    if (occupato) return;
    occupato = true;
    rifletti();
    try { await chiedi('collega'); } finally { occupato = false; rifletti(); }
  }

  collegaBtn.addEventListener('click', avviaCollegamento);

  tetto.addEventListener('change', async () => {
    const n = Number(tetto.value);
    if (!Number.isInteger(n) || n < 1 || n > 200) {
      errore = 'Il tetto è un numero intero da 1 a 200.';
      rifletti();
      return;
    }
    if (stato && n === stato.tettoGiorno) return;
    await chiedi('tetto', { tettoGiorno: n });
  });

  blocco.addEventListener('contextmenu', (e) => {
    const menu = window.SN_MANAGE_MENU;
    if (!menu || !owner) return;
    e.preventDefault();
    const voci = [];
    const sel = String(window.getSelection ? window.getSelection() : '').trim();
    if (sel) voci.push({ testo: 'Copia la selezione', azione: () => { navigator.clipboard?.writeText(sel).catch(() => {}); } });
    const li = e.target && e.target.closest ? e.target.closest('.mg-tg-voce') : null;
    const v = li ? registro.find((x) => String(x.id) === li.dataset.id) : null;
    if (v && v.testo) voci.push({ testo: 'Copia il messaggio', azione: () => { navigator.clipboard?.writeText(String(v.testo)).catch(() => {}); } });
    if (collegamento && collegamento.link) voci.push({ testo: 'Copia il link per il telefono', azione: () => { navigator.clipboard?.writeText(collegamento.link).catch(() => {}); } });
    if (stato && stato.token) voci.push({ testo: stato.collegato ? 'Collega un altro account' : 'Collega', azione: avviaCollegamento });
    if (stato && stato.collegato) voci.push({ testo: 'Scollega', azione: () => { collegamento = null; chiedi('scollega'); } });
    voci.push({ testo: 'Rileggi dal server', azione: () => { chiedi('leggi'); } });
    menu.apri(e.clientX, e.clientY, voci);
  });

  document.addEventListener('mg-scheda', (e) => { if (e.detail && e.detail.tab === 'automation') carica(); });
  if (window.filo && window.filo.onBroadcast) {
    window.filo.onBroadcast((m) => { if (m && m.type === (MSG.AUTH_CHANGED || 'auth_changed')) carica(); });
  }

  window.__mgTelegram = { carica };
  rifletti();
  if (document.querySelector('.mg-tab[data-tab="automation"].mg-tab--active')) carica();
})();
