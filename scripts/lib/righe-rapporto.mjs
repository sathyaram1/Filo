// Le righe corte del rapporto di fine sessione: il testo di un risultato, la riga pulita, quella d'errore, i segni che
// il taglio nasconderebbe. Solo funzioni pure, nessuna lettura di file. Regole: tests/unit/sessionReport.test.mjs.

export const RIGA_ERRORE_MAX = 120;
export const RIGA_COSA_MAX = 60;

/** Il testo di un tool_result, comunque sia impacchettato. PURA. */
export function testoDi(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.map((c) => (typeof c === 'string' ? c : (c && typeof c.text === 'string' ? c.text : ''))).join('\n');
  return '';
}

// Una stringa lunga si legge solo se è un nome, che una chiave a caso non sembra mai: il ramo di un worker (id e ora),
// o parole separate da - e _ o attaccate con le maiuscole, al più con un numero in fondo.
const RAMO_DEL_WORKER = /^[A-Za-z0-9]{1,40}-\d{8}T\d{6}Z$/;
const PAROLE = /^(?:\d{1,8}|[A-Z]?[a-z]{1,20}(?:[A-Z][a-z]{1,20})*\d{0,5})$/;
const eUnNome = (s) => RAMO_DEL_WORKER.test(s) || s.split(/[-_]+/).every((p) => !p || PAROLE.test(p));

/**
 * Una riga da mettere nel rapporto: una riga sola, corta, senza le stringhe lunghe che potrebbero essere un biglietto o
 * una chiave (anche un errore può citarli). PURA.
 */
export function rigaPulita(s, max) {
  const t = String(s == null ? '' : s)
    .replace(/<\/?tool_use_error>/g, '')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/[A-Za-z0-9_-]{32,}/g, (m) => (eUnNome(m) ? m : '[…]'))
    .replace(/\s+/g, ' ')
    .trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

// Le righe che dicono l'errore. La prima dell'uscita è spesso l'intestazione di npm («> filo@… test:unit») o il remoto di
// git («To github.com:…»): il manutentore deve leggere perché è fallito, non cosa si stava lanciando. Prima il segno di una
// prova o di una spinta fallita (TAP «not ok», ✖ ✘, git «! [rejected]»), poi «XxxError:», che scrive anche una prova che
// passa, poi le parole: il nome di una prova PASSATA che contiene «errore» c'è in quasi ogni uscita delle prove di logica.
const RIGA_DI_ROSSO = /^not ok\b|^[✖✘×]|^!\s*\[[a-z ]*rejected\]/;
const RIGA_DI_FALLIMENTO = /^(?:npm ERR!|npm error\b|fatal:|error:|remote: error\b)|(?:^|[\s(])(?:[A-Z][A-Za-z]*)?Error(?:\s*\[[A-Z_]+\])?:\s/;
const RIGA_DI_ERRORE = /\b(error|errore|fatal|failed|failure|rejected|refused|denied|not ok|exception|cannot|can't|unable|timed? ?out|no such|not found|ENOENT|EACCES|ERR!|RIFIUTATO|✘)\b|^\s*[!✘×]/i;
const RIGA_DI_CONTORNO = /^(>\s|To\s\S+$|npm (notice|warn)\b|\$\s|✖ failing tests:$)/i;
const RIGA_PASSATA = /^(#\s*Subtest:|ok\s+\d+\b|[✔✓]\s)/;

const righeDelRisultato = (content) => testoDi(content).split('\n').map((r) => r.replace(/<\/?tool_use_error>/g, '').trim()).filter(Boolean);

/** L'uscita che Claude Code scrive in testa al risultato di un comando fallito («Exit code 137»), o NaN. PURA. */
export function codiceUscita(content) {
  const prima = righeDelRisultato(content)[0];
  const m = prima ? /^Exit code (\d+)$/i.exec(prima) : null;
  return m ? Number(m[1]) : NaN;
}

/** La riga che dice perché uno strumento è fallito: «exit 1: <la riga d'errore, o la prima utile>». PURA. */
export function rigaErrore(content) {
  const righe = righeDelRisultato(content);
  let codice = '';
  const n = codiceUscita(content);
  if (Number.isFinite(n)) { codice = `exit ${n}`; righe.shift(); }
  const utili = righe.filter((r) => !RIGA_DI_CONTORNO.test(r) && !RIGA_PASSATA.test(r));
  const prima = (re) => utili.find((r) => re.test(r));
  const scelta = prima(RIGA_DI_ROSSO) || prima(RIGA_DI_FALLIMENTO) || prima(RIGA_DI_ERRORE) || utili[0] || righe[0] || '';
  return rigaPulita([codice, scelta].filter(Boolean).join(': '), RIGA_ERRORE_MAX) || '(senza testo)';
}

/** Cosa ha fatto chi lavorava subito dopo un fallimento, dalla chiamata che segue. PURA. */
export function rigaDopo(fallita, seguente) {
  if (!seguente) return 'niente: la sessione finisce lì';
  if (seguente.nome === fallita.nome && seguente.firma === fallita.firma) return 'riprovato uguale';
  if (seguente.nome === fallita.nome) return rigaPulita(`riprovato diverso${seguente.cosa ? `: ${seguente.cosa}` : ''}`, RIGA_COSA_MAX + 20);
  return rigaPulita(`${seguente.nome}${seguente.cosa ? `: ${seguente.cosa}` : ''}`, RIGA_COSA_MAX + 20);
}

// Al suo timeout Claude Code sposta in sottofondo un comando in primo piano e risponde con questa frase: il comando
// continua, ma l'attesa fino al timeout c'è stata (#2793). Il segno resta nella riga, perché il server tiene la forma.
export const RISULTATO_SPOSTATO = /moved to the background/i;
export const SEGNO_SPOSTATA = ' (spostata)';
// La riga tagliata si ferma prima del secondo aspetta: senza il conto, quattro aspetta di fila sembrano un'attesa sola (#3247).
export const segnoAspetta = (n) => (n > 1 ? ` (aspetta ×${n})` : '');

/**
 * La riga di una chiamata dentro `max` caratteri, coi segni che il taglio nasconderebbe: gli aspetta ripetuti, e in
 * fondo (lo cerca il manutentore) se Claude Code l'ha spostata in sottofondo. PURA.
 */
export function rigaConSegno(cosa, max, spostata, aspetta = 0) {
  const segni = `${segnoAspetta(aspetta)}${spostata ? SEGNO_SPOSTATA : ''}`;
  return `${rigaPulita(cosa, max - segni.length)}${segni}`;
}
