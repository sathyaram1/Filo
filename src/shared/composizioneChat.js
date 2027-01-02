// La forma di un messaggio della home (testo, allegati, citazione, schede): l'unico elenco dei suoi campi, per la pagina
// che lo scrive, il main che lo serba mentre aspetta (#1296.1) e la pagina ricaricata che lo rimette nella casella.
// Un allegato di tipo nuovo si aggiunge qui (`CAMPI`) e in `rimettiNellaCasella`: tests/unit/composizioneChat.test.mjs.

(function (global) {
  'use strict';

  const lista = (v) => (Array.isArray(v) ? v : []);
  const stringa = { vuoto: () => '', leggi: (v) => (typeof v === 'string' ? v : '') };
  const segno = { vuoto: () => false, leggi: (v) => v === true };
  const copia = (v) => {
    try { return v == null ? null : JSON.parse(JSON.stringify(v)); } catch (_) { return null; }
  };

  // `vuoto`: il valore di chi non lo porta. `serba`: com'è fuori dalla pagina, solo dati semplici. `leggi`: ripulito, da
  // chi lo riceve. `rendi`: di nuovo com'è nella pagina.
  const CAMPI = {
    text: stringa,
    scritto: stringa,
    immagini: { vuoto: () => [], leggi: (v) => lista(v).filter((d) => typeof d === 'string' && d.startsWith('data:image/')) },
    file: {
      vuoto: () => [],
      leggi: (v) => lista(v).filter((f) => f && typeof f.percorso === 'string' && f.percorso)
        .map((f) => ({ percorso: f.percorso, nome: String(f.nome || '') })),
    },
    percorsi: {
      vuoto: () => new Map(),
      serba: (v) => (v instanceof Map ? [...v.entries()] : lista(v)),
      leggi: (v) => lista(v).filter((x) => Array.isArray(x) && x.length === 2 && x.every((y) => typeof y === 'string')),
      rendi: (v) => new Map(v),
    },
    daFuori: segno,
    daModello: segno,
    incollato: segno,
    // I pezzi del testo entrati da fuori: solo per chi legge il messaggio senza di loro.
    incollati: { vuoto: () => [], leggi: (v) => lista(v).filter((x) => typeof x === 'string' && x) },
    citata: { vuoto: () => null, leggi: (v) => (v && typeof v === 'object' ? copia(v) : null) },
    schede: { vuoto: () => [], leggi: (v) => lista(v).map((s) => global.SN_SCHEDE_IN_CHAT.normalizza(s)).filter(Boolean) },
    // La cartella aperta in File quando il messaggio è partito (SN_FILE_APP.perLaChat).
    cartella: { vuoto: () => null, leggi: (v) => (v && typeof v === 'object' ? copia(v) : null) },
    riferimenti: {
      vuoto: () => [],
      leggi: (v) => lista(v).map((r) => {
        const f = global.SN_RIFERIMENTI_CHAT.forma(r);
        return f && { ...f, carta: typeof r.carta === 'string' ? r.carta.slice(0, 200) : '' };
      }).filter(Boolean),
    },
  };

  function nuova(parti = {}) {
    const c = {};
    for (const [k, campo] of Object.entries(CAMPI)) c[k] = campo.vuoto();
    return { ...c, ...parti };
  }

  // Un campo che `CAMPI` non conosce viaggia lo stesso com'è: dimenticato qui, un allegato nuovo non sparisce in silenzio.
  function passa(c, fai) {
    const da = c && typeof c === 'object' ? c : {};
    const out = {};
    for (const k of Object.keys(da)) if (!CAMPI[k]) out[k] = copia(da[k]);
    for (const [k, campo] of Object.entries(CAMPI)) out[k] = fai(campo, da[k]);
    return out;
  }
  const leggiCampo = (campo, v) => campo.leggi(campo.serba ? campo.serba(v) : v);

  // Dalla pagina al main, e nel main quello che la pagina ha mandato: solo dati, ripuliti.
  const daSerbare = (c) => passa(c, leggiCampo);
  // Di nuovo una composizione della pagina.
  const ripresa = (c) => passa(c, (campo, v) => { const x = leggiCampo(campo, v); return campo.rendi ? campo.rendi(x) : x; });

  global.SN_COMPOSIZIONE_CHAT = Object.freeze({ CAMPI: Object.freeze(Object.keys(CAMPI)), nuova, daSerbare, ripresa });
})(typeof globalThis !== 'undefined' ? globalThis : self);
