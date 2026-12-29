// Le immagini lasciate sulla fila delle schede o sulla barra laterale (#1623) vanno alla chat della scheda davanti; altri
// file del computer si aprono (#3494). Qui si prendono, il main li legge e li consegna. Un rilascio che un pezzo della vista
// vuole per sé (defaultPrevented) resta suo.

(function (g) {
  'use strict';

  const Tipi = () => g.SN_TIPI_IMMAGINE;
  const Indirizzi = () => g.SN_INDIRIZZI_TRASCINATI;
  // Un foglio di calcolo lasciato qui si apre nel suo lettore (#3495): lo decide il main dal nome, che al passaggio non si legge.
  const conFogli = (dt) => Array.from((dt && dt.items) || []).some((it) => it && it.kind === 'file' && /spreadsheet|ms-excel|\/csv$|tab-separated/i.test(it.type || ''));
  const conImmagini = (dt) => (!!Tipi() && Tipi().inArrivo(dt)) || conFogli(dt);
  const conFile = (dt) => { try { return Array.from(dt.types || []).includes('Files'); } catch (_) { return false; } };
  // Un indirizzo lasciato su una casella (l'indirizzo della scheda) resta testo: lì la vista lo scrive da sé.
  const scrivibile = (t) => !!t && t.nodeType === 1 && (/^(input|textarea)$/i.test(t.localName) || t.isContentEditable);
  const forseDaPagina = (e) => !scrivibile(e.target) && !!Indirizzi() && Indirizzi().forseImmagine(e.dataTransfer);
  const leggi = (f) => new Promise((ok) => {
    try {
      const r = new FileReader();
      r.onload = () => ok(typeof r.result === 'string' ? r.result : '');
      r.onerror = () => ok('');
      r.readAsDataURL(f);
    } catch (_) { ok(''); }
  });

  // Dal disco basta il percorso; un'immagine senza file (da un'altra finestra) la si legge qui. Gli altri file
  // lasciati insieme viaggiano anche loro: la chat che li riceve dice cosa ne fa, nessuno sparisce in silenzio.
  async function voci(files, percorsoDi) {
    const out = [];
    for (const f of Array.from(files || [])) {
      let percorso = '';
      try { percorso = percorsoDi(f) || ''; } catch (_) { percorso = ''; }
      if (percorso) out.push({ nome: f.name || '', percorso });
      else if (!Tipi() || !Tipi().eImmagine(f)) out.push({ nome: f.name || '', altro: true });
      else {
        const dataUrl = await leggi(f);
        if (dataUrl) out.push({ nome: f.name || '', dataUrl });
      }
    }
    return out;
  }

  const soloFile = (dt) => { try { const t = Array.from(dt.types || []); return t.includes('Files') && !t.includes('text/uri-list'); } catch (_) { return false; } };

  // `apri` (facoltativo): dove finiscono i file che non sono immagini (#3493).
  function ascolta(doc, { percorsoDi, manda, apri = null }) {
    for (const tipo of ['dragenter', 'dragover']) {
      doc.addEventListener(tipo, (e) => {
<<<<<<< 2bdded46b1
        if (!e.isTrusted || e.defaultPrevented || !(conFile(e.dataTransfer) || conImmagini(e.dataTransfer) || forseDaPagina(e))) return;
=======
        if (!e.isTrusted || e.defaultPrevented || !(conImmagini(e.dataTransfer) || forseDaPagina(e) || (apri && soloFile(e.dataTransfer)))) return;
>>>>>>> origin/main
        e.preventDefault();
        try { e.dataTransfer.dropEffect = 'copy'; } catch (_) {}
      });
    }
    doc.addEventListener('drop', async (e) => {
      if (!e.isTrusted || e.defaultPrevented) return;
      if (conImmagini(e.dataTransfer)) {
        e.preventDefault();
        const lista = await voci(e.dataTransfer.files, percorsoDi);
        if (lista.length) manda(lista);
        return;
      }
      if (apri && soloFile(e.dataTransfer)) {
        e.preventDefault();
        const percorsi = Array.from(e.dataTransfer.files || []).map((f) => { try { return percorsoDi(f) || ''; } catch (_) { return ''; } }).filter(Boolean);
        if (percorsi.length) apri(percorsi);
        return;
      }
      // #1623.1 — un'immagine presa da una pagina porta solo il suo indirizzo: la scarica il main.
      const im = forseDaPagina(e) ? Indirizzi().immagine(e.dataTransfer) : null;
      if (!im) {
        if (!conFile(e.dataTransfer)) return;
        e.preventDefault();
        const lista = (await voci(e.dataTransfer.files, percorsoDi)).filter((v) => v.percorso);
        if (lista.length) manda(lista);
        return;
      }
      e.preventDefault();
      manda([/^data:/i.test(im.url) ? { nome: im.nome, dataUrl: im.url, daPagina: true } : { nome: im.nome, url: im.url }]);
    });
  }

  g.SN_RILASCIO_VISTA = { ascolta, voci };
})(typeof globalThis !== 'undefined' ? globalThis : self);
