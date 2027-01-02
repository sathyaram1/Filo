// Il titolo di una Home con una conversazione (#4472): l'ultima in cui si è scritto da quella scheda, o che vi si è
// riaperta dal filo. È il titolo che la conversazione ha già, o le sue prime parole finché non ce l'ha: nessuna chiamata
// a un modello. Vive in `tab._conversazione` = { chat, titolo, nascosta, daQui? }; lo salva e lo riprende tabs/sessione.js.
// `daQui`: la conversazione era cominciata altrove (una Home nuova continua l'ultima, filoCoda.js). Il suo titolo direbbe
// di cosa si parla nell'altra Home, e le due si chiamerebbero uguali: qui restano le prime parole scritte da questa.

'use strict';

const { BrowserWindow } = require('electron');

const CA = () => globalThis.SN_CHAT_ARCHIVE;
const eHome = (tab) => /^filo:\/\/newtab\//i.test(String((tab && tab.url) || ''));

// Le prime parole del messaggio; '' se non ce ne sono (solo un'immagine): la scheda resta «Home» finché non c'è un titolo.
function primeParole(messaggi) {
  const conTesto = (messaggi || []).filter((m) => m && String(m.text || '').trim());
  return conTesto.length ? CA().fallbackTitle(conTesto) : '';
}
const titoloDi = (chat) => String(chat.title || '').trim() || primeParole(chat.messages);

function metti(tm, tab, nuova) {
  const prima = tab._conversazione || null;
  if (JSON.stringify(prima) === JSON.stringify(nuova)) return;
  tab._conversazione = nuova;
  tm._broadcast();
}

const leggi = (id) => globalThis.SN_FILO_CHATS.get(id).catch(() => null);
const daChat = (chat) => ({ chat: chat.id, titolo: titoloDi(chat), nascosta: !!chat.nascosta });
const aggiorna = (ora, chat) => (ora.daQui ? { ...ora, nascosta: !!chat.nascosta } : daChat(chat));
const scrittaPrimaDi = (chat, quando) => (chat.messages || []).some((m) => m && m.role === 'user' && Date.parse(m.ts) < quando);

// La scheda di chi scrive; la chat accanto a una pagina non è una Home.
function schedaDi(sender) {
  const tm = sender && sender.win && sender.win._filoTabs;
  const tab = tm && !sender.accanto && sender.tab ? tm.tabs.find((t) => t.id === sender.tab.id) : null;
  return eHome(tab) ? { tm, tab } : null;
}

async function scritta(sender, { chatId, testo }) {
  const qui = schedaDi(sender);
  if (!qui || !chatId) return;
  const quando = Date.now();
  const chat = String(chatId);
  const { tm, tab } = qui;
  const parole = primeParole([{ role: 'user', text: testo }]);
  const arriva = !tab._conversazione || tab._conversazione.chat !== chat;
  if (arriva) metti(tm, tab, { chat, titolo: parole, nascosta: false });
  // Un primo messaggio di sole immagini non aveva parole: le dà il primo che ne ha.
  else if (tab._conversazione.daQui && !tab._conversazione.titolo) metti(tm, tab, { ...tab._conversazione, titolo: parole });
  const c = await leggi(chat);
  const ora = tab._conversazione;
  if (!c || !ora || ora.chat !== chat) return;
  if (arriva && scrittaPrimaDi(c, quando)) metti(tm, tab, { ...ora, titolo: parole, daQui: true });
  else if (ora.daQui || titoloDi(c)) metti(tm, tab, aggiorna(ora, c));
}

function riaperta(sender, chat) {
  const qui = schedaDi(sender);
  if (qui && chat && chat.id) metti(qui.tm, qui.tab, daChat(chat));
}

// Titolo nuovo, conversazione nascosta, rimessa o cancellata: le Home che la portano si rileggono. Senza id, tutte.
async function cambiata(id = null) {
  for (const win of BrowserWindow.getAllWindows()) {
    const tm = win._filoTabs;
    if (!tm || tm.incognito) continue;
    for (const tab of tm.tabs) {
      const ora = tab._conversazione;
      if (!ora || (id && ora.chat !== String(id))) continue;
      const c = await leggi(ora.chat);
      if (tab._conversazione === ora) metti(tm, tab, c ? aggiorna(ora, c) : null);
    }
  }
}

// Quello che la barra mostra, e quello che la sessione salva.
const titolo = (tab) => (eHome(tab) && tab._conversazione && !tab._conversazione.nascosta && tab._conversazione.titolo) || '';
const daQui = (v) => (v.daQui === true ? { daQui: true } : {});
const daConservare = (tab) => (eHome(tab) && tab._conversazione
  ? { chat: tab._conversazione.chat, titolo: tab._conversazione.titolo, ...daQui(tab._conversazione) } : null);
const valida = (v) => (v && typeof v.chat === 'string' && v.chat && typeof v.titolo === 'string'
  ? { chat: v.chat, titolo: CA().clampTitle(v.titolo), nascosta: false, ...daQui(v) } : null);

globalThis.SN_TITOLO_HOME = { scritta, riaperta, cambiata, titolo, daConservare, valida };
module.exports = globalThis.SN_TITOLO_HOME;
