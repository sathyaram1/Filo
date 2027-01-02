// Modalità terminale della home: cartella corrente, colori ANSI, esecuzione
// dei comandi di shell.
//
// Qui vive la VERITÀ sullo stato del terminale — acceso o spento, quale shell,
// in che cartella siamo. Chiunque altro (la barra di input che colora i
// comandi, il turno di Filo che applica un `cd`) la chiede da qui invece di
// tenersene una copia: tre copie della stessa cartella sono tre modi di
// mostrarne una sbagliata.
//
// Forma del modulo: IIFE che si registra su globalThis e NON tocca il DOM al
// caricamento — solo dentro `init`.
(function (global) {
  'use strict';

  const { STORAGE_KEYS } = global.SN_CONST;

  // Dipendenze dalla pagina, riempite da init().
  let dashDir = null;
  let inputEl = null;
  let bubblesEl = null;
  let makeBubble = null;
  let goThread = null;
  let updateInputClass = () => {};
  // #525 — mette una riga nell'archivio della chat a cui appartiene: la targa
  // la dà la pagina quando l'utente lancia il comando, non quando l'esito arriva.
  let archiviaRiga = () => {};
  let chatDellaRiga = () => null;
  let segnaDaFuori = () => {};

  // ===== Stato del terminale (fonte unica) =====
  let terminalMode = false;          // attivabile da Preferenze
  let terminalShell = 'powershell';  // 'powershell' | 'cmd' | 'bash'
  let currentCwd = '';               // directory mostrata nella riga grigia
  // #892 — segnaposto «/comando» e riga della cartella solo nella chat dove è
  // girato un comando: la sola modalità accesa non riempie la home di gergo.
  let comandoInChat = false;

  function updateDirLine() {
    dashDir.textContent = currentCwd || '';
  }

  // Aggiorna la cartella corrente e la RENDE PERSISTENTE tra le sessioni (#259):
  // riaprendo Filo si riparte da qui, non dalla home. Un solo punto di verità per
  // ogni cambio di `cwd`, così barra mostrata, cartella reale e valore salvato
  // restano allineati.
  function setCwd(cwd) {
    if (!cwd || cwd === currentCwd) return;
    currentCwd = cwd;
    updateDirLine();
    applyTerminalMode();
    try { self.SN_STORAGE?.setRaw?.(STORAGE_KEYS.FILO_TERMINAL_CWD, cwd); } catch (_) {}
  }

  // L'assistente ha eseguito uno o più comandi: se l'ultimo ha cambiato cartella
  // (un `cd`, ora persistente), il main ce la riporta in _output.cwd. Aggiorniamo
  // la barra del percorso così "percorso mostrato" e cartella reale coincidono.
  function applyCommandCwd(actions) {
    if (!Array.isArray(actions)) return;
    let cwd = '';
    let girato = false;
    for (const a of actions) {
      const out = a && a._output;
      if (!out || (a.type && String(a.type).toUpperCase() !== 'ESEGUI_COMANDO')) continue;
      if (out.cwd) cwd = out.cwd;
      if (out.command && !out.blocked) girato = true;
    }
    if (girato) comandoInChat = true;
    if (cwd) setCwd(cwd);
    if (girato) applyTerminalMode();
  }

  function applyTerminalMode() {
    const vivo = terminalMode && comandoInChat;
    dashDir.hidden = !vivo || !currentCwd;
    inputEl.placeholder = vivo
      ? 'Chiedi qualsiasi cosa… o /comando per la shell'
      : 'Chiedi qualsiasi cosa…';
    updateInputClass();
  }

  // Una chat nuova (o riaperta) riparte senza gergo, a meno che dentro ci sia già un comando.
  function nuovaChat(conComandi = false) {
    comandoInChat = !!conComandi;
    if (dashDir) applyTerminalMode();
  }

  async function initCwd() {
    if (currentCwd) return;
    // Ripristina l'ultima cartella in cui era il terminale (#259): riaprendo Filo
    // non si torna alla home. Se non c'è nulla di salvato (primo avvio) si parte
    // dalla home come prima. Se la cartella salvata non esiste più, il main la
    // riporta alla home al primo comando (shell.js valida la cwd) e il valore si
    // auto-corregge.
    try {
      const saved = await self.SN_STORAGE?.getRaw?.(STORAGE_KEYS.FILO_TERMINAL_CWD, '');
      if (saved && typeof saved === 'string') currentCwd = saved;
    } catch (_) {}
    if (!currentCwd) {
      try {
        const r = await window.filo?.shellHome?.();
        if (r?.cwd) currentCwd = r.cwd;
      } catch (_) {}
    }
    updateDirLine();
  }

  // L'utente ha cambiato le preferenze del terminale mentre la home è aperta.
  // Se il terminale si accende adesso e non sappiamo ancora dove siamo, la
  // cartella si recupera prima di ridisegnare la barra.
  function applySettings(t) {
    if (!t) return;
    if (typeof t.enabled === 'boolean') terminalMode = t.enabled;
    if (t.shell) terminalShell = t.shell;
    if (terminalMode && !currentCwd) {
      initCwd().then(applyTerminalMode);
    } else {
      applyTerminalMode();
    }
  }

  // ===== Rendering colori ANSI (SGR) per l'output del terminale =====
  // Niente emulazione TUI: interpretiamo solo le sequenze di colore/stile
  // (ESC[…m) e SCARTIAMO il resto (movimenti cursore, OSC…), così i tool che
  // colorano (git, ls --color, eslint…) si vedono giusti senza che i codici
  // grezzi sporchino l'output. Le altre sequenze a schermo intero non servono.
  const ANSI_BASE = ['#1e1e1e', '#cc4136', '#4e9a06', '#c4a000', '#3465a4',
    '#a347ba', '#0e9aa7', '#d3d7cf', '#6e7170', '#ef5350', '#8ae234',
    '#e6d44e', '#5a9ee6', '#c77fd6', '#34e2e2', '#fafafa'];
  function xterm256(n) {
    if (n < 16) return ANSI_BASE[n];
    if (n >= 232) { const v = 8 + (n - 232) * 10; return `rgb(${v},${v},${v})`; }
    const k = n - 16, L = [0, 95, 135, 175, 215, 255];
    return `rgb(${L[Math.floor(k / 36) % 6]},${L[Math.floor(k / 6) % 6]},${L[k % 6]})`;
  }
  // Trova una sequenza ESC a partire da `pos` (dove s[pos] === ESC). Ritorna
  // { end, sgr } oppure null se la sequenza è troncata a fine chunk (da
  // ricomporre col chunk successivo).
  function parseEscape(s, pos) {
    if (pos + 1 >= s.length) return null;
    const c = s[pos + 1];
    if (c === '[') { // CSI
      let j = pos + 2;
      while (j < s.length && !(s.charCodeAt(j) >= 0x40 && s.charCodeAt(j) <= 0x7e)) j++;
      if (j >= s.length) return null;
      return { end: j + 1, sgr: s[j] === 'm' ? s.slice(pos + 2, j) : null };
    }
    if (c === ']') { // OSC: fino a BEL o ST (ESC \)
      let j = pos + 2;
      while (j < s.length) {
        if (s[j] === '\x07') return { end: j + 1, sgr: null };
        if (s[j] === '\x1b') { if (j + 1 >= s.length) return null; if (s[j + 1] === '\\') return { end: j + 2, sgr: null }; }
        j++;
      }
      return null;
    }
    return { end: pos + 2, sgr: null }; // sequenza a due byte (ESC c, ESC 7…)
  }

  // #968 — un testo appena incollato (o trascinato) nella barra finisce in `fine`: se nel comando è un percorso
  // intero che esiste e con gli spazi si spezzerebbe, prende le virgolette adesso, prima dell'Invio. Annullando si tolgono.
  async function virgoletteSuInserito(testo, fine) {
    const V = global.SN_VIRGOLETTE;
    if (!terminalMode || !inputEl || typeof testo !== 'string' || !V || !V.forseDaQuotare(testo)) return;
    const pezzo = testo.replace(/\r\n?/g, '\n');
    const riga = inputEl.value;
    const inizio = fine - pezzo.length;
    if (inizio < 0 || riga.slice(inizio, fine) !== pezzo || !riga.trimStart().startsWith('/')) return;
    let r = null;
    try {
      r = await window.filo?.shellVirgoletteIncolla?.({ riga, inizio, fine, shell: terminalShell, cwd: currentCwd });
    } catch (_) { r = null; }
    const s = r && r.sostituzione;
    if (!s || typeof s.testo !== 'string' || !Number.isInteger(s.inizio) || !Number.isInteger(s.fine)) return;
    // Nel frattempo si può aver scritto o incollato altro DOPO: va bene. Se è cambiato il percorso o quello che
    // lo precede, o se il comando è già partito, non si tocca niente.
    const ora = inputEl.value;
    const seguito = ora.slice(s.fine);
    if (ora.slice(0, s.fine) !== riga.slice(0, s.fine) || (seguito && !/^[\s;&|]/.test(seguito))) return;
    const cursore = inputEl.selectionEnd;
    const delta = s.testo.length - (s.fine - s.inizio);
    let fatto = false;
    if (document.activeElement === inputEl) {
      inputEl.setSelectionRange(s.inizio, s.fine);
      try { fatto = document.execCommand('insertText', false, s.testo); } catch (_) { fatto = false; }
      if (!fatto) inputEl.setSelectionRange(cursore, cursore);
    }
    if (!fatto) {
      inputEl.setRangeText(s.testo, s.inizio, s.fine, 'end');
      inputEl.dispatchEvent(new Event('input', { bubbles: true }));
    }
    const dove = cursore >= s.fine ? cursore + delta : cursore;
    inputEl.setSelectionRange(dove, dove);
  }

  // #968.1 — file o cartelle lasciati sulla riga di un comando: i loro percorsi fra virgolette, dove sta il cursore,
  // come in ogni terminale. Torna false se non vanno nella riga: chi chiama li allega come sempre.
  function rilascioNellaRiga() {
    const V = global.SN_VIRGOLETTE;
    return !!(inputEl && V && V.rilascioNellaRiga({ terminale: terminalMode, riga: inputEl.value, cursore: inputEl.selectionEnd }));
  }
  async function percorsiNellaRiga(percorsi) {
    if (!rilascioNellaRiga() || !Array.isArray(percorsi) || !percorsi.length) return false;
    const riga = inputEl.value;
    const punto = inputEl.selectionEnd;
    let r = null;
    try {
      r = await window.filo?.shellVirgoletteIncolla?.({ percorsi, riga, inizio: punto, fine: punto, shell: terminalShell, cwd: currentCwd });
    } catch (_) { r = null; }
    const s = r && r.sostituzione;
    if (!s || typeof s.testo !== 'string' || !Number.isInteger(s.inizio) || s.inizio !== s.fine) return false;
    // Se nel frattempo è cambiato quello che sta prima del punto, il posto giusto non si sa più: diventano allegati.
    if (inputEl.value.slice(0, s.inizio) !== riga.slice(0, s.inizio)) return false;
    inputEl.focus();
    inputEl.setSelectionRange(s.inizio, s.inizio);
    let fatto = false;
    // Come scritto a mano: un Ctrl+Z lo toglie.
    try { fatto = document.execCommand('insertText', false, s.testo); } catch (_) { fatto = false; }
    if (!fatto) {
      inputEl.setRangeText(s.testo, s.inizio, s.inizio, 'end');
      inputEl.dispatchEvent(new Event('input', { bubbles: true }));
    }
    return true;
  }

  // #968 — un comando scritto a mano è fallito: se aveva un percorso con spazi senza virgolette, sotto l'errore
  // compare la versione con le virgolette, da lanciare con un clic. Parte solo quello che c'è scritto lì.
  async function proponiVirgolette({ command, cwd, shell, out, chat, daFuori }) {
    let r = null;
    try { r = await window.filo?.shellPropostaVirgolette?.({ comando: command, shell, cwd }); } catch (_) { r = null; }
    const p = r && r.proposta;
    if (!p || typeof p.comando !== 'string' || !Array.isArray(p.pezzi) || !out.isConnected) return;
    const riga = document.createElement('div');
    riga.className = 'dash-term-proposta';
    const testo = document.createElement('code');
    testo.className = 'dash-term-proposta-cmd';
    const prompt = document.createElement('span');
    prompt.className = 'dash-term-prompt';
    prompt.textContent = '/ ';
    testo.appendChild(prompt);
    for (const pz of p.pezzi) {
      const el = document.createElement(pz && pz.aggiunto ? 'mark' : 'span');
      el.textContent = String((pz && pz.testo) || '');
      testo.appendChild(el);
    }
    const esegui = document.createElement('button');
    esegui.type = 'button';
    esegui.className = 'dash-action-btn dash-action-btn-primary dash-term-proposta-esegui';
    esegui.textContent = 'Esegui';
    esegui.title = 'Esegui con le virgolette';
    const lancia = () => {
      if (esegui.disabled) return;
      esegui.disabled = true;
      runShellCommand(p.comando, chat, { daFuori }).then((partito) => { if (!partito) esegui.disabled = false; });
    };
    const nellaBarra = () => {
      inputEl.value = `/${p.comando}`;
      segnaDaFuori(daFuori !== false);
      inputEl.dispatchEvent(new Event('input', { bubbles: true }));
      inputEl.focus();
      inputEl.setSelectionRange(inputEl.value.length, inputEl.value.length);
    };
    const copia = () => { try { navigator.clipboard.writeText(p.comando); } catch (_) {} };
    esegui.addEventListener('click', lancia);
    const menu = (e) => {
      const M = global.SN_RINOMINA_UI;
      if (!M || typeof M.menu !== 'function') return;
      e.preventDefault();
      const rect = esegui.getBoundingClientRect();
      const x = e.type === 'contextmenu' && e.clientX ? e.clientX : rect.left;
      const y = e.type === 'contextmenu' && e.clientY ? e.clientY : rect.bottom;
      const voci = [];
      if (!esegui.disabled) voci.push(['Esegui', lancia]);
      voci.push(['Modifica prima di eseguire', nellaBarra], ['Copia il comando', copia]);
      M.menu(x, y, voci, { ancora: esegui });
    };
    riga.addEventListener('contextmenu', menu);
    esegui.addEventListener('keydown', (e) => {
      if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) menu(e);
    });
    riga.append(testo, esegui);
    out.appendChild(riga);
    const inFondo = bubblesEl.scrollHeight - bubblesEl.scrollTop - bubblesEl.clientHeight < 80;
    if (inFondo) bubblesEl.scrollTop = bubblesEl.scrollHeight;
  }

  // #892.1 — prima di partire il comando passa dai livelli di autonomia, come quelli di Filo: la risposta la dà il main,
  // che la richiede quando il comando parte. Torna false se la persona ha detto no e non è partito niente.
  async function chiediPrimaDiLanciare(command, { cwd, shell, daFuori }) {
    let v = null;
    try { v = await window.filo?.shellVaglia?.({ command, cwd, shell, daFuori }); } catch (_) { v = null; }
    if (!v || !v.ok) return { via: true };
    if (v.risposta === 'si') return { via: true };
    if (v.risposta === 'no') return { via: true, no: v.no || 'Questo comando non lo lancio.' };
    const Ui = global.SN_CONFIRM_UI;
    const opts = global.SN_CONFERMA_AZIONE.perComando({
      title: 'Filo chiede conferma', text: '', parti: Array.isArray(v.parti) ? v.parti : [], avviso: typeof v.avviso === 'string' ? v.avviso : '', guardiano: typeof v.guardiano === 'string' ? v.guardiano : '',
    });
    const ok = Ui ? await (v.digita ? Ui.confirmTyped(opts) : Ui.confirm(opts)) : window.confirm(command);
    if (!ok) { try { window.filo?.shellAnnulla?.(v.gettone); } catch (_) {} return { via: false }; }
    return { via: true, gettone: v.gettone };
  }

  // La bolla dell'uscita di un comando della conversazione `chat`: il testo coi suoi colori, la casella e lo Stop.
  function bollaDellUscita(chat) {
    const out = document.createElement('div');
    out.className = 'dash-bubble dash-bubble-filo dash-term';
    const pre = document.createElement('pre');
    pre.className = 'dash-term-out';
    out.appendChild(pre);

    const controls = document.createElement('div');
    controls.className = 'dash-term-controls';
    const stdinInput = document.createElement('input');
    stdinInput.type = 'text';
    stdinInput.className = 'dash-term-stdin';
    stdinInput.placeholder = 'Invio testo al comando…';
    // Compare solo se la shell scarta il testo che il comando non legge (#892.3): nascosta, tiene fermo lo Stop.
    stdinInput.style.visibility = 'hidden';
    const stopBtn = document.createElement('button');
    stopBtn.type = 'button';
    stopBtn.className = 'dash-term-stop';
    stopBtn.textContent = 'Stop';
    controls.appendChild(stdinInput);
    controls.appendChild(stopBtn);
    out.appendChild(controls);

    // Stato di stile ANSI per QUESTA bolla (attraversa i chunk: un colore
    // aperto in un chunk resta valido nei successivi finché non c'è un reset).
    const ansi = { tail: '', fg: null, bg: null, bold: false, dim: false, underline: false };
    const applySgr = (params) => {
      const codes = (params === '' ? '0' : params).split(';').map((x) => parseInt(x || '0', 10) || 0);
      for (let i = 0; i < codes.length; i++) {
        const c = codes[i];
        if (c === 0) { ansi.fg = ansi.bg = null; ansi.bold = ansi.dim = ansi.underline = false; }
        else if (c === 1) ansi.bold = true;
        else if (c === 2) ansi.dim = true;
        else if (c === 4) ansi.underline = true;
        else if (c === 22) { ansi.bold = false; ansi.dim = false; }
        else if (c === 24) ansi.underline = false;
        else if (c === 39) ansi.fg = null;
        else if (c === 49) ansi.bg = null;
        else if (c >= 30 && c <= 37) ansi.fg = ANSI_BASE[c - 30];
        else if (c >= 90 && c <= 97) ansi.fg = ANSI_BASE[c - 90 + 8];
        else if (c >= 40 && c <= 47) ansi.bg = ANSI_BASE[c - 40];
        else if (c >= 100 && c <= 107) ansi.bg = ANSI_BASE[c - 100 + 8];
        else if (c === 38 || c === 48) {
          const tgt = c === 38 ? 'fg' : 'bg';
          if (codes[i + 1] === 5) { ansi[tgt] = xterm256(codes[i + 2] || 0); i += 2; }
          else if (codes[i + 1] === 2) { ansi[tgt] = `rgb(${codes[i + 2] || 0},${codes[i + 3] || 0},${codes[i + 4] || 0})`; i += 4; }
        }
      }
    };
    const styledSpan = (text, isErr) => {
      const node = document.createElement('span');
      if (isErr) node.className = 'dash-term-err';
      if (ansi.fg) node.style.color = ansi.fg;
      if (ansi.bg) node.style.background = ansi.bg;
      if (ansi.bold) node.style.fontWeight = '700';
      if (ansi.dim) node.style.opacity = '0.7';
      if (ansi.underline) node.style.textDecoration = 'underline';
      node.textContent = text;
      return node;
    };

    // L'esito ripulito dalle sequenze di colore, come lo legge chi guarda: è
    // quello che finisce nell'archivio della chat quando il comando ha finito.
    let testoEsito = '';
    const appendOut = (chunk, isErr) => {
      const data = ansi.tail + chunk;
      ansi.tail = '';
      let i = 0, plain = '';
      const flushPlain = () => {
        if (!plain) return;
        pre.appendChild(styledSpan(plain, isErr));
        testoEsito += plain;
        plain = '';
      };
      while (i < data.length) {
        const esc = data.indexOf('\x1b', i);
        if (esc === -1) { plain += data.slice(i); break; }
        plain += data.slice(i, esc);
        const seq = parseEscape(data, esc);
        if (seq === null) { ansi.tail = data.slice(esc); break; } // troncata: rimanda
        if (seq.sgr !== null) { flushPlain(); applySgr(seq.sgr); }
        i = seq.end;
      }
      flushPlain();
      const atBottom = bubblesEl.scrollHeight - bubblesEl.scrollTop - bubblesEl.clientHeight < 40;
      if (atBottom) bubblesEl.scrollTop = bubblesEl.scrollHeight;
    };

    let finished = false;
    const finish = (label, { nota = '' } = {}) => {
      if (finished) return;
      finished = true;
      // Se il focus era sui controlli che sto per rimuovere (es. campo stdin),
      // riportalo nella barra principale invece di perderlo nel vuoto.
      const focusWasInControls = controls.contains(document.activeElement);
      controls.remove();
      if (focusWasInControls) inputEl.focus();
      if (label) {
        const tag = document.createElement('div');
        tag.className = 'dash-term-exit';
        tag.textContent = label;
        if (nota) tag.title = nota;
        out.appendChild(tag);
      }
      bubblesEl.scrollTop = bubblesEl.scrollHeight;
      // L'esito va nell'archivio quando è finito, non a pezzi: un comando che
      // scrive per un minuto riscriverebbe la chat a ogni riga. Un esito
      // enorme si accorcia, ma dicendolo (SN_CHAT_ARCHIVE.clampOutput): un
      // taglio muto toglie proprio l'errore in fondo.
      const CA = global.SN_CHAT_ARCHIVE;
      const corpo = `${testoEsito}${label ? `\n${label}` : ''}`.replace(/\s+$/, '');
      const daScrivere = corpo.trim() ? corpo : '(nessun esito)';
      archiviaRiga(CA ? CA.clampOutput(daScrivere) : daScrivere, 'filo', chat, 'comando');
    };

    // `attacca(ascolti)` collega la bolla al comando: lanciato adesso, o rimasto dalla home di prima.
    const collega = (attacca, { allaFine = () => {} } = {}) => {
      const handle = attacca({
        onStart: ({ testoAlComando }) => { if (testoAlComando) stdinInput.style.visibility = ''; },
        onData: ({ chunk, stream }) => appendOut(chunk, stream === 'stderr'),
        onExit: (fine) => {
          finish(fine.etichetta, { nota: fine.code ? `codice d'uscita ${fine.code}` : '' });
          allaFine(fine);
        },
        onError: ({ message, etichetta }) => {
          appendOut(`\n${message || 'Errore di esecuzione.'}`, true);
          finish(etichetta || '(comando non avviato)');
        },
      });
      stopBtn.addEventListener('click', () => {
        handle.abort();
        finish('(interrotto)');
      });
      stdinInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          handle.sendInput(stdinInput.value + '\n');
          appendOut(stdinInput.value + '\n', false);
          stdinInput.value = '';
        }
      });
      return handle;
    };
    return { out, appendOut, finish, collega };
  }

  // #4313 — i comandi rimasti dalla home chiusa continuano sotto la loro riga «/…», se è qui davanti. Gli altri
  // aspettano: il main scrive il loro esito nella conversazione.
  const inRipresa = new Set();
  async function riprendiLasciati() {
    if (document.visibilityState !== 'visible') return;
    const lasciati = await window.filo?.shellLasciati?.().catch(() => []);
    for (const c of Array.isArray(lasciati) ? lasciati : []) {
      const riga = [...bubblesEl.querySelectorAll('.dash-bubble-user')].reverse()
        .find((b) => b.dataset.chat === c.chat && b.textContent.includes(`/${c.comando}`));
      if (!riga || inRipresa.has(c.id)) continue;
      inRipresa.add(c.id);
      const bolla = bollaDellUscita(c.chat);
      bolla.out.dataset.chat = c.chat;
      const inFondo = bubblesEl.scrollHeight - bubblesEl.scrollTop - bubblesEl.clientHeight < 40;
      const handle = bolla.collega((ascolti) => window.filo.shellRiprendi({ id: c.id, ...ascolti }));
      if (await handle.preso) {
        riga.after(bolla.out);
        if (inFondo) bubblesEl.scrollTop = bubblesEl.scrollHeight;
      }
      inRipresa.delete(c.id);
    }
  }
  let ripresaInArrivo = null;
  // Il filo disegna una riga alla volta: si guarda una volta sola, quando ha finito.
  function righeDisegnate() {
    clearTimeout(ripresaInArrivo);
    ripresaInArrivo = setTimeout(() => riprendiLasciati().catch(() => {}), 0);
  }

  // `daFuori`: true se la riga è stata incollata o trascinata, e conta come scritta da altri (#892.1); false se l'ha
  // scritta la persona. Chi non lo sa non lo dice: un valore di serie farebbe passare per scritta a mano una incollata.
  async function runShellCommand(command, chat, { daFuori } = {}) {
    if (!command) return false;
    // La conversazione a cui il comando e il suo esito appartengono è questa,
    // anche se l'esito arriva fra dieci secondi e intanto l'utente se n'è andato.
    const chatDelComando = chat || chatDellaRiga();
    // Dove e con quale shell è girato: la proposta dopo un errore legge i percorsi da lì, non da dove si è poi.
    const cwdDelComando = currentCwd;
    const shellDelComando = terminalShell;
    const permesso = await chiediPrimaDiLanciare(command, { cwd: cwdDelComando, shell: shellDelComando, daFuori });
    if (!permesso.via) return false;
    if (document.body.dataset.state !== 'thread') goThread();
    comandoInChat = true;
    applyTerminalMode();

    // #525 — il comando e il suo esito sono battute di questa conversazione: riaprendola da Cronologia si ritrovano.
    archiviaRiga(`/${command}`, 'user', chatDelComando);

    // Bolla "comando" (stile utente) con il prompt digitato.
    const cmdBubble = makeBubble({ role: 'user', text: '' });
    // Nata vuota sarebbe una bolla «solo azioni», senza fondo: il comando in chiaro su chiaro non si vedeva.
    cmdBubble.classList.remove('dash-bubble-actions-only');
    cmdBubble.classList.add('dash-term-cmd');
    const promptLine = document.createElement('span');
    promptLine.className = 'dash-term-prompt';
    promptLine.textContent = '/ ';
    cmdBubble.appendChild(promptLine);
    cmdBubble.appendChild(document.createTextNode(command));
    bubblesEl.appendChild(cmdBubble);

    const { out, appendOut, finish, collega } = bollaDellUscita(chatDelComando);
    bubblesEl.appendChild(out);
    bubblesEl.scrollTop = bubblesEl.scrollHeight;
    if (permesso.no) {
      appendOut(permesso.no, true);
      finish('(non eseguito)');
      return true;
    }
    collega((ascolti) => window.filo.shellExec({
      command,
      cwd: cwdDelComando,
      shell: shellDelComando,
      chat: chatDelComando,
      gettone: permesso.gettone,
      daFuori,
      ...ascolti,
    }), {
      allaFine: ({ code, cwd }) => {
        if (cwd) setCwd(cwd);
        if (code) proponiVirgolette({ command, cwd: cwdDelComando, shell: shellDelComando, out, chat: chatDelComando, daFuori });
      },
    });
    // Il cursore resta nella barra principale così l'utente può digitare subito
    // il comando successivo senza ricliccare. Il campo "Invio testo al comando…"
    // qui sopra resta cliccabile per i comandi interattivi che chiedono stdin.
    inputEl.focus();
    return true;
  }

  function init(deps) {
    dashDir = deps.dashDir;
    inputEl = deps.inputEl;
    bubblesEl = deps.bubblesEl;
    makeBubble = deps.makeBubble;
    goThread = deps.goThread;
    if (deps.updateInputClass) updateInputClass = deps.updateInputClass;
    if (deps.archiviaRiga) archiviaRiga = deps.archiviaRiga;
    if (deps.chatDellaRiga) chatDellaRiga = deps.chatDellaRiga;
    if (deps.segnaDaFuori) segnaDaFuori = deps.segnaDaFuori;
  }

  global.SN_DASH_TERMINALE = {
    init,
    // Stato, chiesto e non copiato.
    isEnabled: () => terminalMode,
    getShell: () => terminalShell,
    getCwd: () => currentCwd,
    setEnabled: (v) => { terminalMode = !!v; },
    setShell: (v) => { if (v) terminalShell = v; },
    // Comportamento.
    setCwd,
    applyCommandCwd,
    applyTerminalMode,
    applySettings,
    initCwd,
    runShellCommand,
    riprendiLasciati,
    righeDisegnate,
    virgoletteSuInserito,
    rilascioNellaRiga,
    percorsiNellaRiga,
    nuovaChat,
    comandoInChat: () => comandoInChat,
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
