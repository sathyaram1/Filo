// Le voci della lettura ad alta voce e del microfono, a parole. Le usa preferences.js.

(function (global) {
  'use strict';

  const {
    parsePrefBool, testoVisibile, parseItalianNumber, cifre, decimali, voceAutomatica, durataDetta,
  } = global.SN_PREFERENZE_COMUNI;

  const VOCE_MAX = 200;

  // Un fattore detto anche in percentuale: «150%» e «150 per cento» sono 1,5 come «1,5x».
  function fattoreDetto(v) {
    const s = String(v == null ? '' : v).trim().toLowerCase();
    const n = parseItalianNumber(s);
    return /%|per\s*cento/.test(s) ? n / 100 : n;
  }

  const VOCI_LETTURA = [
    {
      scrive: ['tts.rate'],
      aiuto: 'numero 0.5-2 (velocità della lettura ad alta voce)',
      costo: 1,
      keys: ['velocita_voce', 'velocità voce', 'velocita voce', 'velocità lettura', 'velocita lettura', 'ttsrate'],
      build(v) {
        const n = fattoreDetto(v);
        if (!Number.isFinite(n)) return null;
        if (n < 0.5 || n > 2) return { rifiuto: `la velocità della lettura va da 0,5 a 2 (dal 50% al 200%), e ${decimali(n)} è fuori` };
        return { partial: { tts: { rate: n } }, label: `Velocità lettura → ${decimali(n)}×` };
      },
    },
    {
      scrive: ['tts.pitch'],
      aiuto: 'numero 0-2 (tono della lettura ad alta voce)',
      costo: 1,
      keys: ['tono_voce', 'tono voce', 'tono lettura', 'ttspitch'],
      build(v) {
        let n = fattoreDetto(v);
        if (!Number.isFinite(n)) return null;
        n = Math.max(0, Math.min(2, n));
        return { partial: { tts: { pitch: n } }, label: `Tono lettura → ${decimali(n)}` };
      },
    },
    {
      // La voce TTS è una stringa URI (voiceURI o nome del sistema): si imposta
      // passando la stringa esatta come valore (il sistema la riconosce all'avvio).
      // Reversibile (puoi cambiarla di nuovo) → costo 1.
      scrive: ['tts.voice'],
      aiuto: 'il nome di una voce installata nel sistema (voce di riserva della lettura)',
      costo: 1,
      keys: ['voce', 'voce lettura', 'voce tts', 'ttsvoice', 'voce del sistema'],
      build(v) {
        const s = String(v == null ? '' : v).trim();
        if (!s) return null;
        if (voceAutomatica(v)) return { partial: { tts: { voice: '' } }, label: 'Voce di lettura → automatica' };
        return { partial: { tts: { voice: s } }, label: `Voce di lettura → "${s}"`, campo: 'Voce di lettura', valore: s };
      },
    },
    {
      // Voce del MODELLO di lettura (quella naturale): si indica per nome
      // ("Sara", "Nicola") o per id ("if_sara"); "automatica" torna a seguire
      // la lingua del testo. Reversibile → costo 1.
      scrive: ['tts.modelVoice'],
      aiuto: '"automatica" o il nome di una voce naturale, come "Sara" o "Nicola" (voce della lettura ad alta voce)',
      costo: 1,
      keys: ['voce_modello', 'voce del modello', 'voce naturale', 'voce modello', 'ttsmodelvoice'],
      build(v) {
        const s = String(v == null ? '' : v).trim();
        if (!s) return null;
        const low = s.toLowerCase();
        if (voceAutomatica(v) || low === 'lingua') {
          return { partial: { tts: { modelVoice: '' } }, label: 'Voce naturale → automatica (segue la lingua del testo)' };
        }
        const Voices = global.SN_TTS_VOICES;
        if (Voices) {
          // Si cerca fra TUTTI i cataloghi: quale modello legge non lo sa questa pagina, e una voce
          // di un altro modello viene comunque ignorata al momento della lettura.
          const hit = Voices.allVoices().find((x) => x.id === low || x.id.toLowerCase() === low
            || x.label.toLowerCase() === low || x.label.toLowerCase().split(' ')[0] === low);
          if (hit) return { partial: { tts: { modelVoice: hit.id } }, label: `Voce naturale → ${hit.label} (${Voices.LANG_LABELS[hit.lang] || hit.lang})` };
        }
        // Come «Altra voce: scrivi il nome…» della pagina: un nome fuori catalogo si salva com'è scritto.
        const nome = testoVisibile(s);
        if (!nome) return null;
        if (nome.length > VOCE_MAX) return { rifiuto: `il nome della voce è lungo ${cifre(nome.length)} caratteri e il massimo è ${VOCE_MAX}` };
        return { partial: { tts: { modelVoice: nome } }, label: `Voce naturale → "${nome}" (nome scritto a mano)`, campo: 'Voce naturale scritta a mano', valore: nome };
      },
    },
  ];

  const VOCI_MICROFONO = [
    // ── Microfono delle chat — reversibile, innocuo → costo 1 ──
    {
      scrive: ['dictation.autoSend'],
      aiuto: '"invia da solo" | "lascia il testo da correggere" (col tasto microfono delle chat: finito di parlare la richiesta parte da sola dopo un attimo per annullare, oppure il testo resta nella casella)',
      costo: 1,
      keys: ['invio_vocale', 'invio vocale', 'invio della dettatura', 'invio dettatura', 'microfono delle chat',
        'microfono chat', 'dictation.autosend'],
      // Le parole delle due scelte di Preferenze valgono quanto un sì/no; un «non» le rovescia.
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase();
        const nega = /\b(non|mai)\b/.test(s);
        let b;
        if (/(da sol|automatic|subito|appena finisco)/.test(s)) b = !nega;
        else if (/(lascia|corregg|a mano|manual|rilegg|controll)/.test(s)) b = nega;
        else b = parsePrefBool(v);
        if (b === null) return null;
        return {
          partial: { dictation: { autoSend: b } },
          label: `Microfono delle chat → ${b ? 'invia da solo' : 'lascia il testo da correggere'}`,
        };
      },
    },
    {
      scrive: ['dictation.silenceSec'],
      aiuto: 'secondi 1-8 (quanto silenzio chiude l\'ascolto del microfono delle chat; di più per chi si ferma a pensare)',
      costo: 1,
      keys: ['pausa_microfono', 'pausa microfono', 'pausa del microfono', 'silenzio microfono', 'dictation.silencesec'],
      build(v) {
        const n = durataDetta(v, 's');
        if (n == null || n.rifiuto) return n;
        const { silenceSec } = global.SN_CONST.dictationTimes({ silenceSec: n });
        return { partial: { dictation: { silenceSec } }, label: `Pausa che chiude il microfono → ${String(silenceSec).replace('.', ',')} s` };
      },
    },
    {
      scrive: ['dictation.cancelSec'],
      aiuto: 'secondi 0-10 (l\'attimo per annullare prima che la richiesta detta parta da sola; 0 = parte subito)',
      costo: 1,
      keys: ['attesa_invio_vocale', 'attesa invio vocale', 'tempo per annullare', 'annulla invio vocale', 'dictation.cancelsec'],
      build(v) {
        const n = durataDetta(v, 's');
        if (n == null || n.rifiuto) return n;
        const { cancelSec } = global.SN_CONST.dictationTimes({ cancelSec: n });
        return { partial: { dictation: { cancelSec } }, label: `Tempo per annullare l'invio vocale → ${String(cancelSec).replace('.', ',')} s` };
      },
    },
    {
      scrive: ['dictation.ripulisci'],
      aiuto: 'true | false (ogni frase dettata, nei campi delle pagine e nelle chat, passa da un modello che toglie esitazioni e ripetizioni, scrive giusti i nomi che conosci e adatta la forma al campo; spenta, entra com\'è trascritta)',
      costo: 1,
      keys: ['ripulisci_dettatura', 'ripulisci la dettatura', 'dettatura pulita', 'pulizia dettatura', 'ripulitura dettatura',
        'dictation.ripulisci'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { dictation: { ripulisci: b } }, label: `Dettatura ripulita → ${b ? 'attiva' : 'spenta'}` };
      },
    },
    {
      scrive: ['dictation.lungoSec'],
      aiuto: 'secondi 10-600 (dopo quanto silenzio si chiude «Detta» nei campi di testo; parlando non si chiude mai)',
      costo: 1,
      keys: ['silenzio_dettatura', 'silenzio dettatura', 'silenzio della dettatura', 'pausa dettatura', 'durata dettatura',
        'silenzio che chiude detta', 'dictation.lungosec'],
      build(v) {
        const n = durataDetta(v, 's');
        if (n == null || n.rifiuto) return n;
        const { lungoSec } = global.SN_CONST.dictationTimes({ lungoSec: n });
        return { partial: { dictation: { lungoSec } }, label: `Silenzio che chiude «Detta» → ${String(lungoSec).replace('.', ',')} s` };
      },
    },
    {
      scrive: ['dictation.suonoFine'],
      aiuto: 'true | false (un suono breve quando Filo smette di ascoltare da solo mentre detti: silenzio lungo o trascrizione interrotta)',
      costo: 1,
      keys: ['suono_fine_dettatura', 'suono fine dettatura', 'suono della dettatura', 'suono dettatura', 'dictation.suonofine'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { dictation: { suonoFine: b } }, label: `Suono quando Filo smette di ascoltare → ${b ? 'attivo' : 'spento'}` };
      },
    },
  ];

  global.SN_PREFERENZE_VOCE = { VOCI_LETTURA, VOCI_MICROFONO };
})(typeof globalThis !== 'undefined' ? globalThis : self);
