// `npm run manutentore -- fila migrazione [fase]` (SPEC-FILA § 4, #3043): prova a secco, lotti dopo il sì dell'owner,
// ritorno, accensione. Le regole stanno nel server (routine/filaMigrazione.js); qui le righe e il giro dei lotti.
// Prove: tests/unit/filaMigrazioneComando.test.mjs.

export const FASI = Object.freeze(['stato', 'secco', 'applica', 'ritorno', 'accendi']);
// Un lotto sta sotto i 120 s della function: la migrazione di 1.600 feedback ne vuole una decina, il ritorno meno.
const LOTTI_MAX = 40;
export const USO_FILA = 'fila migrazione [stato | secco | applica | ritorno | accendi]';

// Il server dice la fila accesa con l'ora, o con vero e falso: il trattino resta a quello che non si sa.
const t = (v) => (v === null || v === undefined ? '-' : (v === true ? 'sì' : (v === false ? 'no' : String(v))));

/** `accendi` a migrazione già accesa una volta: l'owner può averla spenta dopo. PURA. */
function rigaGiaAccesa(r) {
  const dal = t(r.accesaMs && new Date(r.accesaMs).toISOString());
  if (r.accesa === false) return `La migrazione ha già acceso la fila (${dal}) e adesso è spenta: la riaccende l'owner in Gestione → Automazioni.`;
  return `La fila era già accesa (dal ${typeof r.accesa === 'string' ? r.accesa : dal}).`;
}

/** I conteggi del piano in una riga. PURA. */
export function rigaConti(c) {
  if (!c) return 'Conteggi: -.';
  return `A 3: ${t(c.tre)}; in fila: ${t(c.fila)}; a 1 fermi: ${t(c.fermi)}; a 1 da giudicare: ${t(c.daGiudicare)}; illeggibili (restano come sono): ${t(c.illeggibili)}.`;
}

/** Le righe di una risposta del server, per fase. PURA. */
export function righeMigrazione(fase, r) {
  if (!r || r.ok === false) return [`RIFIUTATO dal server: ${t(r && (r.reason || r.motivo))}${r && r.detail ? `: ${r.detail}` : ''}`];
  if (fase === 'secco') {
    return [`Prova a secco, niente scritto. ${rigaConti(r.conti)}`, `La fila nascerebbe così: ${(r.fila || []).length ? r.fila.map((n) => `#${n}`).join(', ') : '-'}.`];
  }
  if (fase === 'applica') {
    if (r.gia) return ['La migrazione è già finita: lancia i giri della migrazione (giro lancia --migrazione).'];
    return [`Lotto: ${t(r.fatti)} migrati, ${t(r.restano)} da fare${r.illeggibili ? `, ${r.illeggibili} illeggibili lasciati come sono` : ''}.`,
      ...(r.saltati && r.saltati.length ? [`Rimandati al lotto dopo: ${r.saltati.map((x) => `#${x.numero} (${x.motivo})`).join(', ')}.`] : []),
      ...(r.finita ? [`Migrazione finita. ${rigaConti(r.conti)}`] : [])];
  }
  if (fase === 'ritorno') return [`Ritorno: ${t(r.fatti)} rimessi com'erano, ${t(r.restano)} da fare${r.finito ? '; fila spenta, priorità di prima.' : '.'}`];
  if (fase === 'accendi') return [r.gia ? rigaGiaAccesa(r) : 'Fila accesa.'];
  const p = r.passaggio;
  return [
    `Migrazione: approvata ${t(r.approvata)}, iniziata ${t(r.inizio)}, finita ${t(r.finita)}, fila accesa ${t(r.accesa)}; ritorni ${t(r.ritorni)}${r.ritorno ? `, ritorno a metà dal ${r.ritorno}` : ''}.`,
    ...(r.conti ? [`All'inizio: ${rigaConti(r.conti)}`] : []),
    ...(p ? [`Passaggio di lettura: ${t(p.daLeggere)} da leggere, ${t(p.giriAperti)} giri aperti (compiti nati e non chiusi), ${t(p.turniPrenotati)} turni prenotati; lo stato di ognuno: giro.`] : []),
  ];
}

/**
 * Il comando: `chiama(op, dati)` parla col server. `applica` e `ritorno` vanno a lotti finché finiscono (al più
 * LOTTI_MAX: oltre si rilancia, riprende da dove era). → codice d'uscita.
 */
export async function comandoFila(argv, chiama, { log = console.log, errore = console.error } = {}) {
  const [cosa, fase = 'stato'] = argv.filter((a) => !a.startsWith('--'));
  if (cosa !== 'migrazione' || !FASI.includes(fase)) { errore(`Uso: npm run manutentore -- ${USO_FILA}`); return 1; }
  for (let i = 0; i < (fase === 'applica' || fase === 'ritorno' ? LOTTI_MAX : 1); i += 1) {
    const r = await chiama('fila.migrazione', { fase });
    for (const riga of righeMigrazione(fase, r)) (r && r.ok === false ? errore : log)(riga);
    if (!r || r.ok === false) return 4;
    if (fase === 'applica' && (r.finita || r.gia || (!r.fatti && r.restano))) return r.finita || r.gia ? 0 : 5;
    if (fase === 'ritorno' && r.finito) return 0;
    if (fase !== 'applica' && fase !== 'ritorno') return 0;
  }
  log('Lotti finiti per questo lancio: rilancialo, riprende da dove è arrivato.');
  return 5;
}
