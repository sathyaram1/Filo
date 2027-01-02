// I canali dell'app File (#4486): solo pagine di Filo, mai un sito. Il lavoro sta in services/cartelle/.
// Prove: tests/file-app.spec.mjs.

'use strict';

const fsp = require('node:fs/promises');
const path = require('node:path');
const { soloFilo } = require('./origine');
const Posti = require('../cartelle/posti');
const Elenco = require('../cartelle/elenco');
const Anteprima = require('../cartelle/anteprima');
const Nomi = require('../cartelle/nomi');
const Apri = require('../cartelle/apri');
const Op = require('../cartelle/operazioni');
const { stessoPercorso } = require('../stessoPercorso');

const DETTAGLI_MS = 4000;
const lista = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x) : []);

async function dettagli(percorsi) {
  const out = { ok: true, file: 0, cartelle: 0, peso: 0, parziale: false };
  const fine = Date.now() + DETTAGLI_MS;
  const giu = async (p, cima) => {
    if (Date.now() > fine) { out.parziale = true; return; }
    const st = await fsp.lstat(p).catch(() => null);
    if (!st) { out.parziale = true; return; }
    if (!st.isDirectory()) { out.file += 1; out.peso += st.size; return; }
    if (!cima) out.cartelle += 1;
    const dentro = await fsp.readdir(p).catch(() => null);
    if (!dentro) { out.parziale = true; return; }
    for (let i = 0; i < dentro.length; i += 32) await Promise.all(dentro.slice(i, i + 32).map((n) => giu(path.join(p, n), false)));
  };
  const buoni = percorsi.map((x) => Elenco.risolvi(x)).filter((p) => p && !Posti.chiusa(p));
  for (const p of buoni) await giu(p, true);
  if (buoni.length === 1) {
    const st = await fsp.stat(buoni[0]).catch(() => null);
    if (st) Object.assign(out, { percorso: buoni[0], creato: Math.round(st.birthtimeMs || 0), cambiato: Math.round(st.mtimeMs) });
  }
  return out;
}

module.exports = function register(on, ctx) {
  const { MSG } = ctx;
  const incognito = (sender) => !!(sender && sender.win && sender.win._filoTabs && sender.win._filoTabs.incognito);
  const spingi = (sender, dati) => { try { if (!sender.wc.isDestroyed()) (sender.frame || sender.wc).send('filo:broadcast', dati); } catch (_) {} };

  on(MSG.CARTELLE_POSTI, soloFilo(async () => {
    const r = await Posti.posti();
    return { ok: true, ...r, sistema: process.platform };
  }));

  on(MSG.CARTELLE_ELENCO, soloFilo(async (msg) => {
    const r = await Elenco.elenca(msg.p, { nascosti: msg.nascosti === true, seguito: msg.seguito === true });
    return r.ok ? { ...r, g: Anteprima.gettone(r.p), casa: await dentroUnPosto(r.p) } : r;
  }));
  // Sul disco vero di chi guarda, o su una chiavetta: il menu e il cestino dicono cose diverse.
  const dentroUnPosto = async (p) => !(await Posti.dischi({ spazio: false })).some((d) => d.rimovibile && require('../dentroCartella').dentro(d.p, p));

  const seguite = new WeakSet();
  on(MSG.CARTELLE_GUARDA, soloFilo((msg, sender) => {
    const wc = sender && sender.wc;
    if (!wc) return { ok: false };
    if (msg.p === null) { Elenco.guarda(wc.id, undefined); return { ok: true }; }
    const p = msg.p ? Elenco.risolvi(msg.p) : '';
    if (p === null || (p && Posti.chiusa(p))) return { ok: false };
    Elenco.guarda(wc.id, p, (x) => { if (x.posti) Nomi.invecchia(); spingi(sender, { type: MSG.CARTELLE_CAMBIATA, ...x }); });
    if (!seguite.has(wc)) { seguite.add(wc); const id = wc.id; wc.once('destroyed', () => Elenco.guarda(id, undefined)); }
    // Su Mac leggere le cartelle prima di una richiesta aprirebbe le finestre dei permessi: la richiesta è questa.
    Nomi.prepara().catch(() => {});
    return { ok: true };
  }));

  const ricerche = new Map();
  on(MSG.CARTELLE_CERCA, soloFilo(async (msg, sender) => {
    const chi = (sender && sender.wc && sender.wc.id) || 0;
    const prima = ricerche.get(chi);
    if (prima) prima.abort();
    const c = new AbortController();
    ricerche.set(chi, c);
    try {
      const r = await Nomi.cerca(String(msg.parole || '').slice(0, 300), { qui: typeof msg.qui === 'string' ? msg.qui : '', segnale: c.signal, seguito: msg.seguito === true });
      if (c.signal.aborted) return { ok: false, superata: true };
      return { ok: true, ...r, voci: r.voci.map((v) => ({ ...v, g: Anteprima.gettone(v.cartella) })), sistema: process.platform };
    } finally { if (ricerche.get(chi) === c) ricerche.delete(chi); }
  }));

  on(MSG.CARTELLE_LEGGI, soloFilo(async (msg) => {
    const p = Elenco.risolvi(msg.p);
    if (!p) return { ok: false, motivo: 'assente' };
    try { return await Anteprima.leggi(p); } catch (_) { return { ok: false, motivo: 'illeggibile' }; }
  }));
  on(MSG.CARTELLE_DETTAGLI, soloFilo((msg) => dettagli(lista(msg.percorsi))));

  const APRE = {
    async apri(p, msg, sender) {
      const r = await Apri.file(p, sender.win, { confermato: msg.confermato === true });
      if (!r.conferma) { try { require('../accaduti').fileAperto({ percorso: p }, r, { incognito: incognito(sender) }); } catch (_) {} }
      return r;
    },
    async fuori(p, msg, sender) {
      const r = await Apri.file(p, sender.win, { fuori: true, confermato: msg.confermato === true });
      if (!r.conferma) { try { require('../accaduti').fileAperto({ percorso: p }, r, { incognito: incognito(sender) }); } catch (_) {} }
      return r;
    },
    esplora: (p) => Apri.esplora(p),
    scheda: (p, _m, sender) => ({ ok: Apri.vai(p, { win: sender.win, nuova: true }) }),
    async condividi(p, _m, sender) {
      let altro = null;
      const r = require('../condividi').condividiFile(p, { win: sender.win, mostra: () => { altro = require('../archivi/copiaFile').copiaFile([p]); } });
      if (r.esito === 'riquadro') return { ok: true };
      return (await altro) ? { ok: true, frase: 'Copiato: incollalo nel messaggio a chi vuoi.' } : { ok: false, frase: 'Il file non si è copiato: trascinalo dove serve.' };
    },
    async indicizza(p) {
      const s = await globalThis.SN_STORAGE.getSettings();
      const gia = (s.documenti && Array.isArray(s.documenti.cartelle)) ? s.documenti.cartelle : [];
      if (!gia.some((x) => stessoPercorso(String(x), p))) await globalThis.SN_STORAGE.updateSettings({ documenti: { ...(s.documenti || {}), cartelle: [...gia, p] } });
      require('../documentiIndice').inSottofondo();
      return { ok: true, frase: 'Da adesso Filo cerca anche nel testo di questa cartella.' };
    },
    async sfondo(p) {
      const st = await fsp.stat(p);
      const e = globalThis.SN_FILE_APP.estensione(p);
      if (st.size > 100 * 1024 * 1024) return { ok: false, frase: 'Questa foto è troppo grande per fare da sfondo.' };
      const tipo = { png: 'png', webp: 'webp' }[e] || 'jpeg';
      const r = await require('../sfondoHome').imposta(`data:image/${tipo};base64,${(await fsp.readFile(p)).toString('base64')}`);
      return r && r.ok ? { ok: true, frase: 'È lo sfondo della home.' } : r;
    },
  };
  on(MSG.CARTELLE_APRI, soloFilo(async (msg, sender) => {
    const f = Object.hasOwn(APRE, String(msg.cosa)) ? APRE[msg.cosa] : null;
    const p = Elenco.risolvi(msg.p);
    if (!f || !p) return { ok: false, frase: p === null ? Elenco.FRASI.rete : 'Questo file non c’è più.' };
    if (Posti.chiusa(p)) return { ok: false, frase: Elenco.FRASI[Posti.chiusa(p)] };
    try { return await f(p, msg, sender); } catch (e) { console.warn('[Filo] file:', msg.cosa, e && e.message); return { ok: false, frase: 'Non è riuscito: riprova.' }; }
  }));

  on(MSG.CARTELLE_TRASCINA, soloFilo(async (msg, sender) => {
    const files = lista(msg.percorsi).map((x) => Elenco.risolvi(x)).filter((p) => p && !Posti.chiusa(p));
    // Chiesto senza il tasto giù, startDrag chiude Filo (#589.1).
    if (!files.length || !sender.wc) return { ok: false };
    const icon = await require('../aiutoDocumenti').iconaDi(files[0]);
    if (!require('../permessiPagine').tastoGiu(sender.wc)) return { ok: false };
    try { sender.wc.startDrag({ file: files[0], ...(files.length > 1 ? { files } : {}), icon }); return { ok: true }; } catch (_) { return { ok: false }; }
  }));

  // «Taglia» vale finché negli appunti ci sono ancora quei file: una copia fatta dopo, anche altrove, lo scioglie.
  let tagliati = [];
  on(MSG.CARTELLE_APPUNTI, soloFilo(async (msg, sender) => {
    const files = lista(msg.percorsi).map((x) => Elenco.risolvi(x)).filter((p) => p && !Posti.chiusa(p));
    if (msg.cosa === 'copia' || msg.cosa === 'taglia') {
      if (!files.length) return { ok: false };
      const ok = await require('../archivi/copiaFile').copiaFile(files);
      tagliati = ok && msg.cosa === 'taglia' ? files : [];
      return ok ? { ok: true } : { ok: false, frase: 'I file non si sono copiati: riprova.' };
    }
    if (msg.cosa === 'ce') {
      const voci = await require('electron').clipboard.read().catch(() => []);
      return { ok: true, ci: voci.some((v) => v.types.some((t) => /uri-list|gnome-copied-files|CF_HDROP|FileNameW|file-url|^Files$/i.test(String(t)))) };
    }
    if (msg.cosa === 'incolla') {
      if (!sender.wc) return { ok: false };
      sender.wc.paste();
      return { ok: true };
    }
    return { ok: false };
  }));

  const FA = {
    async metti(msg, sender) {
      const percorsi = lista(msg.percorsi);
      const taglio = msg.incolla === true && percorsi.length === tagliati.length && percorsi.every((p) => tagliati.some((q) => stessoPercorso(p, q)));
      const modo = msg.incolla === true ? (taglio ? 'sposta' : 'copia') : ['sposta', 'copia'].includes(msg.modo) ? msg.modo : '';
      const r = await Op.metti(percorsi, msg.dove, { modo, avanza: (x) => spingi(sender, { type: MSG.CARTELLE_AVANZA, ...x }) });
      if (taglio && r.ok) tagliati = [];
      return r;
    },
    crea: (msg) => Op.crea(msg.dove, msg.nome),
    rinomina: (msg) => Op.rinomina(msg.p, msg.nome),
    cestino: (msg) => Op.cestina(lista(msg.percorsi)),
    perSempre: (msg) => Op.perSempre(lista(msg.percorsi)),
    ruota: (msg) => Op.ruota(lista(msg.percorsi), msg.giri === -1 ? -1 : 1),
    sostituisci: (msg) => Op.sostituisci(msg.coppie),
  };
  on(MSG.CARTELLE_FAI, soloFilo(async (msg, sender) => {
    const f = Object.hasOwn(FA, String(msg.cosa)) ? FA[msg.cosa] : null;
    if (!f) return { ok: false };
    try { return await f(msg, sender); } catch (e) { console.warn('[Filo] file:', msg.cosa, e && (e.code || e.message)); return { ok: false, frase: 'Non è riuscito: i file sono dove erano. Riprova.' }; }
  }));
  on(MSG.CARTELLE_FERMA, soloFilo((msg) => ({ ok: Op.ferma(msg.id) })));
  on(MSG.CARTELLE_ESPELLI, soloFilo(async (msg) => {
    const p = Elenco.risolvi(msg.p);
    if (!p) return { ok: false };
    const n = Op.inCorsoSu(p).length;
    if (n) return { ok: false, frase: 'Non ancora: sta finendo una copia su questo disco.' };
    for (const id of [...Elenco.sulDisco(p)]) Elenco.guarda(id, undefined);
    return Posti.espelli(p);
  }));
};
