// Ora, batteria, rete, Bluetooth e volume come app della griglia della home (#873, #2781): dal loro riquadro, e Bluetooth e
// Wi-Fi dalla loro app della colonna (#2396, #2400), si comandano (#874). Non legge né comanda il computer (il main), non
// sceglie le parole (src/shared/sistema.js) né il posto (dashboard-carte.js): disegna le voci senza rifare i nodi.
(function (global) {
  'use strict';

  // Le voci e i loro nomi sono quelli di src/shared/sistema.js: li prende init(), il caricamento non tocca niente.
  let ORDINE = [];
  // L'ora la sa la pagina; le altre le legge il main, e solo per loro la home tiene sveglio il lettore.
  let DAL_COMPUTER = [];
  let NOMI = {};
  // Il main legge finché qualcuno chiede: una home in vista chiede più spesso di quanto il lettore si addormenti.
  const RICHIAMO_MS = 30 * 1000;
  const ICONA_PX = 20;

  let send = null;
  let MSG = null;
  let ICONS = {};
  // Chi tiene la griglia, da avvisare quando una voce compare o sparisce; e quali voci nascoste stanno nel suo «+».
  let cambiate = null;
  let nelPiu = () => [];
  let mostrateFirma = '';
  let stato = null;
  // Senza scelta una voce si vede.
  let visibili = {};
  const voci = {};
  let box = null;
  let richiamo = null;
  let tickOra = null;
  let impostazioniLette = false;
  let svegliatoPerChat = 0;

  const Sis = () => global.SN_SISTEMA;
  const segue = () => DAL_COMPUTER.some((v) => visibili[v] !== false);
  const descrizione = () => Sis().descrivi(stato, new Date());

  function init(deps) {
    const catalogo = Sis().CATALOGO;
    ORDINE = catalogo.map((v) => v.id);
    DAL_COMPUTER = catalogo.filter((v) => v.dalComputer).map((v) => v.id);
    NOMI = Object.fromEntries(catalogo.map((v) => [v.id, v.detto]));
    send = deps.send;
    MSG = deps.MSG;
    ICONS = deps.ICONS || {};
    global.SN_VOCI_PAGINA = Array.isArray(global.SN_VOCI_PAGINA) ? global.SN_VOCI_PAGINA : [];
    if (!global.SN_VOCI_PAGINA.includes(vociMenu)) global.SN_VOCI_PAGINA.push(vociMenu);
    for (const v of ORDINE) voci[v] = creaVoce(v);
    disegna();
    // La prima richiesta aspetta le impostazioni: chi ha nascosto le tre voci non sveglia il lettore a ogni scheda.
    setTimeout(() => { if (!impostazioniLette) { impostazioniLette = true; chiedi(); precaricaElenchi(); } }, 2000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') { disegna(); chiedi({ subito: true }); precaricaElenchi(); }
      programmaRichiamo();
    });
    // Il browser se ne accorge per primo: il main rilegge subito invece di aspettare il suo giro.
    window.addEventListener('online', () => chiedi({ subito: true }));
    window.addEventListener('offline', () => chiedi({ subito: true }));
    programmaRichiamo();
    programmaOra();
    // Chi usa la home sta per mandare un turno anche senza scrivere (un suggerimento, «Riprova», «Continua»), e una
    // bozza lasciata lì parte con un Invio anche dopo una pausa lunga: finché è così il lettore resta sveglio (#1097.1).
    for (const t of ['pointermove', 'pointerdown', 'keydown', 'wheel']) document.addEventListener(t, () => scrive(), { passive: true, capture: true });
    // A tempo è un riscaldamento, non un gesto: con l'utente via da minuti il main non legge (#1302).
    setInterval(() => { if (deps.bozza && deps.bozza() && document.hasFocus()) scrive({ riscalda: true }); }, 60 * 1000);
    // Tornati alla finestra (Alt+Tab) con una bozza, il prossimo gesto è un Invio: il lettore parte adesso (#1302).
    window.addEventListener('focus', () => { if (deps.bozza && deps.bozza()) scrive({ entra: true }); });
  }

  async function chiedi({ subito = false } = {}) {
    if (!segue()) return;
    let r = null;
    try { r = await send({ type: MSG.SISTEMA_STATO, subito }); } catch (_) {}
    if (r && Array.isArray(r.pannelli)) pannelli = r.pannelli;
    if (r && r.ok && r.stato) aggiornato(r.stato);
  }

  // Chi entra nel campo della chat o ci scrive manderà presto un turno che vuole lo stato di adesso: il lettore parte
  // subito, così all'invio la lettura è pronta (#1097.1). Anche con la home che lo segue: dopo una pausa dorme.
  // `entra`: il campo ha appena preso il fuoco, cosa rara: non aspetta il passo dei tasti e non lo consuma, così il
  // primo tasto dopo un fuoco preso all'apertura della home sveglia comunque il lettore che nel frattempo dorme.
  function scrive({ entra = false, riscalda = false } = {}) {
    if (!send || document.visibilityState === 'hidden') return;
    if (!entra) {
      const adesso = Date.now();
      if (adesso - svegliatoPerChat < 20 * 1000) return;
      // Un riscaldamento a vuoto (utente assente) non consuma il passo dei gesti veri.
      if (!riscalda) svegliatoPerChat = adesso;
    }
    send({ type: MSG.SISTEMA_STATO, perChat: true, ...(riscalda ? { riscalda: true } : {}) }).catch(() => {});
  }

  function programmaRichiamo() {
    if (richiamo) clearInterval(richiamo);
    richiamo = document.visibilityState === 'hidden' ? null : setInterval(() => chiedi(), RICHIAMO_MS);
  }

  // L'ora cambia al minuto pieno, non un minuto dopo l'apertura della scheda.
  function programmaOra() {
    if (tickOra) clearTimeout(tickOra);
    const adesso = new Date();
    const mancano = (60 - adesso.getSeconds()) * 1000 - adesso.getMilliseconds() + 50;
    tickOra = setTimeout(() => { disegna(); programmaOra(); }, mancano);
  }

  function aggiornato(nuovo) {
    stato = nuovo && typeof nuovo === 'object' ? nuovo : null;
    disegna();
  }

  // Una voce del computer che ricompare si legge subito; l'ultima che sparisce lascia dormire il lettore.
  function cambiaVisibili(nuove) {
    const prima = impostazioniLette ? segue() : null;
    visibili = nuove;
    impostazioniLette = true;
    disegna();
    precaricaElenchi();
    if (prima === segue()) return;
    if (segue()) chiedi({ subito: true });
    else send({ type: MSG.SISTEMA_STATO, segue: false }).catch(() => {});
  }

  let nomiDati = '{}';
  function applicaImpostazioni(settings) {
    const prima = JSON.stringify(preferiti) + nomiDati;
    preferiti = Array.isArray(settings && settings.bluetoothPreferiti) ? settings.bluetoothPreferiti.filter((p) => typeof p === 'string' && p) : [];
<<<<<<< b9d4839d74:src/pages/dashboard/dashboard-sistema.js
    nomiDati = JSON.stringify([(settings && settings.bluetoothNomi) || {}, (settings && settings.wifiNomi) || {}]);
=======
    // Anche la scelta all'accensione (#2398): la riga ne mostra nel tasto destro le altre due.
    nomiDati = JSON.stringify([(settings && settings.bluetoothNomi) || {}, (settings && settings.bluetoothAccesiPer) || {}, (settings && settings.bluetoothAccesi) || '']);
>>>>>>> origin/main:src/pages/dashboard/dashboard-sistema.js
    cambiaVisibili(Sis().vociVisibili(settings));
    // Un preferito o un nome cambiato mentre l'elenco è aperto (anche dalla chat): l'elenco si rilegge.
    if (prima === JSON.stringify(preferiti) + nomiDati) return;
    for (const q of viste()) if (q.elenco) caricaElenco(q);
  }

  // #2395, #2400 — l'elenco ridecorato dal main (un sondaggio, un nome nuovo): diventa l'ultimo letto, e la vista
  // aperta lo ridisegna.
  function elencoArrivato(msg) {
    if (msg && msg.cosa === 'bluetooth-nuovi') { if (global.SN_DASH_BLUETOOTH) global.SN_DASH_BLUETOOTH.nuoviArrivati(msg.nuovi); return; }
    if (!msg || !['bluetooth', 'wifi'].includes(msg.cosa) || !msg.r || !msg.r.ok || !Array.isArray(msg.r.elenco)) return;
    ultimiElenchi[msg.cosa] = { r: msg.r, quando: Date.now() };
    // Le righe si rifanno solo se il dato è cambiato, e mai sotto un comando in corso: un clic non attraversa la
    // sostituzione della sua riga (patterns/un-elenco-che-si-aggiorna-non-rifa-i-pulsanti.md).
    for (const q of viste()) {
      if (cosaDi(q) !== msg.cosa || !q.elenco || !q.elencoMostrato) continue;
      if (q.firmaElenco === firmaDi(msg.r) || q.el.querySelector('.dash-sis-occupato')) continue;
      disegnaElenco(q, msg.cosa, msg.r, { aggiorno: !!q.leggendo });
    }
  }
  const cosaDi = (q) => (q.voce === 'rete' ? 'wifi' : 'bluetooth');
  const firmaDi = (r) => JSON.stringify([r.elenco, r.nuove || null]);

  // I gesti sul riquadro (#1471): per voce, come la si apre o la si trascina, e i comandi dati da qui.
  function contaGesto(campi) {
    try { Promise.resolve(send({ type: MSG.CONTATORI_EVENTO, misura: 'gesto', ...campi })).catch(() => {}); } catch (_) {}
  }
  const contaVoce = (voce, come) => contaGesto({ gesto: 'riquadro_sistema', voce, come });

  // La voce ha la forma di un'app della griglia: il disegno (l'ora, per l'orologio) e sotto il valore.
  function creaVoce(v) {
    const el = document.createElement('div');
    el.className = 'dash-altro-app dash-sis-voce';
    el.dataset.voce = v;
    el.dataset.id = v;
    el.tabIndex = 0;
    el.setAttribute('role', 'button');
    el.draggable = true;
    el.hidden = true;
    const icona = document.createElement('span');
    icona.className = 'dash-sis-icona';
    const testo = document.createElement('span');
    testo.className = 'dash-sis-testo dash-altro-nome';
    el.append(icona, testo);
    // #2396, #2400 — Bluetooth e Wi-Fi sono app: il clic dà loro la colonna; il tasto destro resta il riquadro rapido.
    const app = { bluetooth: global.SN_DASH_BLUETOOTH, rete: global.SN_DASH_WIFI }[v];
    const apriVoce = () => (app ? app.apri() : apriBox(v, el));
    el.addEventListener('click', () => { contaVoce(v, 'clic'); apriVoce(); });
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      contaVoce(v, 'tasto_destro');
      apriBox(v, el, { x: e.clientX, y: e.clientY });
    });
    el.addEventListener('keydown', (e) => {
      const menu = e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10');
      if (menu || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        contaVoce(v, 'tastiera');
        if (menu) apriBox(v, el);
        else apriVoce();
      }
    });
    // Trascinata in una chat, la voce porta la sua frase: «Batteria al 42%, in carica».
    el.addEventListener('dragstart', (e) => {
      const d = descrizione()[v];
      if (!d || !e.dataTransfer) { e.preventDefault(); return; }
      e.dataTransfer.setData('text/plain', d.copia);
      e.dataTransfer.effectAllowed = 'copy';
      global.SN_GESTI?.marca(e.dataTransfer, 'voce_sistema');
    });
    // Presa da una chat, la voce è trascinata in chat; lasciata dove nessuno la prende, un trascinamento a vuoto.
    el.addEventListener('dragend', (e) => {
      const ev = global.SN_GESTI && global.SN_GESTI.fine(e, 'voce_sistema');
      if (ev) contaGesto(ev);
      else if (global.SN_GESTI) contaVoce(v, 'trascina_in_chat');
    });
    return { el, icona, testo, chiaveIcona: null };
  }

  function svgDi(d, px = ICONA_PX) {
    const f = ICONS[d.icona];
    if (typeof f !== 'function') return '';
    return d.icona === 'battery' ? f(px, d.livello) : f(px);
  }

  const mostra = (v, d) => !!d[v] && visibili[v] !== false;

  function disegna() {
    if (!send) return;
    const d = descrizione();
    for (const v of ORDINE) {
      const x = d[v];
      const voce = voci[v];
      if (voce.el.hidden !== !mostra(v, d)) voce.el.hidden = !mostra(v, d);
      if (!mostra(v, d)) continue;
      // L'orologio è l'ora stessa; le altre voci hanno il loro disegno.
      const chiave = v === 'ora' ? `ora:${x.testo}` : x.icona ? `${x.icona}:${x.livello == null ? '' : x.livello}` : '';
      if (voce.chiaveIcona !== chiave) {
        if (v === 'ora') voce.icona.textContent = x.testo;
        else voce.icona.innerHTML = x.icona ? svgDi(x) : '';
        voce.chiaveIcona = chiave;
      }
      const nome = x.breve || x.testo || x.hover;
      if (voce.testo.textContent !== nome) voce.testo.textContent = nome;
      voce.el.title = x.hover;
      voce.el.setAttribute('aria-label', x.dettaglio.join(', '));
      voce.el.dataset.stato = x.offline ? 'offline' : x.bassa ? 'bassa' : x.spento ? 'spento' : x.leggendo ? 'leggendo' : '';
    }
    // Anche una voce nascosta che il computer smette di dire cambia la griglia: il «+» non la tiene più.
    const firma = `${stato ? 'letta' : ''}:${ORDINE.map((v) => (mostra(v, d) ? 2 : d[v] ? 1 : 0)).join('')}`;
    if (firma !== mostrateFirma) {
      mostrateFirma = firma;
      if (cambiate) cambiate();
    }
    const firmaI = JSON.stringify(interruttori());
    if (firmaI !== firmaInterruttori) {
      firmaInterruttori = firmaI;
      if (perInterruttori) perInterruttori();
    }
    for (const q of viste()) aggiornaVista(q, d);
  }

  // ── Il riquadro della voce: tasto destro, clic, Invio. Dice tutto quello che la voce sa, e la toglie ──

  function chiudiBox() {
    if (!box) return;
    if (box.misura) box.misura.disconnect();
    box.el.remove();
    box = null;
    document.removeEventListener('mousedown', fuori, true);
    document.removeEventListener('keydown', tasto, true);
    window.removeEventListener('scroll', scorre, true);
    window.removeEventListener('resize', chiudiBox);
  }
  // Il menu del tasto destro aperto su una riga del riquadro, e la conferma che chiede, non lo chiudono: la loro azione
  // ha bisogno della riga per dire com'è andata.
  function fuori(e) {
    if (!box || box.el.contains(e.target)) return;
    if (e.target && e.target.closest && e.target.closest('.sn-menu, .sn-confirm-host')) return;
    chiudiBox();
  }
  // Si chiude se scorre la pagina sotto, non se scorre il suo elenco (reti e dispositivi possono superare lo schermo) né
  // per uno scorrimento finito prima dell'apertura (#2452, #2586).
  function scorre(e) {
    if (box && !(e.target instanceof Node && box.el.contains(e.target)) && box.scorsoDopo(e)) chiudiBox();
  }
  function tasto(e) {
    if (!box) return;
    // Il campo di Rinomina usa da sé Esc, le frecce e Invio.
    if (e.target && e.target.classList && e.target.classList.contains('dash-sis-rinomina')) return;
    if (e.key === 'Escape') { e.preventDefault(); const da = box.ancora; chiudiBox(); if (da && da.isConnected) da.focus(); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    if (e.target && e.target.type === 'range') return;
    const opzioni = [...box.el.querySelectorAll('.sn-select-option:not([aria-disabled="true"]):not([hidden])')];
    if (!opzioni.length) return;
    e.preventDefault();
    const i = opzioni.indexOf(document.activeElement);
    const passo = e.key === 'ArrowDown' ? 1 : -1;
    opzioni[(i + passo + opzioni.length) % opzioni.length].focus();
  }

  function righeInfo(contenitore, d) {
    contenitore.replaceChildren(...d.dettaglio.map((r) => {
      const riga = document.createElement('div');
      riga.textContent = r;
      return riga;
    }));
  }

  // L'app della colonna resta aperta anche con la voce tolta dalla griglia: l'utente ci sta lavorando.
  function aggiornaVista(q, d) {
    const x = d[q.voce];
    if (!x || (q === box && visibili[q.voce] === false)) { if (q === box) chiudiBox(); return; }
    const testo = x.dettaglio.join('\n');
    if (q.info.dataset.testo !== testo) {
      righeInfo(q.info, x);
      q.info.dataset.testo = testo;
    }
    aggiornaComandi(q, x);
  }

  // ── I comandi nel riquadro (#874): la stessa porta dell'azione della chat, quindi lo stesso risultato ──

  // Il volume chiesto mentre un altro sta ancora partendo: vale l'ultimo, gli altri non si mettono in fila.
  let volumeVoluto = null;
  let volumeInVolo = false;

  // L'opzione, l'attesa e l'errore sono gli stessi nell'app Bluetooth della colonna: dashboard-sistema-pezzi.js.
  const P = () => global.SN_DASH_SIS_PEZZI;
  const creaOpzione = (...a) => P().creaOpzione(...a);
  const inAttesa = (...a) => P().inAttesa(...a);
  const rigaAttesa = (testo) => P().rigaAttesa(testo);
  async function comanda(richiesta) {
    let r = null;
    try { r = await send({ type: MSG.SISTEMA_COMANDA, richiesta }); } catch (_) {}
    return r && typeof r === 'object' ? r : { ok: false, frase: P().NON_RISPOSTO };
  }
  // Il riquadro a comparsa si riposiziona quando un errore lo allunga; la colonna no.
  function mostraErrore(dove, r) {
    P().mostraErrore(dove, r);
    if (box && dove && box.el.contains(dove)) posiziona(box.el, box.ancora, box.punto);
  }

  // #2396 — le viste di una voce: il riquadro a comparsa (`box`) e l'app Bluetooth nella colonna (`app`), anche insieme.
  let app = null;
  const viste = () => [box, app].filter(Boolean);
  const viva = (q) => !!q && (q === box || q === app);
  const vistaDi = (el) => viste().find((q) => q.el.contains(el)) || null;

  async function esegui(opt, richiesta, dopo) {
    const questo = vistaDi(opt) || box;
    inAttesa(opt, true);
    const r = await comanda(richiesta);
    if (r.ok && questo) contaVoce(questo.voce, 'comando_dato');
    if (!viva(questo)) return;
    inAttesa(opt, false);
    // L'annuncio del nuovo stato può arrivare mentre l'opzione aspettava: la si rietichetta adesso.
    const x = descrizione()[questo.voce];
    if (x) aggiornaComandi(questo, x);
    mostraErrore(questo.errore, r.ok ? null : r);
    if (r.ok && dopo) dopo(r);
  }

  async function chiediVolume(livello) {
    volumeVoluto = livello;
    if (volumeInVolo) return;
    volumeInVolo = true;
    const questo = box;
    if (questo && questo.cursoreRiga) questo.cursoreRiga.classList.add('dash-sis-occupato');
    while (volumeVoluto != null) {
      const n = volumeVoluto;
      volumeVoluto = null;
      const r = await comanda({ cosa: 'volume', livello: n });
      if (r.ok) contaVoce('volume', 'comando_dato');
      if (box && box === questo) mostraErrore(questo.errore, r.ok ? null : r);
      if (!r.ok) volumeVoluto = null;
    }
    volumeInVolo = false;
    if (questo && questo.cursoreRiga) questo.cursoreRiga.classList.remove('dash-sis-occupato');
  }

  // Radio accesa, spenta o null (non si sa) dalla descrizione della voce: l'unica risposta per la voce, il suo riquadro
  // e l'interruttore delle Impostazioni rapide (#1696.1). Collegati al Wi-Fi vuol dire acceso, anche da rileggere.
  function radioAccesa(voce, x) {
    if (!x) return null;
    if (voce === 'bluetooth') return x.ignoto ? null : !x.spento;
    if (x.wifi === true || (x.wifi == null && x.icona === 'wifi')) return true;
    return x.wifi === false ? false : null;
  }

  function etichettaRadioWifi(x) {
    const acceso = radioAccesa('rete', x);
    if (acceso === true) return 'Spegni il Wi-Fi';
    if (acceso === false || x.offline) return 'Accendi il Wi-Fi';
    return null;
  }

  // L'elenco è una foto della radio: accesa o spenta da qui, dalla chat o dal sistema, si rilegge. Una radio di cui
  // il main non sa ancora lo stato (`ignoto`) non cambia la foto: la lettura dell'elenco è proprio quella che lo dice.
  const firmaRadio = (voce, x) => (voce === 'bluetooth' ? (x && x.ignoto ? null : String(!!(x && x.spento))) : String(x ? x.wifi : null));
  const elencoDaLeggere = (voce, x) => voce === 'bluetooth' || !!etichettaRadioWifi(x);

  // #2394 — l'ultimo elenco letto, per cosa: si mostra subito all'apertura del riquadro mentre arriva quello nuovo, e
  // si legge già quando la home si apre, prima del clic.
  const ultimiElenchi = { bluetooth: null, wifi: null };
  const ELENCO_FRESCO_MS = 60 * 1000;
  function leggiElenco(cosa, { precarica = false } = {}) {
    const p = comanda({ cosa, elenca: true, ...(precarica ? { precarica: true } : {}) });
    p.then((r) => { if (r && r.ok && Array.isArray(r.elenco)) ultimiElenchi[cosa] = { r, quando: Date.now() }; });
    return p;
  }
  // Abbinati e reti in vista, dove leggerli non chiede permessi: lo decide il main (su Windows le reti vogliono la
  // posizione, patterns/il-computer-si-legge-senza-permessi-e-finche-serve.md).
  function precaricaElenchi() {
    if (document.visibilityState === 'hidden') return;
    for (const [cosa, voce] of [['bluetooth', 'bluetooth'], ['wifi', 'rete']]) {
      const u = ultimiElenchi[cosa];
      if (visibili[voce] !== false && (!u || Date.now() - u.quando > ELENCO_FRESCO_MS)) leggiElenco(cosa, { precarica: true }).catch(() => {});
    }
  }

  // #2396 — i nuovi dell'app Bluetooth (`inserto`, un nodo dell'app) stanno sotto i conosciuti in vista e sopra «Non in
  // vista»: anche mentre l'elenco si legge o non arriva.
  function conInserto(q) {
    if (q.inserto && q.inserto.parentNode !== q.elenco) q.elenco.appendChild(q.inserto);
  }
  // #2400 — il ridisegno stacca e rimette l'inserto: un campo in cui si scrive (password del Wi-Fi, codice del
  // Bluetooth) perderebbe il fuoco, e i tasti dopo finirebbero nella chat. Ogni ridisegno dell'elenco passa da qui.
  function rifaiElenco(q, disegna) {
    const c = q.inserto && q.inserto.contains(document.activeElement) ? document.activeElement : null;
    const sel = c && typeof c.selectionStart === 'number' ? [c.selectionStart, c.selectionEnd] : null;
    try { disegna(); } finally {
      if (c && c.isConnected && document.activeElement !== c) { c.focus({ preventScroll: true }); if (sel) c.setSelectionRange(...sel); }
    }
  }

  // Gli elenchi (dispositivi abbinati, reti conosciute) si chiedono all'apertura: il primo che l'utente cerca è lì.
  // `daCapo`: la radio è cambiata, l'elenco mostrato non vale più (un «Scollega» con la radio spenta).
  async function caricaElenco(questo, { daCapo = false } = {}) {
    const cosa = questo.voce === 'rete' ? 'wifi' : 'bluetooth';
    const firma = firmaRadio(questo.voce, descrizione()[questo.voce]);
    if (firma !== null) questo.firma = firma;
    if (daCapo) { questo.elencoMostrato = false; ultimiElenchi[cosa] = null; }
    // Le letture non aspettano i comandi e possono incrociarsi: vale l'ultima chiesta, non quella che arriva per ultima.
    const giro = (questo.letture = (questo.letture || 0) + 1);
    const lista = questo.elenco;
    const prima = ultimiElenchi[cosa];
    if (prima && !questo.elencoMostrato) disegnaElenco(questo, cosa, prima.r, { aggiorno: true });
    else if (!questo.elencoMostrato) {
      rifaiElenco(questo, () => {
        lista.replaceChildren(rigaAttesa(cosa === 'wifi' ? 'Leggo le reti…' : 'Leggo i dispositivi abbinati…'));
        conInserto(questo);
      });
    } else {
      const segno = lista.querySelector('.dash-sis-aggiorno');
      if (segno) segno.hidden = false;
    }
    questo.leggendo = true;
    const r = await leggiElenco(cosa);
    if (questo.letture === giro) questo.leggendo = false;
    if (!viva(questo) || questo.letture !== giro) return;
    if (!r.ok) {
      questo.elencoMostrato = false;
      rifaiElenco(questo, () => {
        lista.replaceChildren();
        const err = document.createElement('div');
        err.className = 'dash-sis-errore';
        lista.appendChild(err);
        mostraErrore(err, r);
        lista.appendChild(creaOpzione('Rileggi l\'elenco', () => caricaElenco(questo)));
        conInserto(questo);
      });
      return;
    }
    disegnaElenco(questo, cosa, r);
  }

  // `aggiorno`: è l'elenco di prima, mostrato mentre arriva quello nuovo. Un nome in corso di modifica non si perde: il
  // disegno aspetta che finisca.
  function disegnaElenco(questo, cosa, r, { aggiorno = false } = {}) {
    if (questo.rinominando) { questo.daRidisegnare = { cosa, r, aggiorno }; return; }
    rifaiElenco(questo, () => disegnaElencoOra(questo, cosa, r, aggiorno));
  }
  function disegnaElencoOra(questo, cosa, r, aggiorno) {
    const lista = questo.elenco;
    const voci = Array.isArray(r.elenco) ? r.elenco : [];
    lista.replaceChildren();
    const titolo = document.createElement('div');
    titolo.className = 'dash-sis-titolo';
    titolo.textContent = voci.length
      ? (cosa === 'wifi' ? 'Reti conosciute' : 'Dispositivi abbinati')
      : (cosa === 'wifi' ? 'Il computer non conosce nessuna rete Wi-Fi' : 'Nessun dispositivo abbinato');
    const segno = document.createElement('span');
    segno.className = 'dash-sis-rotella dash-sis-aggiorno';
    segno.setAttribute('aria-hidden', 'true');
    segno.title = 'Aggiorno';
    segno.hidden = !aggiorno;
    titolo.appendChild(segno);
    lista.appendChild(titolo);
    disegnaGruppi(questo, lista, voci, cosa);
    // Il sistema ha smesso di rispondere a metà: quello che c'è è vero, ma può mancare qualcosa.
    if (r.parziale && !aggiorno) {
      const nota = document.createElement('div');
      nota.className = 'dash-sis-errore dash-sis-parziale';
      nota.textContent = cosa === 'wifi'
        ? 'Il sistema non ha finito di leggere le reti in tempo: ne può mancare qualcuna.'
        : 'Il sistema non ha finito di leggere i dispositivi in tempo: ne può mancare qualcuno.';
      lista.appendChild(nota);
      lista.appendChild(creaOpzione('Rileggi l\'elenco', () => caricaElenco(questo)));
    }
    questo.elencoMostrato = true;
    questo.firmaElenco = firmaDi(r);
    // #2400 — le reti nuove in vista le disegna l'app Wi-Fi, nel suo inserto.
    if (questo.conElenco) questo.conElenco(r, { aggiorno, questo });
  }

  // Le righe delle reti (#2400) sono di dashboard-wifi.js, nel riquadro come nell'app.
  const voceElenco = (questo, cosa, v) => (cosa === 'wifi' ? global.SN_DASH_WIFI.riga(questo, v) : rigaDispositivo(questo, v));

  // ── Le righe dei dispositivi (#2395): la riga è il dispositivo, il clic lo collega o lo scollega ──
  // L'ordine, i gruppi, il nome mostrato e l'icona li decide il main (dispositiviVicini.js): qui si disegnano.
  const GRUPPI = [['altri', 'Altri'], ['lontani', 'Non in vista']];
  const etichettaGruppo = (g, etichetta, cosa) => (cosa === 'wifi' && g === 'altri' ? 'Altre reti conosciute' : etichetta);
  const nomeDi = (v) => (typeof v.mostrato === 'string' && v.mostrato.trim() ? v.mostrato : v.nome);
  function iconaDispositivo(v) {
    const k = typeof v.icona === 'string' && v.icona ? `disp${v.icona[0].toUpperCase()}${v.icona.slice(1)}` : '';
    const f = ICONS[k] || ICONS.dispAltro || ICONS.bluetooth;
    return typeof f === 'function' ? f(18) : '';
  }

  // Bluetooth e Wi-Fi (#2395, #2400): i primi, poi «Altri» e «Non in vista» chiusi; fra i due, i nuovi dell'app.
  function disegnaGruppi(questo, lista, voci, cosa) {
    questo.aperti = questo.aperti || {};
    const spiega = (g) => (g === 'lontani'
      ? (cosa === 'wifi' ? 'Le reti salvate che il computer adesso non vede' : 'I dispositivi abbinati che Filo adesso non trova')
      : cosa === 'wifi' ? 'Le altre reti salvate in vista' : 'Gli altri dispositivi in vista');
    // Senza gruppo (l'ordine non è arrivato) tutti sono «primi»: meglio un elenco lungo che uno nascosto.
    for (const v of voci.filter((x) => !x.gruppo || x.gruppo === 'primi')) lista.appendChild(voceElenco(questo, cosa, v));
    for (const [g, etichetta] of GRUPPI) {
      if (g === 'lontani') conInserto(questo);
      const dentro = voci.filter((x) => x.gruppo === g);
      if (!dentro.length) continue;
      const aperto = !!questo.aperti[g];
      const testa = creaOpzione('', () => {
        questo.aperti[g] = !questo.aperti[g];
        const ora = !!questo.aperti[g];
        testa.setAttribute('aria-expanded', String(ora));
        for (const r of righe) r.hidden = !ora;
        testa.title = ora ? 'Chiudi' : spiega(g);
      }, 'dash-sis-gruppo');
      testa.dataset.gruppo = g;
      testa.setAttribute('aria-expanded', String(aperto));
      testa.title = aperto ? 'Chiudi' : spiega(g);
      const freccia = document.createElement('span');
      freccia.className = 'dash-sis-freccia';
      freccia.setAttribute('aria-hidden', 'true');
      const quanti = document.createElement('span');
      quanti.className = 'dash-sis-quanti';
      quanti.textContent = String(dentro.length);
      testa.append(freccia, document.createTextNode(etichettaGruppo(g, etichetta, cosa)), quanti);
      lista.appendChild(testa);
      const righe = dentro.map((v) => {
        const riga = voceElenco(questo, cosa, v);
        riga.hidden = !aperto;
        lista.appendChild(riga);
        return riga;
      });
    }
    conInserto(questo);
  }

  function rigaDispositivo(questo, v) {
    // Col Bluetooth spento niente è collegato, anche se la lettura è arrivata un attimo prima che si spegnesse.
    const collegato = v.collegato === true && !(questo.ultimo && questo.ultimo.spento);
    const nome = nomeDi(v);
    const opt = creaOpzione('', (o) => esegui(o, { cosa: 'bluetooth', dispositivo: v.nome, indirizzo: v.indirizzo, collega: !collegato }, () => caricaElenco(questo)), 'dash-sis-disp');
    const ico = document.createElement('span');
    ico.className = 'dash-sis-disp-icona';
    ico.innerHTML = iconaDispositivo(v);
    const testo = document.createElement('span');
    testo.className = 'dash-sis-disp-testo';
    const n = document.createElement('span');
    n.className = 'dash-sis-disp-nome';
    n.textContent = nome;
    testo.appendChild(n);
    if (nome !== v.nome) {
      const vero = document.createElement('span');
      vero.className = 'dash-sis-disp-vero';
      vero.textContent = v.nome;
      testo.appendChild(vero);
    }
    opt.append(ico, testo);
    opt.dataset.indirizzo = v.indirizzo || '';
    opt.dataset.collegato = collegato ? '1' : '0';
    opt.dataset.icona = v.icona || '';
    opt.setAttribute('aria-label', `${nome}${nome !== v.nome ? ` (${v.nome})` : ''}${collegato ? ', collegato' : ''}`);
    // L'hover dice cosa fa il clic, e i nomi interi che la riga può tagliare.
    opt.title = `${collegato ? 'Scollega' : 'Collega'} «${nome}»${nome !== v.nome ? `\n${v.nome}` : ''}`;
    if (collegato) opt.classList.add('dash-sis-attuale');
    if (v.preferito === true || preferito(v)) opt.classList.add('dash-sis-preferito');
    opt._riga = { cosa: 'bluetooth', v, questo, collegato };
    trascinabile(opt, () => `${nome}${nome !== v.nome ? ` (${v.nome})` : ''}${collegato ? ', collegato' : ''}`);
    if (questo.decoraRiga) questo.decoraRiga(opt);
    return opt;
  }

  // #2396 — una riga di dispositivo trascinata in una chat porta il suo nome e lo stato, come la voce della griglia.
  function trascinabile(opt, frase) {
    opt.draggable = true;
    opt.addEventListener('dragstart', (e) => {
      if (!e.dataTransfer || opt.querySelector('.dash-sis-rinomina')) { e.preventDefault(); return; }
      e.dataTransfer.setData('text/plain', frase());
      e.dataTransfer.effectAllowed = 'copy';
      global.SN_GESTI?.marca(e.dataTransfer, 'voce_sistema');
    });
    opt.addEventListener('dragend', (e) => {
      const ev = global.SN_GESTI && global.SN_GESTI.fine(e, 'voce_sistema');
      if (ev) contaGesto(ev);
    });
  }

  // «Rinomina…» dal tasto destro: il nome diventa un campo nella riga. Invio o uscire dal campo salvano, Esc lascia com'era;
  // vuoto ridà il nome scelto da Filo. Il nome vero resta sotto.
  function rinomina(opt) {
    const { v, questo } = opt._riga;
    const n = opt.querySelector('.dash-sis-disp-nome');
    if (!n || !opt.isConnected || questo.rinominando) return;
    questo.rinominando = true;
    const campo = document.createElement('input');
    campo.type = 'text';
    campo.className = 'dash-sis-rinomina';
    campo.value = nomeDi(v);
    campo.maxLength = global.SN_CONST.NOME_DISPOSITIVO_MAX;
    campo.setAttribute('aria-label', `Nuovo nome per ${v.nome}`);
    campo.placeholder = v.nome;
    n.replaceWith(campo);
    let finito = false;
    const fine = async (salva) => {
      if (finito) return;
      finito = true;
      const nuovo = campo.value.replace(/\s+/g, ' ').trim();
      const cambia = salva && nuovo !== nomeDi(v);
      if (cambia) {
        n.textContent = nuovo || v.nome;
        campo.replaceWith(n);
        inAttesa(opt, true);
        const r = await comanda(richiestaDi(opt, { rinomina: nuovo }));
        inAttesa(opt, false);
        questo.rinominando = false;
        if (viva(questo)) {
          mostraErrore(questo.errore, r.ok ? null : r);
          if (r.ok) contaVoce(questo.voce, 'comando_dato');
          caricaElenco(questo);
        }
        return;
      }
      if (campo.isConnected) campo.replaceWith(n);
      questo.rinominando = false;
      const dopo = questo.daRidisegnare;
      questo.daRidisegnare = null;
      if (dopo && viva(questo)) disegnaElenco(questo, dopo.cosa, dopo.r, { aggiorno: dopo.aggiorno });
    };
    // Il campo è dentro la riga: i suoi tasti e clic non la collegano.
    campo.addEventListener('click', (e) => e.stopPropagation());
    campo.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); fine(true); }
      else if (e.key === 'Escape') { e.preventDefault(); fine(false); opt.focus(); }
    });
    campo.addEventListener('blur', () => fine(true));
    campo.focus();
    campo.select();
  }

  // ── I preferiti e il tasto destro sulle righe del riquadro (#2096) ──
  // I preferiti sono un'impostazione (bluetoothPreferiti, scritta dal main): la pagina li legge per metterli in cima.
  let preferiti = [];
  let pannelli = [];
  const preferito = (v) => !!v && preferiti.includes(v.indirizzo);
  const iconaMenu = (nome) => (typeof ICONS[nome] === 'function' ? ICONS[nome](16) : '');
  const voceMenu = (label, nomeIcona, fai) => ({ type: 'item', icon: iconaMenu(nomeIcona), label, onClick: () => { Promise.resolve(fai()).catch(() => {}); } });
  const apriPannello = (pannello) => send({ type: MSG.SISTEMA_APRI_IMPOSTAZIONI, pannello }).catch(() => {});

  async function copiaNome(nome) {
    try { await navigator.clipboard.writeText(nome); } catch (_) {}
  }
  // Il comando su una riga: il dispositivo col suo indirizzo, la rete col suo nome vero.
  const richiestaDi = (opt, resto) => {
    const { cosa, v } = opt._riga;
    return cosa === 'bluetooth' ? { cosa, dispositivo: v.nome, indirizzo: v.indirizzo, ...resto } : { cosa, rete: v.nome, ...resto };
  };
  // Un comando dato dal menu di una riga: la riga mostra l'attesa, il riquadro l'errore, e l'elenco si rilegge.
  async function dallaRiga(opt, richiesta) {
    const q = opt._riga && opt._riga.questo;
    if (q && viva(q) && opt.isConnected) return esegui(opt, richiesta, () => caricaElenco(q));
    const r = await comanda(richiesta);
    const dove = viva(q) ? q : box || app;
    if (!r.ok && dove && dove.errore) mostraErrore(dove.errore, r);
    return r;
  }
  async function dimentica(opt) {
    const { cosa, v } = opt._riga;
    const C = global.SN_CONFIRM_UI;
    const bt = cosa === 'bluetooth';
    // Col nome della riga, che distingue due omonimi; il nome vero accanto, quello che il sistema mostrerà.
    const detto = nomeDi(v);
    const chi = detto !== v.nome ? `${detto} (${v.nome})` : v.nome;
    const ok = C ? await C.confirm({
      title: bt ? 'Dimenticare il dispositivo?' : 'Dimenticare la rete?',
      parti: [bt ? 'Il computer dimentica' : 'Il computer dimentica la rete', { citazione: chi },
        bt ? 'Per usarlo di nuovo andrà riabbinato, col dispositivo pronto ad abbinarsi.' : 'Per ricollegarti servirà di nuovo la password.'],
      text: bt ? `Il computer dimentica «${chi}». Per usarlo di nuovo andrà riabbinato, col dispositivo pronto ad abbinarsi.`
        : `Il computer dimentica la rete «${chi}». Per ricollegarti servirà di nuovo la password.`,
      okLabel: 'Dimentica',
    }) : false;
    if (!ok) return null;
    return dallaRiga(opt, richiestaDi(opt, { dimentica: true }));
  }

  const ACCENSIONI = [['collega', 'Quando si accende: collegalo', 'check'], ['chiedi', 'Quando si accende: chiedi', 'bell'],
    ['niente', 'Quando si accende: niente', 'blocked']];
  function vociRiga(opt) {
    const { cosa, v, collegato } = opt._riga;
    const out = [];
    const bt = cosa === 'bluetooth';
    if (bt) {
      out.push(voceMenu(collegato ? 'Scollega' : 'Collega', 'bluetooth', () => dallaRiga(opt, richiestaDi(opt, { collega: !collegato }))));
      const fra = preferito(v);
<<<<<<< b9d4839d74:src/pages/dashboard/dashboard-sistema.js
      out.push(voceMenu(fra ? 'Togli dai preferiti' : 'Metti fra i preferiti', 'pin', () => dallaRiga(opt, richiestaDi(opt, { preferito: !fra }))));
    } else if (!collegato) {
      // #2400 — una rete nuova la collega l'app (la password, la pagina d'accesso).
      out.push(voceMenu('Collegati', 'wifi', () => (opt._collega ? opt._collega() : dallaRiga(opt, richiestaDi(opt, {})))));
=======
      out.push(voceMenu(fra ? 'Togli dai preferiti' : 'Metti fra i preferiti', 'pin',
        () => dallaRiga(opt, { cosa, dispositivo: v.nome, indirizzo: v.indirizzo, preferito: !fra })));
      out.push(voceMenu('Rinomina…', 'rename', () => rinomina(opt)));
      if (v.nomeDato) out.push(voceMenu('Togli il nome dato', 'undo', () => dallaRiga(opt, { cosa, dispositivo: v.nome, indirizzo: v.indirizzo, rinomina: '' })));
      // #2398 — cosa fa Filo quando si accende: le due scelte che non valgono adesso (solo cuffie, casse e impianti).
      for (const [scelta, label, ic] of ACCENSIONI) {
        if (v.accensione && v.accensione !== scelta) out.push(voceMenu(label, ic, () => dallaRiga(opt, { cosa, dispositivo: v.nome, indirizzo: v.indirizzo, accensione: scelta })));
      }
      out.push(voceMenu('Dimentica…', 'trash', () => dimentica(opt)));
      out.push(voceMenu('Copia il nome', 'copy', () => copiaNome(nomeDi(v))));
      if (pannelli.includes('bluetooth')) out.push(voceMenu('Impostazioni Bluetooth del sistema', 'options', () => apriPannello('bluetooth')));
      return out;
>>>>>>> origin/main:src/pages/dashboard/dashboard-sistema.js
    }
    out.push(voceMenu('Rinomina…', 'rename', () => rinomina(opt)));
    if (v.nomeDato) out.push(voceMenu('Togli il nome dato', 'undo', () => dallaRiga(opt, richiestaDi(opt, { rinomina: '' }))));
    if (!v.nuova) out.push(voceMenu(bt ? 'Dimentica…' : 'Dimentica la rete…', 'trash', () => dimentica(opt)));
    out.push(voceMenu('Copia il nome', 'copy', () => copiaNome(bt ? nomeDi(v) : v.nome)));
    const pannello = bt ? 'bluetooth' : 'wifi';
    if (pannelli.includes(pannello)) out.push(voceMenu(bt ? 'Impostazioni Bluetooth del sistema' : 'Impostazioni Wi-Fi del sistema', 'options', () => apriPannello(pannello)));
    return out;
  }

  // Il volume e gli interruttori del riquadro: valori pronti, muto, e il pannello del sistema.
  function vociComandi(q, el) {
    if (q.voce === 'volume') {
      const muto = !!(q.ultimo && q.ultimo.muto);
      const out = [0, 25, 50, 100].map((n) => voceMenu(`Volume ${Sis().alPercento(n)}`, n ? 'volume' : 'volumeMute', () => chiediVolume(n)));
      out.push(voceMenu(muto ? 'Togli il muto' : 'Metti muto', muto ? 'volume' : 'volumeMute', () => esegui(q.muto, { cosa: 'volume', muto: !muto })));
      if (pannelli.includes('audio')) out.push(voceMenu('Impostazioni audio del sistema', 'options', () => apriPannello('audio')));
      return out;
    }
    if (!q.radio || !q.radio.contains(el)) return [];
    const wifi = q.voce === 'rete';
    const out = [];
    if (!q.radio.hidden && q.radio.textContent) out.push(voceMenu(q.radio.textContent, wifi ? 'wifi' : 'bluetooth', () => q.radio.click()));
    if (pannelli.includes(wifi ? 'wifi' : 'bluetooth')) {
      out.push(voceMenu(wifi ? 'Impostazioni Wi-Fi del sistema' : 'Impostazioni Bluetooth del sistema', 'options', () => apriPannello(wifi ? 'wifi' : 'bluetooth')));
    }
    return out;
  }

  // Letto da src/content/content.js: le voci del tasto destro sulle righe del riquadro aperto.
  // Una riga di sistema nella chat (dashboard-attivita.js, segnaSistema): il riquadro della sua voce, e il comando che
  // la disfa dove c'è. I preferiti no: sono un'impostazione, e il filo ha già il suo Annulla per quel cambio.
  const FRASI_ANNULLA = (a) => (a.livello != null ? `Rimetti il volume ${Sis().alPercento(a.livello)}`
    : a.dimentica ? 'Dimentica il dispositivo'
    : a.collega != null ? (a.collega ? 'Ricollega' : 'Scollega')
        : a.acceso != null ? `${a.acceso ? 'Riaccendi' : 'Rispegni'} ${a.cosa === 'wifi' ? 'il Wi-Fi' : 'il Bluetooth'}` : 'Annulla');
  function vociRigaChat(riga) {
    const s = riga._sistema;
    const out = [voceMenu('Apri il riquadro di sistema', s.voce === 'rete' ? 'wifi' : s.voce, () => apri(s.voce))];
    if (s.annulla) {
      out.push(voceMenu(`Annulla · ${FRASI_ANNULLA(s.annulla)}`, 'undo', async () => {
        const r = await comanda(s.annulla);
        if (r.ok) s.annulla = null;
        else apri(s.voce, r);
      }));
    }
    return out;
  }
  // Il riquadro di una voce aperto da fuori (una riga della chat); `errore`, se c'è, lo dice subito.
  function apri(v, errore = null) {
    const x = voci[v];
    if (!x) return;
    apriBox(v, x.el);
    if (errore && box && box.errore) mostraErrore(box.errore, errore);
  }

  function vociMenu(target) {
    const el = target && target.nodeType === 1 ? target : (target && target.parentElement) || null;
    const rigaChat = el && el.closest('.dash-activity-row');
    if (rigaChat && rigaChat._sistema) return vociRigaChat(rigaChat);
    const q = el && vistaDi(el);
    if (!q) return [];
    const opt = el.closest('.sn-select-option');
    if (opt && opt._riga) return vociRiga(opt);
    if (q.comandi && q.comandi.contains(el)) return vociComandi(q, el);
    return [];
  }

  function creaComandi(questo, x) {
    const v = questo.voce;
    if (v !== 'volume' && v !== 'bluetooth' && v !== 'rete') return null;
    const wrap = document.createElement('div');
    wrap.className = 'dash-sis-comandi';
    if (v === 'volume') {
      const riga = document.createElement('div');
      riga.className = 'dash-sis-cursore';
      const ico = document.createElement('span');
      ico.className = 'dash-sis-icona';
      const cursore = document.createElement('input');
      cursore.type = 'range';
      cursore.min = '0';
      cursore.max = '100';
      cursore.step = '1';
      cursore.setAttribute('aria-label', 'Volume del computer');
      const valore = document.createElement('span');
      valore.className = 'dash-sis-valore';
      cursore.addEventListener('input', () => { valore.textContent = `${cursore.value}%`; });
      cursore.addEventListener('change', () => chiediVolume(Number(cursore.value)));
      riga.append(ico, cursore, valore);
      const muto = creaOpzione('', (o) => esegui(o, { cosa: 'volume', muto: !(questo.ultimo && questo.ultimo.muto) }));
      wrap.append(riga, muto);
      Object.assign(questo, { cursore, valore, muto, icoVolume: ico, cursoreRiga: riga });
    } else {
      const radio = creaOpzione('', (o) => {
        const x2 = questo.ultimo || {};
        const acceso = v === 'rete' ? (o.dataset.accendi === '1') : radioAccesa('bluetooth', x2) !== true;
        esegui(o, { cosa: v === 'rete' ? 'wifi' : 'bluetooth', acceso });
      });
      wrap.appendChild(radio);
      const lista = document.createElement('div');
      lista.className = 'dash-sis-elenco';
      wrap.appendChild(lista);
      Object.assign(questo, { radio, elenco: lista });
    }
    const errore = document.createElement('div');
    errore.className = 'dash-sis-errore';
    errore.hidden = true;
    wrap.appendChild(errore);
    questo.errore = errore;
    return wrap;
  }

  function aggiornaComandi(q, x) {
    if (!q || !q.comandi) return;
    q.ultimo = x;
    if (q.voce === 'volume') {
      const fermo = !volumeInVolo && volumeVoluto == null && document.activeElement !== q.cursore;
      if (fermo) {
        q.cursore.value = String(Math.min(100, x.livello));
        q.valore.textContent = `${x.livello}%`;
      }
      q.icoVolume.innerHTML = svgDi(x, 14);
      if (!q.muto.classList.contains('dash-sis-occupato')) q.muto.textContent = x.muto ? 'Togli il muto' : 'Metti muto';
      return;
    }
    const firma = firmaRadio(q.voce, x);
    if (firma !== null && q.firma !== undefined && q.firma !== firma && elencoDaLeggere(q.voce, x)) {
      caricaElenco(q, { daCapo: true });
      if (q.radioCambiata) q.radioCambiata(radioAccesa(q.voce, x));
    } else if (firma !== null && q.firma === undefined && q.letture) q.firma = firma;
    if (q.radio.classList.contains('dash-sis-occupato')) return;
    if (q.voce === 'bluetooth') {
      // Mentre rilegge, nessun interruttore: quale dei due lo dice la lettura che arriva. Se il sistema non sa dire se è
      // acceso, «Accendi» (su una radio già accesa non cambia niente).
      q.radio.hidden = !!x.leggendo;
      q.radio.textContent = radioAccesa('bluetooth', x) === true ? 'Spegni il Bluetooth' : 'Accendi il Bluetooth';
      return;
    }
    const etichetta = etichettaRadioWifi(x);
    q.radio.hidden = !etichetta;
    if (etichetta) {
      q.radio.textContent = etichetta;
      q.radio.dataset.accendi = etichetta === 'Accendi il Wi-Fi' ? '1' : '0';
    }
  }

  // #2396, #2400 — le app Bluetooth e Wi-Fi della colonna: le stesse parti del riquadro (stato, interruttore, elenco,
  // errore) montate in `host`, senza «Nascondi» e senza posizione. `estra`: { voce, inserto, decoraRiga, radioCambiata,
  // conElenco } dell'app.
  function vistaInColonna(host, estra = {}) {
    lasciaColonna();
    const voce = estra.voce || 'bluetooth';
    const x = descrizione()[voce] || { dettaglio: [voce === 'rete' ? 'Wi-Fi' : 'Bluetooth'] };
    const el = document.createElement('div');
    el.className = 'dash-sis-box dash-bt-vista';
    el.dataset.voce = voce;
    const info = document.createElement('div');
    info.className = 'dash-sis-info';
    righeInfo(info, x);
    info.dataset.testo = x.dettaglio.join('\n');
    const q = { el, info, inColonna: true, ...estra, voce };
    const comandi = creaComandi(q, x);
    el.append(info, comandi);
    q.comandi = comandi;
    host.appendChild(el);
    app = q;
    // Senza una lettura della radio nessun interruttore: quale dei due lo dirà la prima lettura.
    if (descrizione()[voce]) aggiornaComandi(q, x);
    else q.radio.hidden = true;
    caricaElenco(q);
    return q;
  }
  function lasciaColonna() {
    if (!app) return;
    app.el.remove();
    app = null;
  }

  function imposta(voce, mostra) {
    cambiaVisibili({ ...visibili, [voce]: mostra });
    send({ type: MSG.UPDATE_SETTINGS, settings: { homeSistema: { [voce]: mostra } } }).catch(() => {});
  }

  function apriBox(v, ancora, punto) {
    chiudiBox();
    const d = descrizione();
    const x = d[v];
    if (!x) return;
    const el = document.createElement('div');
    el.className = 'sn-select-pop dash-sis-box';
    el.setAttribute('role', 'menu');
    el.dataset.voce = v;
    const info = document.createElement('div');
    info.className = 'dash-sis-info';
    righeInfo(info, x);
    info.dataset.testo = x.dettaglio.join('\n');
    el.appendChild(info);
    const a = punto || (() => { const r = ancora.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })();
    const scorsoDopo = window.SN_MENU?.fotoDelloScorrimento?.(a.x, a.y) || (() => true);
    const questo = { el, info, voce: v, ancora, punto, scorsoDopo };
    const comandi = creaComandi(questo, x);
    if (comandi) { el.appendChild(comandi); questo.comandi = comandi; }
    // #2394 — niente «Copia» del riquadro: la frase la porta chi trascina la voce in chat, il nome lo copia il tasto destro.
    const azioni = [[`Nascondi ${NOMI[v]}`, () => { chiudiBox(); imposta(v, false); }]];
    for (const altra of nelPiu()) {
      if (altra !== v) azioni.push([`Mostra ${NOMI[altra]}`, () => { chiudiBox(); imposta(altra, true); }]);
    }
    const altre = document.createElement('div');
    altre.className = 'dash-sis-altre';
    for (const [etichetta, fn] of azioni) altre.appendChild(creaOpzione(etichetta, fn));
    el.appendChild(altre);
    document.body.appendChild(el);
    box = questo;
    aggiornaComandi(questo, x);
    posiziona(el, ancora, punto);
    if (questo.elenco && elencoDaLeggere(v, x)) caricaElenco(questo);
    // L'attesa, l'elenco, un errore cambiano l'altezza: il riquadro resta ancorato e non copre la voce (un clic lì
    // finiva su «Nascondi»).
    questo.misura = new ResizeObserver(() => { if (box === questo) posiziona(el, ancora, punto); });
    questo.misura.observe(el);
    // Esc e il clic fuori valgono dal primo istante: rimandati, un Esc subito dopo l'apertura andava perso (#1223).
    document.addEventListener('mousedown', fuori, true);
    document.addEventListener('keydown', tasto, true);
    setTimeout(() => {
      if (box !== questo) return;
      window.addEventListener('scroll', scorre, true);
      window.addEventListener('resize', chiudiBox);
    }, 0);
  }

  const posiziona = (el, ancora, punto) => P().posiziona(el, ancora, punto);

  // ── Bluetooth, Wi-Fi e muto come interruttori delle Impostazioni rapide (#874.3) ──
  // Lo stato è quello delle voci (radioAccesa), il comando passa dalla porta dei riquadri e della chat. `acceso: null`:
  // non si sa. Una radio che il computer non ha non compare; senza la voce della rete vale la lettura della radio.
  let firmaInterruttori = '';
  let perInterruttori = null;
  const inVolo = new Set();
  function interruttori() {
    if (!stato) return [];
    const d = descrizione();
    const fuori = [];
    if (d.bluetooth) fuori.push({ cosa: 'bluetooth', acceso: radioAccesa('bluetooth', d.bluetooth) });
    if (stato.wifi) {
      const letta = (stato.vecchio || []).includes('wifi') || typeof stato.wifi.acceso !== 'boolean' ? null : stato.wifi.acceso;
      fuori.push({ cosa: 'wifi', acceso: d.rete ? radioAccesa('rete', d.rete) : letta });
    }
    if (d.volume) fuori.push({ cosa: 'muto', acceso: d.volume.muto === true });
    return fuori.map((x) => ({ ...x, inVolo: inVolo.has(x.cosa) }));
  }
  async function commuta(cosa) {
    const x = interruttori().find((i) => i.cosa === cosa);
    if (!x || x.inVolo) return null;
    const richiesta = cosa === 'muto' ? { cosa: 'volume', muto: !x.acceso } : { cosa, acceso: x.acceso !== true };
    inVolo.add(cosa);
    disegna();
    const r = await comanda(richiesta);
    inVolo.delete(cosa);
    disegna();
    // Un rifiuto non è muto: la frase del main, e dove si rimedia.
    if (!r.ok) {
      try { global.SN_POPUP?.showToast?.([r.frase || NON_RISPOSTO, r.dove].filter(Boolean).join(' ')); } catch (_) {}
    }
    return r;
  }

  // Per la griglia: il nodo di ogni voce (resta lo stesso, la griglia lo sposta nel suo posto), quali si vedono, quali
  // dice il computer (`letta`: c'è una lettura) e quali tiene l'utente. Quali nascoste stanno nel «+» lo dice la griglia.
  global.SN_DASH_SISTEMA = {
    interruttori, commuta,
    quandoInterruttori: (fn) => { perInterruttori = fn; },
    init, aggiornato, applicaImpostazioni, elencoArrivato, chiudiBox, scrive, apri, imposta,
    voce: (v) => (voci[v] ? voci[v].el : null),
    mostrata: (v) => ORDINE.includes(v) && mostra(v, descrizione()),
    letta: () => !!stato,
    dice: (v) => !!descrizione()[v],
    visibili: () => ({ ...visibili }),
    quandoCambia: (fn, piu) => { cambiate = fn; if (piu) nelPiu = piu; },
    // #2396, #2400 — per le app Bluetooth e Wi-Fi della colonna (dashboard-bluetooth.js, dashboard-wifi.js).
    vistaInColonna, lasciaColonna, vociRiga, iconaDispositivo, nomeDi, trascinabile, comanda, mostraErrore, esegui,
    ricarica: () => { if (app) caricaElenco(app); },
    ricaricaVista: (q) => { if (viva(q)) caricaElenco(q); },
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
