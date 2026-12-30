// Le righe del foglio dell'Editor: «# », «- », «1. », «> » trasformano la riga in cui si scrivono, il testo sta sempre
// dentro una riga, e Annulla e Ripeti trattano ogni conversione come un passo solo. Parte di editor.html: `docEl` e
// `exec` (il comando che poi salva) li dà editor.js.

(function (global) {
  'use strict';

  function crea({ docEl, exec }) {
    const RIGA = /^(P|DIV|H1|H2|H3|LI|BLOCKQUOTE)$/;
    const BLOCCO = /^(P|DIV|H[1-6]|UL|OL|BLOCKQUOTE|PRE|TABLE)$/;
    const SEGNO = /^(#{1,3}|>|[-*]|1\.)\s$/;

    function bloccoAlCursore() {
      let b = global.getSelection().anchorNode;
      while (b && b !== docEl && !RIGA.test(b.tagName || '')) b = b.parentNode;
      return b && b !== docEl ? b : null;
    }

    // ── Annulla e Ripeti ──
    // Una conversione è fatta di più comandi, e l'Annulla di Chromium si ferma dopo ognuno. Le tappe di mezzo si
    // riconoscono dal segnaposto (il <br>) dentro quella riga: Chromium annullando rimette gli stessi nodi.
    const tappe = new WeakMap();
    function rigaVuota() {
      const riga = bloccoAlCursore();
      const br = riga && !riga.textContent.trim() ? riga.querySelector('br') : null;
      return br ? { riga: br.parentNode, br } : null;
    }
    function passo(cmd, val) {
      document.execCommand(cmd, false, val);
      const v = rigaVuota();
      if (v) tappe.set(v.br, (tappe.get(v.br) || new WeakSet()).add(v.riga));
    }
    function arrivo() {
      const v = rigaVuota();
      if (v && tappe.has(v.br)) tappe.get(v.br).delete(v.riga);
    }
    function aMeta() {
      const v = rigaVuota();
      return fuoriRiga() || !!(v && tappe.has(v.br) && tappe.get(v.br).has(v.riga));
    }
    // Il tetto ferma solo un giro a vuoto: la conversione più lunga ha cinque comandi.
    function finoInFondo(cmd) {
      for (let i = 0; i < 10 && aMeta() && document.execCommand(cmd); i++);
      if (cmd !== 'undo') return;
      // Annullata la conversione, Chromium riseleziona il segno: il tasto dopo lo cancellerebbe.
      const sel = global.getSelection();
      const riga = bloccoAlCursore();
      if (riga && !sel.isCollapsed && SEGNO.test(riga.textContent)) sel.collapseToEnd();
    }

    // Annulla (o ripete) l'ultima modifica del FOGLIO, da qualunque punto lo si chieda: true se ce n'era una. La storia di
    // Chromium è una sola per tutta la pagina, e un passo di un altro campo (la domanda a metà nell'Aiuto, la parola
    // cercata) si salta: quel campo riprende quello che aveva, senza accorgersene.
    function annullaNelFoglio(cmd) {
      const campi = [...document.querySelectorAll('input, textarea')].map((c) => [c, c.value]);
      let delFoglio = false;
      const zitto = (e) => { if (!docEl.contains(e.target)) e.stopImmediatePropagation(); else if (e.type === 'input') delFoglio = true; };
      const eventi = ['input', 'focus', 'focusin', 'change'];
      for (const t of eventi) global.addEventListener(t, zitto, true);
      try {
        docEl.focus({ preventScroll: true });
        // Il tetto ferma solo un giro a vuoto.
        for (let i = 0; i < 5000 && !delFoglio && document.queryCommandEnabled(cmd); i++) {
          document.execCommand(cmd);
          docEl.focus({ preventScroll: true });
        }
        if (delFoglio) finoInFondo(cmd);
        for (const [c, v] of campi) if (c.value !== v) c.value = v;
      } finally { for (const t of eventi) global.removeEventListener(t, zitto, true); }
      if (delFoglio) mostraCursore();
      return delFoglio;
    }

    function mostraCursore() {
      const sel = global.getSelection();
      if (!sel.rangeCount || !docEl.contains(sel.focusNode)) return;
      const n = sel.focusNode;
      const riga = n === docEl ? docEl.childNodes[Math.min(sel.focusOffset, docEl.childNodes.length - 1)] : n;
      const el = riga && (riga.nodeType === 1 ? riga : riga.parentElement);
      const r = sel.getRangeAt(0).getBoundingClientRect();
      const punto = r.height ? r : el && el.getBoundingClientRect();
      if (punto && (punto.top < 60 || punto.bottom > global.innerHeight - 20) && el !== docEl) el.scrollIntoView({ block: 'center' });
    }

    // ── Il testo sta in una riga ──
    // Tolta l'ultima riga (Backspace in un titolo vuoto) o scrivendo sotto una tabella, Chromium lascia il testo sciolto
    // nel foglio: nessuna scorciatoia di riga ci lavorava.
    function fuoriRiga() {
      const sel = global.getSelection();
      let n = sel.anchorNode;
      if (!n || !docEl.contains(n)) return false;
      if (n === docEl) {
        if (!docEl.firstChild) return true;
        n = docEl.childNodes[sel.anchorOffset];
        return !!n && (n.nodeType === Node.TEXT_NODE || n.nodeName === 'BR');
      }
      while (n.parentNode !== docEl) n = n.parentNode;
      return !BLOCCO.test(n.nodeName);
    }

    function mettiInRiga() {
      const sel = global.getSelection();
      // Chromium lascia il cursore davanti al testo appena spostato, che è in nodi nuovi: si ritrova contando i caratteri.
      let primo = sel.anchorNode;
      while (primo !== docEl && primo.parentNode !== docEl) primo = primo.parentNode;
      while (primo !== docEl && primo.previousSibling && !BLOCCO.test(primo.previousSibling.nodeName)) primo = primo.previousSibling;
      const prima = document.createRange();
      prima.setStart(primo, 0);
      prima.setEnd(sel.anchorNode, sel.anchorOffset);
      let mancano = primo === docEl ? 0 : prima.toString().length;
      document.execCommand('formatBlock', false, 'P');
      const riga = bloccoAlCursore();
      if (!riga || !mancano) return;
      const w = document.createTreeWalker(riga, NodeFilter.SHOW_TEXT);
      for (let t = w.nextNode(); t; t = w.nextNode()) {
        if (mancano <= t.length) { sel.collapse(t, mancano); return; }
        mancano -= t.length;
      }
    }

    // Il salvataggio legge un blocco solo per volta:un elenco DENTRO un paragrafo, un titolo o una citazione, dove lo
    // mette insertUnorderedList di Chromium, tornava testo. La riga già vuotata si sostituisce con l'elenco, in passi che
    // l'Annulla conosce (#2279, #2604).
    function apriElenco(cmd) {
      const tag = cmd === 'insertOrderedList' ? 'ol' : 'ul';
      const eTipo = (n) => !!n && n.nodeName === tag.toUpperCase();
      let block = bloccoAlCursore();
      const elenco = block && block.tagName === 'LI' ? block.parentNode : null;
      // In una voce dello stesso elenco il comando la butterebbe fuori: è già quello che si è chiesto.
      if (eTipo(elenco)) return;
      // L'unica voce di un elenco dell'altro tipo, sotto un elenco del tipo chiesto: Chromium li unisce e lascia il cursore
      // nella voce sbagliata (#2604.2). Tornata riga, prende la strada di ogni riga.
      if (elenco && elenco.parentNode === docEl && elenco.children.length === 1 && eTipo(elenco.previousElementSibling)) {
        passo(tag === 'ol' ? 'insertUnorderedList' : 'insertOrderedList');
        passo('formatBlock', 'P');
        block = bloccoAlCursore();
      }
      // Solo un <p> si lascia sostituire: negli altri blocchi l'elenco incollato resterebbe dentro.
      if (block && block.parentNode === docEl && block.tagName !== 'P') { passo('formatBlock', 'P'); block = bloccoAlCursore(); }
      // Con un elenco dello stesso tipo subito sotto, l'HTML incollato ci finirebbe annidato e il salvataggio lo perderebbe:
      // lì il comando di Chromium unisce la riga all'elenco, senza paragrafo intorno.
      if (!block || block.parentNode !== docEl || eTipo(block.nextSibling)) { exec(cmd); return; }
      // Al solo cursore: selezionato il blocco, Chromium fonde quello dopo (un elenco si mangiava il nuovo al salvataggio).
      exec('insertHTML', `<${tag}><li><br></li></${tag}>`);
    }

    // Una voce di elenco esce prima dall'elenco: formatBlock metterebbe l'elenco dentro il titolo (#2604).
    function apriBlocco(tag) {
      const block = bloccoAlCursore();
      // Già così: il comando aggiungerebbe solo un passo vuoto all'Annulla.
      if (block && block.tagName === tag) return;
      if (block && block.tagName === 'LI') passo('outdent');
      exec('formatBlock', tag);
    }

    function converti() {
      const sel = global.getSelection();
      if (!sel || !sel.isCollapsed || !sel.anchorNode) return;
      const block = bloccoAlCursore();
      if (!block) return;
      // Un'immagine è contenuto quanto il testo: accanto a lei il segno resta scritto, o la riga si svuoterebbe (#2604.1).
      if (block.querySelector('img')) return;
      const trovato = SEGNO.exec(block.textContent);
      if (!trovato) return;
      const segno = trovato[1];
      // Svuotato a mano il blocco restava senza segnaposto: il cursore scivolava nel blocco dopo, che diventava lui
      // il titolo, e un <p></p> alto zero si salvava (#2279). La cancellazione dell'editor tiene il <br> e l'Annulla.
      const r = document.createRange();
      r.selectNodeContents(block);
      sel.removeAllRanges();
      sel.addRange(r);
      passo('delete');
      // Con la freccia dentro, formatBlock spezza il titolo e il cursore finisce nel blocco dopo: la rimette editor.js.
      bloccoAlCursore()?.querySelectorAll('.ed-collapse-toggle').forEach((b) => b.remove());
      if (segno[0] === '#') apriBlocco(`H${segno.length}`);
      else if (segno === '>') apriBlocco('BLOCKQUOTE');
      else apriElenco(segno === '1.' ? 'insertOrderedList' : 'insertUnorderedList');
      arrivo();
    }

    // I comandi qui dentro mandano a loro volta un input: quelli non si riguardano.
    let inCorso = false;
    function dopoInput(e) {
      if (inCorso) return;
      inCorso = true;
      try {
        // Annulla e Ripeti che rimettono «# » non riconvertono: il Ripeti rifaceva la conversione e perdeva il resto
        // della storia.
        if (e.inputType === 'historyUndo') finoInFondo('undo');
        else if (e.inputType === 'historyRedo') finoInFondo('redo');
        else {
          // Con una tastiera che compone (accenti, cinese) spostare il testo a metà ne interromperebbe la scrittura.
          if (!e.isComposing && fuoriRiga()) mettiInRiga();
          converti();
        }
      } finally { inCorso = false; }
    }

    return { dopoInput, annullaNelFoglio };
  }

  global.SN_EDITOR_RIGHE = { crea };
})(globalThis);
