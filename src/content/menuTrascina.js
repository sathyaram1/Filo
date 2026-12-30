// Il trascinamento delle icone del tasto destro: dentro la griglia, fra lei e il «+», verso e dalla barra laterale. Solo il
// gesto: cosa cambia lo decide src/shared/disposizioneIcone.js e lo scrive il main. Lo carica lo strato, prima di menu.js.

(function (global) {
  'use strict';

  // `menu()`: il menu aperto (menu.js). Il resto sono i suoi attrezzi: `monta` un elemento, il sottomenu aperto, chi apre
  // il «+», i contatori, il fumetto da togliere.
  function crea({ menu, monta, sottomenuAperto, apriIlPiu, contaGesto, viaFumetto }) {
    const dropZones = [];

    // La barra laterale come zona in più (#871): chi installa il ponte (menuIcons.js nella pagina, lo strato del menu) dà
    // solo `trascina(dati)`, la strada verso il main; il gesto è uno solo per tutti e due (#1434.2). Il puntatore resta
    // del menu per tutto il gesto, anche sopra la barra, quindi è da qui che si dice dove cade.
    let ponteBarra = null;
    function setPonteBarra(trascina) { ponteBarra = typeof trascina === 'function' ? ponteVersoLaBarra(trascina) : null; }
    function ponteVersoLaBarra(trascina) {
      const manda = (d) => { try { return Promise.resolve(trascina(d)).catch(() => null); } catch (_) { return Promise.resolve(null); } };
      let barra = null;
      let mira = null;
      let gesto = 0;
      let serie = 0;
      return {
        inizio(id, menuSinistra) {
          barra = null;
          mira = null;
          // Solo le icone della barra: un'azione dell'elemento (grassetto, salva immagine) lì non avrebbe su cosa agire.
          if (!global.SN_DISPOSIZIONE_ICONE?.noto(id)) { gesto = 0; return; }
          const questo = ++serie;
          gesto = questo;
          manda({ fase: 'inizio', id, menuSinistra }).then((r) => { if (r && r.ok && gesto === questo) barra = { larghezza: Number(r.larghezza) || 0 }; });
        },
        sopra(x, y) {
          const dentro = !!barra && x <= barra.larghezza;
          const ora = dentro ? Math.round(y) : null;
          if (gesto && ora !== mira) { mira = ora; manda({ fase: 'sopra', y: ora }); }
          return dentro;
        },
        posa(id, x, y) {
          if (!barra || x > barra.larghezza) return false;
          manda({ fase: 'posa', id, x: Math.round(x), y: Math.round(y) });
          return true;
        },
        fine() {
          barra = null;
          mira = null;
          if (gesto) manda({ fase: 'fine' });
          gesto = 0;
        },
      };
    }
    // Dove comincia il menu aperto: se sta dove si apre la barra, lei aspetta che il puntatore vada al bordo.
    function sinistraDelMenu() {
      const m = menu();
      const els = [m?.root, m?.subRoot].filter((e) => e && e.isConnected);
      return els.length ? Math.min(...els.map((e) => e.getBoundingClientRect().left)) : null;
    }

    function zonaAl(x, y) {
      for (let i = dropZones.length - 1; i >= 0; i--) {
        const z = dropZones[i];
        if (!document.documentElement.contains(z.zoneEl)) {
          dropZones.splice(i, 1);
          continue;
        }
        if (z.zoneEl.hidden) continue;
        const r = z.zoneEl.getBoundingClientRect();
        if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return z;
      }
      return null;
    }

    // Il bottone davanti al quale posare, in ordine di lettura; salta quello che si trascina.
    function davantiA(zoneEl, x, y, skipEl) {
      const btns = Array.from(zoneEl.querySelectorAll('[data-sn-icon-id]')).filter((b) => b !== skipEl);
      for (const b of btns) {
        const r = b.getBoundingClientRect();
        if (y < r.top) return b;
        if (y >= r.top && y <= r.bottom && x < r.left + r.width / 2) return b;
      }
      return null;
    }

    // Dove cade l'icona trascinata: su un'altra le due si scambiano, sul «+» va fra le rare, nel vuoto si inserisce lì.
    // `segno`: l'elemento che lo mostra mentre si trascina.
    function arrivo(x, y, el) {
      const zona = zonaAl(x, y);
      if (!zona) return null;
      const dentro = (b) => { const r = b.getBoundingClientRect(); return !b.hidden && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; };
      const sotto = [...zona.zoneEl.querySelectorAll('.sn-menu-row-btn')].find(dentro);
      if (sotto && sotto === el) return { zona, posa: { target: zona.target, beforeId: el.dataset.snIconId }, segno: null };
      if (sotto && sotto.classList.contains('sn-menu-row-overflow')) {
        const altro = dropZones.find((z) => z !== zona && z.zoneEl.isConnected);
        return altro ? { zona: altro, posa: { target: altro.target, beforeId: null }, segno: sotto } : null;
      }
      if (sotto && sotto.dataset.snIconId) return { zona, posa: { target: zona.target, scambiaCon: sotto.dataset.snIconId }, segno: sotto };
      return { zona, posa: { target: zona.target, beforeId: davantiA(zona.zoneEl, x, y, el)?.dataset?.snIconId || null }, segno: zona.zoneEl };
    }

    function attacca(el, { id, source }) {
      el.dataset.snDraggable = '1';
      el.addEventListener('pointerdown', (ev) => {
        if (ev.button !== 0) return;
        const startX = ev.clientX, startY = ev.clientY;
        let dragging = false;
        let preview = null;
        let segnato = null;
        let lastHoverOpener = null;
        let hoverOpenTimer = null;
        const THRESHOLD = 4;
        const HOVER_OPEN_DELAY = 350;

        const updatePreview = (x, y) => {
          if (!preview) return;
          preview.style.left = (x - (preview.offsetWidth || 0) / 2) + 'px';
          preview.style.top = (y - (preview.offsetHeight || 0) / 2) + 'px';
        };
        const segna = (nodo) => {
          if (segnato === nodo) return;
          if (segnato) segnato.classList.remove('sn-drop-hover');
          segnato = nodo;
          if (nodo) nodo.classList.add('sn-drop-hover');
        };
        const startDrag = (x, y) => {
          dragging = true;
          viaFumetto();
          el.classList.add('sn-dragging');
          preview = el.cloneNode(true);
          preview.classList.add('sn-drag-preview');
          const r = el.getBoundingClientRect();
          preview.style.width = r.width + 'px';
          preview.style.height = r.height + 'px';
          monta(preview);
          updatePreview(x, y);
          try { ponteBarra?.inizio(id, sinistraDelMenu()); } catch (_) {}
        };
        // Sostando sul «+» durante il trascinamento, la griglia si apre da sé.
        const checkHoverOpen = (x, y) => {
          if (preview) preview.style.visibility = 'hidden';
          const elAt = document.elementFromPoint(x, y);
          if (preview) preview.style.visibility = '';
          const opener = elAt && elAt.closest ? elAt.closest('[data-sn-drag-hover-open="1"]') : null;
          if (opener === lastHoverOpener) return;
          lastHoverOpener = opener;
          if (hoverOpenTimer) { clearTimeout(hoverOpenTimer); hoverOpenTimer = null; }
          if (opener && !sottomenuAperto()) {
            hoverOpenTimer = setTimeout(() => {
              if (lastHoverOpener === opener && !sottomenuAperto()) { try { apriIlPiu(opener); } catch (_) {} }
            }, HOVER_OPEN_DELAY);
          }
        };
        const onMove = (e) => {
          if (!dragging) {
            if (Math.hypot(e.clientX - startX, e.clientY - startY) < THRESHOLD) return;
            startDrag(e.clientX, e.clientY);
          }
          e.preventDefault();
          updatePreview(e.clientX, e.clientY);
          let sopraBarra = false;
          try { sopraBarra = !!ponteBarra?.sopra(e.clientX, e.clientY); } catch (_) {}
          segna(sopraBarra ? null : arrivo(e.clientX, e.clientY, el)?.segno || null);
          checkHoverOpen(e.clientX, e.clientY);
        };
        const cleanup = () => {
          window.removeEventListener('pointermove', onMove, true);
          window.removeEventListener('pointerup', onUp, true);
          window.removeEventListener('pointercancel', onCancel, true);
          if (hoverOpenTimer) { clearTimeout(hoverOpenTimer); hoverOpenTimer = null; }
          el.classList.remove('sn-dragging');
          segna(null);
          if (preview) { try { preview.remove(); } catch (_) {} preview = null; }
          if (dragging) { try { ponteBarra?.fine(); } catch (_) {} }
        };
        const onUp = (e) => {
          if (!dragging) { cleanup(); return; }
          let inBarra = false;
          try { inBarra = !!ponteBarra?.posa(id, e.clientX, e.clientY); } catch (_) {}
          const dove = inBarra ? null : arrivo(e.clientX, e.clientY, el);
          cleanup();
          if (dove) {
            try { dove.zona.onDrop && dove.zona.onDrop({ id, source, ...dove.posa }); } catch (er) { console.error(er); }
          } else if (!inBarra) contaGesto('trascinamento', { da: 'icona_menu', a: 'nessuna', esito: 'annullato' });
          // Il clic che segue il rilascio non è un clic sull'icona.
          const swallow = (ce) => { ce.stopPropagation(); ce.preventDefault(); };
          window.addEventListener('click', swallow, { capture: true, once: true });
          setTimeout(() => { try { window.removeEventListener('click', swallow, true); } catch (_) {} }, 50);
        };
        const onCancel = () => {
          if (dragging) contaGesto('trascinamento', { da: 'icona_menu', a: 'nessuna', esito: 'annullato' });
          cleanup();
        };
        window.addEventListener('pointermove', onMove, true);
        window.addEventListener('pointerup', onUp, true);
        window.addEventListener('pointercancel', onCancel, true);
      });
    }

    // Un'icona trascinata fuori dalla barra laterale, sopra questa pagina: il gesto è della barra, qui arrivano solo le
    // coordinate. Se il menu è aperto cade nelle sue zone, e la fila vuota si fa vedere per accoglierla. Lì non c'è uno
    // scambio: nella barra un'azione dell'elemento non avrebbe su cosa agire.
    let esterno = null;
    function righeVuote(vedi) {
      const m = menu();
      if (!m) return;
      for (const r of m.root.querySelectorAll('.sn-menu-row[data-sn-vuota="1"]')) {
        if (r.hidden === !vedi) continue;
        r.hidden = !vedi;
      }
    }
    function trascinaDaFuori({ fase, id, x, y, icon }) {
      const via = () => {
        if (!esterno) return;
        if (esterno.zona) esterno.zona.zoneEl.classList.remove('sn-drop-hover');
        try { esterno.preview.remove(); } catch (_) {}
        esterno = null;
        righeVuote(false);
      };
      if (fase === 'muovi') {
        if (!menu()) return false;
        if (!esterno || esterno.id !== id) {
          via();
          const preview = document.createElement('div');
          preview.className = 'sn-drag-preview';
          preview.style.width = '36px';
          preview.style.height = '36px';
          preview.innerHTML = icon || '';
          monta(preview);
          esterno = { id, preview, zona: null };
          righeVuote(true);
        }
        esterno.preview.style.left = (x - 18) + 'px';
        esterno.preview.style.top = (y - 18) + 'px';
        const zona = zonaAl(x, y);
        if (zona !== esterno.zona) {
          if (esterno.zona) esterno.zona.zoneEl.classList.remove('sn-drop-hover');
          if (zona) zona.zoneEl.classList.add('sn-drop-hover');
          esterno.zona = zona;
        }
        return true;
      }
      if (fase === 'rilascia') {
        const zona = menu() ? zonaAl(x, y) : null;
        const prima = zona ? davantiA(zona.zoneEl, x, y, null) : null;
        via();
        if (!zona) { contaGesto('trascinamento', { da: 'icona_barra', a: 'nessuna', esito: 'annullato' }); return false; }
        try { zona.onDrop && zona.onDrop({ id, source: 'bar', target: zona.target, beforeId: prima?.dataset?.snIconId || null }); } catch (er) { console.error(er); }
        return true;
      }
      via();
      return false;
    }

    return {
      attacca, setPonteBarra, trascinaDaFuori,
      zona: (zoneEl, { target, onDrop }) => { dropZones.push({ zoneEl, target, onDrop }); },
      viaLeZone: () => { dropZones.length = 0; },
      daFuori: () => !!esterno,
    };
  }

  global.SN_MENU_TRASCINA = { crea };
})(typeof globalThis !== 'undefined' ? globalThis : self);
