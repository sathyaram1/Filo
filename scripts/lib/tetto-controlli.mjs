// Il tetto di durata di un lancio di finish:check (#2777): sotto Claude Code un comando in sottofondo muore a due ore,
// e un ramo largo ne chiede tre. I controlli si fermano da sé fra un lotto e l'altro e il rilancio riprende dai verdi.
// Regole: tests/unit/tettoControlli.test.mjs.

// Lo stesso conto della durata prevista: la stima e la fermata non devono dire cose diverse.
export const SECONDI_PER_SPEC = [20, 30];
export const MINUTI_UNIT = [4, 8];

// run_in_background regge al più 7.200.000 ms; i 20 minuti di scarto coprono uno spec lento oltre la media.
export const TETTO_COMANDO_MIN = 120;
export const TETTO_LANCIO_MIN = 100;
// Dopo l'ultimo lotto girano ancora le prove importanti (tetto di 4 minuti, più l'avvio).
export const MINUTI_DOPO_GLI_SPEC = 8;
// Un lotto a tempo dura al più una decina di minuti: è il passo con cui il lancio decide se fermarsi.
export const SPEC_PER_LOTTO = 20;
export const USCITA_A_META = 40;
export const VAR_TETTO = 'FILO_TETTO_CONTROLLI_MIN';

/**
 * Il tetto del lancio in minuti, o 0 se non ce n'è: `FILO_TETTO_CONTROLLI_MIN` se c'è (0 lo spegne), altrimenti
 * TETTO_LANCIO_MIN dentro Claude Code (CLAUDECODE=1) e nessuno in un terminale. PURA.
 */
export function minutiDelTetto(env = {}) {
  const scritto = env && env[VAR_TETTO] !== undefined ? String(env[VAR_TETTO]).trim() : '';
  if (scritto) {
    const n = Number(scritto);
    if (!Number.isFinite(n) || n < 0) return { minuti: 0, errore: `${VAR_TETTO}=${scritto} non è un numero di minuti (0 toglie il tetto): non ho fatto niente.` };
    return { minuti: n };
  }
  return { minuti: env && env.CLAUDECODE === '1' ? TETTO_LANCIO_MIN : 0 };
}

/** Quanti lanci servono, al caso peggiore, per `nSpec` spec con un tetto di `minuti`. PURA. */
export function lanciPrevisti(nSpec, minuti) {
  const n = Math.max(0, Math.floor(Number(nSpec) || 0));
  if (!(minuti > 0) || !n) return 1;
  const perLancio = Math.max(1, Math.floor(((minuti - MINUTI_UNIT[1] - MINUTI_DOPO_GLI_SPEC) * 60) / SECONDI_PER_SPEC[1]));
  return Math.ceil(n / perLancio);
}

/**
 * Il tetto di questo lancio: `cePosto(n)` dice se un lotto di n spec finisce in tempo (il primo parte sempre, se no
 * un lancio lento non andrebbe mai avanti), `lottoCorso()` lo conta, `rimasti` raccoglie gli spec non corsi.
 */
export function apriTetto(minuti, { inizio = Date.now(), ora = () => Date.now() } = {}) {
  if (!(minuti > 0)) return null;
  let lotti = 0;
  return {
    minuti,
    specPerLotto: SPEC_PER_LOTTO,
    rimasti: [],
    trascorsiMin: () => (ora() - inizio) / 60000,
    cePosto(nSpec) {
      if (!lotti) return true;
      return this.trascorsiMin() + (nSpec * SECONDI_PER_SPEC[1]) / 60 + MINUTI_DOPO_GLI_SPEC <= minuti;
    },
    lottoCorso() { lotti += 1; },
  };
}

/** Il messaggio di un lancio fermato dal suo tetto, con i verdi già in memoria. PURA. */
export function testoAMeta({ minuti, rimasti, verdi = 0 }) {
  const n = (rimasti || []).length;
  return `⏸ Controlli a metà, non ancora passati: questo lancio ha un tetto di ${minuti} minuti (un comando in sottofondo di Claude Code muore a ${TETTO_COMANDO_MIN}) e restano ${n} spec da correre${verdi ? `, ${verdi} sono già verdi su questo contenuto` : ''}.\n`
    + '  Rilancia lo stesso comando, in sottofondo e senza cambiare il ramo: riprende dagli spec non ancora verdi. Non è un guasto.';
}
