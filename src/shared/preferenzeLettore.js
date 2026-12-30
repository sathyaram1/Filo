// Le voci del lettore dei file (#3493) e di Filo come programma che li apre (#1435): a parole le usa preferences.js, nella
// pagina delle Preferenze il riquadro «File di testo e di codice». Il valore di serie sta in constants.js.

(function (global) {
  'use strict';

  // `id`: il controllo in Preferenze. `detto`: come si legge nella frase che annuncia il cambio.
  const VOCI = [
    { k: 'lettore.password', id: 'lettorePassword', detto: 'Password coperte nei file', si: 'sì', no: 'no',
      aiuto: 'nel lettore dei file le password e le chiavi sono fatte di puntini; spenta, si leggono',
      keys: ['password coperte nei file', 'copri le password nei file', 'password dei file', 'lettore.password'] },
    { k: 'lettore.aggiusta', id: 'lettoreAggiusta', detto: 'Proposta di aggiustare un file rotto', si: 'attiva', no: 'spenta',
      aiuto: 'se una modifica rompe un file, il lettore propone la correzione con un tasto',
      keys: ['proposta di aggiustare il file', 'aggiusta i file rotti', 'correzione del file rotto', 'lettore.aggiusta'] },
    { k: 'lettore.spazio', id: 'lettoreSpazio', detto: 'Proposta di togliere lo spazio incollato', si: 'attiva', no: 'spenta',
      aiuto: 'incollato un valore con uno spazio in fondo, il lettore propone di toglierlo',
      keys: ['spazio in fondo', 'togli lo spazio in fondo', 'spazio incollato', 'lettore.spazio'] },
    { k: 'lettore.segui', id: 'lettoreSegui', detto: 'Seguire un log che cresce', si: 'sì', no: 'no',
      aiuto: 'un log aperto resta sull\'ultima riga mentre un altro programma ci scrive',
      keys: ['segui il log', 'segui i log', 'log dal vivo', 'lettore.segui'] },
    { k: 'lettore.markdown', id: 'lettoreMarkdown', detto: 'Markdown aperto come pagina', si: 'sì', no: 'no, come testo',
      aiuto: 'i file .md si aprono impaginati; spenta, come testo',
      keys: ['markdown come pagina', 'markdown impaginato', 'forma del markdown', 'lettore.markdown'] },
    { k: 'lettore.tabella', id: 'lettoreTabella', detto: 'CSV aperto come tabella', si: 'sì', no: 'no, come testo',
      aiuto: 'i file .csv e .tsv aperti dall\'Editor si vedono in tabella; spenta, come testo',
      keys: ['csv come tabella', 'forma del csv', 'csv in tabella', 'lettore.tabella'] },
    { k: 'lettore.voci', id: 'lettoreVoci', detto: 'JSON aperto a voci', si: 'sì', no: 'no, come testo',
      aiuto: 'i file .json si aprono a voci che si aprono e si chiudono; spenta, come testo',
      keys: ['json a voci', 'forma del json', 'json ad albero', 'lettore.voci'] },
    { k: 'lettore.log', id: 'lettoreLog', detto: 'Log aperto come registro', si: 'sì', no: 'no, come testo',
      aiuto: 'i file .log si aprono dal fondo e in sola lettura; spenta, come testo da modificare',
      keys: ['log come registro', 'forma del log', 'log dal fondo', 'lettore.log'] },
    { k: 'editorCodice.predefinito', id: 'editorCodicePredefinito', spenta: true, sistema: true, detto: 'Filo programma per i file di codice', si: 'sì', no: 'no',
      aiuto: 'Filo diventa il programma che apre col doppio clic i file di codice del computer, .js .py .json e simili, e i tipi scelti accanto; spento rimette i programmi di prima',
      keys: ['programma predefinito per il codice', 'programma predefinito per i file di codice', 'apri i file di codice con filo',
        'filo apre il codice', 'associazioni dei file', 'editor di codice predefinito', 'editorcodice', 'editorcodice.predefinito'] },
    ...[['md', 'i Markdown (.md)', true], ['json', 'i JSON', true], ['csv', 'i CSV', false], ['log', 'i log', false], ['txt', 'i file di testo (.txt)', false]].map(([t, nome, accesa]) => ({
      k: `editorCodice.${t}`, id: `editorCodice${t[0].toUpperCase()}${t.slice(1)}`, spenta: !accesa, sistema: true, detto: `Doppio clic su ${nome} con Filo`, si: 'sì', no: 'no',
      aiuto: `quando Filo è il programma per i file di codice, il doppio clic apre con Filo anche ${nome}`,
      keys: [`apri i ${t} con filo`, `apri i file ${t} con filo`, `doppio clic sui ${t}`, `editorcodice.${t}`],
    })),
  ];
  const SPIEGA = Object.freeze({ clic: 'solo quando lo chiedo', livello: 'da sola, se il livello di privacy lo permette', mai: 'mai' });

  const dentro = (s, k) => { const [a, b] = k.split('.'); return s && s[a] ? s[a][b] : undefined; };
  const salvato = (s, k) => {
    if (k === 'lettore.spiega') { const v = dentro(s, k); return Object.hasOwn(SPIEGA, v) ? v : dentro(global.SN_CONST.DEFAULT_SETTINGS, k); }
    const voce = VOCI.find((x) => x.k === k);
    if (!voce) return undefined;
    return voce.spenta ? dentro(s, k) === true : dentro(s, k) !== false;
  };

  function setters({ parsePrefBool }) {
    const parte = (k, v) => { const [a, b] = k.split('.'); return { [a]: { [b]: v } }; };
    return [
      {
        scrive: ['lettore.spiega'],
        costo: 1,
        aiuto: '"clic" | "livello" | "mai" (la frase in cima a un file che dice cos\'è la scrive un modello, che ne legge l\'inizio senza le password: "clic" solo quando si preme «Spiega»; "livello" da sola appena si apre il file, se il livello di privacy è «Tutto in anticipo», mai per log e tabelle, circa 0,03 $ al mese; "mai" non compare)',
        keys: ['spiegazione dei file', 'spiega i file', 'spiegazione automatica dei file', 'lettore.spiega'],
        build(v) {
          const s = String(v == null ? '' : v).trim().toLowerCase();
          const b = parsePrefBool(v);
          const scelta = /livello|anticipo|automatic|da sol/.test(s) ? 'livello' : /clic|chied/.test(s) ? 'clic' : /^mai$/.test(s) ? 'mai' : b === null ? null : b ? 'livello' : 'clic';
          return scelta ? { partial: parte('lettore.spiega', scelta), label: `Spiegazione dei file → ${SPIEGA[scelta]}` } : null;
        },
      },
      ...VOCI.map((x) => ({
        scrive: [x.k],
        aiuto: `true | false (${x.aiuto})`,
        keys: x.keys,
        costo: x.sistema ? 2 : 1,
        ...(x.sistema ? { risk: 'Acceso, Filo diventa il programma che apre questi file del computer col doppio clic; spegnendolo tornano i programmi di prima.' } : {}),
        build(v) {
          const b = parsePrefBool(v);
          return b === null ? null : { partial: parte(x.k, b), label: `${x.detto} → ${b ? x.si : x.no}` };
        },
      })),
    ];
  }

  global.SN_PREFERENZE_LETTORE = Object.freeze({ setters, VOCI, SPIEGA, salvato });
})(typeof globalThis !== 'undefined' ? globalThis : self);
