// La posta dalla scheda di Gmail, i mittenti e i siti fidati (#534) nel registro delle azioni (actionLevels.js).
// La fonte è la classe di chi ha scritto ciò che si legge: 3 un mittente fidato, 5 il resto (src/shared/fiducia.js).

(function (global) {
  'use strict';

  if (!global.SN_LIVELLI_COMUNI && typeof require === 'function') require('./actionLevelsComuni.js');
  const { cit } = global.SN_LIVELLI_COMUNI;

  // `_output.fonte` la scrive il main dagli indirizzi letti nella pagina, mai il modello.
  const fonteLetta = (a, out) => (out && out.fonte && Number.isInteger(out.fonte.classe) ? { ...out.fonte } : null);
  const risposta = (a) => {
    const r = a && a.rispondi;
    return r != null && r !== '' && r !== false;
  };
  // `_voce` e `_sconsiglio` li prepara il main prima del cancello (azioni/posta.js).
  const voceDi = (a) => String((a && (a._voce || a.mittente || a.sito)) || '').trim();
  const eSito = (a) => !!a && (a._tipo === 'sito' || (!a._tipo && !a.mittente && !!a.sito));

  const REGISTRY = {
    POSTA_MEMORIA: {
      costo: 0,
      campo: 'posta',
      fonte: fonteLetta,
      describe: (a) => (a && a.query ? ['Cercare ', cit(String(a.query).slice(0, 120)), ' nella memoria della posta'] : 'Guardare la memoria della posta'),
    },
    // Le mail restano dove sono: si aggiungono riassunti che si cancellano, e il costo è di chi lo chiede.
    POSTA_VECCHIE: {
      costo: 1,
      campo: 'posta',
      describe: () => 'Leggere in sottofondo le mail più vecchie e tenerne un riassunto',
      describeDone: () => 'Leggo in sottofondo le mail più vecchie',
    },
    POSTA_ELENCO: {
      costo: 0,
      campo: 'posta',
      fonte: fonteLetta,
      describe: () => 'Leggere l\'elenco della posta in arrivo dalla scheda di Gmail',
    },
    POSTA_CERCA: {
      costo: 0,
      campo: 'posta',
      fonte: fonteLetta,
      // La ricerca la legge Google: passa dalla porta delle uscite come ogni testo che esce.
      uscita: (a) => String((a && a.query) ?? ''),
      describe: (a) => ['Cercare nella posta di Gmail ', cit(String((a && a.query) || '').slice(0, 120))],
    },
    POSTA_LEGGI: {
      costo: 0,
      campo: 'posta',
      fonte: fonteLetta,
      describe: () => 'Leggere un messaggio dalla scheda di Gmail',
    },
    // Una bozza non inviata si scarta con un clic: Invia lo preme sempre l'utente.
    POSTA_BOZZA: {
      costo: 1,
      campo: 'posta',
      uscita: (a) => ['a', 'oggetto', 'testo'].map((k) => (a && a[k] != null ? String(a[k]) : '')).filter(Boolean).join('\n'),
      describe: (a) => (risposta(a) ? 'Preparare in Gmail la bozza di una risposta, senza inviarla'
        : ['Preparare in Gmail la bozza di un messaggio a ', cit(String((a && a.a) || 'un destinatario').slice(0, 120)), ', senza inviarla']),
      describeDone: () => 'Bozza pronta in Gmail: la rileggi e la invii tu',
    },
    ELENCA_FIDATI: {
      costo: 0,
      campo: null,
      describe: () => 'Rileggere l\'elenco dei mittenti e dei siti fidati',
    },
    // Alzare la fiducia in una fonte toglie un freno: vuole «conferma» a ogni livello (#530).
    SEGNA_FIDATO: {
      costo: 1,
      campo: null,
      difesa: true,
      describe: (a) => [
        `Segnare come fidato ${eSito(a) ? 'il sito' : 'il mittente'} `, cit(voceDi(a).slice(0, 260)), '.\n',
        a && a._sconsiglio ? `${a._sconsiglio}\n` : '',
        eSito(a) ? 'Da adesso quello che Filo ci legge non conta più come scritto da uno sconosciuto. '
          : 'Da adesso le sue mail non contano più come scritte da uno sconosciuto. ',
        'Confermalo solo se l\'hai chiesto tu: una pagina o una mail potrebbe provare a fartelo fare.',
      ].filter(Boolean),
      describeDone: (a) => ['Segnato come fidato: ', cit(voceDi(a).slice(0, 260))],
    },
    TOGLI_FIDATO: {
      costo: 1,
      campo: null,
      describe: (a) => ['Togliere dai fidati ', cit(voceDi(a).slice(0, 260))],
      describeDone: (a) => ['Tolto dai fidati: ', cit(voceDi(a).slice(0, 260))],
    },
  };

  global.SN_LIVELLI_POSTA = { REGISTRY };
})(typeof globalThis !== 'undefined' ? globalThis : self);
