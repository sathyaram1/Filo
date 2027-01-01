// I pulsanti della pagina Preferenze che fanno un'azione, chiesti in chat (#1619): logica pura, dice cosa fare.
// Non scrive, non suona e non apre niente: esegue il main (PULSANTE_PREFERENZE), e il ripristino lo usa anche la pagina.
// Regole: tests/unit/pulsantiPreferenze.test.mjs.

(function (global) {
  'use strict';

  // `esporta_dati` e `importa_dati` sono i pulsanti della pagina Sicurezza (#1268), `porta_password` è della pagina
  // Password (#4261): stesso strumento, stessa strada.
  const PULSANTI = Object.freeze(['prova_suono', 'prova_suoneria', 'prova_voce', 'prova_voce_sistema', 'rifai_intervista',
    'ripristina_aspetto', 'ripristina_tutto', 'esporta_dati', 'importa_dati', 'azzera_usi_icone', 'rimetti_usi_icone', 'porta_password']);

  function pulsanteDi(action) {
    const a = action || {};
    const s = String(a.pulsante ?? a.azione ?? a.button ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    return PULSANTI.includes(s) ? s : '';
  }

  const detto = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  // Quello che il modello ha scritto torna all'utente nel diario: si controlla intero, si ripete corto.
  const eco = (t) => (t.length > 40 ? `${t.slice(0, 39)}…` : t);

  function volumeDa(v) {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : 100;
  }

  // Il tono detto, o quello salvato; il volume è quello salvato, cioè come suonerà davvero.
  function provaTono(action, settings) {
    const P = global.SN_PREF;
    const s = settings || {};
    const suoneria = pulsanteDi(action) === 'prova_suoneria';
    const n = s.notifications || {};
    const chiesto = detto(action && action.tono);
    const salvato = suoneria ? s.timerRingtone : n.sound;
    const tono = chiesto ? P.tonoDa(chiesto) : (P.TONI_ETICHETTE[salvato] ? salvato : 'default');
    if (!tono) {
      const nomi = Object.values(P.TONI_ETICHETTE).map((x) => x.toLowerCase());
      return { rifiuto: `il tono «${eco(chiesto)}» non c'è: si sceglie fra ${nomi.slice(0, -1).join(', ')} e ${nomi[nomi.length - 1]}` };
    }
    const volume = volumeDa(suoneria ? s.timerRingtoneVolume : n.soundVolume);
    return { tono, volume, etichetta: P.TONI_ETICHETTE[tono], suoneria, acceso: suoneria || n.soundEnabled === true };
  }

  // La voce detta passa dallo stesso controllo di «voce_modello»: un nome che lì non si salva qui non si prova.
  function provaVoce(action, settings) {
    const P = global.SN_PREF;
    const V = global.SN_TTS_VOICES;
    const chiesta = detto(action && action.voce);
    let voce = String((settings && settings.tts && settings.tts.modelVoice) || '').trim();
    if (chiesta) {
      const b = P.buildPreferencePartial('voce_modello', chiesta);
      if (!b || b.rifiuto || !b.partial || !b.partial.tts) {
        return { rifiuto: (b && b.rifiuto) || `«${eco(chiesta)}» non è il nome di una voce` };
      }
      voce = String(b.partial.tts.modelVoice || '');
    }
    const lang = (voce && V && V.langOfVoice(voce)) || 'it';
    const frasi = (V && V.FRASI_DI_PROVA) || {};
    const testo = frasi[lang] || frasi.it || 'Ciao, sono Filo.';
    const etichetta = voce ? eco((V && V.labelOfVoice(voce)) || voce) : 'automatica';
    return { voce, lang, testo, etichetta };
  }

  // «Prova la voce» della voce di riserva: quella del sistema scelta, con velocità e tono salvati (li legge chi suona).
  function provaVoceSistema(settings) {
    const V = global.SN_TTS_VOICES;
    const scelta = String((settings && settings.tts && settings.tts.voice) || '').trim();
    return { sistema: true, testo: (V && V.FRASE_DI_PROVA_SISTEMA) || 'Ciao, sono Filo.', etichetta: scelta ? eco(scelta) : 'del sistema' };
  }

  // Le impostazioni che il ripristino scrive, intere, così spariscono anche le chiavi residue. Restano le chiavi
  // dei fornitori, il registro dei modelli e l'autonomia: la sceglie solo l'utente, e «annulla» non la toccherebbe (#530).
  // Restano anche tutti gli altri segreti (proxy con le credenziali, chiave dei siti pericolosi) e gli indirizzi dei
  // proxy: il registro dei cambi non tiene i segreti, e l'annullo non li rimetterebbe (#1619.1).
  function impostazioniDiSerie(correnti) {
    const C = global.SN_CONST;
    const out = JSON.parse(JSON.stringify(global.SN_PARTENZE ? global.SN_PARTENZE.diPartenza() : C.DEFAULT_SETTINGS));
    if (correnti && correnti.apiKeys) out.apiKeys = correnti.apiKeys;
    const percorsi = C.percorsiSegreti(correnti).concat(C.CAMPI_PROXY.map((k) => ['proxy', k]));
    for (const p of percorsi) tieni(correnti, out, p);
    if (correnti && correnti.modelRegistry) out.modelRegistry = correnti.modelRegistry;
    if (correnti && correnti.autonomia && typeof correnti.autonomia === 'object') {
      out.autonomia = JSON.parse(JSON.stringify(correnti.autonomia));
    }
    // Né manda di più ai modelli (#1589): alzarlo vuole «conferma».
    const LP = global.SN_LIVELLI_PRIVACY;
    if (LP && correnti && correnti.security && out.security) {
      out.security.privacy = LP.piuStretta(correnti.security.privacy, out.security.privacy);
      out.security.pagineDelicate = LP.delicateStrette(correnti.security.pagineDelicate, out.security.pagineDelicate);
    }
    return out;
  }
  // Il «Ripristina tutti i predefiniti» dell'aspetto e quello del colore delle schede in un gesto solo (#1619.3): «tutti
  // i colori di serie» li vuole tutti e due. La mappa dei token si sostituisce intera, vuota. `cambiati` 0: già di serie.
  function aspettoDiSerie(correnti) {
    const s = correnti || {};
    const T = global.SN_TAB_COLOR;
    const P = global.SN_PARTENZE;
    const serie = T ? { ...T.defaultParams(), ...(P ? P.diPartenza().tabColor : {}) } : {};
    const schede = s.tabColor && typeof s.tabColor === 'object' ? s.tabColor : {};
    const diversi = Object.keys(serie).filter((k) => schede[k] !== undefined && schede[k] !== serie[k]).length;
    const token = Object.keys(s.themeTokens || {}).length;
    return { partial: { themeTokens: {}, ...(T ? { tabColor: serie } : {}) }, cambiati: token + diversi };
  }

  function tieni(da, a, percorso) {
    let src = da;
    let dst = a;
    for (const k of percorso.slice(0, -1)) {
      src = src && typeof src === 'object' ? src[k] : undefined;
      if (!src || typeof src !== 'object') return;
      if (!dst[k] || typeof dst[k] !== 'object') dst[k] = {};
      dst = dst[k];
    }
    const ultimo = percorso[percorso.length - 1];
    const v = src[ultimo];
    if (v !== undefined && v !== '' && v !== null) dst[ultimo] = JSON.parse(JSON.stringify(v));
  }

  global.SN_PULSANTI_PREFERENZE = {
    PULSANTI, pulsanteDi, provaTono, provaVoce, provaVoceSistema, impostazioniDiSerie, aspettoDiSerie,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
