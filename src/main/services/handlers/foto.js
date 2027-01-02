// La pagina delle foto (#2347, #3489): il tasto destro su un'immagine la consegna al main coi suoi byte e il main apre
// filo://foto con un gettone (in memoria, mai su disco); un file del computer arriva col suo id (../fotoFile.js).
// Regole del ritocco: src/shared/fotoRitocco.js.

const crypto = require('node:crypto');
const { soloFilo } = require('./origine');
const FotoFile = require('../fotoFile');

// Una foto da 150 MB in data URL è già una foto enorme (una RAW convertita): oltre si dice, non si taglia.
const TETTO_CARATTERI = 200 * 1024 * 1024;
// Le foto aperte restano per le ricariche della loro pagina; le più vecchie escono quando la memoria tenuta passa il tetto.
const TETTO_TENUTE = 400 * 1024 * 1024;
const FOTO = /^data:image\/(png|jpe?g|gif|webp|bmp|avif|x-icon|vnd\.microsoft\.icon|svg\+xml)[;,]/i;

const tenute = new Map();
let occupati = 0;

function tieni(dataUrl, nome, da) {
  const gettone = crypto.randomBytes(16).toString('hex');
  tenute.set(gettone, { dataUrl, nome, da });
  occupati += dataUrl.length;
  for (const [g, v] of tenute) {
    if (occupati <= TETTO_TENUTE || g === gettone) break;
    tenute.delete(g);
    occupati -= v.dataUrl.length;
  }
  return gettone;
}

// I file del disco li tocca solo la pagina delle foto; portare fuori una foto anche la home e l'Editor.
const dallaPagina = (origin) => /^filo:\/\/foto\//i.test(String(origin || ''));
const byteDi = (v) => (v && (v instanceof Uint8Array || Buffer.isBuffer(v)) && v.length ? Buffer.from(v.buffer, v.byteOffset, v.byteLength) : null);

// Una foto parte da sola verso un modello solo col livello «Tutto in anticipo», e mai una nata su una pagina delicata: con
// gli altri livelli può essere il documento di qualcun altro, e aspetta il clic. Nel dubbio, no.
async function inAnticipo(byte, sender) {
  try {
    if (!byte || (sender && sender.win && sender.win._filoTabs && sender.win._filoTabs.incognito)) return false;
    const IE = require('../impostazioniEffettive');
    const s = await IE.getEffectiveSettings();
    if (IE.leggeraPer(s) || globalThis.SN_LIVELLI_PRIVACY.regola(s).livello !== 'anticipo') return false;
    return !(await require('../immaginiDelicate').perFilo().restaFuori(byte, await globalThis.SN_DELICATE.filtroSicuro(s)));
  } catch (_) { return false; }
}

module.exports = function register(on, ctx) {
  const { MSG, winOf } = ctx;

  on(MSG.FOTO_APRI, async (msg, sender, origin) => {
    // Da un sito vale solo la scelta appena fatta nel menu di Filo, nella scheda che si vede: una pagina da sola non apre schede.
    const Appunti = require('../appuntiDaiSiti');
    if (!Appunti.mittenteInVista(sender) || !Appunti.sceltaDallUtenteQui(sender, origin)) return { ok: false, error: 'forbidden' };
    const win = winOf(sender);
    if (!win?._filoTabs) return { ok: false, error: 'nessuna finestra' };
    const dataUrl = typeof msg?.dataUrl === 'string' ? msg.dataUrl : '';
    if (!FOTO.test(dataUrl)) return { ok: false, frase: 'Questa immagine non si può ritoccare: non è una foto che Filo sa leggere.' };
    if (dataUrl.length > TETTO_CARATTERI) {
      return { ok: false, frase: `Questa foto è troppo grande da ritoccare (circa ${Math.round(dataUrl.length * 0.75 / 1048576)} MB, il massimo è ${Math.round(TETTO_CARATTERI * 0.75 / 1048576)} MB).` };
    }
    const nome = String(msg?.nome || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 200);
    const gettone = tieni(dataUrl, nome, sender.wc);
    win._filoTabs.openTab(`${FotoFile.URL_LETTORE}#${gettone}`, {});
    return { ok: true, gettone };
  });

  on(MSG.FOTO_LEGGI, soloFilo(async (msg, sender, origin) => {
    if (msg?.id) {
      if (!dallaPagina(origin)) return { ok: false, code: 'forbidden' };
      if (sender.wc) padroni.set(String(msg.id), sender.wc.id);
      return FotoFile.leggi(msg.id);
    }
    const v = tenute.get(String(msg?.gettone || ''));
    return v ? { ok: true, dataUrl: v.dataUrl, nome: v.nome, storia: v.storia || null, dati: v.dati || null, datiCercati: !!v.dati } : { ok: false };
  }));

  on(MSG.FOTO_FILE, soloFilo(async (msg, sender, origin) => {
    const { op, id = '' } = msg || {};
    if (op === 'prepara') {
      const file = await FotoFile.preparaUscita({ id: dallaPagina(origin) ? id : '', byte: byteDi(msg.byte), nome: msg.nome });
      if (!file) return { ok: false };
      const { nativeImage } = require('electron');
      let icon = nativeImage.createFromPath(file);
      if (icon.isEmpty()) icon = await require('../aiutoDocumenti').iconaDi(file);
      else icon = icon.resize({ height: 72 });
      // Un gettone per file: con due foto preparate insieme il gesto porta la sua, non l'ultima pronta.
      const gettone = crypto.randomBytes(12).toString('hex');
      daTrascinare.set(gettone, { wc: sender.wc.id, file, icon });
      if (daTrascinare.size > 60) daTrascinare.delete(daTrascinare.keys().next().value);
      return { ok: true, gettone };
    }
    // Esce solo un file preparato da questa pagina: il percorso non lo dice lei.
    if (op === 'trascina' || op === 'condividi') {
      const p = daTrascinare.get(String(msg.gettone || ''));
      if (!p || !sender.wc || p.wc !== sender.wc.id) return { ok: false };
      if (op === 'condividi') return { ok: require('../condividi').riquadroDelSistema({ filePaths: [p.file] }, winOf(sender)) };
      try { sender.wc.startDrag({ file: p.file, icon: p.icon }); return { ok: true }; } catch (_) { return { ok: false }; }
    }
    if (op === 'anticipo') return { ok: true, si: await inAnticipo(byteDi(msg.byte), sender) };
    if (op === 'limite') {
      const v = tenute.get(String(msg.gettone || ''));
      return { ok: true, limite: await require('../limiteCaricamento').leggi(winOf(sender), v && v.da && !v.da.isDestroyed() ? v.da : null) };
    }
    if (op === 'presa') return { ok: require('../fotoParole').risposta(msg.gettone, msg.esito, sender.wc) };
    if (!dallaPagina(origin)) return { ok: false, code: 'forbidden' };
    const mia = !id || !padroni.has(id) || padroni.get(id) === (sender.wc && sender.wc.id);
    if (op === 'mia') return { ok: true, si: mia };
    if (!mia && ['dati', 'conserva', 'scrivi', 'sostituisci'].includes(op)) return { ok: false, motivo: 'altrove' };
    if (op === 'dati') {
      const v = msg.gettone && tenute.get(String(msg.gettone));
      if (v) { v.dati = globalThis.SN_DATI_PERSONALI.pulisci(msg.dati); return { ok: true }; }
      return { ok: FotoFile.ricordaDati(id, msg.dati) };
    }
    if (op === 'conserva') {
      const v = msg.gettone && tenute.get(String(msg.gettone));
      if (v) { v.storia = msg.storia || null; return { ok: true }; }
      return { ok: FotoFile.conserva(id, msg.storia) };
    }
    if (op === 'scrivi') {
      const byte = byteDi(msg.byte);
      const originale = msg.originale === true;
      const r = await FotoFile.scrivi(id, { byte, tipo: msg.tipo, storia: msg.storia, originale });
      FotoFile.byteDi(id).then((prima) => require('../catture').aggiornaAppunti(prima, originale ? prima : byte)).catch((e) => console.warn('[Filo] appunti della cattura:', e && e.message));
      return r;
    }
    if (op === 'sostituisci') return FotoFile.sostituisci(id);
    if (op === 'rimetti') return FotoFile.rimettiOriginale(msg.gettone);
    if (op === 'vicina') return { ok: true, id: await FotoFile.vicina(id, msg.verso === -1 ? -1 : 1) };
    if (op === 'mostra') {
      const p = FotoFile.percorsoDaMostrare(id);
      if (!p) return { ok: false };
      try { await require('../cartelle/apri').mostra(p, sender && sender.win); return { ok: true }; } catch (_) { return { ok: false }; }
    }
    return { ok: false, error: 'op' };
  }));
};
const daTrascinare = new Map();
// Chi ha aperto per ultimo un file: la stessa foto in due schede si scriverebbe addosso, e l'altra rilegge quando torna in vista.
const padroni = new Map();
module.exports.tieni = tieni;
