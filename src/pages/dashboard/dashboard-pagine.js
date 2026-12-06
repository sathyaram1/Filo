// Le pagine nelle bolle della chat (#2385): il loro posto nella bolla, col bordo di Filo, e dove sta detto al main, che
// ci posa sopra la pagina vera. Le conferme che una pagina chiede si mostrano qui, fuori da lei. Non esegue niente: la
// porta sta nel main (src/main/services/portaPagine.js).
(function (global) {
  'use strict';

  const { MSG } = global.SN_MSG;
  const PB = global.SN_PAGINE_BOLLE;
  let send = async () => null;
  let area = null;
  let mandaInChat = null;
  const posti = new Map(); // id → { el, chatId, altezza, ferma }
  let mandato = '[]';
  let rifai = 0;
  let giro = null;
  const ALTEZZA_INIZIALE = 150;

  function segnaposto({ id, chatId = '' }) {
    const el = document.createElement('div');
    el.className = 'dash-pagina';
    el.dataset.pagina = id;
    const prima = posti.get(id);
    const p = { el, chatId, altezza: prima ? prima.altezza : 0, ferma: false };
    posti.set(id, p);
    altezzaDi(p);
    try { osserva.observe(el); } catch (_) {}
    pianifica();
    return el;
  }

  // Alta quanto il contenuto, fino all'altezza della colonna: oltre, la pagina scorre dentro.
  function altezzaDi(p) {
    const massimo = Math.max(120, (area ? area.clientHeight : window.innerHeight) - 24);
    const h = Math.min(massimo, Math.max(40, p.altezza || ALTEZZA_INIZIALE));
    p.el.style.height = `${h + 2}px`;
  }

  function ferma(p) {
    p.ferma = true;
    p.el.classList.add('dash-pagina-ferma');
    const frase = document.createElement('span');
    frase.textContent = 'La pagina non risponde.';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'dash-action-btn';
    btn.textContent = 'Riprova';
    btn.title = 'Riapre la pagina da capo';
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      const id = p.el.dataset.pagina;
      const r = await send({ type: MSG.PAGINE_BOLLE_RIPROVA, id });
      // Senza esito (la pagina era uscita dalla vista e chiusa) la prossima posa la riapre da capo.
      if (!r || !r.ok) mandato = '';
      p.ferma = false;
      p.el.classList.remove('dash-pagina-ferma');
      p.el.replaceChildren();
      pianifica();
    });
    p.el.replaceChildren(frase, btn);
    pianifica();
  }

  // Qualcosa di Filo sopra la pagina (una conferma, un menu della home): la vista vera non ci va sopra, nemmeno se la
  // copre solo da un bordo. Una griglia, non angoli e centro: un menu che entra dall'alto non tocca né gli uni né l'altro.
  const lungo = (da, lato) => {
    const passo = Math.max(24, Math.ceil(lato / 16));
    const out = [];
    for (let v = da + 3; v < da + lato - 3; v += passo) out.push(v);
    out.push(da + lato - 3);
    return out;
  };
  // La griglia costa qualche ms su una pagina alta quanto lo schermo: scorrendo si rifà al più ogni 120 ms.
  function coperta(p, r) {
    const adesso = performance.now();
    if (p.griglia && adesso - p.griglia.t < 120) return p.griglia.esito;
    const xs = lungo(r.x, r.larghezza);
    let esito = false;
    for (const y of lungo(r.y, r.altezza)) {
      for (const x of xs) {
        const t = document.elementFromPoint(x, y);
        if (!t || !(t === p.el || p.el.contains(t))) { esito = true; break; }
      }
      if (esito) break;
    }
    p.griglia = { t: adesso, esito };
    return esito;
  }

  function pianifica() {
    if (rifai) return;
    rifai = requestAnimationFrame(calcola);
  }

  function calcola() {
    rifai = 0;
    if (!area) return;
    const a = area.getBoundingClientRect();
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    const centro = (a.top + a.bottom) / 2;
    const elenco = [];
    for (const [id, p] of posti) {
      if (!p.el.isConnected) { posti.delete(id); try { osserva.unobserve(p.el); } catch (_) {} continue; }
      if (p.ferma) continue;
      const r = p.el.getBoundingClientRect();
      const x = r.left + p.el.clientLeft;
      const y = r.top + p.el.clientTop;
      const w = p.el.clientWidth;
      const h = p.el.clientHeight;
      // Vicina: entro uno schermo sopra o sotto la colonna. Più in là si chiude, e riparte da capo quando torna.
      if (!w || !h || y + h < a.top - vh || y > a.bottom + vh) continue;
      const sopra = Math.max(y, a.top, 0);
      const sotto = Math.min(y + h, a.bottom, vh);
      const sinistra = Math.max(x, a.left, 0);
      const destra = Math.min(x + w, a.right, vw);
      const ritaglio = sotto > sopra && destra > sinistra ? { x: sinistra, y: sopra, larghezza: destra - sinistra, altezza: sotto - sopra } : null;
      elenco.push({
        id, chatId: p.chatId, x, y, larghezza: w, altezza: h, ritaglio,
        coperta: !!ritaglio && (document.visibilityState !== 'visible' || coperta(p.el, ritaglio)),
        distanza: Math.abs(y + h / 2 - centro),
      });
    }
    elenco.sort((m, n) => m.distanza - n.distanza);
    const pagine = elenco.slice(0, PB.LIMITI.viveMax).map(({ distanza: _d, ...resto }) => resto);
    // Una transizione che sposta la colonna senza scorrere né cambiare il DOM: un controllo lento finché ci sono pagine.
    if (!posti.size && giro) { clearInterval(giro); giro = null; } else if (posti.size && !giro) giro = setInterval(pianifica, 400);
    const firma = JSON.stringify(pagine);
    if (firma === mandato) return;
    mandato = firma;
    Promise.resolve(send({ type: MSG.PAGINE_BOLLE_POSA, pagine })).catch(() => {});
  }

  const osserva = typeof ResizeObserver === 'function' ? new ResizeObserver(() => pianifica()) : { observe() {}, unobserve() {} };

  async function conferma(m) {
    const Ui = global.SN_CONFIRM_UI;
    const opts = { title: 'Filo chiede conferma', text: String(m.testo || ''), parti: Array.isArray(m.parti) ? m.parti : undefined, avviso: String(m.avviso || '') };
    let ok = false;
    try { ok = Ui ? await (Number(m.livello) >= 3 ? Ui.confirmTyped(opts) : Ui.confirm(opts)) : false; } catch (_) { ok = false; }
    pianifica();
    await send({ type: MSG.PAGINE_BOLLE_CONFERMA_ESITO, id: m.id, ok: ok === true });
  }

  // La bolla del messaggio che una pagina manda alla chat: si vede da dove viene.
  function bollaDallaPagina(bolla, testo) {
    bolla.classList.add('dash-bubble-dalla-pagina');
    bolla.classList.remove('dash-bubble-actions-only');
    const da = document.createElement('span');
    da.className = 'dash-dalla-pagina';
    da.textContent = 'dalla pagina: ';
    bolla.replaceChildren(da, document.createTextNode(String(testo || '')));
    return bolla;
  }

  function init(deps) {
    send = deps.send;
    area = deps.area;
    mandaInChat = deps.mandaInChat;
    area.addEventListener('scroll', pianifica, { passive: true });
    window.addEventListener('resize', () => { for (const p of posti.values()) altezzaDi(p); pianifica(); });
    document.addEventListener('visibilitychange', pianifica);
    try { osserva.observe(area); } catch (_) {}
    try {
      new MutationObserver(() => { if (posti.size) pianifica(); })
        .observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'open'] });
    } catch (_) {}
    global.chrome.runtime.onMessage.addListener((m) => {
      if (!m || typeof m.type !== 'string') return;
      if (m.type === MSG.PAGINE_BOLLE_STATO) {
        const p = posti.get(m.id);
        if (!p) return;
        if (Number.isFinite(m.rotella)) area.scrollBy({ top: m.rotella, left: 0 });
        else if (m.ferma) ferma(p);
        else if (Number.isFinite(m.altezza)) { p.altezza = m.altezza; altezzaDi(p); pianifica(); }
      } else if (m.type === MSG.PAGINE_BOLLE_CONFERMA) {
        conferma(m).catch(() => {});
      } else if (m.type === MSG.PAGINE_BOLLE_CHIEDI) {
        if (mandaInChat) mandaInChat({ testo: String(m.testo || ''), messaggio: String(m.messaggio || ''), chatId: String(m.chatId || '') });
      }
    });
  }

  global.SN_DASH_PAGINE = { init, segnaposto, bollaDallaPagina, pianifica };
})(typeof globalThis !== 'undefined' ? globalThis : window);
