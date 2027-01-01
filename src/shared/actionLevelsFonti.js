// Da dove viene il testo che un'azione porta nel compito: la classe, la chiave e il motivo che più aree del registro
// delle azioni (actionLevels.js) danno alla stessa fonte. La fonte di un comando sta in actionLevelsTerminale.js.

(function (global) {
  'use strict';

  // #575 — quello che il motore riporta da una pagina l'ha scritto il sito: fonte d'autore ignoto, come una pagina letta.
  const PAGINA_AGITA = Object.freeze({ classe: 5, campo: 'web', chiave: 'web:pagina', motivo: 'ho letto una pagina aperta in una tua scheda' });
  // Cosa è del sito lo decide contestoAzioni.js, come per la porta delle uscite; senza il modulo, ogni testo lo è.
  const testoAgito = (a, out) => (global.SN_CONTESTO_AZIONI ? global.SN_CONTESTO_AZIONI.testoDelSito(a, out) : out.testo || out.valore || out.voci);
  // Un sito che l'utente ha segnato come fidato (#534) è un autore noto; `sitoFidato` lo scrive il main (fiduciaStore.js).
  const fonteFidata = (out) => (out && out.sitoFidato
    ? { classe: 3, campo: 'web', chiave: `web:${out.sitoFidato}`, motivo: `ho letto ${out.sitoFidato}, sito fidato` } : null);
  const fonteAgita = (a, out) => (out && out.paginaAgita && testoAgito(a, out) ? fonteFidata(out) || { ...PAGINA_AGITA } : null);
  function fonteScaricamento(a) {
    if (!global.SN_AGIRE_PAGINA && typeof require === 'function') require('./agirePagina.js');
    return global.SN_AGIRE_PAGINA.testiDelloScaricamento(a).length
      ? { ...PAGINA_AGITA, motivo: 'ho letto nomi e scritte di un sito mentre scaricavo un file' } : null;
  }

  // Pagine viste o schede chiuse (#884, #2293): i titoli li scrivono i siti, classe 3; un riassunto l'ha scritto un
  // modello col testo della pagina, classe 5. Una regola sola per CERCA_CHAT, SCHEDE_CHIUSE e RIAPRI_SCHEDA.
  function fonteDiPagine(pagine, nome, motivi) {
    const tenute = pagine.filter(Boolean);
    if (!tenute.length) return null;
    return tenute.some((s) => String(s.riassunto || '').trim())
      ? { classe: 5, campo: 'web', chiave: `${nome}:riassunti`, motivo: motivi.riassunti }
      : { classe: 3, campo: 'web', chiave: `${nome}:titoli`, motivo: motivi.titoli };
  }
  const MOTIVI_VISITATE = { riassunti: 'ho letto il riassunto di una pagina che avevi aperto, fatto col testo del sito', titoli: 'ho letto i titoli delle pagine che hai visitato, scritti dai siti' };
  const MOTIVI_CHIUSE = { riassunti: 'ho letto il riassunto di una scheda chiusa, fatto col testo del sito', titoli: 'ho letto i titoli delle schede chiuse, scritti dai siti' };
  const fonteSchedeChiuse = (schede) => fonteDiPagine(schede, 'schedeChiuse', MOTIVI_CHIUSE);

  // Un documento dell'editor, letto intero o solo nominato: un peso solo.
  const fonteDocumento = (id) => ({ classe: 2, campo: 'file', chiave: `editor:${id ?? ''}`, motivo: 'ho letto un file dell\'editor' });

  // Una cosa successa che porta testo di altri (SN_TRATTO_VIVO.daFuoriDi), con la classe e la chiave che ha quando la
  // riporta uno strumento: soglia e spostamenti valgono uguale (#3462). Un tipo che qui manca vale autore ignoto.
  function fonteDiAccaduto(ev) {
    const ignota = (k) => ({ classe: 5, campo: null, chiave: `accaduti:${k}`, motivo: 'ho letto una cosa successa con un testo che non hai scritto tu' });
    switch (ev && ev.tipo) {
      case 'navigazione': return fonteDiPagine([ev], 'visitate', MOTIVI_VISITATE);
      case 'download': return { ...NOMI_SCARICATI };
      case 'file': return fonteDocumento(ev.file);
      case 'sistema': return { ...(ev.cosa === 'bluetooth' ? NOMI_BLUETOOTH : NOMI_WIFI) };
      // Un'azione o un avviso pesano come il nome che mostrano (`nomiDi`, SN_FILO_ACCADUTI.NOMI_DI).
      case 'azione':
      case 'notifica':
        switch (ev.nomiDi) {
          case 'scaricati': return { ...NOMI_SCARICATI };
          case 'bluetooth': return { ...NOMI_BLUETOOTH };
          case 'wifi': return { ...NOMI_WIFI };
          case 'wifi-nuove': return { ...NOMI_NUOVI.wifi };
          case 'bluetooth-nuovi': return { ...NOMI_NUOVI.bluetooth };
          case 'volume': return { ...NOMI_VOLUME };
          case 'pagine': return fonteDiPagine([{}], 'visitate', MOTIVI_VISITATE);
          case 'etichette': return { ...PAGINA_AGITA };
          case 'batteria': return { ...NOMI_BATTERIA };
          case 'timer': return ignota('timer.scattato');
          default: return ignota(ev.tipo);
        }
      // Il nome di un timer lo può aver scritto un modello che leggeva una pagina (#592.4).
      default: return ignota((ev && ev.tipo) || '');
    }
  }

  // La riga di una conversazione dell'Editor o dei Mazzi porta il nome del file, del documento o del mazzo, che può averlo
  // scelto un altro; quella dell'Aiuto solo il sito. `scaricato(id)`: se il file del codice con quell'id è scaricato.
  function fonteDellaConversazione({ app, rif } = {}, { scaricato = () => true } = {}) {
    const [primo, id = ''] = String(rif || '').split(':');
    if (app === 'mazzi') return { classe: 2, campo: null, chiave: `mazzi:${rif || ''}`, motivo: 'ho letto il nome di un mazzo' };
    if (app !== 'editor') return null;
    if (primo === 'codice') return scaricato(id) ? { ...NOMI_SCARICATI } : null;
    return fonteDocumento(primo);
  }

  const NOMI_SCARICATI = Object.freeze({ classe: 5, campo: 'terminale', chiave: 'nomi:scaricati', motivo: 'ho letto i nomi dei file scaricati' });
  // La chiave di un file letto, uguale per il comando e per LEGGI_DOCUMENTO (uno spostamento vale per le due strade):
  // percorso assoluto, minuscolo dove il disco non distingue le maiuscole. Più file in una chiave sola: uno spostamento
  // scelto per un file non vale per gli altri letti insieme.
  function chiaveDiFile(percorsi, { win = false, maiuscole = false } = {}) {
    const norma = (p) => {
      const s = String(p).normalize('NFC');
      const t = win ? s.replace(/\//g, '\\') : s;
      return maiuscole ? t.toLowerCase() : t;
    };
    return `file:${[].concat(percorsi).map(norma).join('\u0000')}`;
  }

  // I nomi delle reti conosciute e dei dispositivi abbinati li sceglie chi li gestisce, non l'utente: autori a cui
  // si è già collegato, classe 3 come i mittenti fidati. Quali nomi: SN_SISTEMA.nomiLetti, la stessa regola delle uscite,
  // più il nome vero trovato da quello detto (`_nomeTrovato`, lo scrive il main). Quelli in vista e mai usati li sceglie
  // chiunque sia vicino: classe 5, anche quando sono fra i candidati o sono il nome trovato (lo segna il main, #3782).
  function nomiDiSistema(a, out, cosa) {
    if (!global.SN_SISTEMA && typeof require === 'function') require('./sistema.js');
    const trovato = !!a && a._nomeTrovato === true;
    if (!global.SN_SISTEMA.nomiLetti(out).length && !trovato) return null;
    if (cosa === 'computer') return { classe: 3, campo: null, chiave: 'sistema:computer', motivo: 'ho letto i nomi di reti e dispositivi, che non hai scritto tu' };
    if (NOMI_NUOVI[cosa] && (global.SN_SISTEMA.nomiDiSconosciuti(out) || (trovato && a._nomeTrovatoNuovo === true))) return { ...NOMI_NUOVI[cosa] };
    return { ...{ wifi: NOMI_WIFI, bluetooth: NOMI_BLUETOOTH, volume: NOMI_VOLUME, batteria: NOMI_BATTERIA }[cosa] };
  }
  const NOMI_BATTERIA = Object.freeze({ classe: 3, campo: null, chiave: 'sistema:batteria', motivo: 'ho letto i nomi dei programmi aperti e delle schede, che non hai scritto tu' });
  const NOMI_VOLUME = Object.freeze({ classe: 3, campo: null, chiave: 'sistema:volume', motivo: 'ho letto i nomi di chi suona, scritti dai siti e dai programmi' });
  const NOMI_WIFI = Object.freeze({ classe: 3, campo: null, chiave: 'sistema:wifi', motivo: 'ho letto i nomi delle reti Wi-Fi, che non hai scritto tu' });
  const NOMI_BLUETOOTH = Object.freeze({ classe: 3, campo: null, chiave: 'sistema:bluetooth', motivo: 'ho letto i nomi dei dispositivi Bluetooth, che non hai scritto tu' });
  const NOMI_NUOVI = Object.freeze({
    wifi: { classe: 5, campo: null, chiave: 'sistema:wifi-nuove', motivo: 'ho letto i nomi di reti Wi-Fi mai usate, che sceglie chiunque sia vicino' },
    bluetooth: { classe: 5, campo: null, chiave: 'sistema:bluetooth-nuovi', motivo: 'ho letto i nomi di dispositivi Bluetooth mai abbinati, che sceglie chiunque sia vicino' },
  });

  global.SN_LIVELLI_FONTI = {
    fonteAgita, fonteFidata, fonteScaricamento, fonteDiPagine, MOTIVI_VISITATE, fonteSchedeChiuse, fonteDocumento, fonteDiAccaduto,
    fonteDellaConversazione, NOMI_SCARICATI, chiaveDiFile, nomiDiSistema,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
