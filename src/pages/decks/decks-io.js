// I dialoghi di importazione ed esportazione della lista di un mazzo, e i gesti sul file esportato. Il parser è
// deterministico, mai un modello: l'import mostra un'anteprima, e le righe non riconosciute si segnalano, mai indovinate.
// Il file lo scrive il main (deckEsporta.js), lo stesso per il menu e per la chat (#977).

(function (global) {
  'use strict';

  function crea({ esc, send, MSG, mazzo, inCoda, prendi, disegna, avvisa, errore }) {
    let overlayEl = null;
    function chiudi() {
      if (overlayEl) { overlayEl.remove(); overlayEl = null; }
      document.removeEventListener('keydown', tasto, true);
    }
    function tasto(e) { if (e.key === 'Escape') chiudi(); }

    function apriOverlay(title) {
      chiudi();
      const overlay = document.createElement('div');
      overlay.className = 'dk-io-overlay';
      const box = document.createElement('div');
      box.className = 'dk-io-box';
      box.innerHTML = `<div class="dk-io-title">${esc(title)}</div><div class="dk-io-body"></div>`;
      overlay.appendChild(box);
      overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) chiudi(); });
      document.body.appendChild(overlay);
      overlayEl = overlay;
      document.addEventListener('keydown', tasto, true);
      return box.querySelector('.dk-io-body');
    }

    /** Scrive la lista di oggi nei Download. Torna il riquadro del file, o null dopo averne detto il perché. */
    async function salvaFile(deckId) {
      const r = await send({ type: MSG.DECKS_EXPORT, id: deckId, file: true }).catch(() => null);
      if (r && r.ok && r.file) return r;
      errore((r && r.frase) || 'Non ho salvato il file: riprova.');
      return null;
    }

    /** Apre il file esportato. `sparito()`: non è più al suo posto. */
    async function apriFile(f, sparito = () => {}) {
      const r = await send({ type: MSG.DOWNLOAD_OPEN_FILE, id: f.id }).catch(() => null);
      if (r && r.ok !== false) return;
      if (r && r.missing) sparito();
      errore((r && r.error) || 'Il file non si apre. Riprova.');
    }

    async function apriCartella(f, sparito = () => {}) {
      const r = await send({ type: MSG.DOWNLOAD_OPEN_FOLDER, id: f.id }).catch(() => null);
      if (r && r.missing) sparito();
      if (!r || r.ok === false) errore((r && r.error) || 'La cartella non si apre. Riprova.');
      else if (r.missing && r.avviso) errore(r.avviso);
    }

    function trascina(f, sparito = () => {}) {
      send({ type: MSG.DOWNLOAD_TRASCINA, id: f.id }).then((r) => {
        if (!r || r.ok !== false) return;
        if (r.missing) sparito();
        errore(r.error || 'Non sono riuscito a prendere il file.');
      }).catch(() => {});
    }

    function esporta(deckId) {
      const body = apriOverlay('Esporta mazzo');
      body.innerHTML = `
        <textarea class="dk-io-textarea" readonly rows="14">(generazione…)</textarea>
        <div class="dk-io-note" data-io="avvisi" hidden></div>
        <div class="dk-io-row">
          <button class="dk-io-btn" data-io="close">Chiudi</button>
          <button class="dk-io-btn" data-io="file" disabled>Salva il file</button>
          <button class="dk-io-btn dk-io-btn-ok" data-io="copy">Copia</button>
        </div>`;
      const ta = body.querySelector('textarea');
      const file = body.querySelector('[data-io="file"]');
      send({ type: MSG.DECKS_EXPORT, id: deckId }).then((r) => {
        const ok = !!(r && r.ok);
        ta.value = ok ? r.text : 'Non riuscito a generare la lista.';
        file.disabled = !ok;
        const note = body.querySelector('[data-io="avvisi"]');
        note.textContent = ((r && r.avvisi) || []).join(' ');
        note.hidden = !note.textContent;
        ta.focus();
        ta.select();
      });
      body.querySelector('[data-io="close"]').addEventListener('click', chiudi);
      file.addEventListener('click', async () => {
        file.disabled = true;
        const r = await salvaFile(deckId);
        file.disabled = false;
        if (!r) return;
        chiudi();
        avvisa(`Salvato «${r.file.nome}» nei download.`, { etichetta: 'Apri', fai: () => apriFile(r.file) });
      });
      body.querySelector('[data-io="copy"]').addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        try {
          await navigator.clipboard.writeText(ta.value);
        } catch (_) {
          ta.focus();
          ta.select();
          try { document.execCommand('copy'); } catch (_) { /* copia manuale, il testo resta selezionato */ }
        }
        // L'etichetta vera resta da parte: un secondo clic durante la conferma non la perde.
        const prev = btn.dataset.etichetta || btn.textContent;
        btn.dataset.etichetta = prev;
        btn.textContent = 'Copiata ✓';
        global.SN_AVVISI.conferma(btn, () => { if (btn.isConnected) btn.textContent = prev; });
      });
    }

    function importa() {
      const body = apriOverlay('Importa mazzo');
      body.innerHTML = `
        <textarea class="dk-io-textarea" rows="14" placeholder="Incolla qui la lista (una carta per riga, es. «1 Sol Ring»)…"></textarea>
        <div class="dk-io-row">
          <button class="dk-io-btn" data-io="cancel">Annulla</button>
          <button class="dk-io-btn dk-io-btn-ok" data-io="parse">Analizza</button>
        </div>`;
      body.querySelector('[data-io="cancel"]').addEventListener('click', chiudi);
      body.querySelector('[data-io="parse"]').addEventListener('click', async () => {
        const text = body.querySelector('textarea').value;
        if (!text.trim()) return;
        const btn = body.querySelector('[data-io="parse"]');
        btn.disabled = true;
        btn.textContent = 'Analizzo…';
        const r = await send({ type: MSG.DECKS_IMPORT_PREVIEW, id: mazzo().id, text });
        if (!r || !r.ok) {
          btn.disabled = false;
          btn.textContent = 'Analizza';
          errore('Analisi non riuscita.');
          return;
        }
        anteprima(body, r);
      });
    }

    function anteprima(body, r) {
      const resolved = r.entries.filter((e) => e.card);
      const unresolved = r.entries.filter((e) => !e.card).map((e) => e.name);
      const dirty = [...unresolved, ...r.dirtyLines];
      const commanderNote = r.commander
        ? (r.commander.card
          ? `<div class="dk-io-note">Commander riconosciuto: ${esc(r.commander.card.name)}${mazzo().commander ? ' — il mazzo ha già un commander, resterà quello attuale.' : '.'}</div>`
          : `<div class="dk-io-note dk-io-warn">Commander «${esc(r.commander.name)}» non trovato su Scryfall.</div>`)
        : '';
      body.innerHTML = `
        ${commanderNote}
        <div class="dk-io-note">${resolved.length} cart${resolved.length === 1 ? 'a' : 'e'} riconosciut${resolved.length === 1 ? 'a' : 'e'} su ${r.entries.length}.</div>
        ${dirty.length ? `<div class="dk-io-note dk-io-warn">${dirty.length} riga/righe non riconosciut${dirty.length === 1 ? 'a' : 'e'}:<ul class="dk-io-dirty">${dirty.map((l) => `<li>${esc(l)}</li>`).join('')}</ul></div>` : ''}
        <div class="dk-io-row">
          <button class="dk-io-btn" data-io="cancel">Annulla</button>
          <button class="dk-io-btn dk-io-btn-ok" data-io="apply" ${resolved.length ? '' : 'disabled'}>Importa ${resolved.length} cart${resolved.length === 1 ? 'a' : 'e'}</button>
        </div>`;
      body.querySelector('[data-io="cancel"]').addEventListener('click', chiudi);
      const applyBtn = body.querySelector('[data-io="apply"]');
      applyBtn.addEventListener('click', async () => {
        applyBtn.disabled = true;
        applyBtn.textContent = 'Importo…';
        const entries = resolved.map((e) => ({ scryfallId: e.card.id, qty: e.qty }));
        const res = await inCoda(async (id) => {
          const commanderId = (r.commander && r.commander.card && !mazzo().commander) ? r.commander.card.id : '';
          const out = await send({ type: MSG.DECKS_IMPORT_APPLY, id, entries, commanderId });
          if (out && out.ok) prendi(id, out.deck);
          return out;
        });
        if (res && res.ok) {
          chiudi();
          await disegna();
          const total = res.addedCount + res.updatedCount;
          avvisa(`${total === 1 ? 'Importata 1 carta' : `Importate ${total} carte`}${res.updatedCount ? ` (${res.updatedCount} aggiornat${res.updatedCount === 1 ? 'a' : 'e'})` : ''}.`);
        } else {
          errore('Import non riuscito.');
          applyBtn.disabled = false;
          applyBtn.textContent = `Importa ${resolved.length} cart${resolved.length === 1 ? 'a' : 'e'}`;
        }
      });
    }

    return { esporta, importa, salvaFile, apriFile, apriCartella, trascina };
  }

  global.SN_DK_IO = { crea };
})(typeof window !== 'undefined' ? window : globalThis);
