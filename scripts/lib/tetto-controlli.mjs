// Il tetto di durata di un lancio di finish:check (#2777): sotto Claude Code un comando in sottofondo muore a due ore,
// e un ramo largo ne chiede tre. I controlli si fermano da sé fra un lotto e l'altro e il rilancio riprende dai verdi.
// Regole: tests/unit/tettoControlli.test.mjs.

import { MARGINE_RILASCIO_MIN } from './limite-sessione.mjs';
import { specDaRiprendere } from './spec-verdi.mjs';

// Lo stesso conto della durata prevista: la stima e la fermata non devono dire cose diverse.
export const SECONDI_PER_SPEC = [20, 30];
export const MINUTI_UNIT = [4, 8];
// Quanto android:prepara può restare dentro i controlli: da solo insiste fin quando serve, qui la durata è annunciata.
// Due corse da cartelle vuote hanno chiesto 8 e 13 minuti, quasi tutti per un file solo: oltre il doppio della peggiore.
export const MINUTI_PREPARA_ANDROID = 30;
// android:prepara e android:test insieme: con SDK e librerie già lì, e scaricandoli (patterns/android-si-costruisce-senza-rete.md).
export const MINUTI_ANDROID = [1, MINUTI_PREPARA_ANDROID + 2];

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
 * TETTO_LANCIO_MIN dentro Claude Code (CLAUDECODE=1) e nessuno in un terminale. Una sessione che si spegne prima
 * (`restantiSessioneMin`, lib/limite-sessione) lo accorcia, anche spento: lì il lancio morirebbe senza dirlo (#3108). PURA.
 */
export function minutiDelTetto(env = {}, { restantiSessioneMin = Infinity } = {}) {
  const scritto = env && env[VAR_TETTO] !== undefined ? String(env[VAR_TETTO]).trim() : '';
  let minuti = env && env.CLAUDECODE === '1' ? TETTO_LANCIO_MIN : 0;
  if (scritto) {
    const n = Number(scritto);
    if (!Number.isFinite(n) || n < 0) return { minuti: 0, errore: `${VAR_TETTO}=${scritto} non è un numero di minuti (0 toglie il tetto): non ho fatto niente.` };
    minuti = n;
  }
  if (Number.isFinite(restantiSessioneMin)) {
    const perSessione = Math.max(1, Math.floor(restantiSessioneMin - MARGINE_RILASCIO_MIN));
    if (!minuti || perSessione < minuti) return { minuti: perSessione, perSessione: true };
  }
  return { minuti };
}

/** I lotti a tempo di un gruppo di spec, quelli fra cui il lancio decide se fermarsi. PURA. */
export function aLotti(lista, perLotto = SPEC_PER_LOTTO) {
  const passi = [];
  for (let i = 0; i < lista.length; i += perLotto) passi.push(lista.slice(i, i + perLotto));
  return passi;
}

/**
 * Quanti lanci servono, al caso peggiore, per i gruppi di spec (un numero, o uno per gruppo: aree toccate, rossi
 * noti) con un tetto di `minuti`. Simula i lanci con la stessa fermata a lotti interi del lancio vero (#2777.1):
 * un conto a parte per spec prometteva meno lanci, perché la coda del lancio dove un lotto non sta resta vuota.
 * `androidPronto`: SDK e librerie sono già qui, come al rilancio, e nemmeno il primo di questi lanci li scarica. PURA.
 */
export function lanciPrevisti(gruppi, minuti, { android = false, androidPronto = false } = {}) {
  const resti = (Array.isArray(gruppi) ? gruppi : [gruppi]).map((g) => Math.max(0, Math.floor(Number(g) || 0)));
  if (!(minuti > 0) || !resti.some(Boolean)) return 1;
  let lanci = 0;
  while (resti.some(Boolean)) {
    lanci += 1;
    // Unit e prove Android girano a ogni lancio, al loro tetto; dal secondo l'SDK e le librerie ci sono già.
    let min = MINUTI_UNIT[1] + (android ? MINUTI_ANDROID[lanci === 1 && !androidPronto ? 1 : 0] : 0);
    const tetto = apriTetto(minuti, { inizio: 0, ora: () => min * 60000 });
    resti.forEach((n, g) => {
      for (const lotto of aLotti(new Array(n).fill(g), tetto.specPerLotto)) {
        if (!tetto.corre(lotto)) continue;
        min += (lotto.length * SECONDI_PER_SPEC[1]) / 60;
        resti[g] -= lotto.length;
      }
    });
  }
  return lanci;
}

/**
 * La durata prevista dei controlli, da quanti spec correranno (un numero, o uno per gruppo come li lancia
 * runSpecsALotti): la si stampa prima di partire, perché una durata fissa promessa nei ruoli faceva uccidere i controlli
 * a metà da chi li aspettava (#2178). Oltre `tettoMin` dice anche quanti lanci serviranno (#2777). `android`: girano le
 * sue prove (`androidPronto`: senza niente da scaricare); `giaVerdi`: gli spec scelti che un lancio precedente ha già
 * passato, e questo salta. PURA.
 */
export function stimaDurataControlli(nSpec, tettoMin = 0, { android = false, androidPronto = false, giaVerdi = 0 } = {}) {
  const gruppi = (Array.isArray(nSpec) ? nSpec : [nSpec]).map((g) => Math.max(0, Math.floor(Number(g) || 0)));
  const n = gruppi.reduce((s, g) => s + g, 0);
  const androidDa = android ? MINUTI_ANDROID[0] : 0;
  const androidA = android ? MINUTI_ANDROID[androidPronto ? 0 : 1] : 0;
  const quantoAndroid = androidPronto ? `circa ${androidDa} minuto: SDK e librerie ci sono già` : `da ${androidDa} a ${androidA} minuti, i più lunghi se l'SDK e le librerie sono da scaricare`;
  const da = MINUTI_UNIT[0] + androidDa + Math.floor((n * SECONDI_PER_SPEC[0]) / 60);
  const a = MINUTI_UNIT[1] + androidA + Math.ceil((n * SECONDI_PER_SPEC[1]) / 60);
  const saltati = giaVerdi > 0 ? `; ${giaVerdi} già verdi, non li rifaccio` : '';
  const cosa = `${n || android ? 'unit' : 'solo unit'}${android ? `, prove Android (da ${androidDa} a ${androidA} minuti, i più lunghi se l'SDK e le librerie sono da scaricare)` : ''}`
    + (n ? ` più ${n} spec, circa mezzo minuto l'uno con un worker${saltati}`
      : giaVerdi > 0 ? `: gli spec scelti (${giaVerdi}) sono già verdi` : ', nessuno spec scelto');
  const lanci = tettoMin > 0 ? lanciPrevisti(gruppi, tettoMin, { android }) : 1;
  const oltre = lanci > 1
    ? `\n  Più del tetto di un lancio (${tettoMin} minuti): mi fermo fra un lotto e l'altro, e il rilancio sullo stesso commit riprende dai verdi. Servono fino a ${lanci} lanci, questo compreso.`
    : '';
  return { da, a, lanci, testo: `▸ Durata prevista: da ${da} a ${a} minuti (${cosa}).${oltre}` };
}

/** La stima di un lancio che salta i `verdi` (Set, o null senza memoria) fra i gruppi di spec scelti (#2777.1). PURA. */
export function stimaDelLancio(gruppi, verdi, tettoMin = 0, { android = false } = {}) {
  const divisi = gruppi.map((g) => specDaRiprendere(g, verdi));
  return stimaDurataControlli(divisi.map((d) => d.restano.length), tettoMin, { android, giaVerdi: divisi.reduce((s, d) => s + d.saltati.length, 0) });
}

/**
 * Il tetto di questo lancio: `corre(lotto)` dice se il lotto parte, e se no lo mette fra i `rimasti` insieme a tutti
 * quelli dopo. `cePosto(n)`: un lotto di n spec finisce in tempo (il primo parte sempre, se no un lancio lento non
 * andrebbe mai avanti).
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
    corre(lotto) {
      if (this.rimasti.length || !this.cePosto(lotto.length)) { this.rimasti.push(...lotto); return false; }
      this.lottoCorso();
      return true;
    },
  };
}

/** I minuti che questo lancio dà ad android:prepara: mai oltre il momento in cui ha promesso di fermarsi. PURA. */
export const minutiPreparaAndroid = (tetto) => Math.max(1, Math.min(MINUTI_PREPARA_ANDROID,
  tetto ? Math.floor(tetto.minuti - tetto.trascorsiMin() - MINUTI_DOPO_GLI_SPEC) : Infinity));

/** Il messaggio di un lancio fermato dal suo tetto, con i verdi già in memoria. PURA. */
export function testoAMeta({ minuti, rimasti, verdi = 0, perSessione = false, rigaVerdi = '' }) {
  const n = (rimasti || []).length;
  if (perSessione) {
    // La memoria dei verdi muore con la macchina della sessione: viaggia nel piano, o la sessione dopo li rifà tutti (#3108).
    const riga = rigaVerdi
      ? `  Nel piano copia questa riga così com'è: chi riprende sullo stesso contenuto non rifà i ${verdi} spec già verdi.\n  ${rigaVerdi}\n`
      : '';
    return `⏸ Controlli a metà, non ancora passati: la sessione cloud si spegne fra poco, e questo lancio si è fermato dopo ${minuti} minuti per lasciarti il tempo di consegnare. Restano ${n} spec da correre.\n`
      + '  Non rilanciarlo qui: consegna il piano aggiornato (coi controlli fra le cose da fare) e rilascia il biglietto con --ripresa. Chi riprende li rilancia sul ramo. Non è un guasto.\n'
      + riga;
  }
  return `⏸ Controlli a metà, non ancora passati: questo lancio ha un tetto di ${minuti} minuti (un comando in sottofondo di Claude Code muore a ${TETTO_COMANDO_MIN}) e restano ${n} spec da correre${verdi ? `, ${verdi} sono già verdi su questo contenuto` : ''}.\n`
    + '  Rilancia lo stesso comando, in sottofondo e senza cambiare il ramo: riprende dagli spec non ancora verdi. Non è un guasto.';
}

/**
 * Come esce un lancio fermato dal tetto. Con i controlli di logica o le prove Android già rossi l'esito finale è rosso
 * comunque: rilanciare uguale costerebbe un altro lancio intero per arrivarci (#2777.1), quindi esce rosso e chiede di
 * sistemare. PURA.
 */
export function uscitaAlTetto({ minuti, rimasti, verdi = 0, unitRossi = false, androidRosso = false, perSessione = false, rigaVerdi = '' }) {
  if (!unitRossi && !androidRosso) return { codice: USCITA_A_META, testo: testoAMeta({ minuti, rimasti, verdi, perSessione, rigaVerdi }) };
  const n = (rimasti || []).length;
  return {
    codice: 1,
    testo: `✗ ${unitRossi ? 'Controlli di logica rossi' : 'Prove Android rosse'}, più sopra: non pubblico. Sistema e rilancia.\n  Al tetto del lancio (${minuti} minuti) restavano ancora ${n} spec da correre: non rilancio uguale, l'esito sarebbe rosso comunque.`,
  };
}
