// Le domande del lettore video (#3491). Le fa il content script della scheda del video, anche su un sito: l'indirizzo è
// quello che il main vede nella scheda, il messaggio porta solo numeri e scelte. Ciò che scrive un file, apre o manda
// qualcosa al modello vuole un gesto vero su Filo.

'use strict';

const Lettore = require('../lettoreVideo');
const { soloFilo } = require('./origine');

const COL_GESTO = new Set(['esce', 'copia', 'foto', 'modifica-foto', 'chiedi', 'cartella', 'fuori', 'trascina', 'condividi', 'disponi', 'rimetti', 'non-proporre', 'annulla-uscita']);

module.exports = function register(on, ctx) {
  const { MSG } = ctx;
  const P = require('../permessiPagine');

  on(MSG.LETTORE_VIDEO, async (msg, sender) => {
    const op = String((msg && msg.op) || '');
    if (op === 'apri') { const r = await Lettore.apri(sender); if (r.attivo) P.vestitaDiFilo(sender.wc); return r; }
    if (op === 'assente') { const r = await Lettore.assente(sender, Number(msg.codice) || 0); if (r.ok) P.vestitaDiFilo(sender.wc); return r; }
    if (op === 'apri-tenuta') return P.gestoPerFilo(sender.wc) ? Lettore.apriTenuta(sender) : { ok: false };
    const a = sender && sender.wc ? Lettore.aperto(sender.wc) : null;
    if (!a || (sender.frame && sender.wc.mainFrame && sender.frame !== sender.wc.mainFrame)) return { ok: false };
    // Un comando della chat lo esegue il lettore senza un gesto suo: lo ha dato l'utente di là.
    if (COL_GESTO.has(op) && !(msg.daChat === true && Lettore.chiestoInChat(sender.wc, op)) && !P.gestoPerFilo(sender.wc)) return { ok: false, error: 'gesto' };
    a.usato = Date.now();
    const s = globalThis.SN_LETTORE_VIDEO;
    const modifiche = msg.modifiche;
    if (op === 'salva') return Lettore.salva(a, msg.stato);
    if (op === 'prepara') return Lettore.prepara(a, { senzaImmagini: msg.senzaImmagini === true });
    if (op === 'avanzamento') return Lettore.stato(a);
    if (op === 'esito') return Lettore.esito(sender.wc, msg);
    if (op === 'uscita') return Lettore.avanzaUscita(a);
    if (op === 'gira') return Lettore.gira(a, Number(msg.ruota) || 0);
    if (op === 'condividi') return Lettore.condividiVideo(a);
    if (op === 'esce') {
      const pezzo = s.pezzoValido(msg.pezzo);
      if (!pezzo) return { ok: false, frase: s.PEZZO_CORTO };
      return Lettore.esce(a, { pezzo, formato: msg.formato === 'verticale' ? 'verticale' : 'originale', modifiche });
    }
    if (op === 'copia') {
      const vuote = !Object.keys(require('../videoModifiche').pulisci(modifiche)).length;
      if (vuote && !a.percorso) return { ok: false };
      return vuote ? Lettore.copiaUguale(a) : Lettore.esce(a, { intero: true, modifiche });
    }
    if (op === 'annulla-uscita') return Lettore.annullaUscita(a, String(msg.id || ''));
    if (op === 'foto') return Lettore.salvaFoto(a, msg.dataUrl, Number(msg.t) || 0);
    if (op === 'modifica-foto') {
      if (typeof msg.dataUrl !== 'string' || msg.dataUrl.length > 200 * 1024 * 1024 || !/^data:image\/png;base64,/i.test(msg.dataUrl)) return { ok: false };
      a.win._filoTabs.openTab(`filo://foto/foto.html#${require('./foto').tieni(msg.dataUrl, `${Lettore.nomeDi(a.url, a.percorso)} ${s.tempo(msg.t)}`)}`, {});
      return { ok: true };
    }
    if (op === 'chiedi') return Lettore.chiedi(a, msg.testo, msg.stato);
    if (op === 'cartella') { if (a.percorso) require('electron').shell.showItemInFolder(a.percorso); return { ok: !!a.percorso }; }
    if (op === 'fuori') {
      const err = a.percorso ? await require('electron').shell.openPath(a.percorso) : 'web';
      if (a.percorso) { try { require('../accaduti').fileAperto({ percorso: a.percorso }, { ok: !err }, { incognito: a.incognito }); } catch (_) {} }
      return { ok: !err };
    }
    // Senza il tasto giù il trascinamento del sistema non ha una fine, e su Linux chiude Filo.
    if (op === 'trascina') return P.tastoGiu(sender.wc) ? Lettore.trascina(a, { dataUrl: msg.dataUrl, t: msg.t, ruota: Number(msg.ruota) || 0 }) : { ok: false };
    if (op === 'disponi' || op === 'rimetti') {
      const ora = (await Lettore.impostazioni()).disposizione;
      const nuova = op === 'rimetti' ? s.disposizione(null) : s.sposta(ora, String(msg.id || ''), String(msg.su || ''));
      await Lettore.imposta({ disposizione: op === 'rimetti' ? null : nuova });
      return { ok: true, disposizione: nuova };
    }
    if (op === 'non-proporre') {
      const id = String(msg.id || '');
      if (!s.PROPOSTE.includes(id)) return { ok: false };
      await Lettore.imposta({ proposte: { [id]: msg.ancora === true } });
      return { ok: true };
    }
    return { ok: false };
  });

  // Un minuto cliccato in una risposta della chat (dashboard.accanto.js): il lettore della finestra ci va.
  on(MSG.LETTORE_VIDEO_VAI, soloFilo(async (msg, sender) => {
    const a = Lettore.delLaFinestra(sender.win);
    // Senza `t` è la domanda di prima: c'è un video davanti, e quanto dura (un'ora del giorno non diventa un minuto).
    if (msg && msg.t === undefined) return { ok: !!a && sender.win._filoTabs.activeId === a.tab.id, durata: (a && a.durata) || 0 };
    const da = globalThis.SN_LETTORE_VIDEO.secondi(msg && msg.t);
    if (!a || da === null) return { ok: false };
    try { if (a.win._filoTabs.activeId !== a.tab.id) a.win._filoTabs.activate(a.tab.id); } catch (_) {}
    return Lettore.comanda(a, { cosa: 'vai', da });
  }));

  on(MSG.LETTORE_VIDEO_APRI_FILE, soloFilo(async (msg, sender) => {
    const s = globalThis.SN_LETTORE_VIDEO;
    const percorsi = (Array.isArray(msg.percorsi) ? msg.percorsi : []).filter((p) => typeof p === 'string' && require('node:path').isAbsolute(p) && s.eVideo(p));
    if (!percorsi.length || !sender.win || !sender.win._filoTabs) return { ok: false };
    return { ok: await require('../../rilascioNellaChat').apriVideo(sender.win, percorsi) };
  }));

  // «Apri nel lettore di Filo» dal tasto destro su un video di una pagina: stesso file, dallo stesso minuto. Con `prova`
  // dice solo se il sito dà il video anche fuori dalla sua pagina: il menu lo chiede prima di offrire la voce.
  on(MSG.LETTORE_VIDEO_APRI, async (msg, sender) => {
    let url = null;
    try { url = new URL(String((msg && msg.url) || '')); } catch (_) { return { ok: false }; }
    const tm = sender && sender.win && sender.win._filoTabs;
    if (!tm || !/^https?:$/.test(url.protocol) || !P.gestoPerFilo(sender.wc)) return { ok: false };
    if (msg.prova === true) return { ok: true, si: await Lettore.siApreDaSolo(sender, url.href) };
    const t = Math.floor(Number(msg.t) || 0);
    url.hash = t > 0 ? `t=${t}` : '';
    return { ok: !!tm.openTab(url.href, { daGesto: true, mittente: sender.wc }) };
  });
};
