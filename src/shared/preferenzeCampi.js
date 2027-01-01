// Le voci di ciò che Filo propone e tiene nei campi dei siti, a parole: email, password, indirizzi, carte, testo non
// inviato. Le usa preferences.js, che fra le due email mette il consiglio sull'autonomia (preferenzeAutonomia.js).

(function (global) {
  'use strict';

  const { parsePrefBool, durataDetta } = global.SN_PREFERENZE_COMUNI;

  function testoCampi() {
    return global.SN_TESTO_CAMPI || (typeof require === 'function' ? require('./testoDeiCampi.js') : null);
  }

  const VOCI_EMAIL = [
    // #1124 — il sito riceve l'email solo quando l'utente la sceglie: accendere e spegnere non cede niente.
    {
      scrive: ['propostaEmail.attiva'],
      aiuto: 'true | false (nei campi email o nome utente dei siti propone l\'email dell\'account Filo; il sito la riceve solo se la scegli)',
      keys: ['proposta_email', 'proposta email', 'proponi email', 'proponi la mia email', 'suggerisci email',
        'suggerimento email', 'email nei siti', 'email nei campi', 'autocompila email', 'autocompilazione email',
        'compila email', 'email dell\'account nei siti'],
      costo: 1,
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { propostaEmail: { attiva: b } }, label: `La tua email proposta nei siti → ${b ? 'attiva' : 'spenta'}` };
      },
    },
  ];

  const VOCI = [
    {
      scrive: ['propostaEmail.incognito'],
      aiuto: 'true | false (la stessa proposta dell\'email anche nelle finestre in incognito; di serie spenta)',
      keys: ['proposta_email_incognito', 'proposta email incognito', 'proposta email in incognito',
        'email in incognito', 'suggerisci email in incognito', 'proponi email in incognito'],
      costo: 1,
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { propostaEmail: { incognito: b } }, label: `La tua email proposta anche in incognito → ${b ? 'attiva' : 'spenta'}` };
      },
    },
    // #1762 — accendere non cede niente: il sito riceve un valore solo quando l'utente lo sceglie, e un modello mai.
    ...[
      ['password', 'propone le password salvate nei campi di accesso dei siti', 'Password salvate proposte nei siti', 'attive', 'spente',
        ['proponi le password', 'proponi password', 'password salvate nei siti', 'riempi le password', 'compila le password',
          'autocompila password', 'compilazione password', 'gestore di password']],
      ['indirizzi', 'propone gli indirizzi salvati nei moduli dei siti', 'Indirizzi salvati proposti nei siti', 'attivi', 'spenti',
        ['proponi gli indirizzi', 'proponi indirizzi', 'compila gli indirizzi', 'autocompila indirizzi', 'indirizzi nei siti']],
      ['carte', 'propone le carte salvate nei pagamenti dei siti', 'Carte salvate proposte nei siti', 'attive', 'spente',
        ['proponi le carte', 'proponi carte', 'compila le carte', 'autocompila carte', 'carte di pagamento nei siti']],
      ['salva', 'dopo un accesso, un indirizzo o un pagamento chiede se salvare i dati nuovi; mai in incognito', 'Domanda se salvare password, indirizzi e carte', 'attiva', 'spenta',
        ['chiedi di salvare le password', 'salva le password', 'salvataggio password', 'offri di salvare le password', 'chiedi di salvare']],
      ['porta', 'finché non c’è nessuna password salvata, nei campi di accesso propone di portarle da un altro browser; per portarle adesso c’è il pulsante porta_password', 'Proposta di portare le password da un altro browser', 'attiva', 'spenta',
        ['proponi di portare le password', 'proponi di importare le password', 'proposta di portare le password']],
    ].map(([k, aiuto, nome, si, no, keys]) => ({
      scrive: [`compilazione.${k}`],
      aiuto: `true | false (${aiuto}; Filo non vede cosa è salvato e non lo può leggere)`,
      keys: [`compilazione_${k}`, ...keys],
      costo: 1,
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { compilazione: { [k]: b } }, label: `${nome} → ${b ? si : no}` };
      },
    })),
    // #2378 — il testo resta sul computer: accendere non cede niente. Spegnere cancella quello già tenuto.
    {
      scrive: ['testoDeiCampi.attivo'],
      aiuto: 'true | false (il testo scritto nei campi dei siti torna dopo una ricarica, una scheda chiusa e riaperta o un riavvio di Filo; lo tiene il computer, non il server di Filo; mai password, carte, posta, banche, sanità, pubblica amministrazione né incognito; spento, quello già tenuto si cancella)',
      keys: ['testo_dei_campi', 'testo dei campi', 'testo nei campi', 'conserva il testo', 'conserva testo dei campi',
        'ripristina testo dei campi', 'testo dei moduli', 'bozze dei moduli', 'bozze nei siti', 'non perdere il testo',
        'testo scritto nei siti', 'salva il testo dei campi'],
      costo: 1,
      build(v) {
        const b = parsePrefBool(v);
        if (b === null) return null;
        return { partial: { testoDeiCampi: { attivo: b } }, label: `Il testo dei campi che non si perde → ${b ? 'attivo' : 'spento, e quello tenuto cancellato'}` };
      },
    },
    {
      scrive: ['testoDeiCampi.giorni'],
      aiuto: () => `${testoCampi().GIORNI.join(' | ')} (per quanti giorni resta il testo scritto nei campi dei siti e non inviato; di serie ${testoCampi().GIORNI_DI_SERIE})`,
      keys: ['testo_dei_campi_giorni', 'giorni testo dei campi', 'durata testo dei campi', 'quanto resta il testo dei campi',
        'per quanto conservare il testo', 'scadenza testo dei campi'],
      costo: 1,
      build(v) {
        const R = testoCampi();
        const g = durataDetta(v, 'g');
        if (g && g.rifiuto) return g;
        if (!R.GIORNI.includes(g)) return { rifiuto: `Il testo dei campi può restare ${R.GIORNI.join(', ')} giorni: scegline uno.` };
        return { partial: { testoDeiCampi: { giorni: g } }, label: `Il testo dei campi resta → ${g === 1 ? '1 giorno' : `${g} giorni`}` };
      },
    },
  ];

  global.SN_PREFERENZE_CAMPI = { VOCI_EMAIL, VOCI };
})(typeof globalThis !== 'undefined' ? globalThis : self);
