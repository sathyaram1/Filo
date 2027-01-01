// L'aggiornatore finto delle prove (updater.js): un autoUpdater guidato dallo spec, con lancio, uscita, orologio e
// inattività registrati invece di eseguiti. Le prove non vanno su Firestore né sulla rete.
'use strict';

const { EventEmitter } = require('node:events');

// Di serie nessuna àncora in tutta la raccolta: il controllo è spento.
const ANCORA_SPENTA = async () => ({ letta: true, impronte: null, altre: false });

// `dip` sono le dipendenze vere di updater.js, che la prova sostituisce; il resto sono le sue funzioni.
function crea({ dip, giro, mandaAvviso, riparti }) {
  function ancoraPerProva(leggi, { ritirate = [], pubblicate = [] } = {}) {
    dip.leggiAncora = typeof leggi === 'function' ? leggi : ANCORA_SPENTA;
    dip.leggiRitirate = typeof ritirate === 'function' ? ritirate : async () => ritirate;
    dip.leggiPubblicate = typeof pubblicate === 'function' ? pubblicate : async () => pubblicate;
  }

  function perProva({ piattaforma = 'win32', versione = '0.2.233', appImage = null, cartella = null, avvisoVero = true, ancora = null, ritirate, pubblicate, novita = null } = {}) {
    const registro = { lanciati: [], chiusure: 0, uscite: 0, riaperture: [], installazioni: 0, controlli: 0, scaricamenti: 0, risposta: null, avvisi: [] };
    const finto = new EventEmitter();
    finto.install = () => { registro.installazioni++; return registro.lanciaFallisce !== true; };
    // Resta a scaricare finché lo spec non emette «update-downloaded».
    // Un «Annulla» lo ferma col gettone, come electron-updater: la promessa si rompe e arriva l'errore.
    finto.downloadUpdate = (gettone) => {
      registro.scaricamenti++;
      registro.conGettone = !!gettone;
      return new Promise((_, rifiuta) => {
        if (gettone && typeof gettone.onCancel === 'function') {
          gettone.onCancel(() => {
            registro.annullati = (registro.annullati || 0) + 1;
            const e = Object.assign(new Error('cancelled'), { name: 'CancellationError' });
            finto.emit('error', e);
            rifiuta(e);
          });
        }
      });
    };
    finto.checkForUpdates = async () => {
      registro.controlli++;
      const r = registro.risposta;
      if (r) setTimeout(() => finto.emit(r.evento, r.dati), 10);
      return registro.inattivo ? null : {};
    };
    dip.piattaforma = () => piattaforma;
    dip.versioneInUso = () => versione;
    if (cartella) dip.cartella = () => cartella;
    dip.appImage = () => appImage;
    dip.avvia = async (cmd, argv) => { registro.lanciati.push({ cmd, argv }); return registro.lanciaFallisce !== true; };
    dip.esci = () => { registro.uscite++; };
    dip.chiudi = () => { registro.chiusure++; };
    dip.riapri = (p, args = []) => { registro.riaperture.push(p); registro.argomentiRiapertura = args; };
    // A computer fermo (#4296): orologio, inattività e impedimenti li muove la prova, e il guardiano si registra e basta.
    Object.assign(registro, { ora: Date.now(), fermoDa: 0, impedimento: null, guardiani: 0, segni: 0, lasciati: 0 });
    dip.ora = () => registro.ora;
    dip.fermoDaMs = () => registro.fermoDa;
    dip.impedimento = async (o) => (typeof registro.impedimento === 'function' ? registro.impedimento(o) : registro.impedimento);
    dip.chiudiBene = async (v) => { registro.segni++; registro.alSalvataggio?.(v); return registro.salvaFallisce !== true; };
    dip.lasciaStare = () => { registro.lasciati++; };
    dip.guardiano = async () => { registro.guardiani++; registro.alGuardiano?.(); return registro.lanciaFallisce !== true; };
    dip.tra = (fn) => { registro.scadenza = fn; };
    registro.giro = giro;
    dip.avviso = (t, o) => { registro.avvisi.push(t); if (avvisoVero) mandaAvviso(t, o); };
    dip.argv = () => registro.argv || [];
    ancoraPerProva(ancora, { ritirate, pubblicate });
    // `novita`: l'indirizzo dell'allegato sul mini server della prova; senza, niente rete.
    const Novita = require('./services/novitaInArrivo');
    Novita.dimentica();
    dip.leggiNovita = (v) => { if (novita) Novita.scarica(v, { url: novita }); };
    riparti(finto);
    return { finto, registro };
  }

  return { perProva, ancoraPerProva };
}

module.exports = { crea };
