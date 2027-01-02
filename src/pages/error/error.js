// Pagina d'errore di rete: la mostra il main quando una navigazione fallisce.
// Parsing e traduzione dei codici vivono in SN_NET_ERROR; qui solo rendering e «Riprova».
// Gira in una view esterna (contextIsolation): niente chrome.*, solo DOM standard.

(function () {
  'use strict';

  const NE = window.SN_NET_ERROR;
  const info = (NE && NE.parse(String(window.location.href))) || null;
  const target = (info && info.target) || null;
  const code = (info && info.code) || '';
  const desc = (info && info.desc) || '';

  const msg = NE ? NE.describe(code, desc, { altroPaese: !!(info && info.altroPaese), senzaRete: !!(info && info.senzaRete) }) : { title: 'Impossibile caricare la pagina', hint: '', offline: false };

  // Host del bersaglio, per titolo scheda + riga sotto al titolo. textContent
  // ovunque: l'URL arriva dalla query string, mai iniettarlo come HTML.
  const host = target ? ((window.SN_NOMI_SITO && window.SN_NOMI_SITO.sitoDi(target)) || target) : '';
  // Un file del computer si dice col suo percorso; la linguetta col nome del file.
  const file = (info && info.file) || null;
  let percorso = '';
  try { percorso = file ? decodeURIComponent(new URL(file).pathname) : ''; } catch (_) { percorso = file || ''; }
  // Un disco di Windows si scrive come lo scrive Windows: C:\Utenti\…
  if (/^\/[a-z]:\//i.test(percorso)) percorso = percorso.slice(1).replace(/\//g, '\\');
  const nomeFile = percorso.split(/[\\/]/).pop();

  document.getElementById('err-title').textContent = msg.title;
  document.getElementById('err-host').textContent = percorso || host || '';
  document.getElementById('err-hint').textContent = msg.hint || '';

  // Dettaglio tecnico in piccolo: utile a chi cerca aiuto o segnala, rumore per gli altri.
  const detailBits = [];
  if (desc) detailBits.push(desc);
  if (code && String(code) !== (NE && NE.CRASH_CODE)) detailBits.push(`(${code})`);
  document.getElementById('err-detail').textContent = msg.blocked || msg.file || msg.controllo ? '' : detailBits.join(' ');
  if (msg.blocked) document.getElementById('page').classList.add('err-blocked');
  // La copertura di #985 non ha niente da premere: la toglie il main col verdetto.
  if (msg.controllo) document.getElementById('page').classList.add('err-controllo');
  if (msg.blocked && desc === 'categoria') document.getElementById('err-lista').textContent = 'Gestisci le categorie bloccate';
  if (msg.file) document.getElementById('page').classList.add('err-file');

  // Il titolo del documento è quello della scheda: il sito fallito, non «Nuova scheda».
  document.title = nomeFile || host || msg.title;

  const retryBtn = document.getElementById('err-retry');
  // Sul sito bloccato il bottone è «Apri comunque»: il main riconosce il salto da qui al bersaglio.
  if (msg.blocked) retryBtn.textContent = 'Apri comunque';
  // Per togliere il sito dalla lista per sempre: la scheda resta qui, e torna sul sito appena esce dalla lista.
  if (msg.blocked) document.getElementById('err-lista').hidden = false;
  // Verso un file Chromium non lascia andare: la pagina chiede sé stessa con `riprova=1` e il file lo carica il main,
  // solo nella scheda di quel file (fileDelComputer.js, riprovaDellErrore).
  let bersaglio = target;
  if (!bersaglio && file) {
    const u = new URL(window.location.href);
    u.searchParams.set('riprova', '1');
    bersaglio = u.href;
  }
  function retry() {
    if (!bersaglio) return;
    // replace(): il tentativo non lascia una voce di cronologia sopra la pagina d'errore.
    // `target` è già validato altrove: solo http/https/filo.
    try { window.location.replace(bersaglio); } catch (_) {}
  }
  if (bersaglio && !msg.controllo) {
    retryBtn.addEventListener('click', retry);
  } else {
    retryBtn.style.display = 'none';
  }

  // La chiama il main mentre Internet manca (src/main/tabs/erroreSenzaRete.js).
  if (msg.cambiaRete) {
    window.filoCambiaRete = (sta) => { document.getElementById('err-hint').textContent = sta ? msg.cambiaRete : msg.hint; };
  }

  // Errori "sei offline": appena la connessione torna, riprova da sola.
  if (msg.offline && target) {
    window.addEventListener('online', retry);
  }
})();
