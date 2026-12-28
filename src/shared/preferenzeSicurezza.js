// Le voci della pagina Sicurezza che non sono un elenco di siti, a parole: pubblicità dei video, indirizzo IP, popup,
// siti pericolosi, programmi scaricati, cookie, impronta. Le usa preferences.js.

(function (global) {
  'use strict';

  const { parsePrefBool } = global.SN_PREFERENZE_COMUNI;

  // Quanto stringe un modo: scendere di rigore abbassa una difesa. Il valore attuale ignoto vale il più stretto.
  const RIGORE_COOKIE = { manual: 0, default: 1, privacy: 2 };
  const RIGORE_IMPRONTA = { off: 0, default: 1, privacy: 2 };
  function scende(rigore, nuovo, attuale) {
    const prima = Object.prototype.hasOwnProperty.call(rigore, attuale) ? rigore[attuale] : 2;
    return rigore[nuovo] < prima;
  }

  const VOCI = [
    // #737 — sta nella pagina Sicurezza accanto all'ad-block, ma non apre né chiude niente: si applica subito.
    {
      scrive: ['security.adSkip.enabled'],
      aiuto: 'true | false (preme da solo il «Salta» delle pubblicità dei video, per esempio su YouTube, dove manda avanti veloci anche quelle senza «Salta»)',
      costo: 1,
      keys: ['salta_pubblicita', 'salta pubblicità', 'salta pubblicita', 'salta le pubblicità', 'salta le pubblicita',
        'salta annunci', 'salta gli annunci', 'pubblicità dei video', 'pubblicita dei video', 'skip ads', 'salta ads'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { security: { adSkip: { enabled: b } } }, label: `Salta le pubblicità dei video → ${b ? 'attivo' : 'disattivato'}` };
      },
    },
    // #1974 — accanto a «Salta», indipendente da lui: vale dal prossimo video aperto.
    {
      scrive: ['security.youtubeAds.enabled'],
      aiuto: 'true | false (toglie le pubblicità di YouTube prima che partano, coi video incorporati in altri siti)',
      costo: 1,
      keys: ['blocca_pubblicita_youtube', 'blocca le pubblicità di youtube', 'blocca le pubblicita di youtube',
        'pubblicità di youtube', 'pubblicita di youtube', 'pubblicità youtube', 'pubblicita youtube', 'annunci di youtube',
        'youtube ads', 'blocco youtube'],
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { security: { youtubeAds: { enabled: b } } }, label: `Blocca le pubblicità di YouTube → ${b ? 'attivo' : 'disattivato'}` };
      },
    },

    // ── Sicurezza / privacy — costo 2; spegnere una protezione abbassa una difesa ──
    {
      scrive: ['security.protectIpLeak'],
      aiuto: 'true | false (anti-leak WebRTC)',
      keys: ['protezione_ip', 'protezione ip', 'proteggi ip', 'protezione ip locale', 'webrtc', 'protezione webrtc', 'ip locale'],
      costo: 2,
      allenta: (r) => r.partial.security.protectIpLeak === false,
      risk: 'Controlla la protezione che impedisce ai siti di scoprire il tuo indirizzo IP locale '
        + 'tramite WebRTC. Disattivarla espone più informazioni sulla tua rete ai siti che visiti.',
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { security: { protectIpLeak: b } }, label: `Protezione IP locale (WebRTC) → ${b ? 'attiva' : 'disattivata'}` };
      },
    },
    {
      scrive: ['security.blockPopups'],
      aiuto: 'true | false',
      keys: ['blocco_popup', 'blocco popup', 'blocca popup', 'popup', 'finestre popup'],
      costo: 2,
      allenta: (r) => r.partial.security.blockPopups === false,
      risk: 'Controlla il blocco delle finestre popup. Disattivarlo permette ai siti di aprire '
        + 'finestre da soli, anche pubblicitarie o ingannevoli.',
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { security: { blockPopups: b } }, label: `Blocco popup → ${b ? 'attivo' : 'disattivato'}` };
      },
    },
    {
      scrive: ['security.safeBrowse.enabled'],
      aiuto: 'true | false (avviso sui siti pericolosi; spento ferma la lista nera di Google, l\'età del dominio e il giudizio AI, '
        + 'restano gli avvisi che Filo decide da solo dall\'indirizzo)',
      keys: ['navigazione_sicura', 'navigazione sicura', 'rilevamento siti pericolosi', 'siti pericolosi', 'safe browsing', 'safebrowsing', 'protezione phishing', 'rilevamento phishing'],
      costo: 2,
      allenta: (r) => r.partial.security.safeBrowse.enabled === false,
      risk: 'Controlla il rilevamento dei siti pericolosi (phishing e malware). Spegnerlo toglie l’avviso sui siti '
        + 'nella lista nera di Google, il controllo dell’età del dominio e il giudizio AI; restano solo gli avvisi '
        + 'che Filo decide da solo dall’indirizzo, come quello su un sosia di un marchio.',
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { security: { safeBrowse: { enabled: b } } }, label: `Rilevamento siti pericolosi → ${b ? 'attivo' : 'disattivato'}` };
      },
    },
    {
      scrive: ['security.downloads.confirmExecutables'],
      aiuto: 'true | false (chiede prima di scaricare o aprire un programma)',
      keys: ['conferma_programmi', 'conferma programmi', 'conferma prima di scaricare un programma',
        'chiedi prima di scaricare un programma', 'avviso programmi scaricati', 'download eseguibili',
        'scaricamento programmi', 'file eseguibili'],
      costo: 2,
      allenta: (r) => r.partial.security.downloads.confirmExecutables === false,
      risk: 'Controlla l’avviso prima che un programma (.exe, .msi, .dmg, .iso, .sh…) entri nella cartella '
        + 'Download e prima che “Apri file” lo esegua. Disattivarlo fa scendere e aprire i programmi '
        + 'senza domande, anche quelli di un sito sbagliato.',
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return {
          partial: { security: { downloads: { confirmExecutables: b } } },
          label: `Conferma prima di scaricare un programma → ${b ? 'attiva' : 'disattivata'}`,
        };
      },
    },
    {
      scrive: ['security.cookies.mode'],
      aiuto: '"manuale" | "automatico" | "privacy" (per tutti i siti; il banner di un sito solo sta in siti_con_banner)',
      keys: ['gestione_cookie', 'gestione cookie', 'gestione dei cookie', 'cookie', 'banner cookie', 'banner dei cookie'],
      costo: 2,
      allenta: (r, at) => scende(RIGORE_COOKIE, r.partial.security.cookies.mode, at && at.security && at.security.cookies && at.security.cookies.mode),
      risk: 'Decide come Filo gestisce i cookie dei siti. Le modalità più permissive aumentano '
        + 'il tracciamento pubblicitario; quelle più strette possono farti perdere i login già attivi.',
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase();
        const map = {
          manuale: 'manual', manual: 'manual', 'a mano': 'manual', niente: 'manual', nessuna: 'manual', nessuno: 'manual',
          automatico: 'default', automatica: 'default', default: 'default', predefinito: 'default', auto: 'default', normale: 'default',
          privacy: 'privacy', riservatezza: 'privacy', massima: 'privacy', isolato: 'privacy', isolata: 'privacy',
        };
        const mode = map[s];
        // #1279.1 — un sito nominato qui non deve cambiare la modalità di tutti: la strada è l'elenco dei siti coi banner.
        if (!mode && /\b(sito|siti|qui|pagina|scheda)\b|\.[a-z]{2,}\b/.test(s)) {
          return {
            rifiuto: 'la modalità dei cookie vale per tutti i siti',
            perModello: 'Per un sito solo usa la chiave siti_con_banner: «aggiungi questo sito» fa rivedere il banner, '
              + '«togli questo sito» torna a rifiutarlo.',
          };
        }
        if (!mode) return null;
        const labelMode = { manual: 'Manuale', default: 'Automatico', privacy: 'Privacy' }[mode];
        return { partial: { security: { cookies: { mode } } }, label: `Gestione cookie → ${labelMode}` };
      },
    },
    {
      scrive: ['security.fingerprint.mode'],
      aiuto: '"off" | "default" | "privacy" (anti-fingerprinting)',
      keys: ['fingerprint', 'anti-fingerprinting', 'anti fingerprinting', 'antifingerprint', 'impronta digitale', 'protezione impronta', 'protezione fingerprint'],
      costo: 2,
      allenta: (r, at) => scende(RIGORE_IMPRONTA, r.partial.security.fingerprint.mode, at && at.security && at.security.fingerprint && at.security.fingerprint.mode),
      risk: 'Controlla la protezione contro il fingerprinting, cioè il riconoscimento del tuo '
        + 'browser tra un sito e l’altro. Cambiarla incide sulla tua privacy e su come i siti ti identificano.',
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase();
        const map = {
          off: 'off', no: 'off', disattivato: 'off', disattivata: 'off', spento: 'off', spenta: 'off', niente: 'off', nessuna: 'off',
          default: 'default', automatico: 'default', automatica: 'default', normale: 'default', settimanale: 'default', auto: 'default', attivo: 'default', attiva: 'default', standard: 'default',
          privacy: 'privacy', riservatezza: 'privacy', massima: 'privacy', massimo: 'privacy', sessione: 'privacy', 'per sessione': 'privacy',
        };
        const mode = map[s];
        if (!mode) return null;
        const labelMode = { off: 'Disattivato', default: 'Standard', privacy: 'Privacy' }[mode];
        return { partial: { security: { fingerprint: { mode } } }, label: `Anti-fingerprinting → ${labelMode}` };
      },
    },
  ];

  global.SN_PREFERENZE_SICUREZZA = { VOCI };
})(typeof globalThis !== 'undefined' ? globalThis : self);
