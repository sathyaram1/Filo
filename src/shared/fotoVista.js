// Il lettore delle foto (#2347, #3489): la foto a tutto spazio, la barra degli strumenti a destra, in fondo il posto delle
// proposte e della casella. Lo montano la pagina delle foto e la foto ingrandita della home; una sessione per foto, che
// torna intera riaprendola. Il ritocco sta in fotoRitocco.js; l'Editor ha il suo foglio (src/pages/editor/editor-foto.js).

(function (global) {
  'use strict';

  // Le foto con la loro bitmap in memoria (una da 12 megapixel sono 48 MB): delle altre restano i passi, e si riaprono.
  const TETTO_VIVE = 5;
  const BORDO = 28;
  const FONDO = 118;
  const INGRANDIMENTO_MAX = 12;
  // Quanto ci mette la barra a entrare (grigliaPannello.css): la foto si stringe insieme a lei.
  const STRINGE_MS = 260;

  function nomeDa(src, nome) {
    if (nome) return String(nome);
    try {
      const u = new URL(src);
      if (u.protocol === 'data:' || u.protocol === 'blob:') return '';
      return decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '');
    } catch (_) { return ''; }
  }

  // opts: { radice, avviso?, chiudi?() (la home: Esc e la × nell'angolo), sfoglia?(verso) → frecce, vero se ha cambiato foto,
  //         file?() → { sostituisci(), mostra() } se la foto è un file del computer }
  function crea(opts) {
    const FR = global.SN_FOTO_RITOCCO;
    const { radice } = opts;
    const sessioni = new Map();
    let corrente = null;
    let forma = { w: 1, h: 1 };
    let zoom = { k: 1, x: 0, y: 0 };
    let mano = false;

    radice.classList.add('fv-lettore');
    const campo = document.createElement('div');
    campo.className = 'fv-campo';
    const img = document.createElement('img');
    img.alt = '';
    campo.appendChild(img);
    const fondo = document.createElement('div');
    fondo.className = 'fv-fondo';
    radice.append(campo, fondo);

    // ── dove sta la foto: la barra bloccata la stringe, quella aperta e basta le passa sopra ──
    let spinta = 0;
    let verso = 0;
    let passo = 0;
    function stringi(subito = false) {
      const n = pannello ? pannello.spinta() : 0;
      if (n === verso && !subito) return;
      verso = n;
      cancelAnimationFrame(passo);
      const moto = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sn-motion'));
      const durata = subito || !corrente ? 0 : STRINGE_MS * (Number.isFinite(moto) ? moto : 1);
      const [da, t0] = [spinta, performance.now()];
      const fai = (ora) => {
        const t = durata > 20 ? Math.min(1, Math.max(0, (ora - t0) / durata)) : 1;
        spinta = da + (n - da) * (1 - (1 - t) ** 3);
        if (corrente) { posiziona(); ridisegna(); }
        if (t < 1) passo = requestAnimationFrame(fai);
      };
      fai(t0);
    }
    function area() {
      const r = radice.getBoundingClientRect();
      const z = global.SN_PUNTI_FINESTRA.zoom(radice);
      const b = BORDO * z;
      return { x: r.left + b, y: r.top + b, w: Math.max(40, r.width - spinta * z - b * 2), h: Math.max(40, r.height - FONDO * z - b * 2) };
    }
    function posiziona() {
      const a = area();
      const r = radice.getBoundingClientRect();
      const k = Math.min(1, a.w / forma.w, a.h / forma.h) * zoom.k;
      const w = Math.max(1, forma.w * k);
      const h = Math.max(1, forma.h * k);
      // Ingrandita, la foto si sposta finché un suo bordo tocca quello dello spazio, non oltre.
      const lx = Math.max(0, (w - a.w) / 2);
      const ly = Math.max(0, (h - a.h) / 2);
      zoom.x = Math.max(-lx, Math.min(lx, zoom.x));
      zoom.y = Math.max(-ly, Math.min(ly, zoom.y));
      global.SN_PUNTI_FINESTRA.annulla(img);
      Object.assign(img.style, { width: `${w}px`, height: `${h}px`, left: `${a.x - r.left + (a.w - w) / 2 + zoom.x}px`, top: `${a.y - r.top + (a.h - h) / 2 + zoom.y}px` });
    }
    function misura(w, h) {
      // Una foto che cambia forma (girata, ritagliata) si rivede intera.
      if (Math.abs(w / h - forma.w / forma.h) > 0.001) zoom = { k: 1, x: 0, y: 0 };
      forma = { w, h };
      posiziona();
    }
    const ridisegna = () => { if (corrente) corrente.sess.ridisegna(); };
    function ingrandisci(k, px, py) {
      const n = Math.max(1, Math.min(INGRANDIMENTO_MAX, k));
      const r = img.getBoundingClientRect();
      const f = n / zoom.k;
      // Il punto sotto il puntatore resta fermo.
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      zoom = { k: n, x: zoom.x + (px - cx) * (1 - f), y: zoom.y + (py - cy) * (1 - f) };
      posiziona();
      ridisegna();
    }
    campo.addEventListener('wheel', rotella, { passive: false });
    radice.addEventListener('wheel', (e) => { if (e.target.closest && e.target.closest('.fr-piano')) rotella(e); }, { passive: false });
    function rotella(e) {
      if (!corrente) return;
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        ingrandisci(zoom.k * Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) / 180), e.clientX, e.clientY);
      } else if (zoom.k > 1) {
        e.preventDefault();
        zoom.x -= e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
        zoom.y -= e.shiftKey && !e.deltaX ? 0 : e.deltaY;
        posiziona();
        ridisegna();
      }
    }
    img.addEventListener('dblclick', (e) => {
      if (!corrente || corrente.sess.strumento()) return;
      const intera = forma.w / (img.getBoundingClientRect().width || 1);
      ingrandisci(zoom.k > 1 ? 1 : Math.max(2, intera), e.clientX, e.clientY);
    });
    // Spazio e trascina, come nei programmi di grafica: vale anche con uno strumento acceso.
    const scrive = (t) => !!(t && t.closest && t.closest('input, textarea, select, button, [contenteditable]'));
    const suMano = (si) => { mano = si; radice.classList.toggle('fv-mano', si); };
    function spazio(e) {
      if (e.key !== ' ' || !corrente || zoom.k <= 1) return;
      if (e.type === 'keyup') { suMano(false); return; }
      if (scrive(e.target)) return;
      e.preventDefault();
      if (!mano) suMano(true);
    }
    function presa(e) {
      if (!mano || e.button !== 0 || !campo.contains(e.target) && !(e.target.closest && e.target.closest('.fr-piano'))) return;
      e.preventDefault();
      e.stopPropagation();
      radice.classList.add('fv-presa');
      const [x0, y0] = [e.clientX - zoom.x, e.clientY - zoom.y];
      const muovi = (ev) => { ev.stopPropagation(); zoom.x = ev.clientX - x0; zoom.y = ev.clientY - y0; posiziona(); ridisegna(); };
      const fine = (ev) => {
        ev.stopPropagation();
        radice.classList.remove('fv-presa');
        window.removeEventListener('pointermove', muovi, true);
        window.removeEventListener('pointerup', fine, true);
        window.removeEventListener('pointercancel', fine, true);
      };
      window.addEventListener('pointermove', muovi, true);
      window.addEventListener('pointerup', fine, true);
      window.addEventListener('pointercancel', fine, true);
    }
    window.addEventListener('keydown', spazio, true);
    window.addEventListener('keyup', spazio, true);
    window.addEventListener('blur', () => suMano(false));
    window.addEventListener('pointerdown', presa, true);
    window.addEventListener('resize', () => { if (corrente) { posiziona(); ridisegna(); } });
    img.addEventListener('dragstart', (e) => {
      if (mano || !corrente || !corrente.sess.pronta()) { e.preventDefault(); return; }
      corrente.sess.portaFuori(e);
    });
    for (const t of ['pointerenter', 'pointerdown']) img.addEventListener(t, () => { if (corrente && corrente.sess.ferma()) corrente.sess.preparaFuori(); });
    img.addEventListener('load', () => { if (corrente && !corrente.sess.pronta()) misura(img.naturalWidth || 1, img.naturalHeight || 1); });
    // Le frecce passano alla foto dopo; con un segno scelto le prende lui (fotoRitocco.js, in cattura).
    document.addEventListener('keydown', (e) => {
      if (!corrente || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || scrive(e.target)) return;
      const verso = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (verso && zoom.k <= 1 && opts.sfoglia && opts.sfoglia(verso)) e.preventDefault();
    });

    // ── la barra destra: c'è finché c'è una foto ──
    const app = global.SN_FOTO_APP.crea({
      cercaDati: () => (lettore.proposte ? lettore.proposte.cercaDati() : null),
      file: opts.file,
      lasciata: (id, x, y) => !!(lettore.proposte && lettore.proposte.accogli(global.SN_PANNELLI_APP.nome('foto', id), x, y)),
    });
    // Il pannello è uno per pagina: chi ne ha già uno lo presta (`opts.pannello`), e lo riprende quando la foto si chiude.
    const opzioni = { ...app.extra, suCambio: () => stringi(), pronto: () => !!corrente && img.complete && img.naturalWidth > 0, scorrevole: null };
    let pannello = null;
    pannello = opts.pannello || global.SN_PANNELLO_DESTRO.crea({
      app: global.SN_FOTO_APP.APP, elementi: app.definizioni, ...opzioni, spento: true,
    });
    app.collega(pannello);
    // Una foto diversa, non una modifica di quella davanti: appena si vede, il cartellino della barra può uscire.
    let daPresentare = false;
    img.addEventListener('load', () => { if (daPresentare && corrente) { daPresentare = false; pannello.contenutoNuovo(); } });
    let acceso = false;
    function accendi(si) {
      if (si === acceso) return;
      acceso = si;
      if (opts.inUso) opts.inUso(si);
      if (si) pannello.cambiaApp(global.SN_FOTO_APP.APP, app.definizioni, opzioni);
      else if (!opts.inUso) pannello.cambiaApp('');
      stringi(true);
    }
    if (opts.chiudi) {
      const x = document.createElement('button');
      x.type = 'button';
      x.className = 'fv-chiudi';
      x.setAttribute('aria-label', 'Chiudi la foto');
      x.dataset.tip = 'Chiudi la foto';
      x.innerHTML = global.SN_FOTO_BOX.icona('chiudi', 18);
      x.addEventListener('click', () => opts.chiudi());
      radice.appendChild(x);
    }
    // Esc toglie una cosa alla volta; l'elenco e una pagina aperta nella barra li chiude la griglia, prima di arrivare qui.
    function esci() {
      if (lettore.proposte && lettore.proposte.chiudiRisposta()) return true;
      if (pannello.aperto() && !pannello.tiene()) { pannello.chiudi(); return true; }
      if (zoom.k > 1) { ingrandisci(1, 0, 0); return true; }
      if (opts.chiudi) { opts.chiudi(); return true; }
      return false;
    }

    // `src` è l'originale: quello che si vede può essere la versione modificata. `chiave` riconosce la stessa foto riaperta;
    // il resto va alla sessione com'è (storia, conserva, uscita).
    function apri({ src, nome = '', chiave = '', ...altro }) {
      if (!src) return null;
      accendi(true);
      const k = chiave || src;
      if (!corrente || corrente.k !== k) daPresentare = true;
      if (corrente && corrente.k !== k) corrente.sess.sospendi();
      zoom = { k: 1, x: 0, y: 0 };
      img.dataset.originale = src;
      let voce = sessioni.get(k);
      const prima = voce && !voce.sess ? voce : null;
      if (voce) sessioni.delete(k);
      if (voce && !prima) {
        sessioni.set(k, voce);
        corrente = voce;
        voce.metti(voce.url);
        voce.sess.riprendi();
      } else {
        voce = { k, src, nome: nomeDa(src, nome), sess: null, url: '' };
        const v = voce;
        v.metti = (url) => {
          v.url = url;
          if (corrente === v && img.getAttribute('src') !== (url || src)) img.src = url || src;
        };
        corrente = v;
        v.metti(prima ? prima.url : '');
        v.sess = FR.sessione({
          ...altro,
          ...(prima ? { storia: prima.storia } : {}),
          src,
          nome: v.nome,
          avviso: opts.avviso || null,
          ospite: radice,
          bersaglio: () => img,
          campo: () => campo,
          area,
          finestra: () => { const r = radice.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; },
          misura: (w, h) => { if (corrente === v) misura(w, h); },
          mostra: v.metti,
          scoperti: () => (lettore.proposte ? lettore.proposte.scoperti() : null),
          esci,
        });
        sessioni.set(k, v);
        const vive = [...sessioni.values()].filter((x) => x.sess);
        for (const s of vive.slice(0, Math.max(0, vive.length - TETTO_VIVE))) {
          s.sess.chiudi();
          s.storia = s.sess.storia();
          s.sess = null;
          if (s.storia.passi.length < 2) sessioni.delete(s.k);
        }
      }
      return corrente.sess;
    }

    function chiudi() {
      if (corrente) corrente.sess.sospendi();
      corrente = null;
      accendi(false);
      img.removeAttribute('src');
      delete img.dataset.originale;
    }

    // Nella home la scorciatoia del microfono è già della chat sotto: qui vale solo dalla casella della foto.
    const proposte = global.SN_FOTO_PROPOSTE ? global.SN_FOTO_PROPOSTE.crea({ dove: fondo, casella: true, ambito: opts.chiudi ? fondo : document, barra: app.barra }) : null;
    const lettore = {
      img, campo, fondo, pannello, apri, chiudi, proposte,
      sessione: () => (corrente ? corrente.sess : null),
      voce: () => corrente,
    };
    return lettore;
  }

  global.SN_FOTO_VISTA = Object.freeze({ crea });
})(typeof globalThis !== 'undefined' ? globalThis : this);
