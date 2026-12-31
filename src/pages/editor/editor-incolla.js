// L'incolla del testo nel foglio dell'Editor: corto, lungo in un colpo solo, e il cursore che Annulla e Ripeti lasciano
// dopo. Parte di editor.html: `docEl` lo dà editor.js.
// Le prove: tests/editor-incolla-lungo.spec.mjs e tests/editor.spec.mjs.

(function (global) {
  'use strict';

  // Lo spazio di larghezza zero che tiene il posto durante l'incolla lungo: non è testo dell'utente.
  const ANCORA = String.fromCharCode(0x200b);
  // insertText paga ogni a capo e mille righe fermavano la pagina per minuti (#1475). L'incolla lungo è UN insertHTML,
  // così si annulla in un passo (#1475.2). Chrome lo paga al quadrato quando l'HTML finisce DENTRO un paragrafo (un
  // blocco vuoto, o una selezione a metà testo): ogni strada qui sotto lo fa entrare al bordo di un blocco con del testo.
  const INCOLLA_A_RIGHE = 50;
  const BLOCCO = /^(P|DIV|H[1-6]|LI|BLOCKQUOTE|PRE|TD|TH)$/;
  // Il segno con cui Chrome stesso dice che quello copiato comincia o finisce con un a capo: la riga accanto non si unisce.
  const A_CAPO = '<br class="Apple-interchange-newline">';

  // L'HTML stringe gli spazi: quelli in fila e in testa restano visibili come li vedeva chi ha copiato.
  function spaziVisibili(s) { return spaziFissi(esc(s.replace(/\t/g, '    '))); }
  function spaziFissi(html) { return html.replace(/ {2,}/g, (m) => ` ${'&nbsp;'.repeat(m.length - 1)}`).replace(/^ /, '&nbsp;'); }
  function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

  function crea({ docEl }) {
    function bloccoDi(nodo) {
      let b = nodo;
      while (b && b !== docEl && !(b.nodeType === 1 && BLOCCO.test(b.tagName))) b = b.parentNode;
      return b && b !== docEl ? b : null;
    }
    function htmlDi(range) {
      const box = document.createElement('div');
      box.appendChild(range.cloneContents());
      box.querySelectorAll('.ed-collapse-toggle').forEach((b) => b.remove());
      return box.innerHTML;
    }
    // Qualcosa dell'utente, testo o immagine, in questo pezzo di blocco.
    function pieno(range) {
      return !!range.toString().length || !!range.cloneContents().querySelector('img');
    }
    // Dopo l'incolla il cursore sta in fondo a quello che è entrato: si riporta prima di ciò che c'era dopo.
    function cursoreIndietro(caratteri) {
      const sel = global.getSelection();
      if (!caratteri || !sel || !sel.rangeCount) return;
      const blocco = bloccoDi(sel.anchorNode);
      if (!blocco) return;
      const prima = document.createRange();
      prima.setStart(blocco, 0);
      prima.setEnd(sel.anchorNode, sel.anchorOffset);
      let resta = Math.max(0, prima.toString().length - caratteri);
      // Quello che c'era dopo comincia con un a capo: il cursore gli sta davanti, non sulla riga sotto.
      if (!resta && blocco.firstChild && blocco.firstChild.nodeName === 'BR') { sel.collapse(blocco, 0); return; }
      const w = document.createTreeWalker(blocco, NodeFilter.SHOW_TEXT);
      for (let t = w.nextNode(); t; t = w.nextNode()) {
        if (resta <= t.nodeValue.length) { sel.collapse(t, resta); return; }
        resta -= t.nodeValue.length;
      }
    }
    // Una riga che si unisce al testo di un blocco `tag`: solo in queste forme Chrome non le fissa addosso lo stile del
    // paragrafo (#1697.4).
    function unita(tag, t) {
      return tag === 'blockquote' ? `<blockquote><p>${t}</p></blockquote>` : `<${tag}>${t}</${tag}>`;
    }

    // Il testo semplice nel foglio, nel punto della selezione: una strada sola per l'incolla e per il rilascio.
    function incollaTesto(text) {
      const righe = text.split(/\r\n?|\n/);
      if (righe.length < INCOLLA_A_RIGHE) document.execCommand('insertText', false, text);
      else incollaLungo(righe);
    }

    // ── Il cursore dopo Annulla e Ripeti ──
    // L'incolla lungo allarga la selezione fino in fondo al blocco, e Chrome annullando riseleziona quella: la lettera
    // dopo cancellava testo che l'utente non aveva scelto (#3380.2). Il passo si riconosce da un nodo che è entrato con lui.
    const incollati = [];
    // Un posto contato fra i figli di un titolo Chrome lo sbaglia quando la freccia che lo chiude si rifà: si tiene il
    // testo, o l'a capo, che gli sta accanto.
    function posto(n, i) {
      if (!n || n === docEl || n.nodeType !== 1) return [n, i];
      let dopo = n.childNodes[i];
      while (dopo && dopo.firstChild && dopo.isContentEditable) dopo = dopo.firstChild;
      if (dopo && /^(#text|BR|IMG)$/.test(dopo.nodeName)) return [dopo, 0];
      const prima = n.childNodes[i - 1];
      return prima && prima.nodeType === 3 ? [prima, prima.length] : [n, i];
    }
    const punto = () => { const s = global.getSelection(); return [...posto(s.anchorNode, s.anchorOffset), ...posto(s.focusNode, s.focusOffset)]; };
    function torna([a, ai, f, fi]) {
      const sta = (n, i) => docEl.contains(n) && i <= (n.nodeType === 3 ? n.length : n.childNodes.length);
      if (sta(a, ai) && sta(f, fi)) global.getSelection().setBaseAndExtent(a, ai, f, fi);
    }
    function incollaLungo(righe, opzioni) {
      const prima = punto();
      if (!scriviRighe(righe, opzioni)) return;
      const dopo = punto();
      incollati.push({ nodo: dopo[0], dentro: true, prima, dopo });
    }
    function dopoInput(e) {
      if (ancorePiantate) togliAncore();
      for (const x of incollati) {
        const dentro = x.nodo.isConnected;
        if (dentro === x.dentro) continue;
        x.dentro = dentro;
        if (!dentro && e.inputType === 'historyUndo') torna(x.prima);
        else if (dentro && e.inputType === 'historyRedo') torna(x.dopo);
      }
    }

    // `giaHtml`: righe già scritte in HTML, coi loro collegamenti. Dice se ha allargato la selezione dell'utente.
    function scriviRighe(righe, { giaHtml = false } = {}) {
      const scritta = (x) => (giaHtml ? x : spaziVisibili(x));
      const riga = (x) => (x ? scritta(x) : '<br>');
      const aCapo = () => { if (giaHtml) inserisci(righe.join('<br>')); else document.execCommand('insertText', false, righe.join('\n')); };
      const sel = global.getSelection();
      const r = sel && sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
      const ultima = righe.length - 1;
      // `primo` è il tag della prima riga: in una citazione ogni riga resta citazione, come con l'incolla corto. `davanti` e
      // `dopo` sono quello che c'era prima e dopo la selezione nel suo blocco, e stanno nella prima e nell'ultima riga.
      // `testa` e `coda` sono il blocco al cui testo si uniscono la prima e l'ultima riga: una riga vuota non si unisce, e
      // resterebbe in più (#1697.4). In testa la regge l'ancora, perché l'«a capo» dopo una selezione fra due blocchi
      // lascia un blocco vuoto.
      const frammento = (primo, { davanti = '', dopo = '', testa = '', coda = '' } = {}) => righe.map((x, i) => {
        if (testa && i === 0) return unita(testa, x ? scritta(x) : ANCORA);
        if (coda && i === ultima) return x ? unita(coda, scritta(x)) : A_CAPO;
        const t = i === 0 || primo === 'blockquote' ? primo : 'p';
        return `<${t}${i === 0 && davanti ? attributi : ''}>${i === 0 ? davanti : ''}${i === ultima && dopo ? scritta(x) + dopo : riga(x)}</${t}>`;
      }).join('');
      const scegli = (range) => { sel.removeAllRanges(); sel.addRange(range); };
      const inserisci = (html) => document.execCommand('insertHTML', false, html);
      if (!r) { aCapo(); return false; }
      const dentro = (n, giu) => {
        while (n && n.nodeType === 1 && !BLOCCO.test(n.tagName) && (giu ? n.firstElementChild : n.lastElementChild)) n = giu ? n.firstElementChild : n.lastElementChild;
        return n;
      };
      // Il cursore posato sul foglio fra due blocchi (un clic nel vuoto) va dentro il blocco accanto.
      if (r.collapsed && r.startContainer === docEl) {
        const prima = docEl.childNodes[r.startOffset - 1];
        const accanto = dentro(prima || docEl.childNodes[r.startOffset], !prima);
        if (accanto && accanto.nodeType === 1 && BLOCCO.test(accanto.tagName)) {
          r.selectNodeContents(accanto);
          // In un blocco vuoto si sta prima del suo segnaposto <br>, non dopo: dopo, il <br> diventerebbe una riga in più.
          r.collapse(!prima || !pieno(r));
        }
      }
      // Una selezione appoggiata al foglio (tutto il documento, o fino a un'immagine in fondo) parte e finisce nei blocchi.
      if (!r.collapsed && r.startContainer === docEl && docEl.childNodes[r.startOffset]) {
        const b = dentro(docEl.childNodes[r.startOffset], true);
        const w = b.nodeType === 1 ? document.createTreeWalker(b, NodeFilter.SHOW_TEXT) : null;
        let t = w ? w.nextNode() : b;
        while (t && w && t.parentNode.closest('[contenteditable="false"]')) t = w.nextNode();
        r.setStart(t || b, 0);
      }
      if (!r.collapsed && r.endContainer === docEl && r.endOffset > 0) {
        const b = dentro(docEl.childNodes[r.endOffset - 1], false);
        r.setEnd(b, b.nodeType === 3 ? b.length : b.childNodes.length);
      }
      const blocco = bloccoDi(r.startContainer);
      const bloccoFine = bloccoDi(r.endContainer);
      if (!blocco || !bloccoFine) {
        // Un foglio senza blocchi e senza testo prende l'HTML così com'è; altrove, fuori da un blocco, riga per riga.
        if (!docEl.textContent.split(ANCORA).join('').trim() && !docEl.querySelector('img')) inserisci(frammento('p'));
        else aCapo();
        return false;
      }
      const prima = document.createRange();
      prima.setStart(blocco, 0);
      prima.setEnd(r.startContainer, r.startOffset);
      const dopo = document.createRange();
      dopo.setStart(r.endContainer, r.endOffset);
      dopo.setEnd(bloccoFine, bloccoFine.childNodes.length);
      // Nel codice le righe restano codice (#1697.5): entrano come testo, coi loro a capo. L'ultimo a capo di un blocco di
      // codice non si vede: una riga vuota in fondo ne vuole uno in più, dopo il cursore.
      const codice = blocco.closest('pre');
      if (codice) {
        const inFondo = !righe[ultima] && !dopo.toString();
        let html = (giaHtml ? righe.join('\n').replace(/&nbsp;/g, ' ') : esc(righe.join('\n'))) + (inFondo ? '\n' : '');
        let indietro = inFondo ? 1 : 0;
        // Una selezione che finisce fuori dal codice: si riscrive tutto, o l'ultima riga resterebbe fuori.
        const esce = !codice.contains(r.endContainer);
        if (esce) {
          const testa = document.createRange();
          testa.setStart(codice, 0);
          testa.setEnd(r.startContainer, r.startOffset);
          indietro += dopo.toString().length;
          html = (pieno(testa) ? htmlDi(testa) : '') + html + (pieno(dopo) ? htmlDi(dopo) : '');
          r.setStart(codice, 0);
          r.setEnd(bloccoFine, bloccoFine.childNodes.length);
        }
        scegli(r);
        inserisci(html);
        // Si conta dalla fine del blocco: in fondo a una riga vuota Chrome il cursore l'ha già messo un a capo prima.
        const scritto = indietro ? bloccoDi(sel.anchorNode) : null;
        if (scritto) { sel.collapse(scritto, scritto.childNodes.length); cursoreIndietro(indietro); }
        return esce;
      }
      // Quello che seguiva si legge prima dell'incolla: un Range segue il foglio, e dopo non dice più cosa seguiva. Le righe
      // di codice che finiscono in un altro blocco restano righe.
      const daCodice = !!bloccoFine.closest('pre');
      const restoDopo = (daCodice ? dopo.toString().replace(/\n/g, '') : dopo.toString()).length;
      const htmlDopo = !pieno(dopo) ? ''
        : daCodice ? htmlDi(dopo).replace(/(^|>)([^<]+)/g, (_, a, t) => a + t.split('\n').map(spaziFissi).join('<br>'))
          : htmlDi(dopo);
      const finoInFondo = () => { const f = r.cloneRange(); f.setEnd(bloccoFine, bloccoFine.childNodes.length); return f; };
      // Subito dopo un a capo (Maiusc+Invio) non c'è testo a cui unirsi, e Chrome annidava i blocchi uno dentro l'altro: il
      // blocco si riscrive intero, con quello che aveva davanti (#3380.2).
      const aCapoPrima = [...blocco.querySelectorAll('br')].filter((br) => prima.comparePoint(br, 0) === 0).pop();
      let daCapo = false;
      if (aCapoPrima) {
        const fra = prima.cloneRange();
        fra.setStartAfter(aCapoPrima);
        daCapo = !pieno(fra);
      }
      const davanti = pieno(prima) || daCapo ? htmlDi(prima) : '';

      // In una voce di elenco le righe diventano voci: la prima continua la voce, l'ultima si porta dietro il resto, anche
      // quando la selezione finisce in un'altra voce o fuori dall'elenco. Le voci entrano senza l'elenco intorno: un elenco
      // intero Chrome lo travasa voce per voce e lo paga al quadrato (4.000 righe, 5 s contro 0,1).
      if (blocco.tagName === 'LI') {
        const voci = righe.map((x, i) => `<li>${i === 0 ? davanti : ''}${(i === 0 && davanti && !daCapo) || (i === ultima && htmlDopo) ? scritta(x) : riga(x)}${i === ultima ? htmlDopo : ''}</li>`).join('');
        const tutta = finoInFondo();
        tutta.setStart(blocco, 0);
        scegli(tutta);
        inserisci(voci);
        cursoreIndietro(restoDopo);
        return true;
      }
      const tag = /^(H[1-6]|BLOCKQUOTE|DIV)$/.test(blocco.tagName) ? blocco.tagName.toLowerCase() : 'p';
      // Riscritto intero, il blocco resta allineato com'era, e una sezione chiusa resta chiusa.
      const attributi = /^T[DH]$/.test(blocco.tagName) ? ''
        : `${blocco.style.textAlign ? ` style="text-align:${blocco.style.textAlign}"` : ''}${blocco.dataset.collapsed === '1' ? ' data-collapsed="1"' : ''}`;
      // Testo prima della selezione: la si porta in fondo al blocco, così l'HTML entra dopo di lui e la prima riga si unisce
      // al testo; quello che seguiva chiude l'ultima riga.
      if (pieno(prima) && !daCapo) {
        scegli(finoInFondo());
        if (!righe[0]) ancorePiantate = true;
        inserisci(frammento(tag, { dopo: htmlDopo, testa: tag }));
        if (!righe[0]) togliAncore();
        cursoreIndietro(restoDopo);
        return true;
      }
      // Testo solo dopo, nello stesso blocco: l'HTML entra prima, e l'ultima riga si unisce al testo che resta.
      if (pieno(dopo) && blocco === bloccoFine && !daCapo) {
        scegli(r);
        inserisci(frammento(tag, { coda: tag }));
        return false;
      }
      // Il blocco resterebbe vuoto, o resta la fine di un altro, che chiude l'ultima riga (lasciata in un elenco, Chrome ci
      // metteva accanto dei paragrafi, e il salvataggio li perdeva: #1697.4). Un carattere invisibile, in un paragrafo suo
      // piantato prima e fuori dall'annulla, tiene il posto finché l'HTML non è entrato, poi se ne va (#1697.2). A quel
      // paragrafo si unisce una seconda ancora, così la prima riga resta un blocco suo.
      const z = document.createTextNode(ANCORA);
      ancorePiantate = true;
      const suo = document.createElement('p');
      suo.appendChild(z);
      if (/^T[DH]$/.test(blocco.tagName)) blocco.insertBefore(suo, blocco.firstChild);
      else blocco.parentNode.insertBefore(suo, blocco);
      const fino = finoInFondo();
      fino.setStart(z, 1);
      scegli(fino);
      inserisci(unita('p', ANCORA) + frammento(tag, { davanti, dopo: htmlDopo }));
      if (suo.isConnected && !suo.textContent.split(ANCORA).join('') && !suo.querySelector('img')) suo.remove();
      // Chrome tiene il nodo dell'ancora per l'annulla, che lo rimetterebbe pieno.
      if (!z.isConnected) z.data = '';
      togliAncore();
      cursoreIndietro(restoDopo);
      return true;
    }
    // L'ancora che un annulla o un ripeti rimettono nel foglio se ne va al primo input. Solo in coda al suo nodo: lì
    // toglierla non sposta niente di quello che l'annulla ricorda.
    let ancorePiantate = false;
    function togliAncore() {
      const w = document.createTreeWalker(docEl, NodeFilter.SHOW_TEXT);
      for (let t = w.nextNode(); t; t = w.nextNode()) {
        while (t.data.endsWith(ANCORA)) t.deleteData(t.data.length - 1, 1);
      }
    }

    // I blocchi con del testo loro: quelli che il Conteggio chiama paragrafi.
    function blocchiScritti() {
      const visti = new Set();
      const w = document.createTreeWalker(docEl, NodeFilter.SHOW_TEXT);
      for (let t = w.nextNode(); t; t = w.nextNode()) {
        if (!t.data.trim() || t.parentNode.closest('.ed-collapse-toggle')) continue;
        visti.add(bloccoDi(t));
      }
      return visti.size;
    }

    return { incollaTesto, incollaLungo, dopoInput, blocchiScritti };
  }

  global.SN_EDITOR_INCOLLA = Object.freeze({ crea, ANCORA, spaziVisibili });
})(globalThis);
