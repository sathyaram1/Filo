// Il rilascio di un lavoro da riprendere, non guasto: la sessione al limite (`--ripresa`, #3108) e il contenitore
// ripartito sotto il worker (`--ripresa … --se-ripetuta`, #4028), dove la seconda di fila la giudica il server.
// Regole: tests/unit/limiteSessione.test.mjs e tests/unit/ripartenzaContenitore.test.mjs.

import { execFileSync } from './lanci-nascosti.cjs';
import { memoriaSpecVerdi, rigaVerdi } from './spec-verdi.mjs';

// Il dove-sono-arrivato di chi rilascia da sé: il racconto sta nel piano, qui basta una riga per chi guarda.
export const RIPRESA_MAX = 1000;
// Il testo della veglia porta il campione della memoria; quanto ne accetta il server (filo-security, routine/riavvio.js).
export const RIPARTENZA_MAX = 4000;
export const VERDI_MAX = 64 * 1024;

/** La nota del rapporto per un rilascio alla fine della sessione. PURA. */
export function notaRipresa(testo) {
  return `ripresa: la sessione si spegne prima della fine del lavoro, rilascio senza esito per chi riprende dal ramo e dal piano. Dove sono arrivato: ${String(testo || '').trim()}`;
}

/**
 * `--ripresa` e `--se-ripetuta` dalla riga di comando: { ripresa, seRipetuta } o { errore }. Il guasto di riserva lo passa
 * solo la veglia: a un worker vivo, che rilascia da sé, il contenitore non è ripartito sotto. PURA.
 */
export function leggiRipresa({ ripresa: testo, 'se-ripetuta': riserva, guasto = '', processo = '', role = '' } = {}) {
  const ripresa = typeof testo === 'string' ? testo.trim() : '';
  const seRipetuta = typeof riserva === 'string' ? riserva.trim() : '';
  const max = seRipetuta ? RIPARTENZA_MAX : RIPRESA_MAX;
  if (riserva !== undefined && !(seRipetuta && ripresa && role === 'orchestrator')) {
    return { errore: '--se-ripetuta vuole il guasto di riserva, e vale solo con --ripresa e --role orchestrator: la scrive la veglia.' };
  }
  if (testo === undefined) return { ripresa: '', seRipetuta: '' };
  if (!ripresa) return { errore: '--ripresa vuole dove sei arrivato: --ripresa "…".' };
  if (ripresa.length > max) return { errore: `--ripresa ha ${ripresa.length} caratteri, il massimo è ${max}: accorcialo (il resto va nel piano).` };
  if (guasto || processo) return { errore: '--ripresa non va con --guasto o --processo: la sessione al limite non è un guasto né una domanda.' };
  return { ripresa, seRipetuta };
}

/** I controlli già verdi sul contenuto della punta di `root`, nella riga che chi riprende sa rileggere; '' senza. */
function verdiDellaPunta(root) {
  try {
    const sha = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    const m = memoriaSpecVerdi(root, sha);
    return m ? rigaVerdi(m.chiave, m.verdi) : '';
  } catch (_) {
    return '';
  }
}

/** Il campo `riavvio` del rilascio. Una riga dei verdi oltre il tetto non parte, e il testo lo dice. */
export function campoRiavvio(testo, root) {
  const verdi = root ? verdiDellaPunta(root) : '';
  if (verdi.length <= VERDI_MAX) return { testo, ...(verdi ? { verdi } : {}) };
  return { testo: `${testo} L'elenco dei controlli già verdi è troppo lungo (${verdi.length} caratteri): si rifanno.`.slice(0, RIPARTENZA_MAX) };
}
