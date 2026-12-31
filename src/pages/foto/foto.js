// La pagina delle foto (#2347, #3489): una foto nel lettore. Dal tasto destro di un'immagine arriva col gettone nell'indirizzo,
// un file del computer con `?f=`: i byte e il disco li tiene il main (src/main/services/fotoFile.js), il lettore è fotoVista.js.

(function () {
  'use strict';

  const MSG = (window.SN_MSG && window.SN_MSG.MSG) || {};
  const FR = window.SN_FOTO_RITOCCO;
  const assente = document.getElementById('assente');
  const gettone = decodeURIComponent(location.hash.slice(1));
  let id = new URL(location.href).searchParams.get('f') || '';

  const chiedi = (msg) => Promise.resolve(chrome.runtime.sendMessage(msg)).catch(() => null);
  const disco = (op, parti = {}) => chiedi({ type: MSG.FOTO_FILE, op, id, ...parti });
  const PERCHE = {
    ignota: 'Non trovo più questa foto: riaprila dalla sua cartella',
    assente: 'Questa foto non è più nella sua cartella: è stata spostata o cancellata',
    illeggibile: 'Non riesco a leggere questa foto: controlla che il file non sia aperto altrove e riprova',
  };

  const lettore = window.SN_FOTO_VISTA.crea({
    radice: document.getElementById('lettore'),
    sfoglia: (verso) => { if (!id) return false; vicina(verso); return true; },
    voci: () => (id ? [
      { nome: 'Mostra nella cartella', icona: 'cartella', fa: () => disco('mostra') },
      ...(lettore.sessione() && lettore.sessione().modificata() ? [{ nome: 'Sostituisci l\'originale', icona: 'sostituisci', fa: sostituisci }] : []),
    ] : []),
  });
  lettore.img.id = 'foto';

  async function vicina(verso) {
    const s = lettore.sessione();
    if (s) await s.finisci();
    const r = await disco('vicina', { verso });
    if (r && r.id) location.replace(`${location.pathname}?f=${encodeURIComponent(r.id)}`);
  }

  async function sostituisci() {
    const s = lettore.sessione();
    if (!s) return;
    await s.finisci();
    const r = await disco('sostituisci');
    if (!r || !r.ok) { FR.avviso('Non sono riuscito a sostituire l\'originale: è rimasto com\'era'); return; }
    await apri();
    FR.avviso(`${r.nome} è la foto modificata. Quella di prima è nel cestino`, { azione: { etichetta: 'Annulla', fa: async () => {
      const a = await disco('rimetti', { gettone: r.gettone });
      if (a && a.ok) apri(); else FR.avviso('Non sono riuscito a rimettere l\'originale: lo trovi nel cestino');
    } } });
  }

  // La copia si scrive una alla volta.
  let scritture = Promise.resolve();
  let detto = '';
  function conDisco(r) {
    // Riaprire una foto già ritoccata non riscrive la copia, se è quella dell'ultimo passo.
    let gia = r.copia ? r.copiaStato || 'altra' : '';
    return {
      conserva: (storia) => { disco('conserva', { storia }); },
      uscita: ({ blob, originale, storia }) => {
        const k = JSON.stringify(corrente(storia));
        if (k === gia || (originale && !gia)) return scritture;
        gia = originale ? '' : k;
        scritture = scritture.then(async () => {
          const byte = originale ? null : new Uint8Array(await blob.arrayBuffer());
          const e = await disco('scrivi', { byte, tipo: blob.type, storia, originale });
          if (e && e.ok && e.altrove && detto !== 'altrove') { detto = 'altrove'; FR.avviso(`In questa cartella non posso scrivere: la copia modificata è nei Download, ${e.copia}`); }
          else if (!e || !e.ok) {
            gia = 'altra';
            if (e && e.motivo === 'altrove') return;
            if (detto !== 'no') { detto = 'no'; FR.avviso(e && e.motivo === 'spazio' ? 'La copia modificata non ci sta: il disco è pieno' : 'Non sono riuscito a scrivere la copia modificata accanto alla foto'); }
          }
        });
        return scritture;
      },
    };
  }
  const corrente = (st) => { const s = window.SN_FOTO_MODIFICHE.storiaSalvata(st); return s ? window.SN_FOTO_MODIFICHE.corrente(s) : null; };

  async function apri() {
    const r = await chiedi({ type: MSG.FOTO_LEGGI, ...(id ? { id } : { gettone }) });
    if (!r || !r.ok) {
      if (id) assente.textContent = PERCHE[(r && r.motivo) || 'illeggibile'] || PERCHE.illeggibile;
      assente.hidden = false;
      return;
    }
    assente.hidden = true;
    const nome = String(r.nome || '');
    document.title = nome || 'Foto';
    let url = r.dataUrl;
    try { url = URL.createObjectURL(r.byte ? new Blob([r.byte], { type: r.tipo }) : await (await fetch(r.dataUrl)).blob()); } catch (_) {}
    lettore.img.alt = nome;
    lettore.apri({
      src: url, nome, storia: r.storia, dati: r.dati, datiCercati: r.datiCercati === true, gettone,
      ricordaDati: (dati) => { disco('dati', { gettone, dati }); },
      ...(id ? { sostituisci } : {}),
      ...(id ? conDisco(r) : { conserva: (storia) => { disco('conserva', { gettone, storia }); } }),
    });
  }

  // La stessa foto aperta anche in un'altra scheda: tornando qui si rilegge com'è adesso.
  let rileggendo = false;
  async function rileggi() {
    if (!id || rileggendo || !lettore.sessione()) return;
    rileggendo = true;
    const r = await disco('mia');
    if (r && r.ok && !r.si) await apri();
    rileggendo = false;
  }
  window.addEventListener('focus', rileggi);
  try { chrome.runtime.onMessage.addListener((m) => { if (m && m.type === MSG.TAB_IN_VISTA && m.inVista) rileggi(); }); } catch (_) {}

  // «Modifica» dal tasto destro sulla foto di questa pagina: gli strumenti ci sono già, si allarga la colonna.
  document.addEventListener('filo-ritocca', (e) => {
    e.preventDefault();
    lettore.colonna.apri();
  });
  window.SN_FOTO_PROPOSTE.daChat(() => (assente.hidden ? lettore.proposte : null));

  apri();
})();
