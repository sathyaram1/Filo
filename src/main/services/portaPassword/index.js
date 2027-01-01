// «Porta qui le password di Chrome» (#4261): una scheda sola chiede il sì, mostra i passi e dà il conto. Il sì è un clic
// su quella scheda, che né una pagina né il modello possono premere; fuori di qui escono solo l'esito e i numeri.
// Regole: patterns/i-segreti-salvati-escono-solo-nel-campo-scelto.md; prove: tests/unit/portaPassword*.test.mjs.
'use strict';

const path = require('node:path');
const { cassaforte } = require('../cassaforte');
const Browser = require('./browser');
const Raccolta = require('./raccolta');
const Chrome = require('./chromePagina');
const LavoroFuori = require('../altreApp/lavoroFuori');

const CSV = globalThis.SN_CSV_PASSWORD;
const CHIAVE = 'porta-password';
// Nella strada guidata i passi li fa l'utente: più tempo che per una conferma sola.
const GUIDATA_MS = 10 * 60 * 1000;
// Premuta l'esportazione, Chrome può consegnare il file anche dopo un «Annulla»: per un po' si svuota la cartella di Filo.
const STRASCICO_MS = 2 * 60 * 1000;

const electron = () => require('electron');
const impostazioni = async () => { try { return (await globalThis.SN_STORAGE.getSettings()) || {}; } catch (_) { return {}; } };
const attesa = (ms) => new Promise((r) => { const t = setTimeout(r, ms); if (t.unref) t.unref(); });

let unica = null;
function raccolta() {
  if (!unica) {
    const { variabileDiProva } = require('../../variabiliDiProva');
    const dati = variabileDiProva('FILO_USER_DATA') || electron().app.getPath('userData');
    const { cartellaDiSerie } = require('../documentiIndice');
    unica = Raccolta.crea({ cartella: () => path.join(dati, CHIAVE), cartelle: () => ['download', 'scrivania', 'documenti'].map(cartellaDiSerie) });
  }
  return unica;
}

const quante = (n, una, tante) => `${n} ${n === 1 ? una : tante}`;
// Un percorso si accorcia al nome: la scheda è stretta, e l'intero sta nell'hover.
const nomiDei = (l) => l.map((f) => path.basename(f)).join(', ');

function parti(t) {
  const motivi = [
    t.senzaSito ? `${t.senzaSito} senza un sito web` : '', t.senzaPassword ? `${t.senzaPassword} senza password` : '',
    t.altre ? `${t.altre} che non si possono salvare` : '',
  ].filter(Boolean).join(', ');
  const illeggibili = t.senzaSito + t.senzaPassword + t.altre;
  return [
    t.nuove.length ? { testo: `${quante(t.nuove.length, 'password portata', 'password portate')} qui.`, quali: 'nuove' } : null,
    t.uguali.length ? { testo: `${quante(t.uguali.length, 'c’era', 'c’erano')} già.`, quali: 'uguali' } : null,
    t.diverse.length ? { testo: `${quante(t.diverse.length, 'diversa: ho tenuto quella', 'diverse: ho tenuto quelle')} di Filo.`, quali: 'diverse' } : null,
    illeggibili ? { testo: `${quante(illeggibili, 'non leggibile', 'non leggibili')}.`, titolo: motivi } : null,
  ].filter(Boolean);
}

// `chi`: il browser, col nome del profilo se ne ha più d'uno.
const ERRORI = {
  rifiutata: (chi) => `Non hai confermato, quindi ${chi} non ha dato le password.`,
  chiuso: (chi) => `${chi} si è chiuso prima di finire.`,
  vietato: (chi) => `Su questo computer ${chi} non permette di esportare le password.`,
  vuoto: (chi) => `In ${chi} non ci sono password.`,
  // Il tasto manca anche dove chi gestisce il computer l'ha tolto: «non ci sono» non si può dire.
  senzaTasto: (chi) => `In ${chi} non trovo password da esportare.`,
  tempo: (chi) => `Ho aspettato qualche minuto e da ${chi} non è arrivato niente.`,
};
const SENZA_RIPROVA = new Set(['vietato']);
const NESSUN_FILE = 'Nessun file è rimasto.';

let corrente = null;
let ultimo = null;
let strascico = null;

class Giro {
  constructor({ win, browser, scheda }) {
    this.win = win;
    this.browser = browser;
    this.scheda = scheda;
    this.ac = new AbortController();
    this.promessa = new Promise((r) => { this.risolvi = r; });
    this.scelte = browser.flatMap((b, i) => Browser.profiliDi(b).map((p) => ({ b, p, si: i === 0 && p.ultimo })));
    this.tot = { nuove: [], uguali: [], diverse: [], senzaSito: 0, senzaPassword: 0, altre: 0, giri: [] };
    // I file che l'utente aveva già prima del sì: si importano e restano dove sono.
    this.tenuti = [];
  }

  // Con più profili ogni frase dice di quale parla.
  chi(b, p) {
    return p.nome && this.scelte.filter((x) => x.b === b).length > 1 ? `${b.nome} (${p.nome})` : b.nome;
  }

  mostra(stato) {
    this.fase = stato.fase;
    this.scheda.mostra(stato);
  }

  async domanda() {
    const s = await impostazioni();
    const P = globalThis.SN_APP_PERMESSE;
    this.automatico = (b) => (process.platform === 'win32' || b.automatico === true) && b.stessa
      && !(P && ['mai', 'guarda'].includes(P.statoDi(s, b.nome)));
    this._domanda();
  }

  _domanda() {
    const scelti = this.scelte.filter((x) => x.si);
    const primi = scelti.length ? scelti : this.scelte.slice(0, 1);
    const nomi = [...new Set(primi.map((x) => x.b.nome))].join(' e ');
    const auto = primi.every((x) => this.automatico(x.b));
    const ogni = scelti.length > 1 ? ', una volta per ogni profilo' : '';
    const conferma = process.platform === 'darwin' ? `Il Mac ti chiederà la password con cui accedi al computer${ogni}: è normale.`
      : process.platform === 'win32' || auto ? `Windows ti chiederà di confermare con PIN, impronta o password${ogni}: è normale.` : '';
    const diversi = this.browser.length > 1;
    this.mostra({
      fase: 'domanda',
      righe: [
        auto ? `Apro ${nomi}, gli faccio esportare le password, le prendo ed elimino il file.`
          : `Apro ${nomi}: lì esporti le password con un tasto, poi le prendo ed elimino il file.`,
        conferma,
      ].filter(Boolean),
      coda: `In ${nomi} non cambia niente.`,
      scelte: this.scelte.length > 1 ? this.scelte.map((x) => ({
        testo: diversi ? [x.b.nome, x.p.nome].filter(Boolean).join(', ') : x.p.nome, scelta: x.si,
      })) : [],
      pronta: scelti.length > 0,
    });
  }

  // I gesti che arrivano dalla scheda: solo questi, e solo nella fase che li mostra.
  gesto(g) {
    const f = this.fase;
    if (g.fai === 'scelta' && f === 'domanda') {
      const x = this.scelte[g.i];
      if (x) { x.si = !x.si; this._domanda(); }
    } else if (g.fai === 'si' && f === 'domanda') {
      const l = this.scelte.filter((x) => x.si);
      if (l.length) this.parti(l);
    } else if (g.fai === 'no' && (f === 'domanda' || f === 'esito' || f === 'errore')) this.chiudi();
    else if (g.fai === 'no' && f === 'corso') this.ferma();
    else if (g.fai === 'riprova' && (f === 'errore' || f === 'esito') && this.daRifare) {
      // Con più profili si torna a scegliere: quello vuoto non va riprovato alla cieca.
      if (f === 'errore' && this.scelte.length > 1) this._domanda(); else this.parti(this.daRifare);
    } else if (g.fai === 'riapri' && f === 'corso' && this.guida) this._riapri();
    else if (g.fai === 'scegli' && f === 'corso' && this.guida) this._scegliFile();
    else if (g.fai === 'file' && f === 'corso' && this.guida) this._preso(g.file);
    else if (g.fai === 'quali' && f === 'esito' && ['nuove', 'uguali', 'diverse'].includes(g.quali)) this.scheda.apriElenco(g.quali);
    else if (g.fai === 'indietro' && f === 'esito' && this.tot.giri.length) this.indietro();
    else if (g.fai === 'cestina' && f === 'esito' && this.tenuti.length) this._cestina();
  }

  ferma() {
    this.fermato = true;
    this.ac.abort();
  }

  chiudi() {
    this.ac.abort();
    this.risolvi(this.fase === 'errore' ? 'non riuscita' : 'annullata');
    this.scheda.chiudi();
    if (corrente === this) corrente = null;
  }

  passo(testo, altro = {}) {
    if (this.fermato) return;
    this.mostra({ fase: 'corso', passo: testo, ...altro });
    if (this.striscia) this.striscia({ testo: this.diStriscia });
    this.diStriscia = altro.breve || testo;
    this.striscia = LavoroFuori.inizia(CHIAVE, { testo: this.diStriscia });
  }

  async parti(scelte) {
    // Subito, non al primo passo: un doppio clic sul sì partirebbe due volte.
    this.fase = 'corso';
    if (strascico) strascico.ferma();
    this.ac = new AbortController();
    this.fermato = false;
    this.daRifare = null;
    const turno = LavoroFuori.turno(CHIAVE, { nuovo: true, ferma: () => this.ferma() });
    this.guasti = [];
    try {
      for (const x of scelte) {
        const r = await this._profilo(x);
        if (this.fermato || r === 'fermato') break;
        if (r === true) continue;
        this.guasti.push({ testo: r.testo || ERRORI[r.esito](this.chi(x.b, x.p)) });
        if (!SENZA_RIPROVA.has(r.esito)) this.daRifare = [...(this.daRifare || []), x];
      }
    } catch (e) {
      console.warn('[Filo] password da un altro browser:', e && e.code || 'guasto');
      this.guasti.push({ testo: 'Qualcosa si è interrotto a metà.' });
      this.daRifare = scelte;
    }
    if (this.striscia) { this.striscia(); this.striscia = null; }
    turno.fine();
    LavoroFuori.basta(CHIAVE);
    if (this.prestito) { this.prestito.restituisci(); this.prestito = null; }
    this._fine();
  }

  _fine() {
    const fatte = this.tot.nuove.length + this.tot.uguali.length + this.tot.diverse.length > 0;
    if (this.chiusa) return;
    if (this.fermato && !fatte) { this.chiudi(); return; }
    this.scheda.davanti();
    if (fatte) {
      ultimo = { nuove: [...this.tot.nuove], uguali: [...this.tot.uguali], diverse: [...this.tot.diverse] };
      this._esito();
      this.risolvi('fatta');
    } else if (this.guasti.length) {
      this.mostra({ fase: 'errore', parti: [...this.guasti, ...this._delFile(NESSUN_FILE)], riprova: !!this.daRifare });
      if (!this.daRifare) this.risolvi('non riuscita');
    } else this.chiudi();
  }

  _esito(altro = []) {
    this.mostra({
      fase: 'esito', parti: [...parti(this.tot), ...(altro.length ? altro : this._delFile('Il file è stato eliminato.')), ...this.guasti],
      indietro: this.tot.giri.length > 0, riprova: !!this.daRifare, cestina: this.tenuti.length > 0,
    });
  }

  // Che fine hanno fatto i file, o `se` nessuno è rimasto.
  _delFile(se) {
    const restati = this.restati || [];
    const l = [
      restati.length ? { testo: `Il file non si lascia eliminare: ${nomiDei(restati)}. Ci riprovo al prossimo avvio.`, titolo: restati.join('\n') } : null,
      this.tenuti.length ? { testo: `Ho lasciato ${nomiDei(this.tenuti)} dov’era: dentro le password sono in chiaro.`, titolo: this.tenuti.join('\n') } : null,
    ].filter(Boolean);
    return l.length ? l : [{ testo: se }];
  }

  async _cestina() {
    const l = this.tenuti;
    this.tenuti = [];
    for (const f of l) { try { await require('../cestino').cestina(f); } catch (_) { this.tenuti.push(f); } }
    if (this.chiusa || this.fase !== 'esito' || this.annullata) return;
    this._esito([{ testo: this.tenuti.length ? `Non sono riuscito a spostare ${nomiDei(this.tenuti)} nel cestino: cancellalo tu, dentro le password sono in chiaro.` : `${nomiDei(l)} è nel cestino.`, titolo: l.join('\n') }]);
  }

  async _componente() {
    if (this.prestito) return this.prestito;
    const AltreApp = require('../altreApp');
    const togli = AltreApp.suCambio((s) => {
      if (this.fermato || s.fase === 'pronto' || !(s.totali > 0)) return;
      const mb = (n) => Math.round(n / 1048576);
      this.mostra({ fase: 'corso', passo: `Mi preparo: ${mb(s.ricevuti)} di ${mb(s.totali)} MB` });
    });
    this.mostra({ fase: 'corso', passo: 'Mi preparo' });
    try { this.prestito = await AltreApp.prestito({ segnale: this.ac.signal }); } finally { togli(); }
    return this.prestito;
  }

  // → true se le password di quel profilo sono dentro, { esito } o { testo } se no.
  async _profilo({ b, p }) {
    const altre = [Browser.scaricamentiDi(b, p.cartella)];
    const chi = this.chi(b, p);
    let premuto = false;
    let c = null;
    if (this.automatico(b)) {
      c = await this._componente();
      if (this.fermato) return 'fermato';
    }
    const r = await raccolta().apri({ altre });
    const fine = new AbortController();
    const via = () => fine.abort();
    this.ac.signal.addEventListener('abort', via);
    let arrivato = null;
    const file = r.aspetta(fine.signal).then((f) => { arrivato = f; return f; });
    try {
      let esito = { esito: 'guidata', daLanciare: true };
      if (c && c.ok) {
        esito = await Chrome.esporta({
          driver: c.driver, browser: b, lancia: () => Browser.lancia(b, p.cartella), salvaIn: r.privato, arrivato: () => !!arrivato, segnale: fine.signal,
          passo: (x) => this.passo(x === 'apro' ? `Apro ${chi}` : `Conferma nella finestra di Windows${chi === b.nome ? '' : `: ${chi}`}`), tempi: b.tempi,
        });
        premuto = esito.premuto;
      }
      let preso = null;
      if (esito.esito === 'fatto') preso = await file;
      else if (esito.esito === 'guidata') preso = await this._guidata({ b, p, file, esito });
      if (this.fermato) return 'fermato';
      if (!preso) return { esito: esito.esito === 'guidata' ? 'tempo' : esito.esito };
      fine.abort();
      const nato = await r.nato(preso.file);
      if (!nato && !this.tenuti.includes(preso.file)) this.tenuti.push(preso.file);
      const detto = this._importa(chi, preso);
      this._restati(await r.spazza(nato ? [preso.file] : []));
      premuto = false;
      return detto;
    } finally {
      this.guida = null;
      fine.abort();
      this.ac.signal.removeEventListener('abort', via);
      this._restati(await r.spazza());
      await r.chiudi({ restati: this.restati });
      if (premuto) seguiStrascico();
    }
  }

  _restati(l) {
    this.restati = [...new Set([...(this.restati || []), ...l])];
  }

  _importa(chi, { testo }) {
    const l = CSV.leggi(testo);
    if (!l.ok) return { testo: `Il file di ${chi} non si legge.` };
    this.passo(`Importo ${quante(l.voci.length, 'password', 'password')}`);
    if (!l.voci.length && !l.scartate.senzaSito && !l.scartate.senzaPassword) return { esito: 'vuoto' };
    const r = cassaforte().porta(l.voci, { da: chi });
    if (!r.ok) return { testo: r.error || 'Non sono riuscito a salvarle.' };
    // Una voce entrata da un profilo può averne una diversa nell'altro: conta in tutti e due i numeri.
    const contata = (k, id) => this.tot[k].includes(id);
    for (const id of r.nuove) if (!contata('nuove', id)) this.tot.nuove.push(id);
    for (const id of r.diverse) if (!contata('diverse', id)) this.tot.diverse.push(id);
    for (const id of r.uguali) if (!['nuove', 'uguali', 'diverse'].some((k) => contata(k, id))) this.tot.uguali.push(id);
    this.tot.senzaSito += l.scartate.senzaSito;
    this.tot.senzaPassword += l.scartate.senzaPassword;
    this.tot.altre += r.scartate;
    if (r.giro.length) this.tot.giri.unshift(r.giro);
    return true;
  }

  // Filo apre la pagina e dice cosa premere; il file lo riconosce da sé. → { file, testo } o null allo scadere.
  async _guidata({ b, p, file, esito }) {
    let scelto = null;
    const aMano = new Promise((r) => { scelto = r; });
    this.guida = {
      b, p, scelto, sullaPagina: !!esito.sullaPagina, premuto: esito.premuto,
      avviso: esito.senzaTasto ? `Se “${b.tasto}” non c’è, ${this.chi(b, p)} non ha password da esportare o questo computer non lo permette.` : '',
    };
    await this._apriGuidata(!!esito.daLanciare);
    return Promise.race([file, aMano, attesa(GUIDATA_MS).then(() => null)]);
  }

  // Il secondo clic di un doppio clic non apre un'altra finestra.
  _riapri() {
    const g = this.guida;
    if (g.apre) return;
    g.apre = true;
    this._apriGuidata(true).catch(() => {}).then(() => attesa(1000)).then(() => { g.apre = false; });
  }

  async _apriGuidata(apri) {
    const { b, p, premuto } = this.guida;
    const mac = process.platform === 'darwin';
    if (apri) {
      this.guida.sullaPagina = false;
      if (!await Browser.lancia(b, p.cartella)) { this._guida(`Non riesco ad aprire ${b.nome}: aprilo tu.`); return; }
      // La finestra appena chiesta deve esserci, prima di mandarle l'indirizzo.
      if (mac) { await attesa(1500); this.guida.sullaPagina = Browser.apriPagina(b); }
    }
    if (!this.guida) return;
    if (!this.guida.sullaPagina && !premuto) { try { await electron().clipboard.writeText(b.pagina); } catch (_) {} }
    this._guida('');
  }

  _guida(nota) {
    if (!this.guida || this.fermato) return;
    const { b, p, premuto, sullaPagina, avviso } = this.guida;
    const premi = b.come || `premi “${b.tasto}”`;
    const chi = this.chi(b, p);
    const testo = premuto ? `Salva il file che ${chi} ti propone: il resto lo faccio io.`
      : sullaPagina ? `In ${chi} ${premi} e salva: il resto lo faccio io.`
        : `In ${chi} incolla l’indirizzo che ho già copiato e premi Invio. Poi ${premi} e salva: il resto lo faccio io.`;
    this.passo(testo, { guida: true, nota: nota || avviso, breve: premuto ? 'Salva il file' : sullaPagina ? `Premi “${b.tasto}” e salva` : `Incolla l’indirizzo, Invio, poi “${b.tasto}”` });
  }

  async _scegliFile() {
    const g = this.guida;
    if (g.sceglie) return;
    g.sceglie = true;
    const r = await electron().dialog.showOpenDialog(this.win, { title: 'Il file con le password', properties: ['openFile'], filters: [{ name: 'CSV', extensions: ['csv'] }] }).catch(() => null);
    g.sceglie = false;
    const f = r && !r.canceled && r.filePaths && r.filePaths[0];
    if (f) await this._preso(f);
  }

  async _preso(file) {
    const { testo, no } = typeof file === 'string' && path.isAbsolute(file) && /\.csv$/i.test(file) ? await raccolta().leggiScelto(file) : {};
    if (!this.guida) return;
    if (!testo) { this._guida(no || `In quel file non trovo le password esportate da ${this.guida.b.nome}.`); return; }
    this.guida.scelto({ file, testo });
  }

  indietro() {
    let tolte = 0; let tenute = 0;
    for (const g of this.tot.giri) {
      const r = cassaforte().annullaPorta(g);
      if (!r.ok) { this.mostra({ fase: 'errore', parti: [{ testo: r.error || 'Non ci sono riuscito. Riprova.' }], riprova: false }); return; }
      tolte += r.tolte; tenute += r.tenute;
    }
    this.tot.giri = [];
    this.annullata = true;
    ultimo = null;
    this.mostra({
      fase: 'esito', indietro: false, riprova: false,
      parti: [{ testo: `Importazione annullata: ${quante(tolte, 'password tolta', 'password tolte')}.` },
        tenute ? { testo: `${quante(tenute, 'è rimasta, perché l’hai cambiata', 'sono rimaste, perché le hai cambiate')}.` } : null].filter(Boolean),
    });
  }
}

function seguiStrascico() {
  let vivo = true;
  strascico = { ferma: () => { vivo = false; } };
  (async () => {
    for (const fino = Date.now() + STRASCICO_MS; vivo && Date.now() < fino;) {
      await attesa(1000);
      if (vivo) await raccolta().svuota();
    }
  })().catch(() => {});
}

/** Il browser da nominare dove si propone: { nome } se ce n'è uno da cui prendere, null se no. */
function offerta() {
  const l = Browser.installatiOra();
  if (!l.length) return null;
  return { nome: l.length === 1 ? l[0].nome : '', testo: l.length === 1 ? `Porta qui le password di ${l[0].nome}` : 'Porta qui le password dal tuo altro browser' };
}

/** Vale la pena proporlo: c'è da dove prenderle, c'è dove metterle e Filo non ne ha ancora nessuna. */
const daProporre = () => !!offerta() && cassaforte().stato().disponibile && !cassaforte().lista('accessi').length;

/**
 * Apre la scheda nella finestra data. → 'fatta' | 'annullata' | 'non riuscita' | 'nessuno' (nessun browser) | 'incognito'.
 * Un giro alla volta: chiesta di nuovo, torna in vista quella aperta.
 */
async function apri(win) {
  const w = require('../../propostaEmail').finestraConLaBarra(win);
  if (!w) return 'non riuscita';
  if (corrente) { corrente.scheda.richiama(); return corrente.promessa; }
  if (w._filoIncognito) return 'incognito';
  const browser = Browser.installati();
  if (!browser.length) return 'nessuno';
  const g = new Giro({ win: w, browser, scheda: null });
  corrente = g;
  g.scheda = require('../../schedaPortaPassword').apri(w, {
    gesto: (x) => g.gesto(x),
    // La scheda del browser da cui si era partiti è chiusa: nessuno guarda più, ci si ferma.
    persa: () => { g.chiusa = true; g.ferma(); g.chiudi(); },
  });
  const stato = cassaforte().stato();
  if (!stato.disponibile) {
    g.mostra({ fase: 'errore', parti: [{ testo: stato.perche }], riprova: false });
    g.risolvi('non riuscita');
  } else await g.domanda();
  return g.promessa;
}

/** All'avvio. Un file sparito dalle cartelle dell'utente si dice: poteva averlo esportato lui. */
async function ripulisci() {
  const { tolti } = await raccolta().ripulisci();
  if (!tolti.length) return;
  require('../avvisoFinestra').avvisoQuandoPronta(
    `Ho eliminato ${nomiDei(tolti)}, rimasto da un’importazione interrotta: dentro le password erano in chiaro.`,
    { chiave: 'porta-password-resti', tipo: 'dati_salvati' },
  );
}

module.exports = { apri, offerta, daProporre, ripulisci, ultimoGiro: () => ultimo, _test: { Giro, parti, usaRaccolta: (r) => { unica = r; } } };
