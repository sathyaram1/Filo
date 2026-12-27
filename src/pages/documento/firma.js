// La firma: la prima volta si disegna o si prende da una foto, poi si posa con un clic e si sposta trascinandola. È
// un'immagine sospesa sul rigo, che non muove il testo. La mette sempre l'utente, mai Filo da solo.

(function (global) {
  'use strict';

  const ALTA = 44;
  const LARGA = 190;

  function crea(D) {
    const { MSG, manda, doc, foglio, storia, scrittura, campi, host, tavolo } = D;
    const html = document.documentElement;
    let firme = [];
    let scelta = 0;
    manda(MSG.DOCUMENTO_FIRME).then((r) => { if (r && r.firme) firme = r.firme; });
    const conserva = async (l) => { const r = await manda(MSG.DOCUMENTO_FIRME, { firme: l }); if (r && r.ok) { firme = r.firme; return true; } D.avviso('Non riesco a conservare la firma: la userai solo adesso.'); firme = l; return false; };

    function usa() {
      if (html.classList.contains('dc-posa')) { smetti(); return; }
      if (!firme.length) { rifai(); return; }
      const righe = campi.tutti().filter(({ P, c }) => c.vuoto && campi.eFirma(P, c));
      // Una riga sola è quella: due (padre e madre, cedente e cessionario) la sceglie chi firma.
      if (righe.length === 1) { const { P, c } = righe[0]; D.vaiA(P, c.da, { cursore: false }); suRiga(P, c); return; }
      html.classList.add('dc-posa');
      D.colonna.aggiorna();
      D.avviso('Clicca dove vuoi la firma.');
    }
    function smetti() { html.classList.remove('dc-posa'); D.colonna.aggiorna(); }

    const misura = () => { const f = firme[scelta] || firme[0]; const k = Math.min(LARGA / f.w, ALTA / f.h); return { f, w: f.w * k, h: f.h * k }; };
    const k = () => foglio.scala() * 4 / 3;
    // Da un punto sullo schermo alle misure che usa il file: orizzontale dalla colonna o dalla cella, verticale dal paragrafo.
    function posto(P, px, py) {
      const e = foglio.elDi(P);
      const base = (e.closest('td') || e.closest('.dc-corpo')).getBoundingClientRect();
      return { x: (px - base.left) / k(), y: (py - e.getBoundingClientRect().top) / k() };
    }
    async function posa(P, px, py) {
      const { f, w, h } = misura();
      const b = Uint8Array.from(atob(f.png.split(',')[1]), (c) => c.charCodeAt(0));
      const imp = [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].slice(0, 6).map((x) => x.toString(16).padStart(2, '0')).join('');
      const nome = `firma${imp}.png`;
      const q = posto(P, px, py);
      doc.aggiungiRisorsa(nome, b);
      storia.gesto([P], () => { doc.firma(P, { nome, w, h, x: Math.max(0, q.x), y: q.y - h * 0.82 }); doc.dimentica(P); scrittura.fuori([P]); }, { cursore: scrittura.ricorda({ P, a: 0 }), dopo: () => scrittura.ricorda({ P, a: 0 }) });
      smetti();
    }
    function suRiga(P, c) {
      const r = scrittura.rettangolo({ P, a: c.da }) || foglio.elDi(P).getBoundingClientRect();
      return posa(P, r.left + 6 * k(), r.bottom);
    }
    host.addEventListener('mousedown', (e) => {
      if (!html.classList.contains('dc-posa') || e.button) return;
      e.preventDefault();
      e.stopPropagation();
    }, true);
    host.addEventListener('click', (e) => {
      if (!html.classList.contains('dc-posa')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const corpo = (e.target.closest && e.target.closest('.dc-pagina') || foglio.pagine[0]).querySelector('.dc-corpo');
      const cella = e.target.closest && e.target.closest('td');
      const vicini = [...(cella || corpo).querySelectorAll('.dc-p')].filter((x) => foglio.pDi(x));
      const lontano = (x) => { const r = x.getBoundingClientRect(); return e.clientY < r.top ? r.top - e.clientY : e.clientY > r.bottom ? e.clientY - r.bottom : 0; };
      const p = vicini.sort((a, b) => lontano(a) - lontano(b))[0];
      if (!p) return;
      const P = foglio.pDi(p);
      const c = campi.campiDi(P).find((x) => x.vuoto && campi.eFirma(P, x));
      const r = c && scrittura.rettangolo({ P, a: c.da });
      if (r && Math.abs(e.clientY - r.bottom) < 40 && lontano(p) === 0) suRiga(P, c); else posa(P, e.clientX, e.clientY + ALTA * 0.4 * k());
    }, true);

    // ── una firma già sul foglio ──────────────────────────────────────────
    function cambia(img, dati) {
      const P = foglio.pDi(img);
      const el = img._p.el;
      storia.gesto([P], () => { doc.spostaFirma(el, dati); doc.dimentica(P); scrittura.fuori([P]); });
    }
    const pt = (v) => parseFloat(v) || 0;
    function scala(img, q) { const w = pt(img.style.width) * q; const h = pt(img.style.height) * q; if (w > 12 && w < 500) cambia(img, { w, h, y: JSON.parse(img.dataset.y).di - (h - pt(img.style.height)) }); }
    function togli(img) { const P = foglio.pDi(img); storia.gesto([P], () => { doc.adattatore.pulisci(img._p.el); doc.dimentica(P); scrittura.fuori([P]); }); }
    let via = null;
    host.addEventListener('dragstart', (e) => { if (e.target.closest && e.target.closest('.dc-firma')) e.preventDefault(); }, true);
    host.addEventListener('pointerdown', (e) => {
      const img = e.target.closest && e.target.closest('.dc-firma');
      if (!img || e.button || html.classList.contains('dc-posa')) return;
      e.preventDefault();
      via = { img, x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
      img.setPointerCapture(e.pointerId);
    });
    host.addEventListener('pointermove', (e) => { if (!via) return; via.dx = e.clientX - via.x; via.dy = e.clientY - via.y; via.img.style.translate = `${via.dx / foglio.scala()}px ${via.dy / foglio.scala()}px`; });
    host.addEventListener('pointerup', () => {
      if (!via) return;
      const { img, dx, dy } = via;
      via = null;
      if (Math.hypot(dx, dy) < 3) { img.style.translate = ''; return; }
      cambia(img, { x: JSON.parse(img.dataset.x).di + dx / k(), y: JSON.parse(img.dataset.y).di + dy / k() });
    });

    // ── farla ─────────────────────────────────────────────────────────────
    function rifai() {
      const r = document.createElement('div');
      r.className = 'dc-riq dc-riq-firma';
      r.innerHTML = `<canvas width="1040" height="380" aria-label="Firma qui"></canvas>
        <div class="dc-riq-fila"><button type="button" class="dc-tasto dc-foto">Da una foto…</button><button type="button" class="dc-tasto dc-pulisci" disabled>Cancella</button>
        <button type="button" class="dc-tasto pieno dc-usa" disabled>Usa la firma</button></div><input type="file" accept="image/*" hidden />`;
      const tela = r.querySelector('canvas');
      const c = tela.getContext('2d', { willReadFrequently: true });
      const usaB = r.querySelector('.dc-usa');
      const pulisci = r.querySelector('.dc-pulisci');
      const file = r.querySelector('input');
      let ultimo = null;
      const segna = (v) => { usaB.disabled = !v; pulisci.disabled = !v; };
      const qui = (e) => { const b = tela.getBoundingClientRect(); return { x: (e.clientX - b.left) * tela.width / b.width, y: (e.clientY - b.top) * tela.height / b.height, t: e.timeStamp }; };
      tela.addEventListener('pointerdown', (e) => { tela.setPointerCapture(e.pointerId); ultimo = { ...qui(e), g: 5 }; c.beginPath(); c.arc(ultimo.x, ultimo.y, 2.4, 0, 7); c.fillStyle = '#1b2a55'; c.fill(); segna(true); });
      tela.addEventListener('pointermove', (e) => {
        if (!ultimo) return;
        for (const q of e.getCoalescedEvents ? [...e.getCoalescedEvents(), e] : [e]) {
          const p = qui(q);
          const v = Math.hypot(p.x - ultimo.x, p.y - ultimo.y) / Math.max(1, p.t - ultimo.t);
          // Come una penna vera: chi va veloce lascia un tratto più sottile.
          p.g = ultimo.g * 0.75 + Math.max(2.4, 7 - v * 1.6) * 0.25;
          c.beginPath(); c.moveTo(ultimo.x, ultimo.y); c.lineTo(p.x, p.y);
          c.lineWidth = p.g; c.lineCap = 'round'; c.strokeStyle = '#1b2a55'; c.stroke();
          ultimo = p;
        }
      });
      for (const ev of ['pointerup', 'pointercancel']) tela.addEventListener(ev, () => { ultimo = null; });
      pulisci.addEventListener('click', () => { c.clearRect(0, 0, tela.width, tela.height); segna(false); });
      r.querySelector('.dc-foto').addEventListener('click', () => file.click());
      const daFoto = async (f) => {
        try {
          const b = await createImageBitmap(f);
          const q = Math.min(tela.width / b.width, tela.height / b.height);
          c.clearRect(0, 0, tela.width, tela.height);
          c.drawImage(b, (tela.width - b.width * q) / 2, (tela.height - b.height * q) / 2, b.width * q, b.height * q);
          scontorna(c, tela);
          if (!confini(c, tela)) { c.clearRect(0, 0, tela.width, tela.height); segna(false); D.avviso('Nella foto non trovo una firma. Prova con una più nitida, su un foglio bianco.'); return; }
          segna(true);
        } catch (_) { D.avviso('Non riesco a leggere questa immagine.'); }
      };
      file.addEventListener('change', () => { if (file.files[0]) daFoto(file.files[0]); });
      r.addEventListener('dragover', (e) => e.preventDefault());
      r.addEventListener('drop', (e) => { e.preventDefault(); const f = [...e.dataTransfer.files].find((x) => x.type.startsWith('image/')); if (f) daFoto(f); });
      const q = D.riquadro(r, { nome: 'La tua firma' });
      usaB.addEventListener('click', async () => {
        const b = confini(c, tela);
        if (!b) return;
        const t = document.createElement('canvas');
        t.width = b.w; t.height = b.h;
        t.getContext('2d').drawImage(tela, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
        const nuova = { id: crypto.randomUUID(), png: t.toDataURL('image/png'), w: b.w, h: b.h };
        q.chiudi();
        await conserva([nuova, ...firme].slice(0, 8));
        scelta = 0;
        usa();
      });
    }
    // Dalla foto di un foglio resta l'inchiostro: la carta, anche in ombra, diventa trasparente.
    function scontorna(c, t) {
      const im = c.getImageData(0, 0, t.width, t.height);
      const d = im.data;
      const w = t.width;
      const h = t.height;
      const L = 24;
      const nx = Math.ceil(w / L);
      const carta = new Float32Array(nx * Math.ceil(h / L));
      const lum = (i) => d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (d[i + 3] > 200) { const j = Math.floor(y / L) * nx + Math.floor(x / L); carta[j] = Math.max(carta[j], lum(i)); } }
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          const fondo = carta[Math.floor(y / L) * nx + Math.floor(x / L)] || 255;
          const scuro = d[i + 3] > 200 ? 1 - lum(i) / fondo : 0;
          d[i + 3] = Math.round(255 * Math.max(0, Math.min(1, (scuro - 0.22) / 0.2)));
        }
      }
      c.putImageData(im, 0, 0);
    }
    function confini(c, t) {
      const d = c.getImageData(0, 0, t.width, t.height).data;
      let x0 = t.width; let y0 = t.height; let x1 = -1; let y1 = -1;
      for (let y = 0; y < t.height; y++) for (let x = 0; x < t.width; x++) if (d[(y * t.width + x) * 4 + 3] > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      return x1 - x0 > 8 && y1 >= y0 ? { x: Math.max(0, x0 - 4), y: Math.max(0, y0 - 4), w: Math.min(t.width, x1 + 5) - Math.max(0, x0 - 4), h: Math.min(t.height, y1 + 5) - Math.max(0, y0 - 4) } : null;
    }
    function scegli() {
      const r = document.createElement('div');
      r.className = 'dc-riq dc-riq-firma';
      const fila = document.createElement('div');
      fila.className = 'dc-firme';
      firme.forEach((f, i) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'dc-firma-scelta'; b.setAttribute('aria-label', `Firma ${i + 1}`); const im = new Image(); im.src = f.png; b.append(im); b.addEventListener('click', () => { scelta = i; q.chiudi(); usa(); }); fila.append(b); });
      r.append(fila);
      const q = D.riquadro(r, { nome: 'Scegli una firma' });
    }
    async function dimentica() {
      const prima = firme;
      const via1 = firme[scelta] || firme[0];
      scelta = 0;
      await conserva(firme.filter((f) => f !== via1));
      D.avviso('Firma dimenticata.', { azione: 'Annulla', fa: () => conserva(prima) });
    }
    const voci = () => (!firme.length ? [] : [
      { label: 'Rifalla', icona: 'pencil', onClick: rifai },
      ...(firme.length > 1 ? [{ label: 'Usane un\'altra', icona: 'replace', onClick: scegli }] : []),
      { label: 'Dimenticala', icona: 'trash', onClick: dimentica },
    ]);
    // La firma che si userebbe adesso, da mostrare prima del clic. null: non ce n'è una.
    const immagine = () => { const f = firme[scelta] || firme[0]; if (!f) return null; const im = new Image(); im.src = f.png; im.className = 'dc-firma-vista'; im.alt = 'La tua firma'; return im; };
    return { usa, smetti, scala, togli, voci, immagine };
  }

  global.SN_DOC_FIRMA = Object.freeze({ crea });
})(typeof globalThis !== 'undefined' ? globalThis : this);
