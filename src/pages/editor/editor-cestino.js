// Il cestino dell'Editor: i documenti eliminati stanno sull'archivio di Filo (src/main/services/cestinoEditor.js),
// qui l'elenco, il pannello e il passaggio. `filo.editor.trash` tiene chi è in viaggio, e chi viene dal cestino di prima:
// si toglie da lì solo quando l'archivio dice di averlo sul disco.

(function (global) {
  'use strict';

  const IN_VIAGGIO = 'filo.editor.trash';
  const ARCHIVIO = 'filo.editor.cestino';
  const LATO_FOTO = 112;

  const riga = (t, max) => (t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t);

  function primaFoto(nodo) {
    if (!nodo || typeof nodo !== 'object') return '';
    const src = nodo.type === 'image' && nodo.attrs ? String(nodo.attrs.src || '') : '';
    if (/^data:image\//i.test(src)) return src;
    for (const n of Array.isArray(nodo.content) ? nodo.content : []) {
      const f = primaFoto(n);
      if (f) return f;
    }
    return '';
  }
  async function miniatura(src) {
    if (!src) return '';
    try {
      const img = new Image();
      img.src = src;
      await img.decode();
      const k = Math.min(1, LATO_FOTO / Math.max(1, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.min(LATO_FOTO * 2, Math.round(img.naturalWidth * k)));
      c.height = Math.max(1, Math.round(img.naturalHeight * k));
      const g = c.getContext('2d');
      g.fillStyle = '#fff';
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, img.naturalWidth * k, img.naturalHeight * k);
      return c.toDataURL('image/jpeg', 0.75);
    } catch (_) { return ''; }
  }

  // d: { manda, MSG, testoDi(file), html(contenuto), titoloBase, storia(fileId) → n, butta(fileId), rimetti(voce, file) → bool,
  //      nonEliminato(voce, file), cambiato(), apri(html), chiudi(), box, arma(), conferma, menu(x, y, elemento, voci), avviso(t) }
  function crea(d) {
    const { MSG, manda } = d;
    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    let voci = [];
    // Le mosse di questa pagina in fila: «Annulla» premuto subito arriva all'archivio dopo l'eliminazione, non prima.
    let coda = Promise.resolve();
    const inFila = (fa) => { const p = coda.then(fa); coda = p.catch(() => {}); return p; };

    function viaggianti() {
      try {
        const v = JSON.parse(localStorage.getItem(IN_VIAGGIO));
        return (Array.isArray(v) ? v : []).filter((e) => e && e.id && e.file && e.file.id);
      } catch (_) { return []; }
    }
    function scriviViaggianti(lista) {
      try {
        if (lista.length) localStorage.setItem(IN_VIAGGIO, JSON.stringify(lista));
        else localStorage.removeItem(IN_VIAGGIO);
      } catch (_) {}
    }
    const arrivati = (ids) => scriviViaggianti(viaggianti().filter((e) => !ids.includes(e.id)));

    function voceDi(e) {
      const testo = (d.testoDi(e.file) || '').split('\n').map((l) => l.trim()).filter(Boolean);
      const nome = e.file.meta && e.file.meta.title;
      return {
        id: e.id, fileId: e.file.id, index: e.index, wasActive: !!e.wasActive, createdBlankId: e.createdBlankId || null,
        deletedAt: e.deletedAt || Date.now(),
        titolo: nome && nome !== d.titoloBase ? nome : riga(testo[0] || d.titoloBase, 60),
        anteprima: riga(testo.slice(0, 3).join(' · '), 180),
        foto: '',
      };
    }
    async function archivia(lista) {
      const pronte = [];
      for (const e of lista) pronte.push({ ...voceDi(e), foto: await miniatura(primaFoto(e.file.content)), file: e.file });
      const r = await manda({ type: MSG.EDITOR_CESTINO_METTI, voci: pronte });
      if (!r || !r.ok) return false;
      arrivati(lista.map((e) => e.id));
      for (const p of pronte) { const v = voci.find((x) => x.id === p.id); if (v) v.foto = p.foto; }
      return true;
    }

    async function rileggi() {
      const r = await manda({ type: MSG.EDITOR_CESTINO_ELENCO });
      if (!r || !r.ok) return false;
      const sulDisco = new Set(r.voci.map((v) => v.id));
      voci = [...r.voci, ...viaggianti().filter((e) => !sulDisco.has(e.id)).map(voceDi)].sort((a, b) => b.deletedAt - a.deletedAt);
      d.cambiato();
      return true;
    }
    const pronto = inFila(async () => {
      voci = viaggianti().map(voceDi);
      d.cambiato();
      const restano = viaggianti();
      if (restano.length) await archivia(restano);
      return rileggi();
    });

    // Il documento è già uscito dall'elenco: se l'archivio non lo prende torna al suo posto.
    function elimina(e) {
      voci.unshift(voceDi(e));
      scriviViaggianti([e, ...viaggianti()]);
      d.cambiato();
      inFila(async () => {
        if (await archivia([e])) return;
        if (!voci.some((v) => v.id === e.id)) return;
        if (rientra(e.id, () => d.nonEliminato(e, e.file))) dimentica(e.id);
      });
    }
    // Il passaggio tiene una copia nello stesso spazio dell'elenco: si libera prima, e torna se il documento non rientra.
    function rientra(id, rimettendo) {
      const lista = viaggianti();
      arrivati([id]);
      if (rimettendo()) return true;
      if (lista.some((e) => e.id === id)) scriviViaggianti(lista);
      return false;
    }
    function dimentica(id) { voci = voci.filter((v) => v.id !== id); d.cambiato(); }
    const fileDi = async (id) => {
      const inViaggio = viaggianti().find((e) => e.id === id);
      if (inViaggio) return inViaggio.file;
      const r = await manda({ type: MSG.EDITOR_CESTINO_LEGGI, id });
      return r && r.ok ? r.file : null;
    };
    // `file` a mano: «Annulla» nell'avviso non aspetta il disco.
    async function rimetti(id, file = null) {
      const v = voci.find((x) => x.id === id);
      if (!v) return false;
      const f = file || await fileDi(id);
      if (!f) { d.avviso('Non riesco a leggere questo documento dal cestino. Riprova fra poco.'); return false; }
      if (!rientra(id, () => d.rimetti(v, f))) return false;
      dimentica(id);
      inFila(() => manda({ type: MSG.EDITOR_CESTINO_TOGLI, ids: [id] }));
      return true;
    }
    function butta(ids) {
      for (const v of voci.filter((x) => ids.includes(x.id))) d.butta(v.fileId);
      voci = voci.filter((v) => !ids.includes(v.id));
      arrivati(ids);
      d.cambiato();
      inFila(() => manda({ type: MSG.EDITOR_CESTINO_TOGLI, ids }));
    }

    const giorno = (ts) => new Date(ts).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });
    const giornoEOra = (ts) => new Date(ts).toLocaleString('it-IT', { dateStyle: 'full', timeStyle: 'short' });
    const $ = (id) => document.getElementById(id);

    async function apri() {
      disegna();
      // Un'altra scheda dell'Editor può averne eliminati altri.
      const com = JSON.stringify(voci);
      await inFila(rileggi);
      if (JSON.stringify(voci) !== com && d.box.querySelector('[data-cestino] ~ .ed-vh-list, [data-cestino] ~ .ed-vh-empty')) disegna();
    }
    function disegna() {
      if (!voci.length) {
        d.apri(`<h3 data-cestino>Cestino</h3>
        <p class="ed-vh-empty">Nessun documento eliminato. Quando ne elimini uno resta qui, con il suo testo e il suo storico, finché non lo butti davvero.</p>
        <div class="ed-overlay-actions"><button class="ed-btn primary" id="ovClose">Chiudi</button></div>`);
        $('ovClose').addEventListener('click', d.chiudi);
        d.arma();
        return;
      }
      const righe = voci.map((v) => {
        const n = d.storia(v.fileId);
        const note = n ? ` · ${n} version${n === 1 ? 'e' : 'i'} nello storico` : '';
        return `<div class="ed-vh-item ed-tr-item" data-id="${esc(v.id)}" role="button" tabindex="0">
        <div class="ed-vh-head">
          <span class="ed-tr-name" title="${esc(v.titolo)}">${esc(v.titolo)}</span>
          <span class="ed-vh-when" title="Eliminato ${esc(giornoEOra(v.deletedAt))}">${esc(giorno(v.deletedAt))}${note}</span>
        </div>
        <div class="ed-tr-corpo">
          <div class="ed-vh-prev">${v.anteprima ? esc(v.anteprima) : `<span class="ed-vh-noprev">${v.foto ? '(solo foto)' : '(documento vuoto)'}</span>`}</div>
          ${v.foto ? `<img class="ed-tr-foto" src="${esc(v.foto)}" alt="">` : ''}
        </div>
        <div class="ed-vh-actions">
          <button class="ed-btn ed-tr-restore" data-id="${esc(v.id)}">Ripristina</button>
          <button class="ed-btn ed-tr-purge" data-id="${esc(v.id)}">Elimina definitivamente</button>
        </div>
      </div>`;
      }).join('');
      d.apri(`<h3 data-cestino>Cestino</h3>
      <p class="ed-vh-scope">I documenti eliminati restano qui, con testo, foto, commenti e storico versioni, finché non li elimini definitivamente. Ripristinandone uno torna al suo posto nell'elenco.</p>
      <div class="ed-vh-list">${righe}</div>
      <div class="ed-overlay-actions">
        <button class="ed-btn ed-tr-empty" id="trEmpty">Svuota cestino</button>
        <button class="ed-btn primary" id="ovClose">Chiudi</button>
      </div>`);
      $('ovClose').addEventListener('click', d.chiudi);
      const ripristina = async (id) => { if (await rimetti(id)) d.chiudi(); };
      d.box.querySelectorAll('.ed-tr-restore').forEach((b) => b.addEventListener('click', () => ripristina(b.dataset.id)));
      // Eliminare per sempre è l'UNICA azione irreversibile qui, e la conferma sul posto è a sua
      // volta un elemento che compare SOTTO il cursore: senza guardia bastava un doppio clic.
      d.box.querySelectorAll('.ed-tr-purge').forEach((b) => b.addEventListener('click', () => {
        if (b.dataset.confirm !== '1') {
          b.dataset.confirm = '1';
          d.conferma.arma(b, 'Confermi?');
          b.classList.add('danger');
          d.arma();
          setTimeout(() => {
            if (!b.isConnected || b.dataset.confirm !== '1') return;
            b.dataset.confirm = '';
            d.conferma.disarma(b, 'Elimina definitivamente');
            b.classList.remove('danger');
          }, 4000);
          return;
        }
        butta([b.dataset.id]);
        disegna();
      }));
      const svuota = $('trEmpty');
      svuota.addEventListener('click', () => {
        if (svuota.dataset.confirm !== '1') {
          svuota.dataset.confirm = '1';
          // La scatola resta quella di «Svuota cestino»: il conto va nel suggerimento, non nella scritta.
          d.conferma.arma(svuota, 'Confermi?');
          svuota.title = `Elimini ${voci.length} document${voci.length === 1 ? 'o' : 'i'} per sempre`;
          svuota.classList.add('danger');
          d.arma();
          return;
        }
        butta(voci.map((v) => v.id));
        disegna();
      });
      d.box.querySelectorAll('.ed-tr-item').forEach((it) => {
        const vedi = (e) => { if (!e.target.closest('button')) guarda(it.dataset.id); };
        it.addEventListener('click', vedi);
        it.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target === it) { e.preventDefault(); vedi(e); } });
        it.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          e.stopPropagation();
          d.menu(e.clientX, e.clientY, it, [
            { label: 'Ripristina', onClick: () => ripristina(it.dataset.id) },
            { label: 'Elimina definitivamente', onClick: () => it.querySelector('.ed-tr-purge').click() },
          ]);
        });
      });
      // Il cestino si ridisegna dopo ogni eliminazione definitiva: stessa guardia sul secondo colpo
      // di un doppio clic.
      d.arma();
    }

    async function guarda(id) {
      const v = voci.find((x) => x.id === id);
      const f = v && await fileDi(id);
      if (!f) { if (v) d.avviso('Non riesco a leggere questo documento dal cestino. Riprova fra poco.'); return; }
      if (!d.box.querySelector('[data-cestino]')) return;
      d.apri(`<h3 data-cestino>${esc(v.titolo)}</h3>
      <div class="ed-vh-fulltext ed-tr-doc">${d.html(f.content)}</div>
      <div class="ed-overlay-actions">
        <button class="ed-btn" id="trBack">Indietro</button>
        <button class="ed-btn primary" id="trRestore">Ripristina</button>
      </div>`);
      $('trBack').addEventListener('click', disegna);
      $('trRestore').addEventListener('click', async () => { if (await rimetti(id)) d.chiudi(); });
      d.arma();
    }

    return {
      pronto, apri, elimina, rimetti, quanti: () => voci.length,
      // Le chiavi dell'archivio, per chi deve sapere quali foto sono ancora di un documento; null se non si sono lette.
      chiavi: async () => ((await pronto) ? voci.map((v) => `${ARCHIVIO}.${v.id}`) : null),
    };
  }

  global.SN_EDITOR_CESTINO = Object.freeze({ crea });
})(typeof globalThis !== 'undefined' ? globalThis : this);
