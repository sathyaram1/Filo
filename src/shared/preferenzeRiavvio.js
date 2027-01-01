// Le voci del riavvio del computer, a parole (#4308): le usa preferences.js, come quelle della salute del computer.

(function (global) {
  'use strict';

  if (!global.SN_RIAVVIO_PC && typeof require === 'function') require('./riavvioPc.js');
  // Altrove non si sa se un aggiornamento aspetta un riavvio: la voce non c'è, come in Preferenze.
  function fuoriDaWindows() {
    if (!global.SN_TASTI && typeof require === 'function') require('./tasti.js');
    return global.SN_TASTI.piattaforma() !== 'win32';
  }

  function setters({ parsePrefBool, durataDetta }) {
    const interruttore = (campo, nome, aiuto, keys) => ({
      scrive: [`riavvioPc.${campo}`],
      costo: 1,
      nascosta: fuoriDaWindows,
      aiuto: `true | false (${aiuto})`,
      keys: [...keys, `riavviopc.${campo.toLowerCase()}`],
      build(v) {
        const b = parsePrefBool(v);
        return b === null ? null : { partial: { riavvioPc: { [campo]: b } }, label: `${nome} → ${b ? 'attivo' : 'spento'}` };
      },
    });
    return [
      interruttore('soloAvviso', 'Riavvio del PC, avvisami soltanto', 'quando un aggiornamento di Windows aspetta un riavvio Filo lo dice nella home e non lo fa da solo', ['riavvio avvisami soltanto', 'dimmi del riavvio senza farlo']),
      {
        scrive: ['riavvioPc.minuti'],
        costo: 1,
        nascosta: fuoriDaWindows,
        aiuto: 'minuti 5-720 (da quanto il PC è fermo quando Filo lo riavvia per un aggiornamento di Windows)',
        keys: ['riavvio_minuti', 'minuti prima del riavvio', 'attesa prima del riavvio', 'riavviopc.minuti'],
        build(v) {
          const n = durataDetta(v, 'min', () => 'min');
          if (n == null || n.rifiuto) return n;
          const [min, max] = global.SN_RIAVVIO_PC.LIMITI.minuti;
          if (n < min || n > max) return { rifiuto: `${Math.round(n)} minuti è fuori dai limiti: da ${min} a ${max} minuti` };
          return { partial: { riavvioPc: { minuti: Math.round(n) } }, label: `Riavvio del PC, da quanto è fermo → ${Math.round(n)} minuti` };
        },
      },
      interruttore('acceso', 'Riavvio del PC quando non lo usi', 'Filo riavvia il PC da solo quando un aggiornamento di Windows lo chiede, nessuno lo usa e non c\'è niente da perdere; spento resta solo l\'avviso dell\'ora fissata da Windows', ['riavvio_automatico', 'riavvio automatico del pc', 'riavvia da solo', 'riavviare da solo', 'riavvio del computer']),
    ];
  }

  global.SN_PREFERENZE_RIAVVIO = { setters };
})(typeof globalThis !== 'undefined' ? globalThis : self);
