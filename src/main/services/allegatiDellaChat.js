// Gli allegati di una segnalazione della chat (#1668), presi dalla conversazione e mai dal modello: le immagini
// ancora in memoria, i file delle righe «File:» dell'utente, l'ultima finestra guardata. Le regole sono in
// src/shared/allegatiSegnalazione.js; i tipi ammessi in src/shared/feedbackAttachTypes.js.

'use strict';

const fs = require('fs');
const path = require('path');

const AS = () => globalThis.SN_ALLEGATI_SEGNALAZIONE;

require('../../shared/tipiImmagine.js');
const tettoLettura = () => (globalThis.SN_CONST && globalThis.SN_CONST.ALLEGATI_CHAT
  && globalThis.SN_CONST.ALLEGATI_CHAT.tettoLetturaByte) || 64 * 1024 * 1024;

async function conversazione(chatId) {
  const Chats = globalThis.SN_FILO_CHATS;
  let chat = null;
  try { chat = chatId && Chats ? await Chats.get(chatId) : null; } catch (_) { chat = null; }
  if (!chat) return { messaggi: [], fotoDi: () => null };
  const CF = require('./contestoFilo');
  const conFoto = CF.conFotoInMemoria(chat);
  return { messaggi: (conFoto && conFoto.messages) || [], fotoDi: (m) => m.fotoInMemoria || null };
}

// Un file della conversazione letto dal disco, col tetto controllato PRIMA di leggerlo. Un'immagine oltre il tetto o
// fuori elenco (una foto del telefono, un AVIF) parte solo ridisegnata dal riquadro di conferma (#1664): qui non c'è
// un canvas. Finché non lo è, porta il suo problema, e oltre il tetto i suoi byte si leggono solo con `intera`: la
// conferma si apre senza aspettare decine di MB.
async function leggiFile(v, { intera = false } = {}) {
  const Tipi = globalThis.SN_FEEDBACK_ATTACH;
  const ext = path.extname(v.nome).slice(1).toLowerCase();
  const fuoriElenco = !!(Tipi && ((Tipi.RIDISEGNABILI_EXT && Tipi.RIDISEGNABILI_EXT.has(ext))
    || (Tipi.NON_APRIBILI_EXT && Tipi.NON_APRIBILI_EXT.has(ext))));
  const genere = (Tipi ? Tipi.classify({ name: v.nome, type: '' }) : null) || (fuoriElenco ? 'image' : null);
  if (!genere) return { ...v, problema: 'tipo di file non ammesso' };
  // Il tipo dichiarato viene dallo stesso elenco che ammette il file; solo un'immagine da ridisegnare ne sta fuori.
  const type = Tipi.tipoDichiarato({ name: v.nome, type: '' }) || globalThis.SN_TIPI_IMMAGINE.mimeDi(v.nome);
  const tipo = genere === 'image' ? 'immagine' : 'file';
  if (!path.isAbsolute(v.percorso)) return { ...v, tipo, type, problema: 'non si trova più sul computer' };
  let st;
  try { st = await fs.promises.stat(v.percorso); } catch (_) { return { ...v, tipo, type, problema: 'non si trova più sul computer' }; }
  if (!st.isFile()) return { ...v, tipo, type, problema: 'non è un file' };
  const tetto = AS().limiti().byte;
  const troppo = AS().problemaDi({ ...v, dataUrl: 'x', byte: st.size });
  const daPreparare = tipo === 'immagine' && (st.size > tetto || fuoriElenco);
  if (st.size > (daPreparare ? tettoLettura() : tetto)) return { ...v, tipo, type, byte: st.size, problema: troppo };
  if (st.size > tetto && !intera) return { ...v, tipo, type, byte: st.size, daPreparare: true, problema: troppo };
  try {
    const buf = await fs.promises.readFile(v.percorso);
    const letta = { ...v, tipo, type, byte: buf.length, dataUrl: `data:${type};base64,${buf.toString('base64')}` };
    return daPreparare ? { ...letta, daPreparare: true, problema: st.size > tetto ? troppo : 'formato da ridisegnare' } : letta;
  } catch (_) {
    return { ...v, tipo, type, problema: 'non si legge' };
  }
}

// Le voci che partirebbero con l'azione, già pronte (byte compresi), e gli id indicati che nella chat non ci sono.
async function scelteDi(action, chatId) {
  const { messaggi, fotoDi } = await conversazione(chatId);
  const inv = AS().inventario(messaggi, fotoDi);
  return AS().scegli(action, inv, require('./contestoFilo').schermataDi(chatId));
}
async function voci(action, chatId) {
  const { voci: scelte, scartati } = await scelteDi(action, chatId);
  const pronte = [];
  for (const v of scelte) pronte.push(v.tipo === 'file' ? await leggiFile(v) : v);
  return { voci: AS().senzaDoppioni(pronte, require('./misureFoto').puoEssereIlRidisegno), scartati };
}

// Per il riquadro di conferma: le anteprime, i limiti e quello che Filo ha indicato ma non c'è.
async function anteprima(action, chatId) {
  const { voci: v, scartati } = await voci(action, chatId);
  const L = AS().limiti();
  return { allegati: AS().anteprime(v), scartati, limiti: { immagini: L.immagini, file: L.file, byte: L.byte } };
}

// I byte di una foto da ridisegnare, chiesti dal riquadro una per volta: solo un file che l'azione indica e la chat ha.
async function daRidisegnare(action, chatId, id) {
  const v = (await scelteDi(action, chatId)).voci.find((x) => x.tipo === 'file' && x.id === id);
  const letta = v ? await leggiFile(v, { intera: true }) : null;
  return letta && letta.daPreparare ? letta.dataUrl : '';
}

module.exports = { voci, anteprima, daRidisegnare };
