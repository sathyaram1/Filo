// La pagina di un archivio o di un file che Filo non mostra (#3496). Solo da filo://contenuto/, e solo sui file che
// Filo le ha dato (archivi/registro.js): un percorso scritto dalla pagina non vale niente.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const R = require('../archivi/registro');
const Contenuto = require('../archivi/contenuto');
const Estrazione = require('../archivi/estrazione');
const Testi = require('../archivi/testi');
const { daFilo } = require('./origine');

const vietato = { ok: false, code: 'forbidden', error: 'forbidden' };
const perso = { ok: false, motivo: 'ignoto', frase: 'Questo file non è più aperto in Filo: riaprilo da dove l\'avevi preso.' };

const nomiValidi = (x) => (Array.isArray(x) ? x.filter((n) => typeof n === 'string' && n).slice(0, 100000) : null);
// Le domande a cui l'utente ha detto sì: una domanda nuova si fa lo stesso.
const domandeFatte = (x) => (Array.isArray(x) ? x.filter((n) => ['grande', 'programma', 'programmi', 'fuori'].includes(n)) : []);

module.exports = function registra(on, ctx) {
  const { MSG, winOf } = ctx;
  const ambito = (s) => require('../downloads').scopeOfWindow(s && s.win);

  // Ogni messaggio porta l'id del suo file; il resto lo decide `fai`.
  const con = (fai) => async (msg, sender, origin) => {
    if (!daFilo(origin, sender) || !/^filo:\/\/contenuto\//i.test(String(origin || ''))) return vietato;
    const v = await R.voce(msg && msg.id, ambito(sender));
    if (!v) return perso;
    try { return await fai(v, msg, sender); } catch (e) {
      console.warn('[Filo] contenuto:', e && e.message);
      return { ok: false, motivo: 'altro', frase: 'Qualcosa è andato storto con questo file. Riprova.' };
    }
  };

  on(MSG.CONTENUTO_STATO, con(async (v, msg, s) => ({
    ...(await Contenuto.stato(v, { password: typeof msg.password === 'string' ? msg.password : undefined })),
    cartelle: (await R.cartelleScelte(ambito(s))).map((p) => ({ nome: path.basename(p) || p, percorso: p })),
  })));
  on(MSG.CONTENUTO_APRI, con((v, msg, s) => Contenuto.apriVoce(v, String(msg.nome || ''), winOf(s), { programma: msg.programma === true, daFilo: msg.daFilo === true, confermato: domandeFatte(msg.confermato) })));
  on(MSG.CONTENUTO_APRI_COSI, con((v, msg) => Contenuto.apriCosi(v, { daFilo: msg.daFilo === true, confermato: domandeFatte(msg.confermato) })));

  on(MSG.CONTENUTO_ESTRAI, con(async (v, msg, s) => {
    let dove = null;
    let quale = null;
    if (msg.scegli === true) {
      const win = winOf(s);
      const r = await require('electron').dialog.showOpenDialog(win || undefined, {
        title: 'Estrai in…', buttonLabel: 'Estrai qui', defaultPath: path.dirname(R.radice(v).percorso), properties: ['openDirectory', 'createDirectory'],
      });
      if (!r || r.canceled || !r.filePaths[0]) return { ok: false, motivo: 'annullato' };
      dove = r.filePaths[0];
      await R.ricordaCartella(dove, ambito(s));
      quale = 0;
    } else if (Number.isInteger(msg.dove)) {
      quale = msg.dove;
      dove = (await R.cartelleScelte(ambito(s)))[msg.dove];
      if (!dove || !fs.existsSync(dove)) return { ok: false, motivo: 'assente', frase: 'Quella cartella non c\'è più: scegline un\'altra con «Estrai in…».' };
    }
    const confermato = domandeFatte(msg.confermato);
    const conDove = (r) => (r.chiede && quale != null ? { ...r, dove: quale } : r);
    let archivio = v;
    let nomi = nomiValidi(msg.nomi);
    // Un file trovato dalla ricerca dentro un archivio dell'archivio: si estrae da lì.
    if (nomi && nomi.length === 1 && nomi[0].includes(Testi.DENTRO)) {
      const x = await Contenuto.scendi(v, nomi[0], { confermato });
      if (!x.ok) return conDove(x);
      archivio = x.v;
      nomi = [x.nome];
    }
    const r = await Estrazione.estrai(archivio, { nomi, dove, confermato });
    if (r.ok && archivio !== v) { v.ultima = archivio.ultima; R.salva(); }
    return conDove(r);
  }));
  on(MSG.CONTENUTO_FERMA, con(async (v) => { if (v.lavoro) v.lavoro.ferma(); return { ok: true }; }));
  on(MSG.CONTENUTO_ANNULLA, con((v, msg) => Estrazione.annulla(v, String(msg.gettone || ''))));
  on(MSG.CONTENUTO_AVANZA, con(async (v) => ({
    ok: true, lavoro: v.lavoro ? { fatti: v.lavoro.fatti, totale: v.lavoro.totale } : null, ...(await Contenuto.lettura(v, { comincia: false })),
  })));

  // Le copie che escono da Filo: scrivibili, col nome giusto, in una cartella di appoggio.
  async function copie(v0, msg, perCosa) {
    let v = v0;
    let nomi = nomiValidi(msg.nomi) || [];
    const confermato = domandeFatte(msg.confermato);
    if (!nomi.length) return { ok: false, motivo: 'vuoto' };
    if (nomi.length === 1 && nomi[0].includes(Testi.DENTRO)) {
      const x = await Contenuto.scendi(v, nomi[0], { confermato });
      if (!x.ok) return x;
      v = x.v;
      nomi = [x.nome];
    }
    const e = await Contenuto.elencoDi(v);
    if (!e.ok) return { ...e, frase: e.frase || Contenuto.frase(e) };
    const voci = Estrazione.scelte(e.voci, nomi).filter((x) => !x.cartella);
    const d = Contenuto.domandaProgrammi(v, voci.map((x) => x.nome));
    if (d) return { ok: false, motivo: 'programma', frase: `«${d.nome}» è un programma: per ${perCosa} usa «Estrai», che ti dice prima da dove arriva.` };
    const no = await Contenuto.contiCopia(v, voci, { confermato });
    if (no) return no;
    const dir = R.nuovaCopia(v, { senzaScheda: true });
    const r = await Estrazione.estraiIn(v, e, { nomi, dove: dir, togli: Estrazione.sopraDi(nomi) });
    if (!r.ok) return r;
    if (r.mancano.length) return { ok: false, motivo: 'rovinato', frase: `«${r.mancano[0].split('/').pop()}» è rovinato dentro l'archivio: Filo non riesce a leggerlo.` };
    const percorsi = (await fs.promises.readdir(dir)).map((n) => path.join(dir, n));
    if (!percorsi.length) return { ok: false, motivo: 'vuoto', frase: 'Dentro ci sono solo collegamenti ad altri file: non c\'è niente da portare fuori.' };
    return { ok: true, percorsi, cambiati: r.cambiati, collegamenti: r.collegamenti };
  }
  on(MSG.CONTENUTO_PREPARA, con(async (v, msg) => {
    const r = msg.intero === true ? { ok: true, percorsi: [v.percorso], cambiati: [], collegamenti: [] } : await copie(v, msg, 'trascinarlo fuori');
    if (!r.ok) return r;
    v.pronti = { gettone: randomUUID(), percorsi: r.percorsi };
    return { ok: true, gettone: v.pronti.gettone, cambiati: r.cambiati, collegamenti: r.collegamenti };
  }));
  on(MSG.CONTENUTO_TRASCINA, con(async (v, msg, s) => {
    const p = v.pronti;
    if (!p || p.gettone !== msg.gettone || !s || !s.wc || s.wc.isDestroyed()) return { ok: false, motivo: 'scaduto' };
    const icon = await require('../aiutoDocumenti').iconaDi(p.percorsi[0]);
    // Senza il tasto giù startDrag chiude Filo: chi l'ha già lasciato ritrova il file pronto e lo riprende.
    if (!require('../permessiPagine').tastoGiu(s.wc)) return { ok: false, motivo: 'lasciato' };
    s.wc.startDrag({ file: p.percorsi[0], ...(p.percorsi.length > 1 ? { files: p.percorsi } : {}), icon });
    return { ok: true };
  }));
  on(MSG.CONTENUTO_COPIA, con(async (v, msg) => {
    const r = await copie(v, msg, 'copiarlo');
    if (!r.ok) return r;
    return (await require('../archivi/copiaFile').copiaFile(r.percorsi)) ? { ok: true, quanti: r.percorsi.length, cambiati: r.cambiati, collegamenti: r.collegamenti }
      : { ok: false, motivo: 'altro', frase: 'Il computer non ha accettato i file negli appunti: trascinali, oppure usa «Estrai».' };
  }));

  on(MSG.CONTENUTO_CERCA, con(async (v, msg) => {
    const l = await Contenuto.lettura(v);
    return { ok: true, file: Testi.cerca(v.id, String(msg.testo || '').slice(0, 500)), ...l };
  }));
  // Ciò che l'Aiuto legge di questo file: l'archivio coi suoi testi, o l'inizio leggibile di un file sconosciuto.
  on(MSG.CONTENUTO_TESTI, con(async (v, msg) => {
    if (v.elenco) {
      const { perche } = await Contenuto.lettura(v);
      return { ok: true, ...Testi.perIlModello(v.id, v.elenco.voci, Math.min(1e6, Math.max(10000, Number(msg.max) || 0)), { perche }) };
    }
    const a = await Contenuto.assaggio(v).catch(() => null);
    return { ok: true, testo: a ? `Primi byte: ${a.firma}\nScritte leggibili all'inizio: ${a.scritte || '(nessuna)'}` : '', letti: 0, totale: 0, finito: true };
  }));
  on(MSG.CONTENUTO_POSTO, con(async (v, msg) => {
    const p = msg.posto && typeof msg.posto === 'object' ? msg.posto : {};
    v.posto = { aperte: (nomiValidi(p.aperte) || []).slice(0, 2000), scorri: Number(p.scorri) || 0, ordine: String(p.ordine || '').slice(0, 20), verso: p.verso === -1 ? -1 : 1, visto: String(p.visto || '').slice(0, 4000) };
    R.salva();
    return { ok: true };
  }));
  on(MSG.CONTENUTO_MOSTRA, con(async (v, msg, sender) => {
    const p = msg.estratto === true && v.ultima ? v.ultima.radice : R.radice(v).percorso;
    if (!fs.existsSync(p)) return { ok: false, frase: 'Non è più lì: forse è stato spostato o cancellato.' };
    await require('../cartelle/apri').mostra(p, sender && sender.win);
    return { ok: true };
  }));
};
