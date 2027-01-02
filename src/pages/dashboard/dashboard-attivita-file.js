// Un file del computer dentro una risposta (dashboard-attivita.js): il bottone che lo apre, il suo tasto destro, il
// trascinamento. Rinominare e cestinare stanno in filo-tasti-file.js.

(function (global) {
  'use strict';

  const { MSG } = global.SN_MSG;
  const { firmaDelBottone, ricordaIlBottone } = global.SN_DASH_ATT_ESITI;

  let send = null;
  let allegaFile = null;
  let chatAttuale = () => '';

  // #950 — un file trovato da Filo: dal tasto destro si apre o gli si dà un nome sensato, e il riferimento in
  // chat segue il nome nuovo (un clic dopo apre il file, non il percorso che non c'è più).
  const nomeDelPercorso = (p) => String(p || '').split(/[\\/]/).pop();
  const fileDelBottone = (a) => !!window.SN_NOMI_FILE
    && window.SN_NOMI_FILE.fileDelBottone(a.percorso || a.path, !!a._output && a._output.inElenco === true);
  // Se il bottone non porta il «dove» coi nomi di Filo (una chat riaperta): le ultime due cartelle; il percorso intero sta
  // nel suggerimento.
  function cartellaBreve(p) {
    const pezzi = String(p || '').split(/[\\/]+/).filter(Boolean);
    pezzi.pop();
    return pezzi.slice(-2).join(' › ');
  }
  function esitoSulFile(btn, testo) {
    const R = window.SN_RINOMINA_UI;
    if (R && R.esito) R.esito(btn, testo, { errore: true });
    else btn.title = testo;
  }
  // I tasti dentro una risposta dicono la sua chat: quello che fanno nel filo se ne va con lei (#1561.7).
  const chatDelTasto = (chat) => String(chat || chatAttuale() || '');
  async function apriFileDaChat(btn, a, chat) {
    const percorso = String(a.percorso || a.path || '');
    let r = null;
    try { r = await send({ type: MSG.FILE_APRI, percorso, chat: chatDelTasto(chat) }); } catch (_) { r = null; }
    if (!r || !r.ok) esitoSulFile(btn, (r && r.frase) || 'Il file non si è aperto');
  }
  async function mostraNellaCartella(btn, a) {
    const percorso = String(a.percorso || a.path || '');
    let r = null;
    try { r = await send({ type: MSG.FILE_MOSTRA_CARTELLA, percorso }); } catch (_) { r = null; }
    if (!r || !r.ok) esitoSulFile(btn, (r && r.frase) || 'La cartella non si è aperta');
    else if (r.mancaIlFile) esitoSulFile(btn, 'Il file non c’è più in quella cartella: forse è stato spostato o rinominato');
  }
  // #947 — il documento trovato: un clic lo apre col programma del sistema, il tasto destro ha le azioni di un file,
  // e si trascina nel campo dove si scrive a Filo (o fuori, in un altro programma, col suo percorso).
  // Un file o una pagina presi da una risposta e lasciati dove nessuno li prende (#1471): il rilascio preso lo conta
  // chi lo prende.
  function contaFineTrascinamento(e, origine) {
    const ev = global.SN_GESTI && global.SN_GESTI.fine(e, origine);
    if (ev && send) Promise.resolve(send({ type: MSG.CONTATORI_EVENTO, ...ev })).catch(() => {});
  }
  function bottoneFile(a, chat = '') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'dash-action-btn dash-file-btn';
    btn.draggable = true;
    const icona = document.createElement('span');
    icona.className = 'dash-file-btn-icona';
    icona.setAttribute('aria-hidden', 'true');
    const ICONE = window.SN_ICONS;
    if (ICONE && typeof ICONE.readDocument === 'function') icona.innerHTML = ICONE.readDocument(15);
    const nome = document.createElement('span');
    nome.className = 'dash-file-btn-nome';
    // L'etichetta la sceglie il modello, e può aver letto un documento ostile: il nome che si apre è quello vero (#1499).
    const etichetta = document.createElement('span');
    etichetta.className = 'dash-file-btn-etichetta';
    const dove = document.createElement('span');
    dove.className = 'dash-file-btn-dove';
    btn.append(icona, nome, etichetta, dove);
    const disegna = () => {
      const p = String(a.percorso || a.path || '');
      const vero = nomeDelPercorso(p);
      nome.textContent = vero || 'File';
      const detta = String(a.etichetta || a.label || '').trim();
      const uguale = (x) => x.toLowerCase() === vero.toLowerCase() || x.toLowerCase() === vero.replace(/\.[^.]+$/, '').toLowerCase();
      etichetta.textContent = detta && !uguale(detta) ? detta : '';
      etichetta.hidden = !etichetta.textContent;
      const doveFilo = a._output && typeof a._output.dove === 'string' ? a._output.dove : '';
      dove.textContent = doveFilo || cartellaBreve(p);
      dove.hidden = !dove.textContent;
      btn.title = `Apri · ${p}`;
      btn.dataset.percorso = p;
    };
    disegna();
    gestiDelFile(btn, a, { chat, disegna });
    return btn;
  }
  // Il nome di un file dentro una riga del diario: gli stessi gesti del bottone, senza la sua forma.
  function nomeCheApre(el, percorso) {
    if (!el) return;
    const a = { percorso };
    el.classList.add('dash-nome-file');
    el.setAttribute('role', 'button');
    el.tabIndex = 0;
    el.draggable = true;
    el.title = percorso;
    // La riga che lo contiene può aprirsi al clic: qui il clic è del file.
    el.addEventListener('click', (e) => e.stopPropagation());
    gestiDelFile(el, a, { disegna: () => { el.textContent = nomeDelPercorso(a.percorso); } });
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.click(); } });
  }
  function gestiDelFile(btn, a, { chat = '', disegna }) {
    btn.addEventListener('click', () => apriFileDaChat(btn, a, chat));
    btn.addEventListener('dragstart', (e) => {
      const p = String(a.percorso || a.path || '');
      if (!e.dataTransfer || !p) return;
      global.SN_TRASCINO_INTERNO?.parte(e.dataTransfer, 'file', p);
      e.dataTransfer.setData('text/plain', p);
      e.dataTransfer.effectAllowed = 'copy';
      global.SN_GESTI?.marca(e.dataTransfer, 'file_da_chat');
    });
    btn.addEventListener('dragend', (e) => contaFineTrascinamento(e, 'file_da_chat'));
    menuDelFile(btn, a, { disegna, locale: true });
  }
  function menuDelFile(btn, a, { disegna = null, locale = false } = {}) {
    const R = window.SN_RINOMINA_UI;
    if (!R) return;
    const aggiorna = (r) => {
      if (!r || !r.a) return;
      const vecchio = String(a.percorso || a.path || '');
      const etichetta = String(a.etichetta || a.label || '');
      a.percorso = r.a;
      if (a.path) a.path = r.a;
      if (etichetta && (etichetta === vecchio || etichetta === nomeDelPercorso(vecchio))) {
        if (a.etichetta) a.etichetta = r.nome; else a.label = r.nome;
      }
      if (disegna) { disegna(); return; }
      btn.href = r.a;
      btn.textContent = a.etichetta || a.label || r.a;
    };
    const apriMenu = (e) => {
      e.preventDefault();
      const rect = btn.getBoundingClientRect();
      const x = e.type === 'contextmenu' && e.clientX ? e.clientX : rect.left;
      const y = e.type === 'contextmenu' && e.clientY ? e.clientY : rect.bottom;
      R.disponibile().then((disp) => {
        const percorso = String(a.percorso || a.path || '');
        const nome = nomeDelPercorso(percorso);
        const voci = [['Apri', () => btn.click()]];
        if (locale && percorso) {
          voci.push(['Mostra nella cartella', () => mostraNellaCartella(btn, a)]);
          if (allegaFile) voci.push(['Metti nel messaggio', () => allegaFile(String(a.percorso || a.path || ''))]);
        }
        if (disp && percorso && R.tipoSupportato(nome)) {
          voci.push([R.VOCE, () => R.apri({ ancora: btn, percorso, nome, suRinominato: aggiorna, suRimesso: aggiorna })]);
        }
        if (R.nomeDiPrima(percorso)) voci.push([R.VOCE_RIMETTI, () => R.rimetti({ ancora: btn, percorso, suRimesso: aggiorna })]);
        R.menu(x, y, voci, { ancora: btn });
      });
    };
    btn.addEventListener('contextmenu', apriMenu);
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) apriMenu(e);
    });
  }

  // filo-tasti-file.js: `send` arriva solo con init(), quindi i tasti si creano al primo uso.
  let tasti = null;
  const tastiFile = () => {
    if (!tasti) tasti = global.SN_TASTI_FILE.crea({ send: (m) => send(m), chatDelTasto, firmaDelBottone, ricordaIlBottone });
    return tasti;
  };

  function init(deps) {
    send = deps.send;
    if (deps.allegaFile) allegaFile = deps.allegaFile;
    if (deps.chatAttuale) chatAttuale = deps.chatAttuale;
  }

  global.SN_DASH_ATT_FILE = { init, fileDelBottone, chatDelTasto, contaFineTrascinamento, bottoneFile, nomeCheApre, mostraNellaCartella, menuDelFile, tastiFile };
})(typeof globalThis !== 'undefined' ? globalThis : window);
