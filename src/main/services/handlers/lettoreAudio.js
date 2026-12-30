// I messaggi del lettore audio (#3492): la pagina filo://audio, la linguetta, la carta della home, e «Apri nel lettore»
// dal tasto destro di un sito. Regole e dati: services/lettoreAudio.js, lettoreAudioTesto.js, lettoreAudioAscolto.js.

const { soloFilo, daFilo } = require('./origine');
const Lettore = require('../lettoreAudio');
const Testo = require('../lettoreAudioTesto');
const Ascolto = require('../lettoreAudioAscolto');
const { broadcastToFiloPages } = require('../broadcast');

module.exports = function register(on, ctx) {
  const { MSG, winOf } = ctx;
  Lettore.avvia().catch(() => {});

  // Una finestra in incognito vede le sue voci e quelle salvate; una normale mai quelle dell'incognito.
  const suoi = (msg, sender) => {
    const id = String(msg?.id || '');
    const win = winOf(sender);
    return Lettore.voce(id) && (!Lettore.eEffimera(id) || !!win?._filoTabs?.incognito) ? id : null;
  };
  const conId = (fn) => soloFilo(async (msg, sender, origin) => {
    const id = suoi(msg, sender);
    return id ? fn(id, msg, sender, origin) : { ok: false, error: 'ignoto' };
  });
  const impostazioni = async () => {
    const s = await globalThis.SN_STORAGE.getSettings();
    return globalThis.SN_LETTORE_AUDIO.opzioni(s.lettoreAudio);
  };
  // A chi andrebbe l'audio lo si dice prima del clic; senza un modello che trascriva il nome manca e lo spiega l'errore.
  const modello = async () => { try { return (await require('../chiamateModello').controllaTrascrizione()).model || ''; } catch (_) { return ''; } };
  const paginaDi = async (id) => ({ ok: true, ...Lettore.perLaPagina(id), impostazioni: await impostazioni(), modello: await modello(), trascrive: Testo.inCorso(id) });

  on(MSG.LETTORE_AUDIO_LEGGI, conId((id) => paginaDi(id)));
  on(MSG.LETTORE_AUDIO_SALVA, conId((id, msg, sender) => {
    const r = Lettore.salva(id, msg.cambi);
    if (msg.cambi && (msg.cambi.segni || msg.cambi.frase)) Ascolto.cambiato(id, sender.wc);
    // Il divieto si toglie anche da un avviso in un'altra pagina: il lettore aperto lo deve mostrare.
    if (typeof msg.cambi?.nonMandare === 'boolean') broadcastToFiloPages({ type: MSG.LETTORE_AUDIO_COMANDO, id, comando: 'divieto', acceso: msg.cambi.nonMandare });
    return r;
  }));
  on(MSG.LETTORE_AUDIO_DIMENTICA, conId((id, msg, sender) => {
    if (msg.annulla !== true) Testo.ferma(id);
    const r = msg.annulla === true ? Lettore.rimetti(id) : Lettore.dimenticaConAnnulla(id);
    Ascolto.cambiato(id, sender.wc);
    return r;
  }));
  on(MSG.LETTORE_AUDIO_RINOMINA, conId((id, msg) => Lettore.rinomina(id, String(msg.nome || ''), { esatto: msg.esatto === true })));
  on(MSG.LETTORE_AUDIO_CARTELLA, conId((id, msg) => (msg.scelte ? Lettore.salvaCartella(id, msg.scelte) : Lettore.elencoCartella(id))));

  // Un altro brano della cartella: `guarda` lo prepara (onda, musica o parlato) senza contarlo come aperto.
  on(MSG.LETTORE_AUDIO_VAI, conId(async (id, msg) => {
    const v = Lettore.vicino(id, msg.nome);
    if (!v) return { ok: false, frase: 'Questo file non c\'è più.' };
    return msg.guarda === true ? { ok: true, id: v.id, nome: v.nome, etichette: require('../etichetteAudio').leggi(v.percorso), stato: Lettore.stato(v.id) } : paginaDi(v.id);
  }));

  on(MSG.LETTORE_AUDIO_PROGRAMMA, conId(async (id) => {
    const v = Lettore.voce(id);
    const f = Lettore.fileDi(v);
    if (!f || !globalThis.SN_LETTORE_AUDIO.eAudio(f)) return { ok: false, frase: 'Questo audio non ha un file da aprire con un altro programma.' };
    const errore = await require('electron').shell.openPath(f);
    const r = errore ? { ok: false, frase: 'Il computer non ha un programma per aprire questo file.' } : { ok: true };
    if (!Lettore.eEffimera(id)) { try { require('../accaduti').fileAperto({ percorso: f }, r); } catch (_) {} }
    return r;
  }));

  on(MSG.LETTORE_AUDIO_TRASCRIVI, conId(async (id, msg, sender, origin) => {
    if (msg.ferma === true) return Testo.ferma(id);
    const wc = sender.wc;
    return Testo.trascrivi(id, {
      origin,
      annuncia: (x) => { if (wc && !wc.isDestroyed()) wc.send('filo:broadcast', { type: MSG.LETTORE_AUDIO_TRASCRIZIONE, ...x }); },
    });
  }));

  // ── Chi suona ──────────────────────────────────────────────────────────────

  const schedaDi = (sender) => {
    const tm = winOf(sender)?._filoTabs;
    const tab = tm && tm.tabs.find((t) => t.view && t.view.webContents === sender.wc);
    return tab ? { tab, tm } : null;
  };
  on(MSG.LETTORE_AUDIO_STATO, conId(async (id, msg, sender) => {
    const s = schedaDi(sender);
    return s ? Ascolto.stato(s.tab, s.tm, { ...msg, id }) : { ok: false };
  }));
  on(MSG.LETTORE_AUDIO_ASCOLTO, soloFilo(async (msg, sender) => {
    const tm = winOf(sender)?._filoTabs;
    if (!tm || tm.incognito) return { ok: true, ascolto: null };
    if (msg.comando) return Ascolto.comandaAscolto(String(msg.comando), tm);
    return { ok: true, ascolto: Ascolto.ascolto() };
  }));

  // ── Aprire ─────────────────────────────────────────────────────────────────

  // Da un sito vale solo la scelta appena fatta nel menu di Filo (o in un suo riquadro), nella scheda che si vede: una
  // pagina da sola non apre schede. I byte di un blob li dà la pagina, un indirizzo lo scarica il main per conto suo.
  on(MSG.LETTORE_AUDIO_APRI, async (msg, sender, origin) => {
    const Appunti = require('../appuntiDaiSiti');
    const T = require('../trascriviMedia');
    // Dal riquadro di «Trascrivi» il menu si è chiuso da un pezzo: vale il codice che il main ha dato a quella trascrizione.
    const scelta = () => (typeof msg?.mediaId === 'string' ? !!T.fatta(msg.mediaId) : Appunti.sceltaDallUtenteQui(sender, origin));
    if (!daFilo(origin, sender) && (!Appunti.mittenteInVista(sender) || !scelta())) return { ok: false, error: 'forbidden' };
    const win = winOf(sender);
    const tm = win && win._filoTabs;
    if (!tm) return { ok: false, error: 'nessuna finestra' };
    const nome = String(msg?.nome || '').replace(/[\u0000-\u001f\\/]/g, ' ').trim().slice(0, 200);
    let byte = null;
    let fatta = null;
    try {
      if (typeof msg?.mediaId === 'string') {
        fatta = T.fatta(msg.mediaId);
        byte = fatta && fatta.byte;
      } else if (typeof msg?.base64 === 'string') byte = Buffer.from(msg.base64, 'base64');
      else if (/^https?:\/\//i.test(String(msg?.url || ''))) {
        byte = await T.inMemoriaDallaScheda({ sender, url: String(msg.url), politiche: require('./misc').politicheDi(msg) });
      }
    } catch (e) { return { ok: false, frase: (e && e.message) || '' }; }
    const massimo = globalThis.SN_TRASCRIVI_MEDIA.MAX_BYTE_PAGINA;
    const peso = byte ? byte.length : (fatta && fatta.peso) || 0;
    if (peso > massimo) return { ok: false, frase: `Questo audio è troppo grande da aprire da qui (${Math.round(peso / 1048576)} MB, il massimo è ${Math.round(massimo / 1048576)} MB): salvalo e aprilo dai Download.` };
    if (!byte || !byte.length) return { ok: false };
    // Trascritto poco fa dal menu e aperto dal menu: è lo stesso audio, e il testo arriva con lui.
    fatta = fatta || T.fattaDi(byte);
    const v = Lettore.daByte(byte, { nome: nome || (fatta && fatta.nome) || '', tipo: String(msg?.tipo || ''), incognito: !!tm.incognito });
    if (fatta) Testo.porta(v.id, fatta);
    const attiva = tm.tabs.find((t) => t.id === tm.activeId);
    Lettore.apri(win, v, { dopoDi: attiva && attiva.id });
    return { ok: true };
  });
};
