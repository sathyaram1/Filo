// Il giro che aspetta il momento per aggiornare Filo da solo (#4296): versione pronta, computer fermo, niente da perdere.
// Chi installa è updater.js; qui si decide quando, e si tiene il motivo per cui non è ancora successo.
// Regole: tests/unit/aggiornamentoDaFermo.test.mjs.
'use strict';

const GIRO_MS = 30 * 1000;
// Un giro arrivato così tardi: il computer dormiva, e chi l'ha svegliato è lì davanti anche senza aver toccato niente.
const SALTO_MS = 3 * GIRO_MS;

// `dip`: ora(), fermoDaMs(), minuti(), pronto() (la versione installabile da sola, o null), impedimento({ ultimo }) (con
// `ultimo` anche la domanda che le pagine sentono), chiudiBene() (salva e lascia il segno: falso se non è riuscito),
// lasciaStare() (toglie il segno), installa({ via, ancora }), cambiato() (il motivo, o l'ora della carta).
function crea(dip) {
  let motivo = null;
  let versione = null;
  let ultimoGiro = null;
  let sveglioDa = -Infinity;
  let occupato = false;
  let timer = null;

  const fermoAbbastanza = () => Math.min(dip.fermoDaMs(), dip.ora() - sveglioDa) >= dip.minuti() * 60 * 1000;

  function nuovoMotivo(m) {
    const prima = motivo;
    motivo = m;
    if ((prima && prima.codice) !== (m && m.codice) || (prima?.scheda?.id) !== (m?.scheda?.id)) dip.cambiato();
  }

  async function guarda() {
    const ora = dip.ora();
    // Un orologio rimesso indietro lascerebbe il risveglio nel futuro, e l'attesa non finirebbe più.
    if (ultimoGiro != null && (ora - ultimoGiro > SALTO_MS || ora < ultimoGiro)) sveglioDa = ora;
    ultimoGiro = ora;
    const p = dip.pronto();
    if (!p) { motivo = null; versione = null; return 'niente'; }
    if (p.versione !== versione) { versione = p.versione; motivo = null; }
    dip.controllaCarta?.();
    // Chi sta usando il computer non cancella il motivo vero, che resta l'ultimo trovato a computer fermo.
    if (!fermoAbbastanza()) return 'in uso';
    // Una pagina che l'ha già detto si richiede subito: ricontrollare rete e file a ogni giro, per lei, non serve.
    const m = await dip.impedimento({ ultimo: motivo?.codice === 'non-salvato' });
    if (m) { nuovoMotivo(m); return m.codice; }
    const r = await dip.installa({
      // Qui la rete e il file scaricato sono già controllati: il finto «stai per chiudere» non arriva per niente alle pagine.
      via: async () => {
        if (!fermoAbbastanza()) return false;
        const ora = await dip.impedimento({ ultimo: true });
        if (ora) { nuovoMotivo(ora); return false; }
        if (!(await dip.chiudiBene())) { nuovoMotivo({ codice: 'salvataggio', frase: 'non riesco a salvare le tue schede' }); return false; }
        return ancora();
      },
      ancora,
    });
    if (r && r.motivo) nuovoMotivo(r.motivo);
    return r && r.ok ? 'installa' : r && r.rinuncia ? 'rinuncia' : 'fallita';
  }

  function ancora() {
    if (fermoAbbastanza()) return true;
    dip.lasciaStare();
    return false;
  }

  async function giro() {
    if (occupato) return 'occupato';
    occupato = true;
    try { return await guarda(); } finally { occupato = false; }
  }

  function avvia() {
    if (timer) return;
    timer = setInterval(() => { giro().catch((e) => console.error('[updater] a computer fermo:', e?.message || e)); }, GIRO_MS);
    timer.unref?.();
  }
  function ferma() { clearInterval(timer); timer = null; }

  return {
    avvia, ferma, giro,
    // La scheda del motivo non c'è più: il motivo nemmeno.
    schedaChiusa: (id) => {
      if (motivo?.scheda?.id === id) nuovoMotivo({ codice: 'attesa', frase: `il computer deve restare fermo per ${dip.minuti()} minuti` });
    },
    // Perché la versione pronta non si è ancora installata.
    motivo: () => motivo || { codice: 'in-uso', frase: `il computer non è mai rimasto fermo per ${dip.minuti()} minuti` },
  };
}

module.exports = { crea, GIRO_MS };
