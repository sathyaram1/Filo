// La vista codice dell'Editor (#1435): una textarea vera (annulla, selezione, tastiere del telefono) sopra uno strato
// colorato che disegna solo le righe in vista, coi numeri di riga accanto. Non salva e non parla col main: lo fa
// codice.js. I colori: src/shared/evidenziaCodice.js.

(function (global) {
  'use strict';

  const ALTEZZA = 20;      // px di una riga: uguale a --cd-riga in codice.css
  const BORDO = 10;        // px sopra la prima riga, uguale al padding della textarea
  const MARGINE = 40;      // righe disegnate oltre la vista, per scorrere senza vuoti
  // Una riga più lunga si disegna senza colori: centomila caratteri in pezzi colorati fermerebbero la pagina.
  const RIGA_MAX_COLORI = 4000;
  const APRE = { '{': '}', '[': ']', '(': ')' };

  const esc = (s) => s.replace(/[&<>]/g, (c) => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : '&gt;'));

  function pezziHtml(pezzi, segni) {
    let out = '';
    let pos = 0;
    for (const [cls, t] of pezzi) {
      if (!segni.length) {
        out += cls ? `<span class="tk-${cls}">${esc(t)}</span>` : esc(t);
        pos += t.length;
        continue;
      }
      let i = 0;
      while (i < t.length) {
        const abs = pos + i;
        const dentro = segni.find((m) => abs >= m.s && abs < m.e);
        const prossimo = segni.reduce((a, m) => (m.s > abs ? Math.min(a, m.s) : a), Infinity);
        const fine = Math.min(t.length, (dentro ? dentro.e : prossimo) - pos);
        const pezzo = esc(t.slice(i, fine));
        const h = cls ? `<span class="tk-${cls}">${pezzo}</span>` : pezzo;
        out += dentro ? `<mark class="cd-segno${dentro.ora ? ' cd-segno-ora' : ''}">${h}</mark>` : h;
        i = fine;
      }
      pos += t.length;
    }
    return out;
  }

  // opts: { codice: bool (falso: testo semplice, va a capo e niente colori), lingua, rientro, etichetta,
  //         onCambio(), onCursore(pos) }
  function crea(host, opts = {}) {
    const E = global.SN_EVIDENZIA_CODICE;
    const codice = opts.codice !== false;
    host.classList.add('cd-host');
    host.classList.toggle('cd-prosa', !codice);
    host.innerHTML = '<div class="cd-numeri" aria-hidden="true"><div class="cd-numeri-dentro"></div></div>'
      + '<div class="cd-vista"><div class="cd-dentro"><div class="cd-colori" aria-hidden="true"></div>'
      + '<textarea class="cd-testo" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off"></textarea></div></div>';
    const numeri = host.querySelector('.cd-numeri');
    const numeriDentro = host.querySelector('.cd-numeri-dentro');
    const vista = host.querySelector('.cd-vista');
    const dentro = host.querySelector('.cd-dentro');
    const colori = host.querySelector('.cd-colori');
    const ta = host.querySelector('.cd-testo');
    ta.setAttribute('wrap', codice ? 'off' : 'soft');
    ta.setAttribute('aria-label', opts.etichetta || 'Testo del file');
    if (!codice) ta.spellcheck = true;

    let lingua = opts.lingua || 'testo';
    let rientro = opts.rientro || '  ';
    let righe = [''];
    let inizi = [0];
    let stati = [null];
    let validi = 0;
    let ultimoValore = '';
    let larghezzaCar = 7.8;
    let disegno = 0;
    let liberaTab = false;
    const ricerca = { testo: '', colpi: [], ora: -1 };

    function misura() {
      const prova = document.createElement('span');
      prova.className = 'cd-misura';
      prova.textContent = '0'.repeat(100);
      colori.appendChild(prova);
      const w = prova.getBoundingClientRect().width / 100;
      prova.remove();
      if (w > 0) larghezzaCar = w;
    }

    function rifai(valore) {
      righe = valore.split('\n');
      inizi = new Array(righe.length);
      let o = 0;
      for (let i = 0; i < righe.length; i++) { inizi[i] = o; o += righe[i].length + 1; }
    }

    function rigaDi(offset) {
      let lo = 0;
      let hi = inizi.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (inizi[mid] <= offset) lo = mid; else hi = mid - 1;
      }
      return lo;
    }

    function dimensioni() {
      if (!codice) {
        ta.style.height = 'auto';
        ta.style.height = `${Math.max(ta.scrollHeight, vista.clientHeight - 40)}px`;
        return;
      }
      let max = 0;
      for (const r of righe) {
        const n = r.length + (r.includes('\t') ? (r.match(/\t/g).length * 3) : 0);
        if (n > max) max = n;
      }
      const cifre = String(righe.length).length;
      numeri.style.width = `${Math.max(3, cifre) * larghezzaCar + 28}px`;
      const alto = righe.length * ALTEZZA + BORDO * 2;
      ta.style.height = `${alto}px`;
      ta.style.width = `${Math.max(vista.clientWidth, Math.ceil(max * larghezzaCar) + 240)}px`;
      dentro.style.height = `${alto + Math.round(vista.clientHeight * 0.4)}px`;
      dentro.style.width = ta.style.width;
    }

    function assicuraStati(fino) {
      while (validi < fino && validi < righe.length) {
        const r = righe[validi];
        stati[validi + 1] = r.length > RIGA_MAX_COLORI ? stati[validi] : E.riga(lingua, r, stati[validi]).stato;
        validi++;
      }
    }

    function disegna() {
      disegno = 0;
      if (!codice) return;
      const sc = vista.scrollTop;
      const primo = Math.max(0, Math.floor((sc - BORDO) / ALTEZZA) - MARGINE);
      const ultimo = Math.min(righe.length, Math.ceil((sc + vista.clientHeight) / ALTEZZA) + MARGINE);
      assicuraStati(primo);
      const cursore = rigaDi(ta.selectionEnd);
      let html = '';
      let num = '';
      let stato = stati[primo];
      for (let i = primo; i < ultimo; i++) {
        const r = righe[i];
        let pezzi;
        if (r.length > RIGA_MAX_COLORI) pezzi = [['', r]];
        else {
          const out = E.riga(lingua, r, stato);
          pezzi = out.pezzi;
          stato = out.stato;
        }
        if (i === validi) { stati[i + 1] = stato; validi = i + 1; }
        html += `<div class="cd-r">${pezziHtml(pezzi, segniDi(i))}</div>`;
        num += `<div class="cd-n${i === cursore ? ' cd-n-ora' : ''}">${i + 1}</div>`;
      }
      colori.style.transform = `translateY(${BORDO + primo * ALTEZZA}px)`;
      colori.innerHTML = html;
      numeriDentro.style.transform = `translateY(${BORDO + primo * ALTEZZA - sc}px)`;
      numeriDentro.innerHTML = num;
    }

    function pianifica() {
      if (!disegno) disegno = requestAnimationFrame(disegna);
    }

    function segniDi(i) {
      if (!ricerca.colpi.length) return [];
      const a = inizi[i];
      const b = a + righe[i].length;
      const out = [];
      for (let k = 0; k < ricerca.colpi.length; k++) {
        const c = ricerca.colpi[k];
        if (c.e <= a) continue;
        if (c.s > b) break;
        out.push({ s: Math.max(0, c.s - a), e: Math.min(righe[i].length, c.e - a), ora: k === ricerca.ora });
      }
      return out.filter((m) => m.e > m.s);
    }

    // L'annulla è della vista, non della textarea: quella nativa annulla una lettera per volta. Ogni cambio è la parte
    // diversa fra prima e dopo; le battute di fila (e le cancellazioni) si uniscono finché non passa una pausa o un a capo.
    const annulli = [];
    const ripetibili = [];
    let selPrima = [0, 0];
    let applicando = false;
    let gruppo = null;

    function registra(p, rimosso, inserito) {
      const t = Date.now();
      const passo = { p, rimosso, inserito, sel: selPrima.slice(), dopo: [ta.selectionStart, ta.selectionEnd], t };
      ripetibili.length = 0;
      if (gruppo) { gruppo.passi.push(passo); return; }
      const u = annulli[annulli.length - 1];
      const ultimo = u && u.passi.length === 1 ? u.passi[0] : null;
      const scrive = !rimosso && inserito.length === 1 && inserito !== '\n';
      const cancella = !inserito && rimosso.length === 1;
      if (ultimo && t - ultimo.t < 2000) {
        if (scrive && !ultimo.rimosso && !/\n/.test(ultimo.inserito) && ultimo.p + ultimo.inserito.length === p) {
          ultimo.inserito += inserito; ultimo.dopo = passo.dopo; ultimo.t = t; return;
        }
        if (cancella && !ultimo.inserito && ultimo.p === p + 1) {
          ultimo.rimosso = rimosso + ultimo.rimosso; ultimo.p = p; ultimo.dopo = passo.dopo; ultimo.t = t; return;
        }
        if (cancella && !ultimo.inserito && ultimo.p === p) {
          ultimo.rimosso += rimosso; ultimo.dopo = passo.dopo; ultimo.t = t; return;
        }
      }
      annulli.push({ passi: [passo] });
      if (annulli.length > 2000) annulli.shift();
    }

    function applicaPassi(passi, indietro) {
      applicando = true;
      try {
        const ordine = indietro ? passi.slice().reverse() : passi;
        for (const x of ordine) {
          const via = indietro ? x.inserito : x.rimosso;
          const metti = indietro ? x.rimosso : x.inserito;
          ta.setRangeText(metti, x.p, x.p + via.length, 'end');
        }
        const sel = indietro ? passi[0].sel : passi[passi.length - 1].dopo;
        ta.setSelectionRange(Math.min(sel[0], ta.value.length), Math.min(sel[1], ta.value.length));
        dopoCambio();
      } finally { applicando = false; }
      cursoreInVista();
      avvisaCursore();
      try { opts.onCambio && opts.onCambio(); } catch (_) {}
    }

    function annulla() {
      const g = annulli.pop();
      if (!g) return false;
      applicaPassi(g.passi, true);
      ripetibili.push(g);
      return true;
    }

    function ripeti() {
      const g = ripetibili.pop();
      if (!g) return false;
      applicaPassi(g.passi, false);
      annulli.push(g);
      return true;
    }

    // Più modifiche fatte insieme (sostituisci tutto, una risposta dell'Aiuto) si annullano con un passo solo.
    function insieme(fn) {
      if (gruppo) return fn();
      gruppo = { passi: [] };
      try { return fn(); } finally {
        const g = gruppo;
        gruppo = null;
        if (g.passi.length) { annulli.push(g); if (annulli.length > 2000) annulli.shift(); }
      }
    }

    // Dopo ogni cambio del testo: gli stati delle righe valgono fino alla prima riga toccata.
    function dopoCambio() {
      const v = ta.value;
      let p = 0;
      const lim = Math.min(v.length, ultimoValore.length);
      while (p < lim && v.charCodeAt(p) === ultimoValore.charCodeAt(p)) p++;
      if (!applicando && v !== ultimoValore) {
        let q = 0;
        while (q < lim - p && v.charCodeAt(v.length - 1 - q) === ultimoValore.charCodeAt(ultimoValore.length - 1 - q)) q++;
        registra(p, ultimoValore.slice(p, ultimoValore.length - q), v.slice(p, v.length - q));
      }
      ultimoValore = v;
      rifai(v);
      validi = Math.min(validi, rigaDi(p));
      stati.length = validi + 1;
      if (ricerca.testo) trova(ricerca.testo, { tieni: true });
      dimensioni();
      pianifica();
    }

    // Il cursore sempre in vista: la textarea non scorre da sé, scorre il suo contenitore.
    function cursoreInVista() {
      if (!codice) return;
      const pos = ta.selectionEnd;
      const r = rigaDi(pos);
      const col = pos - inizi[r];
      const y = BORDO + r * ALTEZZA;
      const x = col * larghezzaCar;
      if (y < vista.scrollTop) vista.scrollTop = y - ALTEZZA;
      else if (y + ALTEZZA > vista.scrollTop + vista.clientHeight) vista.scrollTop = y + ALTEZZA * 2 - vista.clientHeight;
      const visibile = vista.clientWidth - 40;
      if (x < vista.scrollLeft) vista.scrollLeft = Math.max(0, x - 40);
      else if (x > vista.scrollLeft + visibile) vista.scrollLeft = x - visibile + 40;
    }

    function posizione() {
      const s = ta.selectionStart;
      const e = ta.selectionEnd;
      const r = rigaDi(e);
      return { riga: r + 1, colonna: e - inizi[r] + 1, selezionati: Math.abs(e - s), righe: righe.length };
    }

    function avvisaCursore() {
      pianifica();
      try { opts.onCursore && opts.onCursore(posizione()); } catch (_) {}
    }

    // Ogni modifica passa da qui: entra nella pila dell'annulla della textarea come una battitura.
    function inserisci(testo, da, a, { selezione = null, tieniFuoco = false } = {}) {
      const prima = document.activeElement;
      selPrima = [ta.selectionStart, ta.selectionEnd];
      ta.focus();
      ta.setSelectionRange(da, a);
      let fatto = false;
      try { fatto = testo ? document.execCommand('insertText', false, testo) : (da === a || document.execCommand('delete')); } catch (_) { fatto = false; }
      if (!fatto) {
        ta.setRangeText(testo, da, a, 'end');
        ta.dispatchEvent(new Event('input', { bubbles: true }));
      }
      if (selezione) ta.setSelectionRange(selezione[0], selezione[1]);
      if (tieniFuoco && prima && prima !== ta && prima.isConnected && typeof prima.focus === 'function') prima.focus();
      cursoreInVista();
      avvisaCursore();
    }

    function righeSelezionate() {
      const v = ta.value;
      const s = ta.selectionStart;
      let e = ta.selectionEnd;
      if (e > s && v[e - 1] === '\n') e--;
      const da = v.lastIndexOf('\n', s - 1) + 1;
      let a = v.indexOf('\n', e);
      if (a < 0) a = v.length;
      return { da, a, blocco: v.slice(da, a) };
    }

    function togliUnRientro(l) {
      if (l.startsWith('\t')) return l.slice(1);
      const spazi = /^ */.exec(l)[0].length;
      const quanti = rientro === '\t' ? Math.min(spazi, 4) : Math.min(spazi, rientro.length);
      return l.slice(quanti);
    }

    function rientra(indietro) {
      const s = ta.selectionStart;
      const e = ta.selectionEnd;
      const v = ta.value;
      const suPiuRighe = v.slice(s, e).includes('\n');
      if (!indietro && !suPiuRighe) { inserisci(rientro, s, e); return; }
      const { da, a, blocco } = righeSelezionate();
      const linee = blocco.split('\n');
      const nuove = linee.map((l) => (indietro ? togliUnRientro(l) : (l.length ? rientro + l : l)));
      const nuovo = nuove.join('\n');
      if (nuovo === blocco) return;
      if (!suPiuRighe) {
        const tolti = blocco.length - nuovo.length;
        const caret = Math.max(da, s - tolti);
        inserisci(nuovo, da, a, { selezione: [caret, caret] });
        return;
      }
      inserisci(nuovo, da, a, { selezione: [da, da + nuovo.length] });
    }

    function aCapo() {
      const v = ta.value;
      const s = ta.selectionStart;
      const e = ta.selectionEnd;
      const inizio = v.lastIndexOf('\n', s - 1) + 1;
      const riga = v.slice(inizio, s);
      const ind = /^[ \t]*/.exec(riga)[0];
      const finale = riga.trimEnd();
      const ultimo = finale[finale.length - 1];
      const apre = codice && (APRE[ultimo] || (ultimo === ':' && lingua === 'python'));
      const dopo = v[e];
      if (apre && APRE[ultimo] && dopo === APRE[ultimo]) {
        const t = `\n${ind}${rientro}\n${ind}`;
        const caret = s + 1 + ind.length + rientro.length;
        inserisci(t, s, e, { selezione: [caret, caret] });
        return;
      }
      inserisci(`\n${ind}${apre ? rientro : ''}`, s, e);
    }

    function chiusa(car) {
      const s = ta.selectionStart;
      if (s !== ta.selectionEnd) return false;
      const v = ta.value;
      const inizio = v.lastIndexOf('\n', s - 1) + 1;
      const prima = v.slice(inizio, s);
      if (!prima || prima.trim()) return false;
      const meno = togliUnRientro(prima);
      if (meno === prima) return false;
      inserisci(meno + car, inizio, s);
      return true;
    }

    // Il menu Modifica (Mac) e il tasto destro chiedono l'annulla nativo: passa dal nostro.
    ta.addEventListener('beforeinput', (e) => {
      if (e.inputType === 'historyUndo') { e.preventDefault(); annulla(); return; }
      if (e.inputType === 'historyRedo') { e.preventDefault(); ripeti(); return; }
      selPrima = [ta.selectionStart, ta.selectionEnd];
    });
    ta.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const k = e.key.toLowerCase();
        if (k === 'z' && !e.shiftKey) { e.preventDefault(); annulla(); return; }
        if ((k === 'z' && e.shiftKey) || (k === 'y' && !e.shiftKey)) { e.preventDefault(); ripeti(); return; }
      }
      const mod = e.ctrlKey || e.metaKey || e.altKey;
      if (e.key === 'Tab' && !mod) {
        // Esc e poi Tab esce dal campo: senza, chi usa la tastiera resterebbe chiuso dentro.
        if (liberaTab) { liberaTab = false; return; }
        e.preventDefault();
        rientra(e.shiftKey);
        return;
      }
      liberaTab = e.key === 'Escape';
      if (!codice) return;
      if (e.key === 'Enter' && !mod && !e.shiftKey) { e.preventDefault(); aCapo(); return; }
      if ((e.key === '}' || e.key === ']' || e.key === ')') && !e.ctrlKey && !e.metaKey && chiusa(e.key)) e.preventDefault();
    });
    ta.addEventListener('input', () => { dopoCambio(); cursoreInVista(); avvisaCursore(); try { opts.onCambio && opts.onCambio(); } catch (_) {} });
    ta.addEventListener('keyup', avvisaCursore);
    ta.addEventListener('click', avvisaCursore);
    ta.addEventListener('select', avvisaCursore);
    document.addEventListener('selectionchange', () => { if (document.activeElement === ta) avvisaCursore(); });
    // Una textarea che scorre da sé sfaserebbe i colori: si allarga, e torna a zero.
    ta.addEventListener('scroll', () => { if (codice && (ta.scrollLeft || ta.scrollTop)) { ta.scrollLeft = 0; ta.scrollTop = 0; dimensioni(); } });
    vista.addEventListener('scroll', () => {
      numeriDentro.style.transform = `translateY(${BORDO - vista.scrollTop}px)`;
      pianifica();
    }, { passive: true });
    try { new ResizeObserver(() => { dimensioni(); pianifica(); }).observe(vista); } catch (_) {}
    // Un clic nello spazio sotto l'ultima riga porta il cursore in fondo, come in ogni editor.
    vista.addEventListener('mousedown', (e) => {
      if ((e.target === dentro || e.target === colori) && e.button === 0) {
        e.preventDefault();
        ta.focus();
        ta.setSelectionRange(ta.value.length, ta.value.length);
        avvisaCursore();
      }
    });

    function imposta(valore) {
      ta.value = valore;
      // Un file si apre dall'inizio: il cursore in fondo farebbe scorrere un file lungo all'ultima riga.
      ta.setSelectionRange(0, 0);
      ultimoValore = valore;
      annulli.length = 0;
      ripetibili.length = 0;
      rifai(valore);
      stati = [null];
      validi = 0;
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { misura(); dimensioni(); pianifica(); }).catch(() => {});
      misura();
      dimensioni();
      disegna();
    }

    // Un testo nuovo arrivato da fuori (il file cambiato su disco, una risposta dell'Aiuto): cambia solo la parte
    // diversa, così cursore e annulla restano.
    function sostituisciTutto(nuovo, { tieniFuoco = true } = {}) {
      const v = ta.value;
      if (v === nuovo) return false;
      let p = 0;
      const lim = Math.min(v.length, nuovo.length);
      while (p < lim && v.charCodeAt(p) === nuovo.charCodeAt(p)) p++;
      let q = 0;
      while (q < lim - p && v.charCodeAt(v.length - 1 - q) === nuovo.charCodeAt(nuovo.length - 1 - q)) q++;
      const caret = ta.selectionEnd;
      inserisci(nuovo.slice(p, nuovo.length - q), p, v.length - q, { tieniFuoco });
      const dopo = caret <= p ? caret : Math.min(nuovo.length, caret + (nuovo.length - v.length));
      ta.setSelectionRange(dopo, dopo);
      return true;
    }

    // Maiuscole solo se chi cerca ne scrive una («smart case»): «nome» trova anche Nome, «Nome» solo Nome.
    function trova(testo, { tieni = false } = {}) {
      ricerca.testo = String(testo || '');
      ricerca.colpi = [];
      if (ricerca.testo) {
        const esatte = /\p{Lu}/u.test(ricerca.testo);
        const pagliaio = esatte ? ta.value : ta.value.toLowerCase();
        const ago = esatte ? ricerca.testo : ricerca.testo.toLowerCase();
        let i = pagliaio.indexOf(ago);
        while (i >= 0 && ricerca.colpi.length < 100000) {
          ricerca.colpi.push({ s: i, e: i + ago.length });
          i = pagliaio.indexOf(ago, i + Math.max(1, ago.length));
        }
      }
      if (!tieni || ricerca.ora >= ricerca.colpi.length) {
        const dal = ta.selectionStart;
        const k = ricerca.colpi.findIndex((c) => c.s >= dal);
        ricerca.ora = ricerca.colpi.length ? (k >= 0 ? k : 0) : -1;
      }
      pianifica();
      return { totale: ricerca.colpi.length, ora: ricerca.ora };
    }

    function mostraColpo() {
      const c = ricerca.colpi[ricerca.ora];
      if (!c) return;
      ta.setSelectionRange(c.s, c.e);
      cursoreInVista();
      pianifica();
    }

    function vai(passo) {
      if (!ricerca.colpi.length) return { totale: 0, ora: -1 };
      const n = ricerca.colpi.length;
      ricerca.ora = ((ricerca.ora + passo) % n + n) % n;
      mostraColpo();
      return { totale: n, ora: ricerca.ora };
    }

    function sostituisciUno(con) {
      const c = ricerca.colpi[ricerca.ora];
      if (!c) return { totale: 0, ora: -1 };
      inserisci(String(con || ''), c.s, c.e, { tieniFuoco: true });
      const dopo = c.s + String(con || '').length;
      const r = trova(ricerca.testo, { tieni: true });
      const k = ricerca.colpi.findIndex((x) => x.s >= dopo);
      ricerca.ora = ricerca.colpi.length ? (k >= 0 ? k : 0) : -1;
      mostraColpo();
      return { ...r, ora: ricerca.ora };
    }

    function sostituisciTutti(con) {
      if (!ricerca.colpi.length) return 0;
      const v = ta.value;
      let out = '';
      let da = 0;
      for (const c of ricerca.colpi) { out += v.slice(da, c.s) + String(con || ''); da = c.e; }
      out += v.slice(da);
      const n = ricerca.colpi.length;
      sostituisciTutto(out);
      trova(ricerca.testo);
      return n;
    }

    function vaiARiga(n) {
      const r = Math.max(1, Math.min(righe.length, Math.floor(Number(n) || 1))) - 1;
      ta.focus();
      ta.setSelectionRange(inizi[r], inizi[r]);
      vista.scrollTop = Math.max(0, BORDO + r * ALTEZZA - vista.clientHeight / 3);
      avvisaCursore();
    }

    return {
      textarea: ta,
      valore: () => ta.value,
      imposta,
      sostituisciTutto,
      inserisci,
      selezione: () => ({ da: ta.selectionStart, a: ta.selectionEnd, testo: ta.value.slice(ta.selectionStart, ta.selectionEnd) }),
      posizione,
      lingua: (id) => { if (id && id !== lingua) { lingua = id; stati = [null]; validi = 0; pianifica(); } return lingua; },
      rientro: (u) => { if (u) rientro = u; return rientro; },
      trova,
      vai,
      sostituisciUno,
      sostituisciTutti,
      fineRicerca: () => { ricerca.testo = ''; ricerca.colpi = []; ricerca.ora = -1; pianifica(); },
      vaiARiga,
      annulla,
      ripeti,
      insieme,
      fuoco: () => ta.focus(),
      ridisegna: () => { misura(); dimensioni(); disegna(); },
    };
  }

  // Il rientro che un file usa già: tab, o il passo più comune fra righe consecutive.
  function rientroDi(testo) {
    const righe = String(testo || '').split('\n').slice(0, 2000);
    let tab = 0;
    let spazi = 0;
    const passi = {};
    let prec = 0;
    for (const r of righe) {
      if (!r.trim()) continue;
      if (r[0] === '\t') { tab++; continue; }
      const n = /^ */.exec(r)[0].length;
      if (n) spazi++;
      const d = Math.abs(n - prec);
      if (d >= 2 && d <= 8) passi[d] = (passi[d] || 0) + 1;
      prec = n;
    }
    if (tab > spazi) return '\t';
    const migliore = Object.entries(passi).sort((a, b) => b[1] - a[1])[0];
    return ' '.repeat(migliore ? Number(migliore[0]) : 2);
  }

  global.SN_VISTA_CODICE = Object.freeze({ crea, rientroDi, ALTEZZA });
})(typeof globalThis !== 'undefined' ? globalThis : this);
