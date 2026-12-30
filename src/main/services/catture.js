// Le catture dello schermo appena fatte (#3489): dove stavano i dati personali nella pagina, e la foto rimasta negli
// appunti, che segue le modifiche: un Incolla dopo aver coperto non deve mandare la versione scoperta.
// In memoria: i dati passano alla voce della foto quando la si apre (fotoFile.js).
'use strict';

const { createHash } = require('node:crypto');
require('../../shared/datiPersonali.js');

const MAX = 60;
const note = new Map();
const D = () => globalThis.SN_DATI_PERSONALI;
const sha = (byte) => createHash('sha1').update(byte).digest('hex');
const byteDi = (dataUrl) => { const m = /^data:image\/[^,]*;base64,(.*)$/s.exec(String(dataUrl || '')); return m ? Buffer.from(m[1], 'base64') : null; };

// `dati` arriva dalla pagina catturata, che può essere un sito qualunque: passano solo tipi noti e riquadri dentro la foto.
function segna(dataUrl, dati) {
  const byte = byteDi(dataUrl);
  if (!byte || !byte.length) return;
  const k = sha(byte);
  note.delete(k);
  note.set(k, { dati: D().pulisci(dati), negliAppunti: '', chiave: '' });
  for (const vecchia of note.keys()) { if (note.size <= MAX) break; note.delete(vecchia); }
}
const datiDi = (impronta) => { const n = note.get(impronta); return n ? n.dati : null; };

let coda = Promise.resolve();
// `originale`: i byte della cattura; `nuova`: quelli della versione modificata, o gli stessi se è stato annullato tutto.
function aggiornaAppunti(originale, nuova) {
  const p = coda.then(() => scambia(originale, nuova));
  coda = p.catch(() => {});
  return p;
}
async function scambia(originale, nuova) {
  const n = note.get(sha(originale));
  if (!n) return false;
  const { impronta } = require('./improntaPixel');
  const adesso = await require('./immagineAppunti').leggi().catch(() => null);
  if (!adesso) return false;
  const attesa = n.negliAppunti || impronta(originale);
  if (!attesa || impronta(adesso) !== attesa) return false;
  const img = require('electron').nativeImage.createFromBuffer(Buffer.from(nuova));
  if (img.isEmpty()) return false;
  const png = img.toPNG();
  if (!(await require('./copiaUnica').scrivi({ immagine: png }))) return false;
  n.negliAppunti = impronta(png);
  await inCronologia(n, originale, nuova.equals(originale) ? null : png);
  return true;
}
// Nella cronologia la versione modificata sta in cima, una sola; quella di prima resta e si riconosce.
async function inCronologia(n, originale, png) {
  const A = require('./cronologiaAppunti');
  const prima = sha(originale);
  let nome = '';
  await A.cambia((voci) => {
    const o = voci.find((x) => x.type === 'image' && !/^originale/i.test(x.description || '') && sha(byteDi(x.dataUrl) || '') === prima);
    if (!o) return null;
    nome = o.description || '';
    o.description = `Originale: ${nome}`;
    return voci;
  });
  const vecchia = n.chiave;
  n.chiave = '';
  if (png) {
    const voce = { type: 'image', dataUrl: `data:image/png;base64,${png.toString('base64')}`, description: nome || n.nome || '' };
    n.nome = voce.description;
    if ((await A.aggiungi(voce, { da: 'filo' })).tenuta !== false) n.chiave = A.chiaveDi(voce);
  }
  if (vecchia && vecchia !== n.chiave) await A.togli([vecchia]);
  A.annuncia();
}

module.exports = { segna, datiDi, aggiornaAppunti, _note: note };
