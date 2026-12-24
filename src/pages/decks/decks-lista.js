// La lista di carte di una bolla della chat dei Mazzi: righe, scartate dal giudice, carte che arrivano man mano (#1269).
// Non decide quali carte: quelle le manda il main (chatDeiMazziStrumenti.js). Prove: tests/decks-search-filter.spec.mjs.
(function (global) {
  'use strict';

  const num = (n) => Number(n).toLocaleString('it-IT', { useGrouping: true });

  // `riga(id, { qty, unchecked, scartata })` e `importa(m)`: gli HTML che restano della pagina; `cards()`: id → carta;
  // `chiedi(ids, query)`: le carte di una ricerca di prima; `ridisegna()` e `avvisa(testo)`: la pagina.
  function crea({ esc, riga, importa, cards, chiedi, ridisegna, avvisa }) {
    const Chat = global.SN_DECK_CHAT;
    const tenute = (m) => (Array.isArray(m.cardIds) ? m.cardIds : []);
    const scartate = (m) => (Array.isArray(m.discardedIds) ? m.discardedIds : []);

    function etichettaScartate(m) {
      const n = scartate(m).length;
      const quali = n === 1 ? 'la scartata' : `le ${num(n)} scartate`;
      if (m.scartateInArrivo) return `Carico ${quali}…`;
      return m.scartateAperte ? `Nascondi ${quali}` : `Mostra anche ${quali}`;
    }

    function scartateHtml(m) {
      if (!scartate(m).length) return '';
      const aperte = !!m.scartateAperte;
      return `
        <button class="dk-discarded-toggle" data-toggle-discarded="1" aria-expanded="${aperte ? 'true' : 'false'}"${m.scartateInArrivo ? ' aria-busy="true"' : ''}>${esc(etichettaScartate(m))}</button>
        ${aperte ? `<div class="dk-cardlist dk-discarded">${Chat.sortIds(scartate(m), cards(), m.sort).map((id) => riga(id, { scartata: true })).join('')}</div>` : ''}`;
    }

    // Le righe di una lista chiusa non si disegnano: una chat salvata cresce di sessione in sessione, e il ridisegno
    // gira a ogni pezzo di ragionamento. Senza una scelta dell'utente è aperta solo l'ultima (§3.3).
    function html(m, isLast) {
      if (!tenute(m).length) return scartateHtml(m);
      const label = Chat.listLabel(m.cardIds.length, m.title);
      const open = m.expanded === undefined ? isLast : !!m.expanded;
      const ids = open ? Chat.sortIds(m.cardIds, cards(), m.sort) : [];
      const unchecked = new Set(Array.isArray(m.uncheckedIds) ? m.uncheckedIds : []);
      return `
        <button class="dk-list-summary" data-toggle-list="1" aria-expanded="${open ? 'true' : 'false'}" title="${esc(label)}">
          <span>${open ? '▾' : '▸'}</span>
          <span class="dk-list-title">${esc(label)}</span>
        </button>
        <div class="dk-cardlist${m.pending && !m.listaIntera ? ' dk-list-arriving' : ''}" ${open ? '' : 'hidden'}>${open ? importa(m) + ids.map((id) => riga(id, { qty: m.importQty && m.importQty[id], unchecked: unchecked.has(id) })).join('') : ''}</div>
        ${open ? scartateHtml(m) : ''}`;
    }

    // Le carte arrivate mentre la risposta si prepara. Una ricerca rifatta nello stesso turno rimpiazza quella di prima.
    function accogli(m, d) {
      const nuove = (Array.isArray(d.cards) ? d.cards : []).filter((c) => c && c.id);
      for (const c of nuove) cards()[c.id] = c;
      const ids = nuove.map((c) => c.id);
      const prima = d.intera || m.listaDi !== d.callId ? [] : tenute(m);
      const gia = new Set(prima);
      m.uncheckedIds = [...(prima.length ? m.uncheckedIds || [] : []), ...(d.uncheckedIds || [])];
      m.cardIds = [...prima, ...ids.filter((id) => !gia.has(id))];
      m.listaDi = d.callId;
      m.listaIntera = !!d.intera;
      m.query = d.query || '';
      m.title = d.title || '';
      if (d.sort && !m.sortMio) m.sort = d.sort;
    }

    // Solo righe nuove in fondo: la bolla non si rifà, e chi sta leggendo o ha il mouse su una riga non la perde.
    function accoda(el, m) {
      const box = el.querySelector('.dk-cardlist:not(.dk-discarded)');
      if (!box || box.hidden) return false;
      const ids = Chat.sortIds(m.cardIds, cards(), m.sort);
      const righe = [...box.querySelectorAll(':scope > .dk-row')];
      if (righe.length > ids.length || righe.some((r, i) => r.dataset.cardId !== ids[i])) return false;
      const unchecked = new Set(m.uncheckedIds || []);
      box.insertAdjacentHTML('beforeend', ids.slice(righe.length).map((id) => riga(id, { unchecked: unchecked.has(id) })).join(''));
      box.classList.toggle('dk-list-arriving', !m.listaIntera);
      const label = Chat.listLabel(m.cardIds.length, m.title);
      el.querySelector('.dk-list-title').textContent = label;
      el.querySelector('.dk-list-summary').title = label;
      return true;
    }

    // La bolla che si rifà tiene le sue liste dove l'utente le ha lasciate.
    function scambia(vecchia, nuova) {
      const dove = [...vecchia.querySelectorAll('.dk-cardlist')].map((l) => l.scrollTop);
      vecchia.replaceWith(nuova);
      nuova.querySelectorAll('.dk-cardlist').forEach((l, i) => { if (dove[i]) l.scrollTop = dove[i]; });
    }

    // Riaperta la chat, delle scartate ci sono solo gli id: le carte si richiedono al clic.
    async function apriScartate(m) {
      if (m.scartateInArrivo) return;
      if (m.scartateAperte) { m.scartateAperte = false; ridisegna(); return; }
      const mancano = scartate(m).filter((id) => !cards()[id]);
      if (mancano.length) {
        m.scartateInArrivo = true;
        ridisegna();
        const r = await chiedi(mancano, m.query).catch(() => null);
        m.scartateInArrivo = false;
        Object.assign(cards(), (r && r.ok && r.cards) || {});
        // Una carta che Scryfall non ha più non tiene chiuse le altre.
        if (!mancano.some((id) => cards()[id])) {
          ridisegna();
          avvisa('Non sono riuscito a caricare le carte scartate. Riprova.');
          return;
        }
      }
      m.scartateAperte = true;
      ridisegna();
    }

    return { html, accogli, accoda, scambia, apriScartate };
  }

  global.SN_DK_LISTA = { crea };
})(typeof globalThis !== 'undefined' ? globalThis : window);
