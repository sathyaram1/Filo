// La foto che esce da Filo (#3489): i pixel modificati e nient'altro. Sta sotto il peso chiesto, non porta la posizione
// dello scatto se l'utente non la lascia, e conserva la dichiarazione «fatta con l'AI». Metadati: fotoMetadati.js.

(function (global) {
  'use strict';

  const F = () => global.SN_FOTO_MODIFICHE;
  const QUALITA = 0.92;
  // I siti contano chi in milioni di byte e chi in mebibyte: il primo sta sotto a tutti e due, col suo margine.
  const MARGINE = 0.97;
  const GRADINI = [0.92, 0.86, 0.8, 0.72, 0.64];
  // Più piccola o più compressa di così una scritta fotografata comincia a non leggersi.
  const SCALA_LEGGIBILE = 0.4;
  const LATO_LEGGIBILE = 1000;

  const comeBlob = (tela, tipo, q) => new Promise((ok, no) => tela.toBlob((b) => (b ? ok(b) : no(new Error('foto non creata'))), tipo, q));

  function trasparente(tela) {
    const p = document.createElement('canvas');
    p.width = Math.min(64, tela.width); p.height = Math.min(64, tela.height);
    const x = p.getContext('2d', { willReadFrequently: true });
    x.drawImage(tela, 0, 0, p.width, p.height);
    const d = x.getImageData(0, 0, p.width, p.height).data;
    for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return true;
    return false;
  }
  // Il JPG non ha il trasparente: senza un fondo diventerebbe nero.
  function suBianco(tela) {
    const c = document.createElement('canvas');
    c.width = tela.width; c.height = tela.height;
    const x = c.getContext('2d');
    x.fillStyle = '#fff';
    x.fillRect(0, 0, c.width, c.height);
    x.drawImage(tela, 0, 0);
    return c;
  }
  function ridotta(tela, scala) {
    if (scala >= 1) return tela;
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(tela.width * scala)); c.height = Math.max(1, Math.round(tela.height * scala));
    const x = c.getContext('2d');
    x.imageSmoothingQuality = 'high';
    x.drawImage(tela, 0, 0, c.width, c.height);
    return c;
  }

  async function racconta(blob, meta, s) {
    const M = global.SN_FOTO_METADATI;
    const gps = s.posizione && meta && meta.gps ? meta.gps : null;
    const ai = (meta && meta.ai) || '';
    if (!M || (!gps && !ai)) return blob;
    const byte = M.riscrivi(new Uint8Array(await blob.arrayBuffer()), { ai, gps, data: (meta && meta.data) || '' });
    if (!byte) throw new Error('foto non creata');
    return new Blob([byte], { type: blob.type });
  }

  // `blob`: il file di partenza, `meta` quello che dichiara. Torna { blob, w, h, dentro (sotto il limite), leggibile }.
  async function esporta({ bitmap, stato, blob, meta, tipo }) {
    const M = F();
    const s = M.normalizza(stato);
    const u = s.uscita;
    const t = M.tipoUscita(tipo, s);
    const limite = u.maxByte ? u.maxByte * MARGINE : 0;
    // Senza ritocchi escono gli stessi pixel, non ricompressi: si toglie solo il racconto dello scatto.
    if (M.eOriginale({ ...s, posizione: false, uscita: null }) && !u.lato && t === tipo && global.SN_FOTO_METADATI && (!limite || blob.size <= limite)) {
      const byte = global.SN_FOTO_METADATI.riscrivi(new Uint8Array(await blob.arrayBuffer()), {
        ai: meta.ai || '', gps: s.posizione ? meta.gps || null : null, data: meta.data || '', orientamento: meta.orientamento || 1,
      });
      if (byte) return { blob: new Blob([byte], { type: tipo }), w: bitmap.width, h: bitmap.height, dentro: true, leggibile: true };
    }
    let tela = global.SN_FOTO_DISEGNO.rendi(bitmap, s, { maxLato: u.lato || 0 });
    if (t === 'image/jpeg' && trasparente(tela)) tela = suBianco(tela);
    const fatto = async (b, c, dentro, leggibile) => ({ blob: await racconta(b, meta, s), w: c.width, h: c.height, dentro, leggibile });
    if (!limite) return fatto(await comeBlob(tela, t, QUALITA), tela, true, true);
    let b = null;
    if (t !== 'image/png') {
      for (const q of GRADINI) { b = await comeBlob(tela, t, q); if (b.size <= limite) return fatto(b, tela, true, true); }
    } else {
      b = await comeBlob(tela, t);
      if (b.size <= limite) return fatto(b, tela, true, true);
    }
    // La qualità non basta: si riducono le dimensioni. La radice del rapporto è già vicina, poi si stringe.
    let scala = Math.min(0.95, Math.sqrt(limite / b.size) * 1.1);
    let c = tela;
    for (let i = 0; i < 14; i++) {
      c = ridotta(tela, scala);
      b = await comeBlob(c, t, 0.78);
      if (b.size <= limite || Math.max(c.width, c.height) < 40) break;
      scala *= Math.min(0.92, Math.sqrt(limite / b.size));
    }
    return fatto(b, c, b.size <= limite, scala >= SCALA_LEGGIBILE || Math.max(c.width, c.height) >= LATO_LEGGIBILE);
  }

  // A migliaia, come lo scrivono i siti (limiteFile.js): con due conti lo stesso file avrebbe due pesi sullo schermo.
  const peso = (n) => (n >= 1e6 ? `${global.SN_NUMERI.cifra(n / 1e6, { max: 2 })} MB` : `${global.SN_NUMERI.cifra(n > 0 ? Math.max(1, n / 1000) : 0)} KB`);

  global.SN_FOTO_USCITA = Object.freeze({ esporta, comeBlob, peso });
})(typeof globalThis !== 'undefined' ? globalThis : this);
