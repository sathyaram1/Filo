// La chat Telegram del manutentore nello strumento (#3117): i dati di `scrivi-owner`, `telegram-fatto` e la lettura del
// registro. PURO: le chiamate le fa scripts/manutentore.mjs; le regole di cosa parte le tiene il server
// (telegramRegole.js in filo-security). Prove: tests/unit/manutentoreTelegram.test.mjs.

export const OPZIONI_SCRIVI = Object.freeze(['--opzioni', '--evento', '--risponde', '--ticket']);
// Le voci a scelta chiusa si separano con la barra: «Sì|No|Domani».
const SEPARATORE = '|';

function opzione(argv, nome) {
  const i = (argv || []).findIndex((a) => a === nome || String(a).startsWith(`${nome}=`));
  if (i < 0) return undefined;
  return String(argv[i]).includes('=') ? String(argv[i]).slice(nome.length + 1) : argv[i + 1];
}

/** `scrivi-owner - [--opzioni "a|b"] [--evento ISO] [--risponde <id>]`, testo da stdin → { dati } | { errore }. PURA. */
export function datiScriviOwner(argv, testo) {
  const t = String(testo || '').trim();
  if (!t) return { errore: 'scrivi-owner vuole il testo da stdin, dopo il «-»' };
  const dati = { testo: t };
  const o = opzione(argv, '--opzioni');
  if (o !== undefined) {
    const voci = String(o).split(SEPARATORE).map((x) => x.trim()).filter(Boolean);
    if (!voci.length) return { errore: '--opzioni vuole le voci separate da |, per esempio --opzioni "Sì|No"' };
    dati.opzioni = voci;
  }
  const e = opzione(argv, '--evento');
  if (e !== undefined) {
    if (!Number.isFinite(Date.parse(String(e)))) return { errore: `--evento: «${String(e).slice(0, 30)}» non è una data ISO` };
    dati.evento = new Date(Date.parse(String(e))).toISOString();
  }
  const r = opzione(argv, '--risponde');
  if (r !== undefined) {
    if (!/^[\w-]{1,64}$/.test(String(r))) return { errore: '--risponde vuole l’id del messaggio dell’owner (u-…), come lo dà `telegram`' };
    dati.risponde = String(r);
  }
  return { dati };
}

/** `telegram-fatto <id> -`, testo da stdin → { dati } | { errore }. PURA. */
export function datiTelegramFatto(id, testo) {
  if (!/^[\w-]{1,64}$/.test(String(id || ''))) return { errore: 'telegram-fatto vuole l’id del messaggio dell’owner (u-…), poi - e cosa hai fatto da stdin' };
  const t = String(testo || '').trim();
  if (!t) return { errore: 'telegram-fatto vuole cosa hai fatto, da stdin dopo il «-»' };
  return { dati: { entrata: String(id), testo: t } };
}

const ora = (ms) => (Number.isFinite(ms) ? new Date(ms).toISOString().replace('T', ' ').slice(0, 16) : '-');
const secondi = (ms) => (Number.isFinite(ms) ? `${Math.round(ms / 1000)} s` : '-');
const FRECCIA = Object.freeze({ entrata: '← owner', uscita: '→ owner', azione: '· azione', registrazione: '· collegamento' });

/** Lo stato della chat e il registro, dal più nuovo. PURA. */
export function righeTelegram(x) {
  const r = x || {};
  const righe = [];
  if (!r.collegato) righe.push('Telegram non collegato: l’owner lo collega da Gestione → Automazioni.');
  else righe.push(`Telegram collegato${r.bot ? ` (@${r.bot})` : ''}: oggi ${r.mandatiOggi ?? '-'} di ${r.tettoGiorno ?? '-'} messaggi; raccolti per domani ${r.raccolti ?? 0}; scartati ${r.scartati ?? 0}.`);
  if (r.aperta && r.aperta.id) righe.push(`Aperto: ${r.aperta.id} (le tue scritture gli si legano finché non scrivi telegram-fatto).`);
  for (const v of Array.isArray(r.registro) ? r.registro : []) {
    const testa = `${ora(v.atMs)} ${FRECCIA[v.tipo] || v.tipo} ${v.id || ''}`.trim();
    const dettagli = [];
    if (v.tipo === 'uscita') dettagli.push(v.esito || '');
    if (v.latenzaMs !== undefined && v.latenzaMs !== null) dettagli.push(`latenza ${secondi(v.latenzaMs)}`);
    if (v.entrata) dettagli.push(`per ${v.entrata}`);
    if (v.risponde) dettagli.push(`risponde a ${v.risponde}`);
    if (v.op) dettagli.push(`${v.op}${v.numero ? ` #${v.numero}` : ''}`);
    righe.push(`${testa}${dettagli.filter(Boolean).length ? ` (${dettagli.filter(Boolean).join(', ')})` : ''}${v.testo ? `: ${String(v.testo).replace(/\s+/g, ' ')}` : ''}`);
  }
  return righe;
}

/** La riga dopo `scrivi-owner`. PURA. */
export function rigaScritto(x) {
  if (x && x.raccolto) return `Raccolto (${x.detail || 'tetto del giorno'}): id ${x.id}.`;
  return `Mandato all'owner in ${secondi(x && x.latenzaMs)} dall'evento; oggi ${x && x.mandatiOggi} di ${x && x.tetto}. Id ${x && x.id}.`;
}
