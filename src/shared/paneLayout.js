// Colonne dei layout a tre pannelli con due divisori (Gestione, deck builder): i conti sono puri, `colonne` tocca il
// DOM solo quando una pagina la chiama. Le larghezze salvate che non entrano si restringono SENZA toccare le
// preferenze, così riallargando tornano quelle scelte. Prove: tests/unit/paneLayout.test.mjs.

(function (global) {
  'use strict';

  const num = (v, fallback) => (Number.isFinite(Number(v)) ? Number(v) : fallback);

  // `avail` <= 0 -> nessun adattamento; `gutters` è la somma dei divisori.
  // Ritorna { left, right } da mettere davvero nel grid.
  function fitWidths(o) {
    const opt = o || {};
    const minLeft  = Math.max(0, num(opt.minLeft, 0));
    const minRight = Math.max(0, num(opt.minRight, 0));
    const minCenter = Math.max(0, num(opt.minCenter, 0));
    const gutters  = Math.max(0, num(opt.gutters, 0));
    // Sotto il minimo non si scende mai, nemmeno da una preferenza corrotta o assente.
    let left  = Math.max(minLeft,  num(opt.left, minLeft));
    let right = Math.max(minRight, num(opt.right, minRight));

    const avail = num(opt.avail, 0);
    if (avail <= 0) return { left, right };

    // Spazio spendibile dalle esterne, lasciati i divisori e il minimo della centrale.
    const budget = avail - gutters - minCenter;
    const excess = (left + right) - budget;
    if (excess > 0) {
      // Riduzione PROPORZIONALE alla comprimibilità: chi ha più margine sopra il
      // proprio minimo cede più spazio.
      const shrinkL = left - minLeft;
      const shrinkR = right - minRight;
      const total = shrinkL + shrinkR;
      if (total > 0) {
        const cut = Math.min(excess, total);
        const cutL = Math.round(cut * (shrinkL / total));
        left  = Math.max(minLeft,  left - cutL);
        right = Math.max(minRight, right - (cut - cutL));
      }
      // Se nemmeno ai minimi ci stanno (finestra minuscola) restano ai minimi: si stringe
      // la centrale, ma nessuna colonna esce dal riquadro sovrapponendosi alle altre.
    }
    return { left, right };
  }

  // Le preferenze salvate come le scrivono le pagine ({ leftW, rightW, …altro }): un valore illeggibile torna alla
  // misura iniziale, uno sotto il minimo sale al minimo.
  function leggiPreferenze(saved, predefinite, minimi) {
    return {
      leftW: Math.max(minimi.leftW, Number(saved.leftW) || predefinite.leftW),
      rightW: Math.max(minimi.rightW, Number(saved.rightW) || predefinite.rightW),
    };
  }

  // Dopo un trascinamento o un tasto: mai sotto il minimo della colonna, mai tanto da togliere alla centrale il suo.
  function larghezzaColonna({ prop, w, griglia, layout, minimi, divisore, minCentro }) {
    const other = prop === 'leftW' ? layout.rightW : layout.leftW;
    const maxW = Math.max(minimi[prop], griglia - divisore * 2 - other - minCentro);
    return Math.min(maxW, Math.max(minimi[prop], Math.round(w)));
  }

  // Le frecce col divisore a fuoco. Sulla colonna destra sono speculari: ← la allarga. 0 per gli altri tasti.
  function passoTasto(prop, key, passo) {
    const delta = key === 'ArrowLeft' ? -passo : (key === 'ArrowRight' ? passo : 0);
    if (!delta) return 0;
    return prop === 'leftW' ? delta : -delta;
  }

  // minmax(0, 1fr) sul centro: può stringersi fino a 0 invece di forzare la larghezza minima del contenuto e far
  // traboccare le colonne laterali fuori dal riquadro.
  function colonneGriglia(left, right, divisore) {
    return `${left}px ${divisore}px minmax(0, 1fr) ${divisore}px ${right}px`;
  }

  // Le colonne di una pagina. `o`: griglia (elemento), chiave (preferenze in chrome.storage.local), predefinite e
  // minimi ({ leftW, rightW }), minCentro, divisore (px di un divisore), presa ({ leftW, rightW }: px fra il puntatore
  // e il bordo della colonna mentre si trascina), classeTrascina; facoltativi larghezzaDiRiserva() per una griglia
  // ancora nascosta, leggiAltro(saved, layout) per le altre preferenze salvate nella stessa chiave, tastiera
  // ({ passo }: doppio clic, frecce e Home) e menu(x, y, voci) per il tasto destro sui divisori.
  function colonne(o) {
    const layout = { ...o.predefinite };

    function effettive() {
      const g = o.griglia;
      const avail = (g && g.clientWidth) || (o.larghezzaDiRiserva ? o.larghezzaDiRiserva() : 0) || 0;
      return fitWidths({
        avail, gutters: o.divisore * 2,
        left: layout.leftW, right: layout.rightW,
        minLeft: o.minimi.leftW, minRight: o.minimi.rightW, minCenter: o.minCentro,
      });
    }

    function applica() {
      if (!o.griglia) return;
      const { left, right } = effettive();
      o.griglia.style.gridTemplateColumns = colonneGriglia(left, right, o.divisore);
    }

    async function carica() {
      try {
        const res = await chrome.storage.local.get(o.chiave);
        const saved = res && res[o.chiave];
        if (saved && typeof saved === 'object') {
          Object.assign(layout, leggiPreferenze(saved, o.predefinite, o.minimi));
          if (o.leggiAltro) o.leggiAltro(saved, layout);
        }
      } catch (_) {}
      applica();
    }

    function salva() {
      try { chrome.storage.local.set({ [o.chiave]: { ...layout } })?.catch?.(() => {}); } catch (_) {}
    }

    function imposta(prop, w) {
      const next = larghezzaColonna({
        prop, w, layout, griglia: o.griglia.getBoundingClientRect().width,
        minimi: o.minimi, divisore: o.divisore, minCentro: o.minCentro,
      });
      if (next === layout[prop]) return false;
      layout[prop] = next;
      applica();
      return true;
    }

    // Se si può allargare, si deve poter tornare indietro.
    function iniziale(prop) {
      if (imposta(prop, o.predefinite[prop])) salva();
    }

    function collega(el, prop) {
      if (!el || !o.griglia) return;
      el.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        el.classList.add(o.classeTrascina);
        document.body.style.cursor = 'col-resize';
        document.body.style.userSelect = 'none';
        const move = (ev) => {
          const rect = o.griglia.getBoundingClientRect();
          imposta(prop, prop === 'leftW' ? ev.clientX - rect.left - o.presa.leftW : rect.right - ev.clientX - o.presa.rightW);
        };
        const up = () => {
          el.classList.remove(o.classeTrascina);
          document.body.style.cursor = '';
          document.body.style.userSelect = '';
          document.removeEventListener('mousemove', move);
          document.removeEventListener('mouseup', up);
          salva();
        };
        document.addEventListener('mousemove', move);
        document.addEventListener('mouseup', up);
      });
      if (o.tastiera) {
        el.addEventListener('dblclick', () => iniziale(prop));
        el.addEventListener('keydown', (e) => {
          if (e.key === 'Home') { e.preventDefault(); iniziale(prop); return; }
          const passo = passoTasto(prop, e.key, o.tastiera.passo);
          if (!passo) return;
          e.preventDefault();
          if (imposta(prop, layout[prop] + passo)) salva();
        });
      }
      // Tasto destro (#383): le stesse misure iniziali, di questa colonna o di tutte e due.
      if (o.menu) {
        el.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          o.menu(e.clientX, e.clientY, [
            { testo: 'Riporta questa colonna alla misura iniziale', azione: () => iniziale(prop) },
            {
              testo: 'Riporta tutte le colonne alla misura iniziale',
              azione: () => { layout.leftW = o.predefinite.leftW; layout.rightW = o.predefinite.rightW; applica(); salva(); },
            },
          ]);
        });
      }
    }

    function collegaDivisori(sinistro, destro) {
      collega(sinistro, 'leftW');
      collega(destro, 'rightW');
    }

    return { layout, applica, carica, salva, collegaDivisori };
  }

  global.SN_PANE_LAYOUT = { fitWidths, leggiPreferenze, larghezzaColonna, passoTasto, colonneGriglia, colonne };
})(typeof globalThis !== 'undefined' ? globalThis : self);
