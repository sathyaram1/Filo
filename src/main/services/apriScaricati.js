// «Apri file» e «Apri cartella» di uno scaricamento: cerca il file se è stato spostato, chiede prima di eseguire un
// programma, e sceglie fra i lettori di Filo e il programma del computer. Lo usa downloads.js, che gli dà il registro.
// Prove: tests/unit/downloadsMissing.test.mjs, tests/downloads-eseguibili.spec.mjs.

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { stessoPercorso } = require('./stessoPercorso');
const { shortName } = require('./nomiScaricamento');
const { fileExists, forgetExists } = require('./presenzaFile');

const electron = () => require('electron');
const ESE = () => globalThis.SN_ESEGUIBILI;

// Messaggio unico: barra in alto e pagina elenco devono dirlo con le stesse parole.
const MISSING_TEXT = 'Il file non c’è più: forse è stato spostato o cancellato';
const MISSING_FOLDER_TEXT = 'La cartella non c’è più: forse è stata spostata o cancellata';
const CERCATO_TROPPO_TEXT = 'Il file non è più dov’era, e non l’ho trovato nelle cartelle solite';

module.exports = function creaApri({ records, recordIn, scopeOf, downloadsDir, persist, broadcast, shellToast, finestraDi, chiedeConferma, cliccatoDi, servitoDi, contaProgramma }) {
  const nelLettore = (rec, opz) => require('./fileDelComputer').apriNelLettore(rec.savePath, finestraDi(null, rec), opz).catch(() => false);

  // #473 — un file spostato si cerca al clic, prima di dirlo sparito: trovato, la voce punta al posto nuovo e l'avviso
  // dice dove. Risolve true se il file ora c'è, false se no, 'scaduto' se la ricerca ha passato il tetto.
  function ritrova(rec) {
    if (!rec || rec.state !== 'completed' || !rec.savePath) return Promise.resolve(false);
    if (rec._cercando) return rec._cercando;
    const prima = rec.savePath;
    const R = require('./ritrovaFile');
    let app = null;
    try { app = electron().app; } catch (_) {}
    const solite = app ? R.radiciSolite(app) : [];
    const dov = path.dirname(prima);
    const nota = solite.find((r) => stessoPercorso(r.dir, dov));
    const radici = [{ dir: downloadsDir(), nome: 'Download' }, { dir: dov, nome: nota ? nota.nome : path.basename(dov) }, ...solite];
    rec._cercando = R.cerca(path.basename(prima), rec.totalBytes || rec.receivedBytes, radici).then((esito) => {
      rec._cercando = null;
      if (!esito.trovato) return esito.scaduto ? 'scaduto' : false;
      // Mentre si cercava la voce può essere stata tolta, o il file rimesso dov'era.
      if (!records.has(rec.id) || rec.savePath !== prima) return fileExists(rec.savePath);
      forgetExists(prima);
      rec.savePath = esito.trovato;
      rec.filename = path.basename(esito.trovato);
      forgetExists(esito.trovato);
      persist();
      broadcast('renamed', rec);
      shellToast(`Trovato in ${esito.dove}: ${shortName(rec.filename)}`, { durationSec: 8, tipo: 'file_ritrovato', indirizzo: rec.url }, scopeOf(rec));
      return true;
    }, () => { rec._cercando = null; return false; });
    return rec._cercando;
  }

  // Da qualunque superficie (avviso, carta della home, pagina), l'apertura entra nel filo com'è andata (#1561).
  function openFile(id, opts, scope = '') {
    const rec = recordIn(id, scope);
    const r = apriScaricato(rec, opts);
    if (!rec) return r;
    const segna = (x) => {
      try { require('./accaduti').fileAperto({ scaricamento: String(rec.id), file: String(rec.filename || '') }, x, { incognito: !!scope }); } catch (_) {}
      return x;
    };
    return r && typeof r.then === 'function' ? r.then(segna) : segna(r);
  }

  function apriScaricato(rec, opts) {
    if (!rec) return { ok: false, error: 'Questo scaricamento non è più nell’elenco' };
    if (rec.state === 'pending') {
      return { ok: false, error: `Questo ${rec._piuFile ? 'file' : 'programma'} non è ancora sul computer. Rispondi prima all’avviso` };
    }
    // Guarda il disco PRIMA di tentare (vedi nota su fileExists): l'esito
    // dell'apertura non è affidabile su tutte le piattaforme.
    forgetExists(rec.savePath);
    if (!rec.savePath || !fileExists(rec.savePath)) {
      if (rec.state !== 'completed' && rec.state !== 'cancelled') return { ok: false, error: 'Questo file non è ancora arrivato tutto' };
      const sparito = (scaduto) => {
        // La voce è appena diventata «sparita»: le superfici aperte la attenuano senza ricaricare.
        broadcast('missing', rec);
        return { ok: false, missing: true, error: scaduto ? CERCATO_TROPPO_TEXT : MISSING_TEXT };
      };
      if (rec.state !== 'completed' || !rec.savePath) return sparito(false);
      return ritrova(rec).then((c) => (c === true ? apriScaricato(rec, opts) : sparito(c === 'scaduto')));
    }
    // Un testo o uno script si legge nel lettore (#3493): lì aprirlo non lo esegue, e la domanda non serve.
    if (!(opts && (opts.confirmed || opts.fuori))) {
      return nelLettore(rec, { prova: false }).then((si) => (si ? { ok: true, lettore: true } : apriScaricato(rec, { ...opts, fuori: true })));
    }
    // #588 — l'UNICA porta verso shell.openPath: aprire un programma è eseguirlo,
    // e qui non si passa senza una seconda risposta. Il gate sta nel main perché
    // le superfici che offrono "Apri file" sono tre (avviso, barra, pagina) e una
    // regola per porta sarebbe una porta dimenticata.
    if (rec.exe && !(opts && opts.confirmed) && chiedeConferma(cliccatoDi(rec), rec.siteUncertain, servitoDi(rec))) {
      let text = `«${rec.filename}» è un programma: aprirlo vuol dire eseguirlo.`;
      let title = 'Aprire un programma?';
      let parti = null;
      try {
        text = ESE().testoApri(rec.filename, rec.site, rec.siteUncertain, rec.servedBy);
        parti = ESE().partiApri(rec.filename, rec.site, rec.siteUncertain, rec.servedBy);
        title = ESE().titoloApri(rec.filename);
      } catch (_) {}
      contaProgramma(rec, 'conferma');
      return { ok: false, needsConfirm: true, exe: true, title, text, parti };
    }
    // Aperto col sì alla domanda di prima: un «no» non arriva fin qui (si chiude, o si apre la cartella).
    if (rec.exe && opts && opts.confirmed && chiedeConferma(cliccatoDi(rec), rec.siteUncertain, servitoDi(rec))) contaProgramma(rec, 'aperto');
    if (globalThis.SN_FOGLIO_LETTURA?.eFoglio(rec.savePath)) {
      return require('./fogli').apriDaiDownload(rec.savePath, scopeOf(rec)).then((si) => (si ? { ok: true } : fuoriDaiFogli(rec, opts)), () => fuoriDaiFogli(rec, opts));
    }
    if (!(opts && opts.colProgramma) && require('./documentiAperti').eDocumento(rec.savePath)) {
      return require('./documentiScaricati').apri(rec, scopeOf(rec)).then((r) => (r.ok ? r : { ok: false, error: r.frase }));
    }
    // Un video si apre nel lettore di Filo (#3491), nella sua finestra; se lì non si può, col programma del computer.
    if (!rec.exe && globalThis.SN_LETTORE_VIDEO?.eVideo(rec.savePath)) {
      return require('./lettoreVideo').apriScaricato(rec.savePath, scopeOf(rec)).catch(() => false).then((si) => (si ? { ok: true } : fuoriDaiFogli(rec, { win: opts && opts.win })));
    }
    return fuoriDaiFogli(rec, opts);
  }

  function fuoriDaiFogli(rec, opts) {
    // Un audio si apre nel lettore di Filo (#3492), anche la registrazione col solo microfono; una foto nel suo (#3489).
    const inScheda = (p) => {
      try { if (require('./lettoreAudio').apriFile(p, { incognito: !!scopeOf(rec) })) return true; } catch (_) {}
      return !!(opts && opts.inScheda && opts.inScheda(p));
    };
    const r = require('./archivi/daScaricamento').apriVoce(rec, { ...opts, inScheda }, provenienza(rec), (p) => (opts && opts.colProgramma ? require('./doppioClic').apriFuori(p) : electron().shell.openPath(p)));
    // Se nessun programma lo apre e dentro è testo, si legge nel lettore.
    return r && typeof r.then === 'function' ? r.then(async (x) => (x.ok || !(await nelLettore(rec)) ? x : { ok: true, lettore: true })) : r;
  }

  // Da dove è arrivato un file, per la domanda sui programmi che contiene: come per un programma scaricato da solo.
  const provenienza = (rec) => ({ id: String(rec.id), sito: cliccatoDi(rec), incerto: !!rec.siteUncertain, servito: servitoDi(rec) });

  // Cancellato un file, un altro può prenderne il nome da un altro sito: vale l'ultimo arrivato.
  function provenienzaDi(percorso, scope = '') {
    let ultimo = null;
    for (const rec of records.values()) {
      if (scopeOf(rec) !== scope || !rec.savePath || !stessoPercorso(rec.savePath, percorso)) continue;
      if (!ultimo || String(rec.startedAt || '') > String(ultimo.startedAt || '')) ultimo = rec;
    }
    return ultimo && provenienza(ultimo);
  }

  async function apriCartella(dir = downloadsDir()) {
    const msg = await electron().shell.openPath(dir);
    return msg ? { ok: false, error: 'Non è stato possibile aprire la cartella' } : { ok: true };
  }

  // Di un file che non è ancora intero si mostra il pezzo, o la cartella dove arriverà: non è «sparito».
  async function cartellaDelPezzo(rec) {
    const p = rec._quarantena ? '' : (rec._r && rec._r.pezzo) || '';
    try {
      if (p && fs.existsSync(p)) { electron().shell.showItemInFolder(p); return { ok: true }; }
      return await apriCartella(rec._quarantena || !rec.savePath ? undefined : path.dirname(rec.savePath));
    } catch (_) { return { ok: false, error: 'Non è stato possibile aprire la cartella' }; }
  }

  function openFolder(id, scope = '', opts = {}) {
    const rec = recordIn(id, scope);
    if (!rec) return { ok: false, error: 'Questo scaricamento non è più nell’elenco' };
    if (rec.attesa || rec.state === 'progressing' || rec.state === 'paused' || (rec._r && rec._r.pezzo)) return cartellaDelPezzo(rec);
    if (!rec.savePath) return { ok: false, missing: true, error: MISSING_TEXT };
    forgetExists(rec.savePath);
    const here = fileExists(rec.savePath);
    if (!here && rec.state === 'completed' && !opts.cercato) {
      return ritrova(rec).then((c) => openFolder(id, scope, { cercato: true, scaduto: c === 'scaduto' }));
    }
    if (!here) broadcast('missing', rec);
    try {
      if (here) { electron().shell.showItemInFolder(rec.savePath); return { ok: true }; }
      // Il file non c'è più ma la cartella spesso sì: aprirla è comunque il passo avanti che
      // l'utente cercava. Solo se manca anche quella non resta niente da aprire.
      const dir = path.dirname(rec.savePath);
      let dirThere = false;
      try { dirThere = fs.existsSync(dir); } catch (_) {}
      if (!dirThere) return { ok: false, missing: true, missingFolder: true, error: opts.scaduto ? CERCATO_TROPPO_TEXT : MISSING_FOLDER_TEXT };
      const r = electron().shell.openPath(dir);
      // ok:true + missing:true = «cartella aperta, ma il file dentro non c'è più»; `avviso` lo dice alle superfici.
      // Se la cartella c'è e il sistema non l'ha aperta è un'altra storia, e va detta com'è.
      const aperta = { ok: true, missing: true, avviso: `${opts.scaduto ? CERCATO_TROPPO_TEXT : 'Il file non c’è più'}: ho aperto la cartella dov’era` };
      const done = (msg) => (msg
        ? { ok: false, missing: true, error: 'Non è stato possibile aprire la cartella' }
        : aperta);
      if (r && typeof r.then === 'function') return r.then(done);
      return aperta;
    } catch (e) { return { ok: false, error: e?.message || 'apertura cartella fallita' }; }
  }

  return { openFile, openFolder, apriCartella, provenienzaDi };
};
module.exports.MISSING_TEXT = MISSING_TEXT;
