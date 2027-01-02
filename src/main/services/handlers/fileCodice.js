// I file del computer nell'Editor (#1435): aprire, leggere e riscrivere i file che l'utente ha scelto. Solo dalle
// pagine dell'Editor (filo://editor/): il resto di Filo non ha motivo di toccare il disco da qui. Regole: fileCodice.js.
'use strict';

const path = require('node:path');
const FileCodice = require('../fileCodice');

// Col programma del sistema solo documenti e formati di dati: un .js o un .bat lì partirebbe.
const DATI = new Set(['.log', '.json', '.xml', '.ini', '.yaml', '.yml', '.toml', '.srt']);
const fuori = (p) => require('../documentiTesto').apribileColProgramma(p) || DATI.has(path.extname(p).toLowerCase());

const vietato = { ok: false, code: 'forbidden', error: 'forbidden' };
const dallEditor = (origin) => /^filo:\/\/editor\//i.test(String(origin || ''));
const finestra = (sender) => (sender && sender.win && !sender.win.isDestroyed() ? sender.win : null);

// Il primo file si apre nella scheda che lo chiede (`qui`), gli altri in schede loro.
async function apri(percorsi, sender, qui) {
  const L = globalThis.SN_LETTORE_AUDIO;
  const scelti = (Array.isArray(percorsi) ? percorsi : []).filter((p) => typeof p === 'string' && p).slice(0, 50);
  // Un audio dato all'Editor si apre nel lettore, come lasciato in qualunque altra pagina (#3492).
  const audio = finestra(sender) ? scelti.filter((p) => L.eAudio(p) || L.eAudioMuto(p)) : [];
  if (audio.length) await require('../../rilascioNellaChat').audio(finestra(sender), audio);
  const lista = scelti.filter((p) => !audio.includes(p));
  if (!lista.length) return { ok: true, primo: null, errori: [] };
  const errori = [];
  let primo = null;
  let resto = lista;
  if (qui) {
    for (let i = 0; i < lista.length && !primo; i++) {
      const r = await FileCodice.registra(lista[i]);
      if (r.ok) primo = r.id;
      else if (!await FileCodice.altrove(r, lista[i], finestra(sender))) errori.push({ motivo: r.motivo, nome: r.nome, frase: FileCodice.frase(r) });
      resto = lista.slice(i + 1);
    }
  }
  const altri = await FileCodice.apriInSchede(resto, finestra(sender), { avvisa: false, rimanda: true });
  return { ok: true, primo, aperti: altri.aperti, errori: [...errori, ...altri.errori] };
}

module.exports = function registra(on) {
  const MSG = globalThis.SN_MSG.MSG;
  on(MSG.CODICE_SCEGLI, async (msg, sender, origin) => {
    if (!dallEditor(origin)) return vietato;
    const percorsi = await FileCodice.scegli(finestra(sender));
    return apri(percorsi, sender, !!(msg && msg.qui));
  });
  on(MSG.CODICE_APRI_PERCORSI, async (msg, sender, origin) => (
    dallEditor(origin) ? apri(msg && msg.percorsi, sender, !!(msg && msg.qui)) : vietato));
  const conChi = (sender) => ({ incognito: !!(sender && sender.isIncognito) });
  on(MSG.CODICE_LEGGI, async (msg, sender, origin) => {
    if (!dallEditor(origin)) return vietato;
    const r = await FileCodice.leggi(msg && msg.id);
    return r.ok ? { ...r, ...conChi(sender), fuori: fuori(r.percorso) } : r;
  });
  on(MSG.CODICE_SCRIVI, async (msg, sender, origin) => (dallEditor(origin)
    ? FileCodice.scrivi(msg && msg.id, msg && msg.testo, msg && msg.formato, { mtimeNoto: msg && msg.mtimeMs, ...conChi(sender) }) : vietato));
  on(MSG.CODICE_ORIGINALE, async (msg, sender, origin) => (dallEditor(origin) ? FileCodice.originale(msg && msg.id, conChi(sender)) : vietato));
  on(MSG.CODICE_VERSIONE, async (msg, sender, origin) => (
    dallEditor(origin) ? FileCodice.versione(msg && msg.id, msg && msg.versione, conChi(sender)) : vietato));
  on(MSG.CODICE_DIMENTICA, async (msg, sender, origin) => (dallEditor(origin) ? FileCodice.dimentica(msg && msg.id, conChi(sender)) : vietato));
  on(MSG.CODICE_SALVA_COPIA, async (msg, sender, origin) => (
    dallEditor(origin) ? FileCodice.salvaCopia(msg && msg.id, msg || {}, finestra(sender), conChi(sender)) : vietato));
  // Il nome lo scrive il file aperto: si apre solo da un clic, con le regole di un file cliccato in chat.
  on(MSG.CODICE_APRI_VICINO, async (msg, sender, origin) => {
    if (!dallEditor(origin)) return vietato;
    const da = await FileCodice.percorsoDi(msg && msg.id);
    const win = finestra(sender);
    if (!da || !win || !require('../permessiPagine').gestoDellUtente(sender.wc)) return { ok: false, motivo: 'ignoto' };
    const F = require('../fileDelComputer');
    return F.apriDaUnClic(win, F.indirizzoDi(path.resolve(path.dirname(da), String((msg && msg.relativo) || ''))));
  });
  on(MSG.CODICE_APRI_FUORI, async (msg, sender, origin) => {
    if (!dallEditor(origin)) return vietato;
    const p = await FileCodice.percorsoDi(msg && msg.id);
    if (!p || !fuori(p)) return { ok: false, motivo: 'tipo' };
    const errore = await require('electron').shell.openPath(p);
    const r = errore ? { ok: false, motivo: 'altro', error: errore } : { ok: true };
    try { require('../accaduti').fileAperto({ percorso: p }, r, conChi(sender)); } catch (_) {}
    return r;
  });
  on(MSG.CODICE_TRASCINA, async (msg, sender, origin) => {
    if (!dallEditor(origin)) return vietato;
    const p = await FileCodice.percorsoDi(msg && msg.id);
    if (!p || !sender.wc || sender.wc.isDestroyed()) return { ok: false, motivo: 'ignoto' };
    const icon = await require('../aiutoDocumenti').iconaDi(p);
    if (!require('../permessiPagine').tastoGiu(sender.wc)) return { ok: false, motivo: 'rilasciato' };
    try { sender.wc.startDrag({ file: p, icon }); return { ok: true }; } catch (_) { return { ok: false, motivo: 'altro' }; }
  });
  // Il tasto destro sulla linguetta di un file, solo dalla barra della sua finestra.
  on(MSG.SCHEDA_FILE, async (msg, sender) => {
    const win = finestra(sender);
    if (!sender || !sender.isShell || !win || !win._filoTabs) return vietato;
    const tab = win._filoTabs.tabs.find((t) => t.id === (msg && msg.tabId));
    let u = null;
    try { u = new URL(tab.url); } catch (_) {}
    const id = (u && u.protocol === 'filo:' && (u.searchParams.get('f') || u.searchParams.get('id'))) || '';
    const ambito = require('../downloads').scopeOfWindow(win);
    const doveSta = (v) => (v ? require('../archivi/colProgramma').doveSta(v.percorso) : '');
    const LETTORI = {
      editor: () => FileCodice.percorsoDi(id),
      documento: async () => doveSta(await require('../documentiAperti').voceDi(id, !!win._filoIncognito)),
      foglio: async () => doveSta(await require('../fogli').voceDi(id, ambito)),
      foto: () => require('../fotoFile').percorsoDaMostrare(id),
      contenuto: async () => { const R = require('../archivi/registro'); const v = await R.voce(id, ambito); return v ? R.radice(v).percorso : ''; },
    };
    const p = !u ? '' : id && LETTORI[u.host] ? await LETTORI[u.host]() : u.protocol === 'file:' ? require('../fileDelComputer').percorsoDi(tab.url) : '';
    if (!p) return { ok: false, motivo: 'ignoto' };
    if (msg.cosa === 'cartella') await require('../cartelle/apri').mostra(p, win);
    else if (msg.cosa === 'percorso') require('electron').clipboard.writeText(p);
    else if (msg.cosa === 'codice') await FileCodice.apriInSchede([p], win);
    else return { ok: false, motivo: 'altro' };
    return { ok: true };
  });
  on(MSG.CODICE_SEGRETI_DETTI, async (msg, _s, origin) => {
    if (!dallEditor(origin)) return vietato;
    const parole = (Array.isArray(msg && msg.parole) ? msg.parole : []).filter((x) => typeof x === 'string').join('\n');
    const trovati = await require('../pavimentoIsolato').leggi('valori', parole);
    const interi = [...new Set(trovati.filter((x) => typeof x === 'string' && x))];
    return { ok: true, segreti: interi.filter((x) => !interi.some((y) => y !== x && y.includes(x))) };
  });
  on(MSG.CODICE_RISERVATI, async (msg, _s, origin) => (
    dallEditor(origin) ? { ok: true, tratti: await require('../pavimentoIsolato').tratti(String((msg && msg.testo) || '')) } : vietato));
  on(MSG.CODICE_STATO,async (msg, _s, origin) => (dallEditor(origin) ? FileCodice.stato(msg && msg.id) : vietato));
  on(MSG.CODICE_ELENCO, async (_m, _s, origin) => (dallEditor(origin) ? { ok: true, file: await FileCodice.elenco() } : vietato));
  on(MSG.CODICE_TOGLI, async (msg, _s, origin) => (dallEditor(origin) ? FileCodice.togli(msg && msg.id) : vietato));
  on(MSG.CODICE_RIMETTI, async (msg, _s, origin) => (dallEditor(origin) ? FileCodice.rimetti(msg && msg.voce) : vietato));
  on(MSG.CODICE_MOSTRA_NELLA_CARTELLA, async (msg, s, origin) => {
    if (!dallEditor(origin)) return vietato;
    const p = await FileCodice.percorsoDi(msg && msg.id);
    if (!p) return { ok: false, motivo: 'ignoto' };
    try { await require('../cartelle/apri').mostra(p, s && s.win); return { ok: true }; } catch (_) { return { ok: false, motivo: 'altro' }; }
  });
};
