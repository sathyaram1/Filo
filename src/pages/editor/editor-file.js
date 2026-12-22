// I file del computer dal foglio dell'Editor (#1435): «Apri un file dal computer…» e i file già aperti nel menu dei
// documenti, e un file trascinato sul foglio che si apre nella vista codice (codice.html). Parte di editor.html: non
// tocca il DOM al caricamento; il menu lo possiede editor.js, che chiama `voci`.

(function (global) {
  'use strict';

  let d = null;
  let elenco = [];
  const icona = (n, s = 14) => (global.SN_ICONS && global.SN_ICONS[n] ? global.SN_ICONS[n](s) : '');
  const urlDi = (id) => `codice.html?f=${encodeURIComponent(id)}`;
  const immagine = (f) => /^image\//.test(f.type || '');

  async function leggiElenco() {
    const r = await d.manda({ type: global.SN_MSG.MSG.CODICE_ELENCO });
    elenco = (r && r.ok && Array.isArray(r.file)) ? r.file : [];
    return elenco;
  }

  async function vai(id) {
    try { await d.primaDiUscire(); } catch (_) {}
    location.href = urlDi(id);
  }

  function esito(r) {
    if (!r || !r.ok) return;
    for (const e of r.errori || []) d.avviso(e.frase);
    if (r.primo) vai(r.primo);
  }

  // Le voci dentro il menu dei documenti, in un contenitore loro: l'elenco arriva dal main e lo ridisegna da sé.
  function voci(pop, chiudi) {
    const box = document.createElement('div');
    box.className = 'ed-file-disco';
    const disegna = () => {
      box.innerHTML = '';
      const apri = document.createElement('button');
      apri.type = 'button';
      apri.className = 'ed-doc-new';
      apri.id = 'docApriFile';
      apri.innerHTML = `${icona('folder')}<span>Apri un file dal computer…</span>`;
      apri.addEventListener('click', async () => { chiudi(); esito(await d.manda({ type: global.SN_MSG.MSG.CODICE_SCEGLI, qui: true })); });
      box.appendChild(apri);
      for (const f of elenco) {
        const item = document.createElement('div');
        item.className = 'ed-doc-item ed-file-item';
        item.setAttribute('role', 'option');
        item.title = f.percorso;
        const nome = document.createElement('span');
        nome.className = 'ed-doc-item-name';
        nome.textContent = f.nome;
        item.appendChild(nome);
        item.addEventListener('click', () => { chiudi(); vai(f.id); });
        box.appendChild(item);
      }
    };
    disegna();
    pop.appendChild(box);
    leggiElenco().then(disegna, () => {});
  }

  function ascoltaRilascio() {
    const conFile = (e) => !!(e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files'));
    document.addEventListener('dragover', (e) => {
      if (!conFile(e)) return;
      // Un'immagine resta al foglio; si sa solo al rilascio, quindi qui si accetta e basta.
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    });
    document.addEventListener('drop', async (e) => {
      if (!conFile(e)) return;
      const files = [...e.dataTransfer.files];
      const testi = files.filter((f) => !immagine(f));
      if (!testi.length) return;
      e.preventDefault();
      const percorsi = testi.map((f) => { try { return global.filo.percorsoDelFile(f); } catch (_) { return ''; } }).filter(Boolean);
      if (!percorsi.length) return;
      esito(await d.manda({ type: global.SN_MSG.MSG.CODICE_APRI_PERCORSI, percorsi, qui: true }));
    });
  }

  global.SN_EDITOR_FILE = Object.freeze({
    // deps: { manda(msg) → Promise, avviso(testo), primaDiUscire() → Promise }
    init(deps) { d = deps; ascoltaRilascio(); return { voci, leggiElenco }; },
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
