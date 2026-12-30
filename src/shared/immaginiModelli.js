// I modelli di partenza per creare immagini in chat, con parametri, attese e prezzi per immagine (#3497). È un DATO: vale
// finché config/models non ha una sua catena per `image_gen`, e l'owner la cambia in Modelli predefiniti. Pura.
// Regole: tests/unit/immaginiModelli.test.mjs.

(function (global) {
  'use strict';

  const FLUX = 'black-forest-labs/flux-3-1-image';
  const KLEIN = 'black-forest-labs/flux-3-image-klein';
  const FUNZIONE = 'image_gen';

  const REGISTRO = Object.freeze({
    // «Alta» costa di più senza differenze visibili nella prova alla cieca dell'owner: si può scegliere, non parte da sola.
    'flux-veloce': Object.freeze({ provider: 'openrouter', model: FLUX, label: 'FLUX 3.1 veloce', quality: 'low', inputs: ['text'], outputs: ['image'] }),
    'flux-alta': Object.freeze({ provider: 'openrouter', model: FLUX, label: 'FLUX 3.1 alta', quality: 'high', inputs: ['text'], outputs: ['image'] }),
    'flux-klein': Object.freeze({ provider: 'openrouter', model: KLEIN, label: 'FLUX 3 Klein, pesi aperti', weights: 'open', inputs: ['text'], outputs: ['image'] }),
  });
  // Klein in coda è anche ciò che resta con «solo modelli a pesi aperti»: li serve lo stesso fornitore.
  const CATENA = 'flux-veloce, flux-klein';

  // In chat un'immagine si crea a 1K; quella che fa da sfondo riempie lo schermo e si chiede a 2K (#3498).
  const RISOLUZIONE = '1K';
  const RISOLUZIONE_SFONDO = '2K';
  const PROPORZIONI = Object.freeze(['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3']);

  // Cosa accettano i modelli di partenza, per non aspettare il catalogo prima della prima immagine: quando è letto vale lui.
  const PARAMETRI = Object.freeze({
    [FLUX]: Object.freeze({ resolution: ['1K', '2K'], quality: ['low', 'high'], output_format: ['jpeg', 'png'], aspect_ratio: PROPORZIONI }),
    [KLEIN]: Object.freeze({ resolution: ['1K', '2K'], output_format: ['jpeg', 'png'], aspect_ratio: PROPORZIONI }),
  });

  // Secondi misurati (21/12/2026). Un modello mai misurato non ha un'attesa: non si inventa.
  const ATTESE = Object.freeze({
    [RISOLUZIONE]: Object.freeze({ [FLUX]: Object.freeze([5, 8]), [KLEIN]: Object.freeze([5, 8]) }),
    [RISOLUZIONE_SFONDO]: Object.freeze({ [FLUX]: Object.freeze([7, 15]), [KLEIN]: Object.freeze([7, 15]) }),
  });

  const idDi = (model) => String(model == null ? '' : model).trim().toLowerCase();

  // `remoto` è config/models come è arrivato: una sua chiave `image_gen`, anche vuota, è una scelta dell'owner. Senza
  // configurazione arrivata non si aggiunge niente: Filo deve poter dire che non è arrivata.
  function conPartenza({ models, modelRegistry } = {}, remoto) {
    const m = models || {};
    const r = modelRegistry || {};
    if (!remoto) return { models: m, modelRegistry: r };
    const scelta = Boolean(m[FUNZIONE]) || (remoto.models && typeof remoto.models === 'object' && FUNZIONE in remoto.models);
    // Fatta la scelta vale il suo registro: un modello che l'owner ha tolto non deve tornare.
    return scelta ? { models: m, modelRegistry: r } : { models: { ...m, [FUNZIONE]: CATENA }, modelRegistry: { ...REGISTRO, ...r } };
  }

  // Senza una qualità scritta (un id di OpenRouter messo a mano) il produttore disegna nella più alta, che costa il doppio.
  const QUALITA_DI_SERIE = Object.freeze({ [FLUX]: 'low' });
  const qualitaPer = (model, quality) => quality || QUALITA_DI_SERIE[idDi(model)] || '';

  // La proporzione che riempie meglio uno schermo largo `w` e alto `h`, fra quelle che i modelli sanno fare.
  function proporzioneDi(w, h) {
    const schermo = Math.log((Number(w) || 16) / (Number(h) || 9));
    const lontana = (p) => { const [a, b] = p.split(':').map(Number); return Math.abs(Math.log(a / b) - schermo); };
    return [...PROPORZIONI].sort((a, b) => lontana(a) - lontana(b))[0];
  }

  function attesa(model, risoluzione = RISOLUZIONE) {
    const a = (ATTESE[risoluzione] || {})[idDi(model)];
    return a ? `${a[0]}-${a[1]} s` : '';
  }

  // I prezzi per immagine di un modello, dalle righe del router: { variante: dollari }, '' per un prezzo solo.
  function prezziDaRighe(righe) {
    const out = {};
    for (const x of Array.isArray(righe) ? righe : []) {
      const usd = Number(x && x.cost_usd);
      if (!x || x.billable !== 'output_image' || x.unit !== 'image' || !Number.isFinite(usd) || usd < 0) continue;
      out[String(x.variant || '').toLowerCase()] = usd;
    }
    return Object.keys(out).length ? out : null;
  }
  // Senza una qualità chiesta il produttore usa la più alta: si stima quella, o la cifra sarebbe bassa.
  function prezzoImmagine(prezzi, quality, risoluzione = RISOLUZIONE) {
    if (!prezzi) return null;
    const ris = risoluzione.toLowerCase();
    const q = quality && quality !== 'auto' ? `${quality}_${ris}` : '';
    if (q && prezzi[q] != null) return prezzi[q];
    if (prezzi[ris] != null) return prezzi[ris];
    const pari = Object.entries(prezzi).filter(([v]) => v.endsWith(`_${ris}`)).map(([, n]) => n);
    if (pari.length) return Math.max(...pari);
    return prezzi[''] != null ? prezzi[''] : null;
  }

  // I parametri che partono: solo quelli che il modello dichiara (`accetta`, dal catalogo o da PARAMETRI), perché uno
  // in più è un rifiuto. Un catalogo dà { type, values } per parametro, PARAMETRI la lista.
  function parametri(accetta, { quality = '', proporzioni = '', risoluzione = RISOLUZIONE } = {}) {
    const a = accetta || {};
    const valori = (k) => (Array.isArray(a[k]) ? a[k] : (a[k] && Array.isArray(a[k].values) ? a[k].values : []));
    const out = {};
    const ris = [risoluzione, RISOLUZIONE].find((x) => valori('resolution').includes(x));
    if (ris) out.resolution = ris;
    if (quality && valori('quality').includes(quality)) out.quality = quality;
    if (proporzioni && valori('aspect_ratio').includes(proporzioni)) out.aspect_ratio = proporzioni;
    if (valori('output_format').includes('jpeg')) out.output_format = 'jpeg';
    return out;
  }

  global.SN_IMMAGINI_MODELLI = {
    FUNZIONE, REGISTRO, CATENA, RISOLUZIONE, RISOLUZIONE_SFONDO, PROPORZIONI, PARAMETRI, conPartenza, qualitaPer, proporzioneDi, attesa,
    prezziDaRighe, prezzoImmagine, parametri,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
