// Ciò che invita ad aprire la barra destra (#4300): il cartellino col filo, la prima volta per ogni tipo di contenuto, e
// il bordo di carta che esce quando il mouse si avvicina. La barra la apre sempre un gesto. La usa pannelloDestro.js.

(function (global) {
  'use strict';

  const LARGO_TAG = 78;
  const LARGA_CARTA = 40;
  const INVITO_MS = 900;
  const IGNORATO_MS = 16000;
  const SOSTA_MS = 160;
  const TREMOLIO = 8;
  const TIRA_PX = 12;
  const TIRA_DA = 260;
  // Un dito tocca e se ne va: la carta resta fuori abbastanza da toccarla.
  const DOPO_IL_DITO_MS = 3000;
  // Oltre, fra chi scorre e il bordo c'è altro: non è una barra di scorrimento.
  const BARRA_MAX = 24;

  // Uno strumento che in quella barra c'è davvero; un tipo senza disegno non ha cartellino.
  const SEGNI = Object.freeze({
    foto: '<path d="M4 20l1-4.5L16.5 4a2 2 0 0 1 3 3L8 18.5z"/><path d="M14.5 6l3.5 3.5"/>',
    editor: '<path d="M5 6V4.5h14V6M12 4.5v15M9 19.5h6"/>',
    foglio: '<path d="M4 5h16l-6.25 7.5v5.25L10.25 19.5v-7z"/>',
  });

  const DISEGNO = `
    <button type="button" class="pd-cartellino">
      <svg class="pd-tag" width="78" height="40" viewBox="0 0 78 40" aria-hidden="true"><rect width="78" height="40" fill="transparent"/><g class="pd-tag-carta"><path d="M54 6l10 14-10 14H7q-4 0-4-4V10q0-4 4-4z" fill="var(--pd-carta)"/><circle cx="54" cy="20" r="3.2" fill="var(--sn-bg)"/><g class="pd-segno" transform="translate(16 10.5) scale(.8)" fill="none" stroke="#6e6553" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"></g></g><path class="pd-corda" d="M54 20C64 13 70 26 84 20S104 17 124 17" fill="none" stroke="var(--sn-accent)" stroke-width="2.5" stroke-linecap="round"/></svg>
    </button>
    <button type="button" class="pd-carta">
      <svg width="40" height="64" viewBox="0 0 40 64" aria-hidden="true"><path d="M70 0H10Q0 0 0 10v44q0 10 10 10h60z" fill="var(--pd-carta)"/><path d="M10 32C20 27 28 37 40 32s20-2 30-2" stroke="var(--sn-accent)" stroke-width="2.5" stroke-linecap="round" fill="none"/><circle cx="9" cy="32" r="3.2" fill="var(--sn-bg)"/><path d="M9 32l4-1.3" stroke="var(--sn-accent)" stroke-width="2.5" stroke-linecap="round"/></svg>
    </button>`;

  const T = () => global.SN_THEME_TOKENS;
  const senzaMoto = () => !!(T() && T().animazioniTolte && T().animazioniTolte());
  const fattore = () => (T() && T().motionFactor ? T().motionFactor() : 1);
  const zoom = () => Number(getComputedStyle(document.documentElement).getPropertyValue('--sn-zoom')) || 1;

  // Il motore, uno per i due lati: di qua la barra destra, allo specchio la sinistra (src/renderer/cartaSinistra.js).
  // Se l'arrivo cambia a metà strada il pezzo riparte da dov'è, alla velocità che ha.
  const pezzi = (elTag, elCarta) => [
    { el: elTag, larga: LARGO_TAG, x: 0, v: 0, verso: 0, k: 95, c: 13 },
    { el: elCarta, larga: LARGA_CARTA, x: 0, v: 0, verso: 0, k: 170, c: 26 },
  ];
  function molla(q, meta, dt) {
    for (let t = dt; t > 0; t -= 0.004) {
      const h = Math.min(t, 0.004);
      q.v += (q.k * (meta - q.x) - q.c * q.v) * h;
      q.x += q.v * h;
    }
  }
  const arrivato = (q, meta) => Math.abs(meta - q.x) < 0.05 && Math.abs(q.v) < 0.5;

  // p: { pannello, app(), aperto(), ospite(), invitabile() → bool (il tipo non è conosciuto, la barra è chiusa), pronto() → bool
  //      (il contenuto si vede), opzioni(), menuAperto(), scorre() → el, apri(), menu(x, y, nodo, cartellino), chiedi(tipo) → Promise }
  function crea(p) {
    const html = document.documentElement;
    const nodo = document.createElement('div');
    nodo.className = 'pd-linguetta';
    nodo.innerHTML = DISEGNO;
    const elTag = nodo.querySelector('.pd-cartellino');
    const elCarta = nodo.querySelector('.pd-carta');
    document.body.appendChild(nodo);

    // ── il movimento ──
    const [tag, carta] = pezzi(elTag, elCarta);
    let tira = 0;
    let prima = 0;
    let gira = 0;
    let z = 1;
    // Il bordo da cui escono, in pixel della finestra.
    let bordoX = window.innerWidth;

    function misura() {
      z = zoom();
      const el = p.scorre && p.scorre();
      let barra = 0;
      // Solo se c'è da scorrere: accanto a un posto vuoto la carta uscirebbe dal nulla, staccata dal bordo.
      if (el && el.scrollHeight > el.clientHeight + 1) {
        const r = el.getBoundingClientRect();
        barra = window.innerWidth - (r.left + (el.clientLeft + el.clientWidth) * (el.offsetWidth ? r.width / el.offsetWidth : 1));
      }
      const aiuto = html.classList.contains('pd-accanto') ? parseFloat(html.style.getPropertyValue('--pd-destra')) || 0 : 0;
      const destra = Math.max(aiuto, barra > 0 && barra <= BARRA_MAX ? barra : 0);
      bordoX = window.innerWidth - destra;
      nodo.style.right = `${destra / z}px`;
    }
    function corri() {
      if (gira) return;
      misura();
      html.classList.toggle('pd-ferma', senzaMoto());
      prima = performance.now();
      gira = requestAnimationFrame(passo);
    }
    function passo(ora) {
      const ferma = html.classList.contains('pd-ferma');
      const dt = Math.min(0.05, Math.max(0, (ora - prima) / 1000)) / (fattore() || 1);
      let vivo = false;
      prima = ora;
      for (const q of [tag, carta]) {
        const meta = q.verso ? q.verso + (q === tag ? tira : 0) : 0;
        if (ferma) { q.x = meta; q.v = 0; } else {
          molla(q, meta, dt);
        }
        if (arrivato(q, meta)) { q.x = meta; q.v = 0; } else vivo = true;
        q.el.style.transform = `translateX(${(q.larga - q.x).toFixed(2)}px)`;
        q.el.style.visibility = q.x > 0.3 ? 'visible' : 'hidden';
      }
      if (!tag.x && !tag.verso) nodo.classList.remove('pd-invita');
      // Attaccati al fianco della barra: quando esce la portano con sé.
      const fuori = tag.x > 0 || carta.x > 0;
      const segue = fuori ? Math.min(0, p.pannello.getBoundingClientRect().left - bordoX) : 0;
      nodo.style.transform = segue ? `translateX(${(segue / z).toFixed(2)}px)` : '';
      guardaSosta();
      gira = vivo || (fuori && p.aperto()) ? requestAnimationFrame(passo) : 0;
    }

    // ── il cartellino ─────────────────────────────────────────────────────────
    let orologi = [];
    // Le app il cui contenuto davanti è già stato presentato: ignorato, l'invito torna col prossimo.
    const fatti = new Set();
    // L'app che si sta presentando, '' se nessuna.
    let inInvito = '';
    const dopo = (ms, f) => orologi.push(setTimeout(f, ms));
    const fermaOrologi = () => { orologi.forEach(clearTimeout); orologi = []; };
    function nascondi() {
      fermaOrologi();
      inInvito = '';
      tag.verso = 0;
      tira = 0;
      carta.verso = riposo();
      corri();
    }
    const puo = () => !p.ospite() && !!SEGNI[p.app()] && p.opzioni().cartellino && p.invitabile();
    function rivedi() {
      const app = p.app();
      // Un'altra app al suo posto (una foto scelta nell'Editor): il cartellino di prima rientra, e il suo parte da capo.
      if (inInvito && (inInvito !== app || !puo())) nascondi();
      if (inInvito || fatti.has(app) || !puo() || !p.pronto() || document.visibilityState === 'hidden') return;
      fatti.add(app);
      inInvito = app;
      carta.verso = riposo();
      dopo(INVITO_MS, async () => {
        const giro = orologi;
        const [vista, schermo] = await Promise.all([p.chiedi('TAB_IN_VISTA_GET'), p.chiedi('FULLSCREEN_STATE')]);
        if (giro !== orologi) return;
        if (!puo() || (schermo && schermo.fullscreen)) { nascondi(); return; }
        // Una scheda in sottofondo aspetta di essere guardata.
        if (vista && (vista.inVista === false || vista.riserva)) { fatti.delete(app); nascondi(); return; }
        nodo.querySelector('.pd-segno').innerHTML = SEGNI[app];
        tag.verso = LARGO_TAG;
        nodo.classList.add('pd-invita');
        corri();
      });
      dopo(IGNORATO_MS, nascondi);
    }
    function contenutoNuovo() {
      fatti.delete(p.app());
      rivedi();
    }

    // ── la carta ──────────────────────────────────────────────────────────────
    let attesa = false;
    let bordo = false;
    let timerVia = null;
    // Dove sta la carta senza nessuno vicino: fuori se Filo ha risposto nella barra chiusa, o mentre il bordo aspetta.
    const riposo = () => ((attesa || (bordo && p.opzioni().striscia)) && !inInvito && !p.aperto() ? p.opzioni().sporge : 0);
    function avvicina(x) {
      const o = p.opzioni();
      const da = bordoX * o.da / 100;
      let v = Math.max(0, Math.min(1, (x - da) / (bordoX - da)));
      if (v && html.classList.contains('pd-ferma')) v = 1;
      carta.verso = Math.max(riposo(), o.striscia ? o.sporge * v : 0);
    }

    // ── il mouse ──────────────────────────────────────────────────────────────
    let mx = null;
    let my = 0;
    // La barra non si apre a chi non ha mosso il mouse da quando il contenuto è comparso, o sta scrivendo o trascinando.
    let mosso = false;
    let premuto = false;
    let sosta = null;
    const fermaSosta = () => { clearTimeout(sosta); sosta = null; };
    // Dalla geometria: un pezzo che esce sotto un mouse fermo non manda eventi.
    function sopra() {
      if (mx === null || !mosso || premuto || p.aperto() || p.menuAperto() || !p.opzioni().spinta) return false;
      const d = bordoX - mx;
      return [tag, carta].some((q) => {
        if (q.x < 4) return false;
        const r = q.el.getBoundingClientRect();
        return d >= 0 && d <= q.x * z + 2 && my >= r.top && my <= r.bottom;
      });
    }
    // Chi passa in verticale sta scorrendo lungo il bordo, non si è fermato qui: più del tremolio di una mano fa ripartire l'attesa.
    let sostaY = 0;
    function guardaSosta() {
      if (!sopra()) { fermaSosta(); return; }
      if (sosta && Math.abs(my - sostaY) > TREMOLIO) fermaSosta();
      if (sosta) return;
      sostaY = my;
      sosta = setTimeout(() => { sosta = null; if (sopra()) p.apri(); }, SOSTA_MS);
    }
    function muovi(e) {
      if (e.pointerType === 'touch') return;
      clearTimeout(timerVia);
      if (e.clientX !== mx || e.clientY !== my) mosso = true;
      mx = e.clientX;
      my = e.clientY;
      premuto = !!e.buttons;
      if (p.aperto()) return;
      const t = e.target;
      if (tag.verso) {
        if (!html.classList.contains('pd-ferma')) {
          const r = nodo.getBoundingClientRect();
          tira = Math.max(0, 1 - Math.hypot(bordoX - mx, my - (r.top + 42 * z)) / TIRA_DA) * TIRA_PX;
        }
      } else if (!inInvito) {
        if (!gira) misura();
        if (t && t.closest && t.closest('.sn-sidebar')) carta.verso = riposo();
        else avvicina(mx);
      }
      corri();
      guardaSosta();
    }
    document.addEventListener('pointermove', muovi, { capture: true, passive: true });
    document.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch') { premuto = true; fermaSosta(); return; }
      if (p.aperto() || inInvito || e.clientX < bordoX * p.opzioni().da / 100) return;
      carta.verso = p.opzioni().striscia ? p.opzioni().sporge : riposo();
      corri();
      clearTimeout(timerVia);
      timerVia = setTimeout(via, DOPO_IL_DITO_MS);
    }, true);
    for (const ev of ['pointerup', 'pointercancel', 'dragend']) document.addEventListener(ev, () => { premuto = false; }, true);
    document.addEventListener('keydown', () => { mosso = false; fermaSosta(); }, true);
    function via() {
      mx = null;
      tira = 0;
      if (!inInvito) carta.verso = riposo();
      corri();
    }
    // Negli ultimi pixel il puntatore è del sistema e la pagina lo perde: prima di rientrare si aspetta di sapere se è lì.
    html.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'touch') return;
      clearTimeout(timerVia);
      timerVia = setTimeout(via, 150);
    });
    // Fra le app della home si lascia anche un programma o un collegamento preso fuori: il bordo lo sente avvicinarsi.
    document.addEventListener('dragover', (e) => {
      if (!p.ospite() || p.aperto()) return;
      if (!gira) misura();
      if (bordoX - e.clientX <= 8 || (e.target && nodo.contains(e.target))) { p.apri(); return; }
      avvicina(e.clientX);
      corri();
      clearTimeout(timerVia);
      timerVia = setTimeout(via, 600);
    }, true);

    for (const el of [elTag, elCarta]) {
      el.addEventListener('click', () => p.apri());
      // Tirarlo verso la pagina è il gesto che la forma suggerisce.
      el.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        const da = e.clientX;
        const tirato = (ev) => { if (da - ev.clientX > 5) { smetti(); p.apri(); } };
        const smetti = () => {
          document.removeEventListener('pointermove', tirato, true);
          for (const ev of ['pointerup', 'pointercancel']) document.removeEventListener(ev, smetti, true);
        };
        document.addEventListener('pointermove', tirato, true);
        for (const ev of ['pointerup', 'pointercancel']) document.addEventListener(ev, smetti, true);
      });
      el.addEventListener('contextmenu', (e) => { e.preventDefault(); fermaSosta(); p.menu(e.clientX - 220, e.clientY, el, el === elTag); });
    }
    window.addEventListener('resize', () => { misura(); corri(); });
    document.addEventListener('visibilitychange', rivedi);

    return {
      nodo,
      contenutoNuovo,
      rivedi() { rivedi(); if (!inInvito && !p.aperto() && mx === null) { carta.verso = riposo(); corri(); } },
      // La barra esce: i pezzi la seguono, poi rientrano dietro di lei.
      aperta() {
        fermaSosta();
        fermaOrologi();
        inInvito = '';
        dopo(senzaMoto() ? 0 : 240 * fattore(), nascondi);
        corri();
      },
      chiusa() { mosso = false; if (!inInvito) carta.verso = riposo(); corri(); },
      attesa(v) { attesa = !!v; if (!inInvito) carta.verso = riposo(); corri(); },
      bordo(v) { bordo = !!v; if (v ? !inInvito && !p.aperto() : mx === null && !inInvito) { carta.verso = riposo(); corri(); } },
      nome(t) { for (const el of [elTag, elCarta]) el.setAttribute('aria-label', t); },
    };
  }

  global.SN_LINGUETTA_DESTRA = Object.freeze({ crea, DISEGNO, pezzi, molla, arrivato, LARGO_TAG, SOSTA_MS, TREMOLIO, TIRA_PX, TIRA_DA });
})(typeof globalThis !== 'undefined' ? globalThis : this);
