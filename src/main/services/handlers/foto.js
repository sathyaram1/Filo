// La pagina delle foto (#2347): il tasto destro su un'immagine, dopo la scelta nel menu, la consegna al main con i suoi
// byte e il main apre filo://foto con un gettone; la pagina li chiede col gettone. In memoria, mai su disco.
// Regole del ritocco: src/shared/fotoRitocco.js.

const crypto = require('node:crypto');
const { soloFilo } = require('./origine');

// Una foto da 150 MB in data URL è già una foto enorme (una RAW convertita): oltre si dice, non si taglia.
const TETTO_CARATTERI = 200 * 1024 * 1024;
// Le foto aperte restano per le ricariche della loro pagina; le più vecchie escono quando la memoria tenuta passa il tetto.
const TETTO_TENUTE = 400 * 1024 * 1024;
const FOTO = /^data:image\/(png|jpe?g|gif|webp|bmp|avif|x-icon|vnd\.microsoft\.icon|svg\+xml)[;,]/i;

const tenute = new Map();
let occupati = 0;

function tieni(dataUrl, nome) {
  const gettone = crypto.randomBytes(16).toString('hex');
  tenute.set(gettone, { dataUrl, nome });
  occupati += dataUrl.length;
  for (const [g, v] of tenute) {
    if (occupati <= TETTO_TENUTE || g === gettone) break;
    tenute.delete(g);
    occupati -= v.dataUrl.length;
  }
  return gettone;
}

module.exports = function register(on, ctx) {
  const { MSG, winOf } = ctx;

  on(MSG.FOTO_APRI, async (msg, sender, origin) => {
    const Appunti = require('../appuntiDaiSiti');
    console.log('DEBUGFOTO', Appunti.mittenteInVista(sender), Appunti.sceltaDallUtenteQui(sender, origin), String(msg?.dataUrl || '').slice(0, 30));
    // Da un sito vale solo la scelta appena fatta nel menu di Filo, nella scheda che si vede: una pagina da sola non apre schede.
    if (!Appunti.mittenteInVista(sender) || !Appunti.sceltaDallUtenteQui(sender, origin)) return { ok: false, error: 'forbidden' };
    const win = winOf(sender);
    if (!win?._filoTabs) return { ok: false, error: 'nessuna finestra' };
    const dataUrl = typeof msg?.dataUrl === 'string' ? msg.dataUrl : '';
    if (!FOTO.test(dataUrl)) return { ok: false, frase: 'Questa immagine non si può ritoccare: non è una foto che Filo sa leggere.' };
    if (dataUrl.length > TETTO_CARATTERI) {
      return { ok: false, frase: `Questa foto è troppo grande da ritoccare (circa ${Math.round(dataUrl.length * 0.75 / 1048576)} MB, il massimo è ${Math.round(TETTO_CARATTERI * 0.75 / 1048576)} MB).` };
    }
    const nome = String(msg?.nome || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 200);
    const gettone = tieni(dataUrl, nome);
    win._filoTabs.openTab(`filo://foto/foto.html#${gettone}`, {});
    return { ok: true, gettone };
  });

  on(MSG.FOTO_LEGGI, soloFilo(async (msg) => {
    const v = tenute.get(String(msg?.gettone || ''));
    return v ? { ok: true, dataUrl: v.dataUrl, nome: v.nome } : { ok: false };
  }));
};
