// Le voci del lettore audio (#3492), a parole: se si apre, cosa parte da solo, la coda, le proposte. Le usa preferences.js.

(function (global) {
  'use strict';

  const { parsePrefBool } = global.SN_PREFERENZE_COMUNI;
  if (!global.SN_LETTORE_AUDIO && typeof require === 'function') require('./lettoreAudio.js');
  const { PROPOSTE } = global.SN_LETTORE_AUDIO;

  const VOCI = [
    ...[
      ['attivo', 1, 'true | false (un audio aperto in Filo va nel lettore con onda e testo; spento, la barra semplice)',
        ['lettore_audio', 'lettore audio', 'lettore di audio', 'lettore musicale', 'lettoreaudio.attivo'], 'Lettore audio'],
      ['coda', 1, 'true | false (nel lettore audio, finito un brano parte il prossimo della cartella)',
        ['coda_audio', 'coda del lettore audio', 'brano successivo automatico', 'passa al brano dopo', 'riproduzione continua', 'lettoreaudio.coda'], 'Passa al brano dopo della cartella'],
      ['pausaConAltri', 1, 'true | false (la musica del lettore si ferma quando in Filo parte un altro suono, e poi riprende)',
        ['pausa_musica_altri_suoni', 'pausa della musica', 'ferma la musica con altri suoni', 'pausa automatica della musica', 'lettoreaudio.pausaconaltri'], 'Pausa della musica quando parte un altro suono'],
      // Costo 2: acceso, la voce di altre persone parte verso un modello senza un gesto.
      ['trascriviDaSolo', 2, 'true | false (il parlato aperto nel lettore audio si trascrive da solo: l\'audio va al modello di «Detta» senza chiedere; di serie spento)',
        ['trascrivi_da_solo', 'trascrivi da solo', 'trascrizione automatica', 'trascrivi gli audio da solo', 'trascrizione automatica degli audio', 'lettoreaudio.trascrividasolo'], 'Trascrizione automatica degli audio aperti',
        'Ogni vocale o intervista che apri va al modello di «Detta» senza chiedere, con dentro la voce di altre persone, e ogni trascrizione si paga.'],
    ].map(([campo, costo, aiuto, keys, nome, risk]) => ({
      scrive: [`lettoreAudio.${campo}`], aiuto, costo, keys, ...(risk ? { risk } : {}),
      build(v) {
        const b = parsePrefBool(v);
        return b === null ? null : { partial: { lettoreAudio: { [campo]: b } }, label: `${nome} → ${b ? 'sì' : 'no'}` };
      },
    })),
    {
      scrive: ['lettoreAudio.partenza'],
      aiuto: '"musica" | "sempre" | "mai" (cosa parte da solo aprendo un audio nel lettore; di serie solo la musica)',
      costo: 1,
      keys: ['partenza_audio', 'partenza dell\'audio', 'fai partire l\'audio', 'fai partire l\'audio all\'apertura', 'autoplay', 'autoplay audio', 'lettoreaudio.partenza'],
      build(v) {
        const s = String(v == null ? '' : v).trim().toLowerCase();
        const NOMI = { musica: 'solo la musica', sempre: 'sempre', mai: 'mai' };
        const scelta = { 'solo la musica': 'musica', 'solo musica': 'musica', tutto: 'sempre', niente: 'mai' }[s] || s;
        const b = NOMI[scelta] ? null : parsePrefBool(v);
        const partenza = NOMI[scelta] ? scelta : b === null ? null : b ? 'sempre' : 'mai';
        return partenza && { partial: { lettoreAudio: { partenza } }, label: `L'audio parte all'apertura → ${NOMI[partenza]}` };
      },
    },
    {
      scrive: ['lettoreAudio.spente'],
      aiuto: `"nessuna", oppure una o più fra ${PROPOSTE.map((p) => `"${p}"`).join(', ')} (le proposte del lettore audio da non mostrare più; "nessuna" le rimette tutte)`,
      costo: 1,
      keys: ['proposte_lettore_audio', 'proposte del lettore audio', 'proposte spente del lettore audio', 'lettoreaudio.spente'],
      build(v) {
        const s = (Array.isArray(v) ? v.join(' ') : String(v == null ? '' : v)).toLowerCase();
        const spente = ['trascrivi', 'ripeti'].filter((p) => s.includes(p));
        if (!spente.length && !/nessun|niente|vuot|tutte/.test(s)) return null;
        return { partial: { lettoreAudio: { spente } }, label: `Proposte del lettore audio spente → ${spente.join(', ') || 'nessuna'}` };
      },
    },
  ];

  global.SN_PREFERENZE_LETTOREAUDIO = { VOCI };
})(typeof globalThis !== 'undefined' ? globalThis : self);
