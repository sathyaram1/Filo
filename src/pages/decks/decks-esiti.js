// Ciò che una risposta della chat ha fatto al mazzo (#977): la riga con «Annulla», il file esportato, la copia da aprire,
// l'eliminazione da confermare. L'HTML entra nella bolla (chatBubbleHtml), i clic li smista decks.js con `clic` e `menu`.
// Prove: tests/decks-chat-azioni.spec.mjs.

(function (global) {
  'use strict';

  /** Una frase di Filo per un avviso: senza i segni delle carte [[…]] e delle spiegazioni {{breve|intero}}. */
  const piana = (t) => String(t || '').replace(/\[\[([^[\]]+)\]\]/g, '$1').replace(/\{\{([^|{}]*)\|[^{}]*\}\}/g, '$1');

  // `annulla({ id, verso })`, `apriMazzo(id)`, `elimina(id)`, `salvaBolla(m)`, `ridisegna()` sono di decks.js; `io` è decks-io.js.
  function crea({ esc, mazzo, io, copia, avvisa, annulla, apriMazzo, elimina, salvaBolla, ridisegna }) {
    const spariti = new Set(); // file che un clic non ha più trovato: id fra gli scaricamenti

    // Il file è una fotografia: se il mazzo aperto non è più quello, lo si dice accanto.
    function vecchio(f) {
      const d = mazzo();
      return !!f.firma && !!d && d.id === f.deckId && global.SN_DECK_MODIFICHE.firma(d) !== f.firma;
    }

    function fileHtml(f, i) {
      const righe = f.testo.split('\n');
      const prime = righe.slice(0, 8).join('\n') + (righe.length > 8 ? '\n…' : '');
      const nota = spariti.has(f.id) ? 'Il file non è più nella cartella dei download.'
        : vecchio(f) ? 'Il mazzo è cambiato da allora.' : '';
      const icona = (global.SN_ICONS && global.SN_ICONS.readDocument && global.SN_ICONS.readDocument(18)) || '';
      return `
        <div class="dk-file" data-file="${i}" draggable="true">
          <button class="dk-file-apri" data-file-apri="1" title="${esc(prime)}">
            <span class="dk-file-ico">${icona}</span>
            <span class="dk-file-testi"><span class="dk-file-nome">${esc(f.nome)}</span>
            <span class="dk-file-dati">${f.carte} ${f.carte === 1 ? 'carta' : 'carte'}${f.commander ? ` · ${esc(f.commander)}` : ''}</span></span>
          </button>
          <div class="dk-file-piede">
            <button class="dk-retry" data-file-copia="1">Copia la lista</button>
            ${nota ? '<button class="dk-retry" data-file-rifai="1">Esporta di nuovo</button>' : ''}
          </div>
          ${nota ? `<div class="dk-msg-pending">${nota}</div>` : ''}
        </div>`;
    }

    function html(m) {
      const out = (m.file || []).map(fileHtml);
      if (m.modifica) {
        const via = !!m.modifica.annullata;
        const n = m.modifica.totale;
        const testo = via ? 'Annullato.' : (n ? `Ora ${n} ${n === 1 ? 'carta' : 'carte'}, commander incluso.` : '');
        out.push(`<div class="dk-esito" data-esito="1">
          <button class="dk-retry" data-annulla="${via ? 'rifai' : 'annulla'}" title="${via ? 'Rifà questa modifica' : 'Disfa solo questa modifica'}">${via ? 'Rifai' : 'Annulla'}</button>
          <span class="dk-esito-testo">${testo}</span></div>`);
      }
      for (const d of m.mazzi || []) out.push(`<button class="dk-retry" data-apri-mazzo="${esc(d.id)}">Apri «${esc(d.nome)}»</button>`);
      if (m.eliminaMazzo) out.push(`<button class="dk-retry" data-elimina-mazzo="${esc(m.eliminaMazzo.id)}" title="Chiede conferma, poi elimina il mazzo">Elimina «${esc(m.eliminaMazzo.nome)}»…</button>`);
      return out.join('');
    }

    async function esportaDiNuovo(m, i) {
      const r = await io.salvaFile(m.file[i].deckId);
      if (!r) return;
      m.file[i] = r.file;
      salvaBolla(m);
      ridisegna();
      avvisa(['Ho salvato la lista di adesso.', ...(r.avvisi || [])].join(' '));
    }

    const sparito = (f) => () => { spariti.add(f.id); ridisegna(); };
    const fileDi = (el, m) => {
      const box = el.closest('[data-file]');
      const i = box ? Number(box.dataset.file) : -1;
      return m && m.file && m.file[i] ? { f: m.file[i], i } : null;
    };

    /** true se il clic era su uno di questi oggetti. `m`: la bolla. */
    function clic(el, m) {
      const b = el.closest('[data-annulla], [data-apri-mazzo], [data-elimina-mazzo], [data-file-apri], [data-file-copia], [data-file-rifai]');
      if (!b || !m) return false;
      if (b.dataset.annulla) {
        // Il secondo clic prima della risposta rifarebbe ciò che il primo sta disfacendo.
        if (b.disabled) return true;
        b.disabled = true;
        annulla({ id: m.modifica.id, verso: b.dataset.annulla }).finally(() => { b.disabled = false; });
        return true;
      }
      if (b.dataset.apriMazzo) { apriMazzo(b.dataset.apriMazzo); return true; }
      if (b.dataset.eliminaMazzo) { elimina(b.dataset.eliminaMazzo); return true; }
      const x = fileDi(b, m);
      if (!x) return true;
      if (b.dataset.fileApri) io.apriFile(x.f, sparito(x.f));
      else if (b.dataset.fileCopia) copia(x.f.testo, 'Lista copiata.');
      else esportaDiNuovo(m, x.i);
      return true;
    }

    /** Le voci del tasto destro, o null. */
    function menu(el, m) {
      const x = fileDi(el, m);
      if (x) {
        return [
          { label: 'Apri', run: () => io.apriFile(x.f, sparito(x.f)) },
          { label: 'Mostra nella cartella', run: () => io.apriCartella(x.f, sparito(x.f)) },
          { label: 'Copia la lista', run: () => copia(x.f.testo, 'Lista copiata.') },
        ];
      }
      if (!el.closest('[data-esito]') || !m || !m.modifica) return null;
      const verso = m.modifica.annullata ? 'rifai' : 'annulla';
      return [
        { label: verso === 'rifai' ? 'Rifai' : 'Annulla', run: () => annulla({ id: m.modifica.id, verso }) },
        { label: 'Copia', run: () => copia(piana(m.reply), 'Copiato.') },
      ];
    }

    // Il file si porta in un sito, in una mail, in un'altra chat: il trascinamento lo fa il sistema, chiamato dal main.
    function trascina(e, m) {
      const x = fileDi(e.target, m);
      if (!x) return;
      e.preventDefault();
      io.trascina(x.f, sparito(x.f));
    }

    return { html, clic, menu, trascina };
  }

  global.SN_DK_ESITI = { crea, piana };
})(typeof window !== 'undefined' ? window : globalThis);
