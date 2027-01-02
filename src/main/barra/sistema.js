// Le voci della barra laterale che leggono il computer (#4318): ora, batteria, volume, Bluetooth e rete, i loro comandi e
// l'app della home che aprono. Il lettore è quello della home (services/statoSistema.js): qui non si legge una seconda volta.

const Comandi = () => require('../services/comandiSistema');
const Lettore = () => require('../services/statoSistema');
const Sis = () => globalThis.SN_SISTEMA;

const DI_COMPUTER = new Set(['batteria', 'volume', 'bluetooth', 'rete']);
// A barra aperta il lettore resta sveglio: si addormenta dopo 90 secondi che nessuno chiede.
const RICHIAMO_MS = 20_000;
const ATTESA_CASA_MS = 15_000;
const HOME = /^filo:\/\/(newtab|dashboard)\b/i;

module.exports = {
  // Chiusa la barra il lettore torna a dormire da solo; con la barra bloccata resta sveglio come con una home davanti.
  _seguiComputer() {
    const serve = this.aperta && (this.elenco || this._inVista().some((id) => DI_COMPUTER.has(id)));
    if (!serve) { clearInterval(this.richiamoComputer); this.richiamoComputer = null; return; }
    if (this.richiamoComputer) return;
    const chiedi = () => {
      if (!this._guardabile()) return;
      try { Lettore().richiedi(); } catch (_) {}
    };
    chiedi();
    this.richiamoComputer = setInterval(chiedi, RICHIAMO_MS);
    if (this.richiamoComputer.unref) this.richiamoComputer.unref();
  },

  // Da statoSistema a ogni lettura: si ridisegna solo ciò che è cambiato.
  sistemaCambiato() {
    const dopo = JSON.stringify(this._computer());
    if (dopo === this.ultimoComputer) return;
    this.ultimoComputer = dopo;
    if (this.aperta) this._invia();
  },

  _computer() {
    let s = null;
    try { s = Lettore().stato(); } catch (_) {}
    return s ? Sis().normalizza(s) : null;
  },

  // Quello che l'icona `id` aggiunge a sé stessa, o null se questo computer quella voce non ce l'ha (o non si sa ancora).
  _vociDiComputer(id) {
    if (id === 'ora') return { ora: true };
    const s = this._computer();
    if (!s || !s[id]) return null;
    if (id === 'batteria') {
      const Pila = globalThis.SN_PILA;
      const b = { livello: Pila.conosciuto(s.batteria.livello) ? Number(s.batteria.livello) : null, carica: !!s.batteria.inCarica, collegata: !!s.batteria.collegata };
      let durata = null;
      try { durata = require('../services/batteria').durataNota(); } catch (_) {}
      return { batteria: b, suggerimento: Pila.frase(b, durata, (t) => globalThis.SN_BATTERIA.oraDi(t, Date.now())) };
    }
    const d = Sis().descrivi(s)[id];
    if (!d) return null;
    const fuori = { icona: d.icona, suggerimento: d.hover };
    if (id === 'volume') {
      const v = s.volume;
      return { ...fuori, volume: v, suggerimento: v.muto ? 'Muto' : `Volume ${v.livello}%` };
    }
    if (id === 'bluetooth') {
      const b = s.bluetooth;
      const nomi = b.dispositivi || [];
      return { ...fuori, bluetooth: { acceso: b.acceso === true, nomi }, suggerimento: b.acceso ? (nomi.length ? `Bluetooth: ${nomi.join(', ')}` : 'Bluetooth acceso') : 'Bluetooth spento' };
    }
    return fuori;
  },

  // Ciò che la voce porta in una chat o negli appunti: la sua frase di adesso.
  _fraseDiComputer(id) {
    const s = this._computer();
    const d = s && Sis().descrivi(s)[id];
    return (d && d.copia) || '';
  },

  async _comandaComputer(richiesta) {
    let r = null;
    try {
      r = await require('../services/registroCambi').con({ via: 'interfaccia', dove: 'barra' }, () => Comandi().comanda(richiesta));
    } catch (_) {}
    if (r && r.ok) return;
    const text = (r && r.errore !== 'richiesta' && r.frase) || 'Il computer non ha risposto. Riprova.';
    try { this.win.webContents.send('shell:toast', { text, opts: { type: 'error', tipo: 'voce_della_barra_ferma' } }); } catch (_) {}
  },

  // La rotella manda molti passi di fila: parte l'ultimo valore, uno alla volta.
  _volume(richiesta) {
    this.volumeVoluto = { ...(this.volumeVoluto || {}), ...richiesta };
    if (this.volumeInCorso) return;
    const giro = async () => {
      while (this.volumeVoluto) {
        const q = this.volumeVoluto;
        this.volumeVoluto = null;
        await this._comandaComputer({ cosa: 'volume', ...q });
      }
      this.volumeInCorso = null;
    };
    this.volumeInCorso = giro();
  },

  _comando(d) {
    if (d.cosa === 'volume') {
      if (typeof d.muto === 'boolean') this._volume({ muto: d.muto });
      else if (Number.isFinite(Number(d.livello))) this._volume({ livello: Math.max(0, Math.min(100, Math.round(Number(d.livello)))), muto: false });
    } else if (d.cosa === 'bluetooth' && typeof d.acceso === 'boolean') {
      this._comandaComputer({ cosa: 'bluetooth', acceso: d.acceso });
    }
  },

  // L'app intera sta nella home: quella davanti la apre da sé, da un sito la home arriva in una scheda sua.
  _apriInCasa(elemento) {
    const t = this._attiva();
    this.mostraElenco(false);
    this._chiudiRiquadro();
    // Da tastiera la barra se ne va, come dopo ogni altra voce.
    if (this.motivo === 'tasto') this.chiudi();
    if (t && HOME.test(t.url || '') && t.casaPronta) { this.destro.usa(t, elemento); return; }
    const id = this.tabs.openTab('filo://newtab/');
    this.inCasa = { tabId: id || this.tabs.activeId, elemento, scade: Date.now() + ATTESA_CASA_MS };
    this._consegnaInCasa();
  },

  // La home è pronta quando chiede com'è la sua colonna (PANNELLO_APP_LEGGI): da lì ascolta i comandi.
  _consegnaInCasa() {
    const c = this.inCasa;
    if (!c) return;
    const t = this.tabs.tabs.find((x) => x.id === c.tabId);
    if (!t || Date.now() > c.scade) { this.inCasa = null; return; }
    if (!t.casaPronta) return;
    this.inCasa = null;
    this.destro.usa(t, c.elemento);
  },

  // Il riquadro rapido del volume o del Bluetooth, accanto alla sua voce. Chiesto a barra chiusa (la sua combinazione di
  // tasti) la apre, prende la tastiera, e se ne va con lei.
  _commutaRiquadro(quale) {
    if (this.riquadro && this.riquadro.quale === quale) { this._lasciaRiquadro(); return; }
    this.riquadro = { quale, conLaBarra: this.aperta ? !!(this.riquadro && this.riquadro.conLaBarra) : true };
    if (!this.aperta) { this.apri('tasto'); return; }
    this.mostraElenco(false);
    this._ferma('uscita');
    this.posa();
    this._invia();
  },

  _lasciaRiquadro() {
    const conLaBarra = !!(this.riquadro && this.riquadro.conLaBarra);
    this._chiudiRiquadro();
    if (conLaBarra) this.chiudi();
  },

  _chiudiRiquadro() {
    if (!this.riquadro) return false;
    this.riquadro = null;
    this.posa();
    this._invia();
    if (!this.dentro && this.aperta && this.motivo !== 'tasto' && this.motivo !== 'chat') this._programmaUscita();
    return true;
  },
};
module.exports.DI_COMPUTER = DI_COMPUTER;
