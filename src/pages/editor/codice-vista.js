// Il testo di un file nel lettore (#1435, #3493): una textarea vera (annulla, selezione, tastiere del telefono) sopra uno
// strato che disegna colori, numeri, segni a margine e password coperte. Non salva e non parla col main: lo fa codice.js.
// I colori: src/shared/evidenziaCodice.js; dove sta un segreto: src/shared/segretiFile.js.

(function (global) {
  'use strict';

  const BORDO = 10;        // px sopra la prima riga, uguale al padding della textarea
  const MARGINE = 40;      // righe disegnate oltre la vista, per scorrere senza vuoti
  // Una riga più lunga si disegna senza colori: centomila caratteri in pezzi colorati fermerebbero la pagina.
  const RIGA_MAX_COLORI = 4000;
  // Oltre, il codice non va a capo: con le righe alte diverse vanno disegnate tutte.
  const A_CAPO_MAX = 600_000;
  // Oltre, i segreti si ricercano quando chi scrive si ferma; intanto quelli noti si spostano col testo.
  const SEGRETI_SUBITO = 300_000;
  const APRE = { '{': '}', '[': ']', '(': ')' };

  const esc = (s) => s.replace(/[&<>]/g, (c) => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : '&gt;'));
  const escAttr = (s) => esc(String(s || '')).replace(/"/g, '&quot;');

  // `segni`: { s, e, tipo: 'colpo'|'ora'|'coperto' } dentro la riga. Un pezzo coperto si disegna a puntini: il testo vero
  // non entra nemmeno nello strato.
  function pezziHtml(pezzi, segni) {
    let out = '';
    let pos = 0;
    for (const [cls, t] of pezzi) {
      let i = 0;
      while (i < t.length) {
        let fine = t.length;
        let classe = '';
        let coperto = false;
        for (const m of segni) {
          const da = m.s - pos;
          const a = m.e - pos;
          if (a <= i || da >= fine) continue;
          if (da > i) { fine = da; continue; }
          fine = Math.min(fine, a);
          if (m.tipo === 'coperto') coperto = true;
          else classe = m.tipo === 'ora' ? 'cd-segno cd-segno-ora' : classe || 'cd-segno';
        }
        const grezzo = t.slice(i, fine);
        let h = coperto ? `<span class="cd-coperto">${'•'.repeat(grezzo.length)}</span>` : cls ? `<span class="tk-${cls}">${esc(grezzo)}</span>` : esc(grezzo);
        if (classe) h = `<mark class="${classe}">${h}</mark>`;
        out += h;
        i = fine;
      }
      pos += t.length;
    }
    return out;
  }

  // opts: { codice, lingua, rientro, etichetta, aCapo, numeri, solaLettura, livello(riga) → classe, segreti: bool,
  //         corpo: px, onCambio(), onCursore(pos), onIncolla({ da, testo }), onSegno(riga, evento) }
  function crea(host, opts = {}) {
    const E = global.SN_EVIDENZIA_CODICE;
    host.classList.add('cd-host');
    host.innerHTML = '<div class="cd-numeri" aria-hidden="true"><div class="cd-numeri-dentro"></div></div>'
      + '<div class="cd-vista"><div class="cd-dentro"><div class="cd-testa-posto"></div><div class="cd-foglio"><div class="cd-colori" aria-hidden="true"></div>'
      + '<textarea class="cd-testo" data-si-conserva spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off"></textarea></div></div></div>';
    const numeri = host.querySelector('.cd-numeri');
    const numeriDentro = host.querySelector('.cd-numeri-dentro');
    const vista = host.querySelector('.cd-vista');
    const dentro = host.querySelector('.cd-dentro');
    const postoTesta = host.querySelector('.cd-testa-posto');
    const foglio = host.querySelector('.cd-foglio');
    const colori = host.querySelector('.cd-colori');
    const ta = host.querySelector('.cd-testo');
    ta.setAttribute('aria-label', opts.etichetta || 'Testo del file');

    let codice = true;
    let aCapo = false;
    let avvolto = false;
    let conNumeri = true;
    let conSegreti = opts.segreti !== false;
    let livello = null;
    let lingua = opts.lingua || 'testo';
    let rientro = opts.rientro || '  ';
    let RIGA = 20;
    let righe = [''];
    let inizi = [0];
    let stati = [null];
    let validi = 0;
    let ultimoValore = '';
    let larghezzaCar = 7.8;
    let disegno = 0;
    let liberaTab = false;
    let segreti = [];
    let attesaSegreti = 0;
    let segni = new Map();
    let disegnate = [];
    const ricerca = { testo: '', esatte: null, colpi: [], ora: -1 };
    const alto = () => foglio.offsetTop;

    function misura() {
      const prova = document.createElement('span');
      prova.className = 'cd-misura';
      prova.textContent = '0'.repeat(100);
      foglio.appendChild(prova);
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

    // ── segreti ───────────────────────────────────────────────────────────
    function cercaSegreti() {
      clearTimeout(attesaSegreti);
      attesaSegreti = 0;
      const S = global.SN_SEGRETI_FILE;
      segreti = conSegreti && S ? S.trova(ta.value) : [];
      pianifica();
    }
    function segretiDopo(p, tolti, messi) {
      if (!conSegreti) return;
      if (ta.value.length <= SEGRETI_SUBITO) { cercaSegreti(); return; }
      const d = messi - tolti;
      segreti = segreti.filter((x) => x.a <= p || x.da >= p + tolti).map((x) => (x.da >= p + tolti ? { ...x, da: x.da + d, a: x.a + d } : x));
      clearTimeout(attesaSegreti);
      attesaSegreti = setTimeout(cercaSegreti, 400);
    }
    // Col cursore dentro si vede: un clic la mostra, e chi la sta scrivendo legge ciò che scrive.
    function scoperto(x) {
      if (document.activeElement !== ta) return false;
      const s = ta.selectionStart;
      const e = ta.selectionEnd;
      if (s !== e) return false;
      return s >= x.da && s <= x.a;
    }

    // ── misure e disegno ──────────────────────────────────────────────────
    function dimensioni() {
      // Dietro un'altra forma non si misura niente: si rifà quando il testo torna davanti, e lo fa `modo`.
      if (!host.offsetParent) return;
      if (avvolto) {
        ta.style.width = '';
        ta.style.height = 'auto';
        ta.style.height = `${Math.max(ta.scrollHeight, codice ? 0 : vista.clientHeight - 40 - alto())}px`;
        dentro.style.height = '';
        dentro.style.width = '';
        return;
      }
      let max = 0;
      for (const r of righe) {
        const n = r.length + (r.includes('\t') ? (r.match(/\t/g).length * 3) : 0);
        if (n > max) max = n;
      }
      numeri.style.width = conNumeri ? `${Math.max(3, String(righe.length).length) * larghezzaCar + 28}px` : '14px';
      const h = righe.length * RIGA + BORDO * 2;
      ta.style.height = `${h}px`;
      ta.style.width = `${Math.max(vista.clientWidth, Math.ceil(max * larghezzaCar) + 240)}px`;
      dentro.style.height = `${alto() + h + (livello ? 0 : Math.round(vista.clientHeight * 0.4))}px`;
      dentro.style.width = ta.style.width;
    }

    function assicuraStati(fino) {
      while (validi < fino && validi < righe.length) {
        const r = righe[validi];
        stati[validi + 1] = r.length > RIGA_MAX_COLORI ? stati[validi] : E.riga(lingua, r, stati[validi]).stato;
        validi++;
      }
    }

    // I segni di una riga, da due elenchi in ordine: `da` dice da dove riprendere, così un file intero si disegna in un passo.
    function segniDi(i, da) {
      const a = inizi[i];
      const b = a + righe[i].length;
      const out = [];
      while (da.c < ricerca.colpi.length && ricerca.colpi[da.c].e <= a) da.c++;
      for (let k = da.c; k < ricerca.colpi.length && ricerca.colpi[k].s <= b; k++) {
        out.push({ s: Math.max(0, ricerca.colpi[k].s - a), e: Math.min(b, ricerca.colpi[k].e) - a, tipo: k === ricerca.ora ? 'ora' : 'colpo' });
      }
      while (da.s < segreti.length && segreti[da.s].a <= a) da.s++;
      for (let k = da.s; k < segreti.length && segreti[k].da <= b; k++) {
        if (!scoperto(segreti[k])) out.push({ s: Math.max(0, segreti[k].da - a), e: Math.min(b, segreti[k].a) - a, tipo: 'coperto' });
      }
      return out.filter((m) => m.e > m.s);
    }

    function numero(i, cursore) {
      const s = segni.get(i + 1);
      return `<div class="cd-n${i === cursore ? ' cd-n-ora' : ''}${s ? ` cd-n-${s.tipo}` : ''}"${s ? ` data-riga="${i + 1}" title="${escAttr(s.detto)}"` : ''}>${conNumeri ? i + 1 : ''}</div>`;
    }

    function righeHtml(primo, ultimo) {
      assicuraStati(primo);
      const cursore = rigaDi(ta.selectionEnd);
      const da = { c: 0, s: 0 };
      const html = [];
      const num = [];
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
        const liv = livello ? livello(r) : '';
        const n = numero(i, cursore);
        html.push(`<div class="cd-r${liv ? ` cd-l-${liv}` : ''}">${avvolto ? n : ''}${pezziHtml(pezzi, segniDi(i, da))}</div>`);
        num.push(n);
      }
      return { html, num };
    }

    // Tutto il testo, perché le righe a capo hanno altezze diverse: si toccano solo i nodi delle righe cambiate.
    function disegnaAvvolto() {
      // In una prosa lunga come un libro i soli segni a margine non valgono lo strato intero, che costa secondi a ogni
      // cambio: lì restano in «Cosa è cambiato».
      const serve = codice || segreti.length || ricerca.colpi.length || (segni.size && ta.value.length <= A_CAPO_MAX);
      host.classList.toggle('cd-specchio', !!serve);
      if (!serve) { if (disegnate.length) { colori.textContent = ''; disegnate = []; } return; }
      const { html } = righeHtml(0, righe.length);
      let p = 0;
      const lim = Math.min(html.length, disegnate.length);
      while (p < lim && html[p] === disegnate[p]) p++;
      let q = 0;
      while (q < lim - p && html[html.length - 1 - q] === disegnate[disegnate.length - 1 - q]) q++;
      const via = disegnate.length - q - p;
      for (let k = 0; k < via; k++) colori.children[p].remove();
      const nuove = html.slice(p, html.length - q).join('');
      if (nuove) {
        if (colori.children[p]) colori.children[p].insertAdjacentHTML('beforebegin', nuove);
        else colori.insertAdjacentHTML('beforeend', nuove);
      }
      disegnate = html;
    }

    function disegna() {
      disegno = 0;
      if (!host.offsetParent) return;
      if (avvolto) { disegnaAvvolto(); return; }
      const su = alto();
      const sc = vista.scrollTop - su;
      const primo = Math.max(0, Math.floor((sc - BORDO) / RIGA) - MARGINE);
      const ultimo = Math.min(righe.length, Math.ceil((sc + vista.clientHeight) / RIGA) + MARGINE);
      const { html, num } = righeHtml(Math.min(primo, righe.length), ultimo);
      colori.style.transform = `translateY(${BORDO + primo * RIGA}px)`;
      colori.innerHTML = html.join('');
      numeriDentro.style.transform = `translateY(${BORDO + primo * RIGA - sc}px)`;
      numeriDentro.innerHTML = num.join('');
    }

    function pianifica() {
      if (!disegno) disegno = requestAnimationFrame(disegna);
    }

    // Come si presenta, senza ricreare il campo: l'annulla e il cursore restano.
    function modo(m) {
      if ('codice' in m) codice = m.codice !== false;
      if ('aCapo' in m) aCapo = !!m.aCapo;
      if ('numeri' in m) conNumeri = m.numeri !== false;
      if ('livello' in m) livello = m.livello || null;
      if ('segreti' in m && conSegreti !== !!m.segreti) { conSegreti = !!m.segreti; cercaSegreti(); }
      if ('solaLettura' in m) ta.readOnly = !!m.solaLettura;
      if (m.corpo) {
        RIGA = Math.round(m.corpo * 1.54);
        host.style.setProperty('--cd-corpo', `${m.corpo}px`);
        host.style.setProperty('--cd-riga', `${RIGA}px`);
        host.style.setProperty('--cd-corpo-prosa', `${m.corpo + 3}px`);
      }
      avvolto = !codice || (aCapo && ta.value.length <= A_CAPO_MAX);
      host.classList.toggle('cd-prosa', !codice);
      host.classList.toggle('cd-avvolto', avvolto);
      host.classList.toggle('cd-senza-numeri', !conNumeri || !codice);
      host.classList.toggle('cd-ferma', ta.readOnly);
      host.classList.toggle('cd-specchio', !avvolto);
      ta.setAttribute('wrap', avvolto ? 'soft' : 'off');
      colori.textContent = '';
      colori.style.transform = '';
      disegnate = [];
      numeriDentro.textContent = '';
      misura();
      dimensioni();
      disegna();
      return { aCapo: avvolto, troppo: codice && aCapo && !avvolto };
    }

    // ── annulla ───────────────────────────────────────────────────────────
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
      const ultimo = u && u.passi.length === 1 && !u.nome ? u.passi[0] : null;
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
      if (host.offsetParent) cursoreInVista();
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
      let q = 0;
      while (q < lim - p && v.charCodeAt(v.length - 1 - q) === ultimoValore.charCodeAt(ultimoValore.length - 1 - q)) q++;
      const tolto = ultimoValore.slice(p, ultimoValore.length - q);
      const messo = v.slice(p, v.length - q);
      if (!applicando && v !== ultimoValore) registra(p, tolto, messo);
      ultimoValore = v;
      rifai(v);
      validi = Math.min(validi, rigaDi(p));
      stati.length = validi + 1;
      segretiDopo(p, tolto.length, messo.length);
      if (ricerca.testo) trova(ricerca.testo, { tieni: true, esatte: ricerca.esatte });
      if (avvolto && codice && v.length > A_CAPO_MAX) { modo({}); return; }
      dimensioni();
      pianifica();
    }

    // Il cursore sempre in vista: la textarea non scorre da sé, scorre il suo contenitore.
    function cursoreInVista() {
      const pos = ta.selectionEnd;
      const r = rigaDi(pos);
      if (avvolto) { if (document.activeElement !== ta) mostraRiga(r); return; }
      const y = alto() + BORDO + r * RIGA;
      const x = (pos - inizi[r]) * larghezzaCar;
      if (y < vista.scrollTop) vista.scrollTop = y - RIGA;
      else if (y + RIGA > vista.scrollTop + vista.clientHeight) vista.scrollTop = y + RIGA * 2 - vista.clientHeight;
      const visibile = vista.clientWidth - 40;
      if (x < vista.scrollLeft) vista.scrollLeft = Math.max(0, x - 40);
      else if (x > vista.scrollLeft + visibile) vista.scrollLeft = x - visibile + 40;
    }

    // La riga r (da zero) a un terzo dall'alto, o in cima. A capo senza specchio l'altezza si stima dal posto nel testo.
    function mostraRiga(r, inCima = false) {
      let y = BORDO + r * RIGA;
      if (avvolto) {
        if (disegno) { cancelAnimationFrame(disegno); disegna(); }
        const el = colori.children[r];
        y = el ? el.offsetTop : (inizi[r] / Math.max(1, ta.value.length)) * ta.offsetHeight;
      }
      if (inCima) vista.scrollTop = r ? Math.ceil(alto() + y + (avvolto ? BORDO : 0)) : 0;
      else vista.scrollTop = Math.max(0, alto() + y - vista.clientHeight / 3);
    }

    function posizione() {
      const s = ta.selectionStart;
      const e = ta.selectionEnd;
      const r = rigaDi(e);
      return { riga: r + 1, colonna: e - inizi[r] + 1, selezionati: Math.abs(e - s), righe: righe.length };
    }

    // La prima riga in vista (da uno): il punto da ritrovare riaprendo, o passando da una forma all'altra.
    function primaInVista() {
      const y = vista.scrollTop - alto() - BORDO;
      if (y <= 0) return 1;
      if (!avvolto) return Math.min(righe.length, Math.floor(y / RIGA) + 1);
      if (!colori.children.length) return rigaDi(Math.round((y / Math.max(1, ta.offsetHeight)) * ta.value.length)) + 1;
      let lo = 0;
      let hi = colori.children.length - 1;
      while (lo < hi) { const m = (lo + hi + 1) >> 1; if (colori.children[m].offsetTop <= y) lo = m; else hi = m - 1; }
      return lo + 1;
    }

    function avvisaCursore() {
      pianifica();
      try { opts.onCursore && opts.onCursore(posizione()); } catch (_) {}
    }

    // Ogni modifica passa da qui: entra nella pila dell'annulla come una battitura. In sola lettura non passa niente.
    function inserisci(testo, da, a, { selezione = null, tieniFuoco = false } = {}) {
      if (ta.readOnly) return false;
      const prima = document.activeElement;
      selPrima = [ta.selectionStart, ta.selectionEnd];
      ta.focus({ preventScroll: true });
      ta.setSelectionRange(da, a);
      let fatto = false;
      // Con la vista nascosta (un'altra forma davanti) il fuoco non arriva, e execCommand scriverebbe altrove.
      if (document.activeElement === ta) {
        try { fatto = testo ? document.execCommand('insertText', false, testo) : (da === a || document.execCommand('delete')); } catch (_) { fatto = false; }
      }
      if (!fatto) {
        ta.setRangeText(testo, da, a, 'end');
        ta.dispatchEvent(new Event('input', { bubbles: true }));
      }
      if (selezione) ta.setSelectionRange(selezione[0], selezione[1]);
      if (tieniFuoco && prima !== ta) {
        if (prima && prima !== document.body && prima.isConnected && typeof prima.focus === 'function') prima.focus({ preventScroll: true });
        else ta.blur();
      }
      if (host.offsetParent) cursoreInVista();
      avvisaCursore();
      return true;
    }

    // ── tastiera ──────────────────────────────────────────────────────────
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
      const nuovo = linee.map((l) => (indietro ? togliUnRientro(l) : (l.length ? rientro + l : l))).join('\n');
      if (nuovo === blocco) return;
      if (!suPiuRighe) {
        const caret = Math.max(da, s - (blocco.length - nuovo.length));
        inserisci(nuovo, da, a, { selezione: [caret, caret] });
        return;
      }
      inserisci(nuovo, da, a, { selezione: [da, da + nuovo.length] });
    }

    function nuovaRiga() {
      const v = ta.value;
      const s = ta.selectionStart;
      const e = ta.selectionEnd;
      const riga = v.slice(v.lastIndexOf('\n', s - 1) + 1, s);
      const ind = /^[ \t]*/.exec(riga)[0];
      const finale = riga.trimEnd();
      const ultimo = finale[finale.length - 1];
      const apre = APRE[ultimo] || (ultimo === ':' && lingua === 'python');
      if (apre && APRE[ultimo] && v[e] === APRE[ultimo]) {
        const caret = s + 1 + ind.length + rientro.length;
        inserisci(`\n${ind}${rientro}\n${ind}`, s, e, { selezione: [caret, caret] });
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
    let incolla = null;
    // Trascinare dentro il file sposta, trascinare fuori (la casella, il campo Cerca) copia: il file non perde una riga
    // che si voleva solo mostrare.
    let restaDentro = false;
    ta.addEventListener('dragstart', () => { restaDentro = false; });
    document.addEventListener('drop', (e) => { restaDentro = e.target === ta; }, true);
    ta.addEventListener('beforeinput', (e) => {
      if (e.inputType === 'historyUndo') { e.preventDefault(); annulla(); return; }
      if (e.inputType === 'historyRedo') { e.preventDefault(); ripeti(); return; }
      if (e.inputType === 'deleteByDrag' && !restaDentro) { e.preventDefault(); return; }
      selPrima = [ta.selectionStart, ta.selectionEnd];
      incolla = e.inputType === 'insertFromPaste' || e.inputType === 'insertFromDrop' ? selPrima[0] : null;
    });
    ta.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const k = e.key.toLowerCase();
        if (k === 'z' && !e.shiftKey) { e.preventDefault(); annulla(); return; }
        if ((k === 'z' && e.shiftKey) || (k === 'y' && !e.shiftKey)) { e.preventDefault(); ripeti(); return; }
      }
      if (ta.readOnly) return;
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
      if (e.key === 'Enter' && !mod && !e.shiftKey) { e.preventDefault(); nuovaRiga(); return; }
      if ((e.key === '}' || e.key === ']' || e.key === ')') && !e.ctrlKey && !e.metaKey && chiusa(e.key)) e.preventDefault();
    });
    ta.addEventListener('input', () => {
      const da = incolla;
      incolla = null;
      dopoCambio();
      if (host.offsetParent) cursoreInVista();
      avvisaCursore();
      if (da !== null && opts.onIncolla) { try { opts.onIncolla({ da, a: ta.selectionEnd }); } catch (_) {} }
      try { opts.onCambio && opts.onCambio(); } catch (_) {}
    });
    for (const t of ['keyup', 'click', 'select', 'focus', 'blur']) ta.addEventListener(t, avvisaCursore);
    document.addEventListener('selectionchange', () => { if (document.activeElement === ta) avvisaCursore(); });
    // Una textarea che scorre da sé sfaserebbe i colori: si allarga, e torna a zero.
    ta.addEventListener('scroll', () => { if (ta.scrollLeft || ta.scrollTop) { ta.scrollLeft = 0; ta.scrollTop = 0; dimensioni(); } });
    vista.addEventListener('scroll', () => {
      if (!avvolto) pianifica();
      try { opts.onScorri && opts.onScorri(); } catch (_) {}
    }, { passive: true });
    try { new ResizeObserver(() => { dimensioni(); pianifica(); }).observe(vista); } catch (_) {}
    try { new ResizeObserver(() => { dimensioni(); pianifica(); }).observe(postoTesta); } catch (_) {}
    // I puntini stanno sotto la textarea, che riceve il puntatore al posto loro: il nome dell'hover lo porta lei.
    ta.addEventListener('mousemove', (e) => {
      const sopra = segreti.length && [...colori.querySelectorAll('.cd-coperto')].some((x) => {
        const r = x.getBoundingClientRect();
        return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      });
      ta.title = sopra ? 'Un clic la mostra' : '';
    });
    // Un clic nello spazio sotto l'ultima riga porta il cursore in fondo, come in ogni editor.
    vista.addEventListener('mousedown', (e) => {
      if ((e.target === dentro || e.target === foglio || e.target === colori) && e.button === 0 && !ta.readOnly) {
        e.preventDefault();
        ta.focus({ preventScroll: true });
        ta.setSelectionRange(ta.value.length, ta.value.length);
        avvisaCursore();
      }
    });
    for (const t of ['click', 'contextmenu']) {
      host.addEventListener(t, (e) => {
        const n = e.target.closest && e.target.closest('.cd-n[data-riga]');
        if (!n) return;
        e.preventDefault();
        e.stopPropagation();
        try { opts.onSegno && opts.onSegno(Number(n.dataset.riga), e); } catch (_) {}
      });
    }

    function imposta(valore, { tieni = false } = {}) {
      const sel = tieni ? [ta.selectionStart, ta.selectionEnd] : [0, 0];
      ta.value = valore;
      // Un file si apre dall'inizio: il cursore in fondo farebbe scorrere un file lungo all'ultima riga.
      ta.setSelectionRange(Math.min(sel[0], valore.length), Math.min(sel[1], valore.length));
      ultimoValore = valore;
      annulli.length = 0;
      ripetibili.length = 0;
      rifai(valore);
      stati = [null];
      validi = 0;
      cercaSegreti();
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { misura(); dimensioni(); pianifica(); }).catch(() => {});
      modo({});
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
      if (!inserisci(nuovo.slice(p, nuovo.length - q), p, v.length - q, { tieniFuoco })) return false;
      const dopo = caret <= p ? caret : Math.min(nuovo.length, caret + (nuovo.length - v.length));
      ta.setSelectionRange(dopo, dopo);
      return true;
    }

    // ── cerca ─────────────────────────────────────────────────────────────
    // Maiuscole solo se chi cerca ne scrive una («smart case»): «nome» trova anche Nome, «Nome» solo Nome. `esatte` lo forza.
    function trova(testo, { tieni = false, esatte = null, dal = null } = {}) {
      ricerca.testo = String(testo || '');
      ricerca.esatte = esatte;
      ricerca.colpi = [];
      if (ricerca.testo) {
        const cosi = esatte === null ? /\p{Lu}/u.test(ricerca.testo) : esatte;
        const pagliaio = cosi ? ta.value : ta.value.toLowerCase();
        const ago = cosi ? ricerca.testo : ricerca.testo.toLowerCase();
        let i = pagliaio.indexOf(ago);
        while (i >= 0 && ricerca.colpi.length < 100000) {
          ricerca.colpi.push({ s: i, e: i + ago.length });
          i = pagliaio.indexOf(ago, i + Math.max(1, ago.length));
        }
      }
      if (!tieni || ricerca.ora >= ricerca.colpi.length) {
        const da = dal === null ? ta.selectionStart : dal;
        const k = ricerca.colpi.findIndex((c) => c.s >= da);
        ricerca.ora = ricerca.colpi.length ? (k >= 0 ? k : 0) : -1;
      }
      pianifica();
      return { totale: ricerca.colpi.length, ora: ricerca.ora };
    }

    function mostraColpo() {
      const c = ricerca.colpi[ricerca.ora];
      if (!c) return null;
      ta.setSelectionRange(c.s, c.e);
      if (host.offsetParent) { if (avvolto) mostraRiga(rigaDi(c.s)); else cursoreInVista(); }
      pianifica();
      return c;
    }

    function vai(passo) {
      if (!ricerca.colpi.length) return { totale: 0, ora: -1 };
      const n = ricerca.colpi.length;
      ricerca.ora = ((ricerca.ora + passo) % n + n) % n;
      return { totale: n, ora: ricerca.ora, colpo: mostraColpo() };
    }

    function sostituisciUno(con) {
      const c = ricerca.colpi[ricerca.ora];
      if (!c || ta.readOnly) return { totale: ricerca.colpi.length, ora: ricerca.ora };
      inserisci(String(con || ''), c.s, c.e, { tieniFuoco: true });
      const dopo = c.s + String(con || '').length;
      const r = trova(ricerca.testo, { tieni: true, esatte: ricerca.esatte });
      const k = ricerca.colpi.findIndex((x) => x.s >= dopo);
      ricerca.ora = ricerca.colpi.length ? (k >= 0 ? k : 0) : -1;
      mostraColpo();
      return { ...r, ora: ricerca.ora };
    }

    function sostituisciTutti(con) {
      if (!ricerca.colpi.length || ta.readOnly) return 0;
      const v = ta.value;
      let out = '';
      let da = 0;
      for (const c of ricerca.colpi) { out += v.slice(da, c.s) + String(con || ''); da = c.e; }
      out += v.slice(da);
      const n = ricerca.colpi.length;
      sostituisciTutto(out);
      trova(ricerca.testo, { esatte: ricerca.esatte });
      return n;
    }

    // `inCima`: la riga torna dov'era quando `primaInVista` l'ha letta, invece che a un terzo della finestra.
    function vaiARiga(n, { fuoco = true, inCima = false } = {}) {
      const r = Math.max(1, Math.min(righe.length, Math.floor(Number(n) || 1))) - 1;
      ta.setSelectionRange(inizi[r], inizi[r]);
      if (fuoco) ta.focus({ preventScroll: true });
      mostraRiga(r, inCima);
      avvisaCursore();
    }

    if (opts.onSegno) host.classList.add('cd-con-segni');
    modo({ codice: opts.codice, aCapo: opts.aCapo, numeri: opts.numeri, solaLettura: opts.solaLettura, livello: opts.livello, corpo: opts.corpo || 13 });

    return {
      textarea: ta,
      scorre: vista,
      valore: () => ta.value,
      righe: () => righe,
      inizioRiga: (n) => inizi[Math.max(0, Math.min(inizi.length - 1, n - 1))],
      rigaDi: (offset) => rigaDi(offset) + 1,
      imposta,
      modo,
      solaLettura: () => ta.readOnly,
      testa: (el) => { postoTesta.appendChild(el); },
      segni: (m) => { segni = m || new Map(); pianifica(); },
      segreti: () => segreti,
      sostituisciTutto,
      inserisci,
      selezione: () => ({ da: ta.selectionStart, a: ta.selectionEnd, testo: ta.value.slice(ta.selectionStart, ta.selectionEnd) }),
      seleziona: (da, a) => { ta.setSelectionRange(da, a); cursoreInVista(); avvisaCursore(); },
      posizione,
      primaInVista,
      inFondo: () => vista.scrollHeight - vista.scrollTop - vista.clientHeight < RIGA * 2,
      vaiInFondo: () => { dimensioni(); vista.scrollTop = vista.scrollHeight; pianifica(); },
      lingua: (id) => { if (id && id !== lingua) { lingua = id; stati = [null]; validi = 0; disegnate = []; colori.textContent = ''; pianifica(); } return lingua; },
      rientro: (u) => { if (u) rientro = u; return rientro; },
      trova,
      ricerca: () => ({ testo: ricerca.testo, colpi: ricerca.colpi, ora: ricerca.ora, esatte: ricerca.esatte }),
      vai,
      vaiAColpo: (k) => { ricerca.ora = k; return mostraColpo(); },
      sostituisciUno,
      sostituisciTutti,
      fineRicerca: () => { ricerca.testo = ''; ricerca.colpi = []; ricerca.ora = -1; pianifica(); },
      vaiARiga,
      annulla,
      ripeti,
      puoAnnullare: () => annulli.length > 0,
      puoRipetere: () => ripetibili.length > 0,
      insieme,
      fuoco: () => ta.focus({ preventScroll: true }),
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

  global.SN_VISTA_CODICE = Object.freeze({ crea, rientroDi });
})(typeof globalThis !== 'undefined' ? globalThis : this);
