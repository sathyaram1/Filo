// Chi suona nel lettore audio (#3492), e chi lo comanda da un'altra pagina: la linguetta, la carta «In ascolto» della
// home, i tasti delle cuffie. Suona un solo file alla volta, e la musica tace quando parte un altro suono in Filo.
// Prove: tests/unit/lettoreAudioMain.test.mjs, tests/lettore-audio.spec.mjs.
'use strict';

const Lettore = require('./lettoreAudio');
const L = globalThis.SN_LETTORE_AUDIO;

// Un avviso di chat o un clic sonoro finiscono prima: la musica si ferma per ciò che dura.
const ALTRO_SUONO_MS = 1500;
// Fra un video e il seguente c'è un attimo di silenzio: la musica non deve affacciarsi in mezzo.
const SILENZIO_MS = 1200;

let finestre = () => { try { return require('electron').BrowserWindow.getAllWindows(); } catch (_) { return []; } };
const Suono = () => globalThis.SN_AUDIO_STATE;
const msg = () => globalThis.SN_MSG.MSG;

function schede() {
  return finestre().flatMap((win) => {
    try { return win && !win.isDestroyed() && win._filoTabs ? win._filoTabs.tabs.map((tab) => ({ tab, tm: win._filoTabs, win })) : []; } catch (_) { return []; }
  });
}
const lettori = () => schede().filter((x) => x.tab._lettore);
const wcDi = (tab) => { try { const wc = tab.view && tab.view.webContents; return wc && !wc.isDestroyed() ? wc : null; } catch (_) { return null; } };

function comanda(tab, comando, dati = {}) {
  const wc = wcDi(tab);
  if (!wc) return false;
  try { wc.send('filo:broadcast', { type: msg().LETTORE_AUDIO_COMANDO, comando, ...dati }); return true; } catch (_) { return false; }
}

/** Le pagine che mostrano un audio: può essere aperto in più schede. */
const pagineDi = (id) => schede().filter((x) => Lettore.idDi(x.tab.url) === id).map((x) => wcDi(x.tab)).filter(Boolean);
/** Segni o testo cambiati dalla pagina `da`: le altre li rileggono. */
function cambiato(id, da) {
  for (const x of schede()) if (Lettore.idDi(x.tab.url) === id && wcDi(x.tab) !== da) comanda(x.tab, 'cambiato', { id });
}

// ── Il racconto della pagina ─────────────────────────────────────────────────

/** Dalla pagina del lettore: cosa suona e dove è arrivata. */
function stato(tab, tm, m) {
  const prima = tab._lettore || {};
  const v = Lettore.voce(m.id);
  if (!v) return { ok: false };
  const ora = {
    ...prima,
    id: v.id, suona: m.suona === true, tipo: ['musica', 'parlato'].includes(m.tipo) ? m.tipo : null,
    prossimo: String(m.prossimo || '').slice(0, 300), titolo: String(m.titolo || v.nome).slice(0, 300),
    t: Number(m.t) || 0, durata: Number(m.durata) || 0, velocita: Number(m.velocita) || 1, alle: Date.now(),
  };
  tab._lettore = ora;
  if (ora.suona && !prima.suona) {
    for (const x of lettori()) if (x.tab !== tab && x.tab._lettore.suona) comanda(x.tab, 'pausa');
    // Fatta ripartire dall'utente mentre suona dell'altro: insieme, e per quella scheda Filo non ci riprova.
    if (ora.zittitaDa) { ora.insieme = true; ora.zittitaDa = null; }
  }
  if (!tm.incognito) {
    const i = Lettore.leggiIndice();
    const era = i.ascolto;
    // Aprire un parlato senza farlo partire non è ancora un ascolto.
    if (ora.suona || (era && era.id === ora.id)) {
      // Tolta la carta, torna solo quando un ascolto ricomincia.
      const tolta = !!era && era.id === ora.id && era.tolta === true && !(ora.suona && !prima.suona);
      i.ascolto = { ...(tolta ? { tolta } : {}), id: ora.id, titolo: ora.titolo, tipo: ora.tipo, prossimo: ora.prossimo, t: ora.t, durata: ora.durata, velocita: ora.velocita, suona: ora.suona, alle: ora.alle, cartella: v.percorso ? require('node:path').basename(require('node:path').dirname(v.percorso)) : '' };
      if (!era || era.id !== ora.id || era.suona !== ora.suona || era.titolo !== ora.titolo || era.prossimo !== ora.prossimo || m.salto) annunciaHome();
      Lettore.salvaIndice();
    }
  }
  if (prima.suona !== ora.suona || prima.prossimo !== ora.prossimo || prima.id !== ora.id) tm._broadcast();
  return { ok: true };
}

function annunciaHome() {
  try { require('./broadcast').annunciaAlLato(false, { type: msg().LETTORE_AUDIO_ASCOLTO_CAMBIATO, ascolto: ascolto() }); } catch (_) {}
}

const stessoGiorno = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();

/** La carta della home: l'ultimo audio ascoltato oggi, anche a scheda chiusa. */
function ascolto(ora = Date.now()) {
  const a = Lettore.leggiIndice().ascolto;
  if (!a || a.tolta || !Lettore.voce(a.id)) return null;
  const aperta = schede().some((x) => !x.tm.incognito && Lettore.idDi(x.tab.url) === a.id);
  const suona = aperta && a.suona;
  if (!suona && !stessoGiorno(a.alle, ora)) return null;
  const ripeti = Lettore.stato(a.id).ripeti || null;
  const t = L.puntoAdesso({ ...a, suona, ripeti }, ora);
  return { ...a, ripeti, t, alle: suona ? ora : a.alle, suona, aperta };
}

/** La scheda se ne va, o cambia pagina: tace, e la carta offre «Riprendi». */
function schedaVia(tab) {
  const l = tab && tab._lettore;
  if (!l) return;
  tab._lettore = null;
  const t = L.puntoAdesso({ ...l, ripeti: Lettore.voce(l.id) ? Lettore.stato(l.id).ripeti : null });
  // Una scheda che si chiude non fa in tempo a dire l'ultimo punto: lo scrive il main, che lo sa dal racconto.
  if (t > 0) Lettore.salva(l.id, { punto: l.durata && t >= l.durata ? 0 : t });
  const a = Lettore.leggiIndice().ascolto;
  if (a && a.id === l.id && a.suona) {
    Object.assign(a, { suona: false, t, alle: Date.now() });
    Lettore.salvaIndice();
  }
  annunciaHome();
}

// ── I comandi ────────────────────────────────────────────────────────────────

/** Da una linguetta: la scheda la conosce chi clicca. */
function comandaScheda(tab, comando) {
  if (!tab || !tab._lettore) return false;
  return comanda(tab, comando === 'alterna' ? (tab._lettore.suona ? 'pausa' : 'play') : comando);
}

/** Dalla carta della home: se la scheda non c'è più, «Riprendi» la riapre dietro e la fa partire. */
function comandaAscolto(comando, tm) {
  const i = Lettore.leggiIndice();
  const a = i.ascolto;
  if (!a) return { ok: false };
  if (comando === 'togli' || comando === 'rimetti') {
    a.tolta = comando === 'togli';
    Lettore.salvaIndice();
    annunciaHome();
    return { ok: true };
  }
  const x = schede().find((s) => !s.tm.incognito && Lettore.idDi(s.tab.url) === a.id);
  if (comando === 'vai') {
    if (x) { x.tm.activate(x.tab.id); try { x.win.focus(); } catch (_) {} return { ok: true }; }
    return { ok: !!tm.openTab(Lettore.indirizzo(Lettore.voce(a.id)), {}) };
  }
  if (x && x.tab._lettore) return { ok: comandaScheda(x.tab, comando) };
  if (comando !== 'play' && comando !== 'alterna') return { ok: false };
  const v = Lettore.voce(a.id);
  if (!v || Lettore.manca(v)) return { ok: false, frase: 'Il file non c\'è più.' };
  Lettore.daPartire.set(v.id, 'riprendi');
  if (x) { x.tm._caricaRinviata?.(x.tab); return { ok: true }; }
  return { ok: !!tm.openTab(Lettore.indirizzo(v), { activate: false }) };
}

/** Da una scorciatoia: l'audio che suona, o l'ultimo che suonava. Falso se non c'è niente da comandare. */
function comandaDaTasto(tm, comando, { ripetuto = false } = {}) {
  const miei = lettori().filter((x) => !!x.tm.incognito === !!tm.incognito).sort((a, b) => (b.tab._lettore.suona - a.tab._lettore.suona) || (b.tab._lettore.alle - a.tab._lettore.alle));
  // Tenuto premuto, la pausa non lampeggia; il passo indietro si ripete.
  if (ripetuto && comando === 'alterna') return miei.length > 0;
  if (miei.length) return comandaScheda(miei[0].tab, comando);
  return comando === 'alterna' && !tm.incognito && !!ascolto() && comandaAscolto('play', tm).ok;
}

// ── Un altro suono in Filo ───────────────────────────────────────────────────

const attese = new Map();
const suonaAltro = (tab) => !tab._lettore && !tab.muted && Suono().suonaAdesso(tab);

/** Da ogni evento dell'audio di una scheda (tabs/eventi.js). */
function suonoCambiato(tab) {
  if (!tab || tab._lettore) return;
  if (suonaAltro(tab)) {
    if (attese.has(tab.id) || !Lettore.impostazioni().pausaConAltri) return;
    attese.set(tab.id, setTimeout(() => {
      attese.delete(tab.id);
      if (!suonaAltro(tab)) return;
      for (const x of lettori()) {
        const l = x.tab._lettore;
        if (!l.suona || l.tipo !== 'musica' || l.insieme) continue;
        l.zittitaDa = tab.id;
        comanda(x.tab, 'pausa', { daAltri: true });
      }
      try { tab.view.webContents.once('destroyed', () => riprendi(tab.id)); } catch (_) {}
    }, ALTRO_SUONO_MS));
    return;
  }
  clearTimeout(attese.get(tab.id));
  attese.delete(tab.id);
  const t = setTimeout(() => riprendi(tab.id), SILENZIO_MS);
  if (t.unref) t.unref();
}

function riprendi(idAltro) {
  const suona = schede().filter((x) => suonaAltro(x.tab));
  for (const x of lettori()) {
    const l = x.tab._lettore;
    if (l.zittitaDa !== idAltro) continue;
    // Intanto è partito altro: la musica aspetta lui.
    if (suona.length) { l.zittitaDa = suona[0].tab.id; continue; }
    l.zittitaDa = null;
    if (!l.suona) comanda(x.tab, 'play', { daAltri: true });
  }
}

module.exports = {
  stato, ascolto, schedaVia, comandaScheda, comandaAscolto, comandaDaTasto, suonoCambiato, pagineDi, cambiato,
  _perProve: { usaFinestre(fn) { finestre = fn; } },
};
