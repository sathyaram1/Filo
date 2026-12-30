// Le voci di suoneria e avvisi, a parole: tono, volume, durata, bip. Le usa preferences.js; i toni anche chi legge un
// timer dalla chat (tonoDa).

(function (global) {
  'use strict';

  const {
    parsePrefBool, cifre, conVirgola, delCodice, partenzaDi, durataDetta,
  } = global.SN_PREFERENZE_COMUNI;

  // I toni della suoneria e degli avvisi: gli id sono quelli di SN_SOUNDS (sounds.js).
  const TONI = {
    standard: 'default', default: 'default', normale: 'default',
    delicata: 'gentle', gentle: 'gentle', dolce: 'gentle', morbida: 'gentle',
    urgente: 'urgent', urgent: 'urgent', forte: 'urgent', acuto: 'urgent',
    carillon: 'chime', chime: 'chime',
    campanello: 'bell', campana: 'bell', bell: 'bell', calda: 'bell', caldo: 'bell',
  };
  const TONI_ETICHETTE = { default: 'Standard', gentle: 'Delicata', urgent: 'Urgente', chime: 'Carillon', bell: 'Campanello' };
  function tonoDa(v) {
    return TONI[String(v == null ? '' : v).trim().toLowerCase()] || null;
  }
  // Chiedere un suono vuol dire volerlo sentire (#1267): col suo volume a zero torna alla partenza, e la conferma lo
  // dice. `attuale`: il volume salvato di quel suono. Una partenza a zero dell'owner non si sente: lì vale il codice.
  function volumeUdibile(attuale, percorso) {
    if (attuale === undefined || attuale === null || Number(attuale) !== 0) return null;
    const volume = partenzaDi(percorso) || delCodice(percorso);
    return { volume, partenza: partenzaDi(percorso) ? [percorso] : [], frase: `; il volume era a zero, ora è al ${volume}%` };
  }
  function suoneriaTempi() {
    if (!global.SN_SUONERIA_TEMPI && typeof require === 'function') require('./suoneriaTempi.js');
    return global.SN_SUONERIA_TEMPI;
  }
  // Il tetto delle durate degli avvisi sta nella loro regola: lo stesso del campo nelle Preferenze.
  function avvisiTempo() {
    if (!global.SN_AVVISI && typeof require === 'function') require('./avvisiTempo.js');
    return global.SN_AVVISI;
  }
  const NOTIF_SEC_MAX = avvisiTempo().MAX_SEC;

  // Volume 0-100. Accetta anche le parole con cui lo si chiede a voce; null se
  // non è né una parola nota né un numero, così non si spegne niente per sbaglio.
  function parseVolume(raw) {
    const s = String(raw == null ? '' : raw).trim().toLowerCase();
    const parole = { muto: 0, muta: 0, zero: 0, silenzio: 0, basso: 30, bassa: 30, piano: 30, medio: 60, media: 60, alto: 100, alta: 100, massimo: 100, forte: 100 };
    const n = Object.prototype.hasOwnProperty.call(parole, s)
      ? parole[s]
      : parseInt(s.replace('%', ''), 10);
    if (!Number.isFinite(n)) return null;
    return Math.min(100, Math.max(0, n));
  }

  // La durata propria di una classe di avvisi (#1289): secondi, «resta», o di nuovo in proporzione agli avvisi.
  // Oltre il tetto è un rifiuto col numero, come la durata degli avvisi.
  function setterDurataPropria(k, di, etichetta, keys) {
    return {
      scrive: [`notifications.${k}`],
      aiuto: `secondi 0-${NOTIF_SEC_MAX} (quanto restano gli avvisi ${di}; "in proporzione" li riporta alla proporzione con la durata degli avvisi; 0 = finché l'utente non li chiude)`,
      keys,
      costo: 1,
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase();
        let n = durataDetta(s, 's');
        if (n && n.rifiuto) return n;
        // Una quantità decide sempre; le parole contano solo senza.
        if (n == null) {
          if (/(proporzion|automatic|come gli altri|null)/.test(s) || s === '') {
            return { partial: { notifications: { [k]: null } }, label: `${etichetta} → in proporzione agli avvisi` };
          }
          if (/\bnon\s+rest/.test(s) || !/(sempre|infinit|finch[eé]|resta|non spar)/.test(s)) return null;
          n = 0;
        }
        if (!Number.isFinite(n) || n < 0) return null;
        n = Math.round(n * 10) / 10;
        if (n > NOTIF_SEC_MAX) return { rifiuto: `la durata massima è ${NOTIF_SEC_MAX} secondi; con 0 restano finché non li chiudi` };
        return { partial: { notifications: { [k]: n } }, label: n === 0 ? `${etichetta} → restano finché non li chiudi` : `${etichetta} → ${conVirgola(n)} s` };
      },
    };
  }

  // I minuti della suoneria che si calma (#1267): in minuti o in ore; fuori dai limiti è un rifiuto col numero.
  function setterDurataSuoneria(k, aiuto, keys, etichetta) {
    const [primo, ultimo] = suoneriaTempi().LIMITI[k];
    return {
      scrive: [`suoneriaDurata.${k}`], aiuto: `minuti ${primo}-${ultimo} (${aiuto})`, keys, costo: 1,
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase();
        let n = durataDetta(s, 'min');
        if (n && n.rifiuto) return n;
        if (n == null) {
          if (k === 'bipMinuti' && (/^(niente|nessuno|no|mai|zero|spento|spenti)$/.test(s) || parsePrefBool(s) === false)) n = 0;
          else return null;
        }
        if (!Number.isFinite(n)) return null;
        const [min, max] = suoneriaTempi().LIMITI[k];
        // Una durata detta sotto il minuto («20 secondi») vale un minuto, come «30 secondi» che arrotonda lì (#1877.3):
        // l'utente non ha detto 0, e la scelta si annulla.
        const minimo = Math.max(min, 1);
        const sotto = n > 0 && n < minimo;
        n = sotto ? minimo : Math.round(n);
        if (n < min || n > max) return { rifiuto: `${cifre(n)} minuti è fuori dai limiti: da ${cifre(min)} a ${cifre(max)}` };
        return { partial: { suoneriaDurata: { [k]: n } }, label: etichetta(n) + (sotto ? ' (meno di un minuto non si può)' : '') };
      },
    };
  }

  const VOCI = [
    // ── Suoneria timer — reversibile, innocuo → costo 1 ──
    {
      scrive: ['timerRingtone'],
      aiuto: '"campanello" | "standard" | "delicata" | "urgente" | "carillon" (col volume della suoneria a zero lo riporta udibile)',
      keys: ['suoneria_timer', 'suoneria timer', 'suoneria', 'ringtone', 'timer ringtone', 'suono timer', 'tono timer'],
      costo: 1,
      build(v, attuali) {
        const tone = tonoDa(v);
        if (!tone) return null;
        const alza = volumeUdibile(attuali && attuali.timerRingtoneVolume, 'timerRingtoneVolume');
        return {
          partial: { timerRingtone: tone, ...(alza ? { timerRingtoneVolume: alza.volume } : {}) },
          label: `Suoneria timer → ${TONI_ETICHETTE[tone]}${alza ? alza.frase : ''}`,
          ...(alza ? { partenza: alza.partenza } : {}),
        };
      },
    },

    // ── Volume della suoneria — reversibile, innocuo → costo 1 ──
    // Niente chiave «volume» secca: i volumi sono due (suoneria e notifiche) e
    // una chiave così generica se li prendeva tutti, azzerando la suoneria a
    // chi chiedeva le notifiche. Resta la prima per ordine, quindi un «volume»
    // senza altro resta la suoneria, che è il caso che si chiede davvero.
    {
      scrive: ['timerRingtoneVolume'],
      aiuto: 'numero 0-100 (volume di timer e sveglie; 0 = muta)',
      keys: ['volume_suoneria', 'volume suoneria', 'volume timer', 'volume sveglia',
        'ringtone volume', 'volume della suoneria'],
      costo: 1,
      build(v) {
        const vol = parseVolume(v);
        if (vol === null) return null;
        return { partial: { timerRingtoneVolume: vol }, label: `Volume suoneria → ${vol}%` };
      },
    },

    // ── Avvisi in basso a destra (barra e pagine) — reversibili, innocui → costo 1 ──
    {
      scrive: ['notifications.durationSec'],
      aiuto: 'secondi 0-120 (quanto restano gli avvisi in basso a destra, nella barra e nelle pagine; quelli brevi e quelli con un pulsante restano in proporzione; 0 = finché l\'utente non li chiude)',
      costo: 1,
      keys: ['durata_notifiche', 'durata notifiche', 'durata delle notifiche', 'durata notifica', 'durata della notifica',
        'durata avvisi', 'durata degli avvisi', 'durata toast', 'tempo notifiche', 'notifications.durationsec'],
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase();
        // Una quantità decide sempre («resta 8 secondi» è 8); le parole del «per sempre» contano solo senza,
        // e «non restano» chiede il contrario.
        let n = durataDetta(s, 's');
        if (n && n.rifiuto) return n;
        if (n == null) {
          if (/\bnon\s+rest/.test(s) || !/(sempre|infinit|finch[eé]|resta|non spar|le chiudo|la chiudo)/.test(s)) return null;
          n = 0;
        }
        if (!Number.isFinite(n) || n < 0) return null;
        n = Math.round(n);
        if (n > NOTIF_SEC_MAX) {
          return { rifiuto: `la durata massima è ${NOTIF_SEC_MAX} secondi; con 0 gli avvisi restano finché non li chiudi` };
        }
        return {
          partial: { notifications: { durationSec: n } },
          label: n === 0 ? 'Avvisi → restano finché non li chiudi' : `Durata degli avvisi → ${n} s`,
        };
      },
    },
    {
      scrive: ['notifications.soundEnabled', 'notifications.sound'],
      aiuto: 'true | false | "standard" | "delicata" | "urgente" | "carillon" | "campanello" (suono degli avvisi della barra; un tono lo accende con quel tono; acceso col volume a zero lo riporta udibile)',
      costo: 1,
      keys: ['suono_notifiche', 'suono notifiche', 'suono delle notifiche', 'suono notifica', 'suono della notifica',
        'suono avvisi', 'suono degli avvisi', 'tono notifiche', 'notifications.sound'],
      // Un sì/no lo accende o lo spegne; un tono lo accende con quel tono.
      build(v, attuali) {
        const tone = tonoDa(v);
        const b = tone ? true : parsePrefBool(v);
        if (b === null) return null;
        const n = attuali && attuali.notifications;
        const alza = b ? volumeUdibile(n && n.soundVolume, 'notifications.soundVolume') : null;
        const notifications = { soundEnabled: b, ...(tone ? { sound: tone } : {}), ...(alza ? { soundVolume: alza.volume } : {}) };
        const cosa = tone ? TONI_ETICHETTE[tone] : (b ? 'acceso' : 'spento');
        return { partial: { notifications }, label: `Suono degli avvisi → ${cosa}${alza ? alza.frase : ''}`, ...(alza ? { partenza: alza.partenza } : {}) };
      },
    },
    // Il suono degli avvisi nasce spento: un volume sopra zero senza accenderlo prometterebbe un suono che non si sente.
    {
      scrive: ['notifications.soundVolume'],
      aiuto: 'numero 0-100 (volume del suono degli avvisi)',
      keys: ['volume_notifiche', 'volume notifiche', 'volume delle notifiche', 'volume notifica',
        'volume del suono delle notifiche', 'notification volume'],
      costo: 1,
      build(v) {
        const vol = parseVolume(v);
        if (vol === null) return null;
        const notifications = vol > 0 ? { soundVolume: vol, soundEnabled: true } : { soundVolume: vol };
        return { partial: { notifications }, label: `Volume delle notifiche → ${vol}%` };
      },
    },
    // #1289 — conferme brevi e avvisi con un pulsante: una durata propria, o di nuovo in proporzione agli avvisi.
    setterDurataPropria('breviSec', 'delle conferme brevi (come «Copiato»)', 'Conferme brevi',
      ['durata_conferme_brevi', 'durata conferme brevi', 'durata delle conferme brevi', 'conferme brevi', 'durata conferme',
        'durata delle conferme', 'durata copiato', 'notifications.brevisec']),
    setterDurataPropria('pulsanteSec', 'degli avvisi con un pulsante (come «Annulla»)', 'Avvisi con un pulsante',
      ['durata_avvisi_con_pulsante', 'durata avvisi con pulsante', 'durata degli avvisi con un pulsante', 'avvisi con un pulsante',
        'avvisi con pulsante', 'durata annulla', 'notifications.pulsantesec']),
    // #1267 — la suoneria si calma da sola: quanto suona, e per quanto poi un bip al minuto.
    setterDurataSuoneria('minuti', 'quanto suona la suoneria di timer e sveglie prima di passare ai bip',
      ['durata_suoneria', 'durata suoneria', 'durata della suoneria', 'minuti di suoneria', 'quanto suona la suoneria',
        'quanto suona la sveglia', 'suoneriadurata.minuti'],
      (n) => `Suoneria di timer e sveglie → ${cifre(n)} min`),
    setterDurataSuoneria('bipMinuti', 'dopo la suoneria, per quanto un bip al minuto ricorda timer e sveglie non fermati; 0 = niente bip',
      ['durata_bip', 'durata bip', 'durata dei bip', 'minuti di bip', 'bip della suoneria', 'bip della sveglia', 'bip dopo la suoneria',
        'suoneriadurata.bipminuti'],
      (n) => (n ? `Bip dopo la suoneria → ${cifre(n)} min` : 'Bip dopo la suoneria → niente')),
  ];

  global.SN_PREFERENZE_SUONI = { VOCI, tonoDa, TONI_ETICHETTE };
})(typeof globalThis !== 'undefined' ? globalThis : self);
