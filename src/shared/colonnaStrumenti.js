// La colonna stretta di icone sul bordo destro dei lettori di Filo (#3493): pochi strumenti in vista, il resto dietro il
// «+», le opzioni nel tasto destro, e trascinarne uno su un altro li scambia. Quali ci sono lo conserva il main, come per
// il pannello dell'Editor (pannelliApp.js); cosa fanno lo dice la pagina. Un solo riquadro alla volta, a fianco.

(function (global) {
  'use strict';

  const SOGLIA_TRASCINA = 5;
  const M = () => global.SN_MSG.MSG;
  const icona = (nome, n) => (global.SN_ICONS && global.SN_ICONS[nome] ? global.SN_ICONS[nome](n) : '');
  const manda = (msg) => {
    try { return Promise.resolve(chrome.runtime.sendMessage(msg)).catch(() => null); } catch (_) { return Promise.resolve(null); }
  };

  // strumenti: { [id]: { icona, nome?(), hover?(), clic(), destro?() → [[etichetta, fn, verbo?] | { label, icona, onClick }], pronto?() → bool, acceso?() → bool,
  //                      scritta?() → testo al posto dell'icona, riquadro?(host) → { fuoco?, chiudi?, aggiorna? } } }.
  // Con `riquadro` il clic lo apre e lo richiude. `apriMenu(x, y, voci, nodo)`: il menu della pagina, se ha voci che sono
  // valori da scegliere; allora `destro` può dare le voci nella forma di quel menu.
  // Per chi sta in un'ombra chiusa sopra un sito (il lettore video): `radice` è l'ombra, `memoria` { stato, mossa(op) → stato }
  // parla col main al posto suo, `vale(e)` scarta i gesti finti, `vesti(bottone, id)` aggiunge i segni della pagina.
  function crea({ app, colonna, fianco = document.createElement('div'), strumenti, suFianco = () => {}, apriMenu = null, radice = document, memoria = null, vale = () => true, vesti = () => {} }) {
    const P = global.SN_PANNELLI_APP;
    let stato = P.normalizza(app, memoria && memoria.stato);
    let aperto = '';
    let vivo = null;
    let piu = false;
    let tira = null;
    let disegnato = '';

    colonna.classList.add('cs-colonna');
    colonna.setAttribute('role', 'toolbar');
    colonna.setAttribute('aria-orientation', 'vertical');
    colonna.setAttribute('aria-label', 'Strumenti');
    fianco.classList.add('cs-fianco');
    fianco.hidden = true;

    const nomeDi = (id) => { const s = strumenti[id]; return (s && s.nome && s.nome()) || P.nome(app, id); };
    const pronto = (id) => { const s = strumenti[id]; return !!s && (!s.pronto || !!s.pronto()); };
    const inColonna = () => stato.elementi.filter(pronto);
    const fuori = () => P.catalogo(app).elementi.map((e) => e.id).filter((id) => pronto(id) && !stato.elementi.includes(id));

    async function mossa(op) {
      const r = memoria ? { ok: true, stato: await memoria.mossa(op) } : await manda({ type: M().PANNELLO_APP_MODIFICA, app, ...op });
      if (r && r.ok && r.stato) { stato = P.normalizza(app, r.stato); disegna(true); }
    }
    function apriPiu(si) { if (piu === !!si) return; piu = !!si; disegna(); }

    // ── il riquadro a fianco ────────────────────────────────────────────────
    function chiudi() {
      if (!aperto) return;
      const era = vivo;
      aperto = '';
      vivo = null;
      try { if (era && era.chiudi) era.chiudi(); } catch (_) {}
      fianco.hidden = true;
      fianco.textContent = '';
      disegna();
      suFianco('');
    }

    function apri(id, { fuoco = true, dato } = {}) {
      const s = strumenti[id];
      if (!s || !s.riquadro || !pronto(id)) return null;
      if (aperto !== id) {
        chiudi();
        aperto = id;
        const testa = document.createElement('div');
        testa.className = 'cs-testa';
        const t = document.createElement('span');
        t.textContent = nomeDi(id);
        const x = document.createElement('button');
        x.type = 'button';
        x.className = 'cs-chiudi';
        x.title = 'Chiudi';
        x.setAttribute('aria-label', 'Chiudi');
        x.innerHTML = icona('close', 14);
        x.addEventListener('click', chiudi);
        testa.append(t, x);
        const corpo = document.createElement('div');
        corpo.className = 'cs-corpo';
        fianco.append(testa, corpo);
        fianco.hidden = false;
        vivo = s.riquadro(corpo, dato) || {};
        suFianco(id);
      } else if (dato !== undefined && vivo && vivo.dato) vivo.dato(dato);
      piu = false;
      disegna();
      if (fuoco && vivo && vivo.fuoco) requestAnimationFrame(() => { if (aperto === id && vivo.fuoco) vivo.fuoco(); });
      return vivo;
    }

    function usa(id) {
      const s = strumenti[id];
      if (!s || !pronto(id)) return;
      if (s.clic) { piu = false; disegna(); s.clic(); } else if (aperto === id) chiudi();
      else apri(id);
    }

    // ── disegno ─────────────────────────────────────────────────────────────
    function tasto(id, conNome) {
      const s = strumenti[id];
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'cs-strumento';
      b.dataset.elemento = id;
      const detto = (s.hover && s.hover()) || nomeDi(id);
      b.title = detto;
      b.setAttribute('aria-label', detto);
      const acceso = aperto === id || !!(s.acceso && s.acceso());
      if (acceso) b.setAttribute('aria-pressed', 'true');
      const scritta = !conNome && s.scritta ? s.scritta() : '';
      if (scritta) { const t = document.createElement('span'); t.className = 'cs-scritta'; t.textContent = scritta; b.appendChild(t); } else b.innerHTML = icona(typeof s.icona === 'function' ? s.icona() : s.icona, 20);
      if (conNome) { const n = document.createElement('span'); n.className = 'cs-nome'; n.textContent = nomeDi(id); b.appendChild(n); }
      vesti(b, id);
      return b;
    }

    function disegna(forza = false) {
      const dentro = inColonna();
      const resto = fuori();
      // Un ridisegno a ogni battuta farebbe perdere il fuoco e l'hover: si tocca solo se qualcosa si vede diverso.
      const firma = JSON.stringify([dentro, piu ? resto : resto.length > 0, aperto, piu,
        dentro.map((id) => [strumenti[id].hover && strumenti[id].hover(), strumenti[id].acceso && strumenti[id].acceso(),
          typeof strumenti[id].icona === 'function' && strumenti[id].icona(), strumenti[id].scritta && strumenti[id].scritta()])]);
      if (!forza && firma === disegnato) return;
      if (tira && tira.via) return;
      disegnato = firma;
      const conFuoco = colonna.contains(radice.activeElement) ? radice.activeElement.dataset.elemento || '+' : '';
      colonna.textContent = '';
      for (const id of dentro) colonna.appendChild(tasto(id, false));
      const altri = document.createElement('button');
      altri.type = 'button';
      altri.className = 'cs-piu';
      altri.innerHTML = icona('plus', 20);
      altri.title = 'Altri strumenti';
      altri.setAttribute('aria-label', 'Altri strumenti');
      altri.setAttribute('aria-expanded', String(piu));
      altri.hidden = !resto.length;
      altri.addEventListener('click', (e) => { if (vale(e)) apriPiu(!piu); });
      vesti(altri, '');
      colonna.appendChild(altri);
      if (piu && resto.length) {
        const lista = document.createElement('div');
        lista.className = 'cs-altri';
        for (const id of resto) lista.appendChild(tasto(id, true));
        colonna.appendChild(lista);
        const r = altri.getBoundingClientRect();
        lista.style.right = `${window.innerWidth - colonna.getBoundingClientRect().left + 6}px`;
        lista.style.top =`${Math.max(8, Math.min(r.top, window.innerHeight - lista.offsetHeight - 8))}px`;
      }
      if (conFuoco) {
        const di = conFuoco === '+' ? altri : colonna.querySelector(`[data-elemento="${conFuoco}"]`);
        if (di) di.focus({ preventScroll: true });
      }
    }

    // ── tasto destro ────────────────────────────────────────────────────────
    // La voce che sposta: lo strumento sotto il puntatore, o fuori da ognuno (`id` vuoto) la colonna intera.
    function delPosto(id) {
      if (!id) return ['Rimetti gli strumenti di partenza', () => mossa({ op: 'rimetti' })];
      return stato.elementi.includes(id) ? ['Metti nel «+»', () => mossa({ op: 'togli', id })] : ['Aggiungi alla colonna', () => mossa({ op: 'posa', id })];
    }
    function menu(e, id, nodo) {
      const s = strumenti[id] || {};
      const voci = [...((s.destro && s.destro()) || []), delPosto(id)];
      const pronte = voci.map((v) => (Array.isArray(v) ? { label: v[0], verbo: v[2], onClick: () => { try { v[1](); } catch (_) {} } } : v));
      const I = global.SN_MENU_ICONS;
      if (apriMenu) apriMenu(e.clientX, e.clientY, pronte, nodo);
      else if (I && I.apriVoci) I.apriVoci({ x: e.clientX, y: e.clientY, pari: true, voci: pronte });
    }
    colonna.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const b = e.target.closest('[data-elemento]');
      menu(e, b ? b.dataset.elemento : '', b || colonna);
    });

    // ── clic e trascinamento ────────────────────────────────────────────────
    function lascia() {
      if (!tira) return;
      if (tira.ombra) tira.ombra.remove();
      for (const n of colonna.querySelectorAll('.cs-bersaglio')) n.classList.remove('cs-bersaglio');
      colonna.classList.remove('cs-trascina');
      tira = null;
    }
    const sotto = (x, y) => {
      const el = radice.elementFromPoint(x, y);
      if (!el || !colonna.contains(el) || el.closest('.cs-altri')) return { fuori: !el || !colonna.contains(el) };
      const nelPiu = el.closest('.cs-piu');
      if (nelPiu) return { fuori: true, nodo: nelPiu };
      const b = el.closest('[data-elemento]');
      return { su: b ? b.dataset.elemento : '', nodo: b };
    };
    colonna.addEventListener('pointerdown', (e) => {
      const b = e.button === 0 && vale(e) && e.target.closest('[data-elemento]');
      if (!b) return;
      tira = { id: b.dataset.elemento, x: e.clientX, y: e.clientY, via: false, nodo: b };
      try { colonna.setPointerCapture(e.pointerId); } catch (_) {}
    });
    colonna.addEventListener('pointermove', (e) => {
      if (!tira) return;
      if (!tira.via) {
        if (Math.hypot(e.clientX - tira.x, e.clientY - tira.y) < SOGLIA_TRASCINA) return;
        tira.via = true;
        tira.ombra = document.createElement('div');
        tira.ombra.className = 'cs-ombra';
        tira.ombra.appendChild(tira.nodo.querySelector('svg, .cs-scritta').cloneNode(true));
        (radice === document ? document.body : colonna.parentNode).appendChild(tira.ombra);
        colonna.classList.add('cs-trascina');
      }
      tira.ombra.style.transform = `translate(${e.clientX - 18}px, ${e.clientY - 18}px)`;
      for (const n of colonna.querySelectorAll('.cs-bersaglio')) n.classList.remove('cs-bersaglio');
      const s = sotto(e.clientX, e.clientY);
      if (s.nodo && s.su !== tira.id) s.nodo.classList.add('cs-bersaglio');
    });
    colonna.addEventListener('pointerup', (e) => {
      if (!tira) return;
      const { id, via } = tira;
      const s = sotto(e.clientX, e.clientY);
      lascia();
      if (!via) { usa(id); return; }
      const dentro = stato.elementi.includes(id);
      if (s.su && s.su !== id) mossa({ op: 'scambia', id, con: s.su });
      else if (s.fuori && dentro) mossa({ op: 'togli', id });
      else if (!s.fuori && !dentro) mossa({ op: 'posa', id });
      else disegna(true);
    });
    colonna.addEventListener('pointercancel', lascia);
    // Il clic del mouse passa dal pointerup; Invio e spazio arrivano come clic senza puntatore.
    colonna.addEventListener('click', (e) => {
      const b = e.detail === 0 && vale(e) && e.target.closest('[data-elemento]');
      if (b) usa(b.dataset.elemento);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (tira) { lascia(); disegna(true); } else if (piu) { piu = false; disegna(); } else if (aperto && (fianco.contains(e.target) || e.target === document.body)) chiudi();
    });
    radice.addEventListener('mousedown', (e) => { if (!colonna.contains(e.target)) apriPiu(false); });

    // La colonna c'è sempre: il main la sa aperta, così il bordo non prova a tirarla fuori come il pannello dell'Editor.
    if (!memoria) manda({ type: M().PANNELLO_APP_STATO, app, aperto: true, dentro: true, motivo: 'bloccato', transito: 0 });
    chrome.runtime.onMessage.addListener((msg) => {
      if (!msg) return;
      if (msg.type === M().PANNELLO_APP_CAMBIATO && msg.app === app && msg.stato) { stato = P.normalizza(app, msg.stato); disegna(true); }
      if (msg.type === M().PANNELLO_APP_COMANDO && ['apri', 'commuta', 'chiudi'].includes(msg.azione)) {
        piu = msg.azione === 'apri' || (msg.azione === 'commuta' && !piu && !aperto);
        if (!piu) chiudi();
        disegna();
      }
    });
    // Con una `memoria` la disegna il primo `aggiorna()` di chi la usa, quando i suoi strumenti sanno rispondere.
    if (!memoria) manda({ type: M().PANNELLO_APP_LEGGI, app }).then((r) => { if (r && r.ok && r.stato) stato = P.normalizza(app, r.stato); disegna(true); });

    return {
      apri, chiudi, usa, apriPiu, delPosto, piuAperto: () => piu, aggiorna: () => { disegna(); if (vivo && vivo.aggiorna) vivo.aggiorna(); },
      aperto: () => aperto, elementi: () => stato.elementi.slice(), visibili: inColonna,
    };
  }

  global.SN_COLONNA_STRUMENTI = Object.freeze({ crea });
})(typeof globalThis !== 'undefined' ? globalThis : this);
