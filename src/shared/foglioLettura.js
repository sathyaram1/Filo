// Il file di un foglio di calcolo, dai byte al «libro» che il lettore mostra. Il tipo si guarda dentro il file: un «.xls»
// scaricato da una banca spesso è una pagina HTML o un testo.
//
// libro:  { fogli, stili: [{ nf, fondo, ink, b, al }], dal1904, decimale? }
// foglio: { nome, nascosto, motivo?, righe: [{ v: [valori], s: [stili] | null }], colonne, unioni: [[r1,c1,r2,c2]],
//           righeNascoste, colNascoste, larghezze, formule: Map(r * 16384 + c → testo), filtroNelFile }
// valore: stringa | numero | booleano | { n?, t, k: 'n' | 'd' | 'e' } (numero, data, errore, col testo che ha nel file)

(function (global) {
  'use strict';

  const ESTENSIONI = Object.freeze(['xlsx', 'xlsm', 'xls', 'ods', 'csv', 'tsv']);
  const DI_TESTO = Object.freeze(['csv', 'tsv']);
  // Il caso peggiore realistico (un milione di righe sta sotto): oltre, il lettore terrebbe troppa memoria.
  const MAX_BYTE = 100 * 1024 * 1024;

  const estensione = (nome) => (/\.([a-z0-9]+)$/i.exec(String(nome || '').trim()) || ['', ''])[1].toLowerCase();
  const eFoglio = (nome) => ESTENSIONI.includes(estensione(nome));
  const diTesto = (nome) => DI_TESTO.includes(estensione(nome));

  function foglioVuoto(nome) {
    return {
      nome: String(nome || 'Foglio'), nascosto: false, righe: [], colonne: 0, unioni: [], righeNascoste: new Set(),
      colNascoste: new Set(), larghezze: {}, formule: new Map(), filtroNelFile: false,
    };
  }

  const zip = (b) => b.length > 4 && b[0] === 0x50 && b[1] === 0x4b;
  const ole = (b) => b.length > 512 && b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0;
  /** Vero se i byte sono di un testo: allora la codifica la decide chi legge il file, non questo modulo. */
  const eTesto = (b) => !zip(b) && !ole(b);

  /** `dati`: i byte, o il testo già decodificato. Un errore porta `motivo`: password, vecchio, grande, rovinato. */
  async function leggi(dati, nome, avanza = () => {}) {
    const senza = String(nome || '').replace(/\.[^.]+$/, '') || 'Foglio';
    if (typeof dati !== 'string') {
      if (ole(dati)) return global.SN_FOGLIO_XLS.leggi(dati, avanza);
      if (zip(dati)) {
        const z = global.SN_FOGLIO_ZIP.apri(dati);
        return z.ha('content.xml') ? global.SN_FOGLIO_ODS.leggi(z, avanza) : global.SN_FOGLIO_XLSX.leggi(z, avanza);
      }
    }
    const testo = typeof dati === 'string' ? dati : new TextDecoder('utf-8').decode(dati);
    if (/^\s*<(?:!doctype|html|table|meta|head|\?xml)/i.test(testo.slice(0, 400).replace(/^\ufeff/, ''))) {
      const h = global.SN_FOGLIO_TESTO.daHtml(testo, senza);
      if (h) return h;
      if (!diTesto(nome)) throw global.SN_FOGLIO_ZIP.errore('rovinato');
    }
    // Una foto col nome di un foglio: letta come testo riempirebbe la tabella di segni a caso.
    const inizio = testo.slice(0, 4000);
    const segni = (inizio.match(/[\u0000-\u0008\u000e-\u001f\ufffd]/g) || []).length;
    if (segni > inizio.length / 20) throw global.SN_FOGLIO_ZIP.errore('rovinato');
    return global.SN_FOGLIO_TESTO.daCsv(testo, senza, avanza);
  }

  global.SN_FOGLIO_LETTURA = Object.freeze({ ESTENSIONI, MAX_BYTE, eFoglio, diTesto, eTesto, foglioVuoto, leggi });
})(typeof globalThis !== 'undefined' ? globalThis : self);
