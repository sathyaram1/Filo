// GitHub nel quadro del manutentore: le corse di Actions in coda senza lavori (#2417), il loro annullamento automatico
// (#3023, #3081) e le richieste che restano, come le manda il server. Solo testo: niente chiamate. Prove in tests/unit/manutentore.test.mjs.

const unaRiga = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
const MOTIVO_MAX = 400;

/** Le corse in coda senza lavori oltre la soglia, come le legge il server. PURA. */
export function righeCorseFerme(cf) {
  if (!cf || typeof cf !== 'object') return ['Corse in coda senza lavori: il server non le elenca ancora.'];
  const corse = Array.isArray(cf.corse) ? cf.corse : [];
  const errori = Array.isArray(cf.errori) ? cf.errori : [];
  return [
    `Corse in coda senza lavori da più di ${Number(cf.sogliaMin) || '?'} minuti (${corse.length}):`,
    ...corse.map((c) => `- ${unaRiga(c.repo)} ${unaRiga(c.workflow)} ${unaRiga(c.sha).slice(0, 12)} corsa ${Number(c.id) || '?'}, in coda da ${Number(c.minuti) || 0} min, `
      + `${c.feedback ? `la aspetta #${unaRiga(c.feedback)}` : c.pc ? 'la aspetta il finish sul PC dell\'owner' : 'nessun feedback la aspetta'}${c.url ? ` ${unaRiga(c.url)}` : ''}`
      + (c.feedback || c.pc ? '' : pezzoAnnullo(c.annullo))),
    ...errori.map((e) => `- non lette: ${unaRiga(e).slice(0, 200)}`),
  ];
}

/**
 * Le richieste a GitHub del server (#3536, #3620): quante ne restano, il conto e i limiti presi di ogni identità, le
 * chiamate vere dell'ultima ora per operazione, le punte di ramo non lette e perché (#3883). Un server di prima manda meno, e quelle righe non ci sono. PURA.
 */
export function rigaRichiesteGithub(g) {
  if (!g || typeof g !== 'object') return [];
  const alle = Date.parse(String(g.riparteAlle || ''));
  const prima = g.nonLette || !Number.isFinite(Number(g.restano)) || !Number.isFinite(alle) ? 'Richieste a GitHub del server: non lette.'
    : `Richieste a GitHub del server: ne restano ${Number(g.restano)} su ${Number(g.su) || '?'}, il conto riparte alle ${oraUtc(alle)} UTC.`;
  if (g.registroNonLetto) return [prima, '- limiti presi e chiamate dell\'ultima ora: il registro del server non si legge.'];
  return [prima, ...(Array.isArray(g.identita) ? g.identita : []).map(rigaIdentita), ...rigaDellOra(g.ora), ...rigaDellePunte(g.letturePunta)];
}

const oraUtc = (v) => { const ms = typeof v === 'number' ? v : Date.parse(String(v || '')); return Number.isFinite(ms) ? new Date(ms).toISOString().slice(11, 16) : '?'; };
// Il conto dice se abbassare i lavori insieme; il secondario è il ritmo; la rimandata non è un no di GitHub.
const TIPI = { conto: 'conto finito', secondario: 'limite secondario (richieste ravvicinate, il conto non c\'entra)', rimandata: 'letture rimandate da noi (conto sotto un quarto)' };
const VOCI_DELL_ORA = 8;

function rigaIdentita(x) {
  const conto = x && Number.isInteger(x.restano) && Number.isInteger(x.su) ? `ne restano ${x.restano} su ${x.su}${x.riparteAlle ? `, riparte alle ${oraUtc(x.riparteAlle)}` : ''}` : 'conto mai letto (—)';
  const limiti = (x && Array.isArray(x.limiti) ? x.limiti : []).map((l) => `${TIPI[l && l.tipo] || 'limite di tipo ignoto'} preso il ${unaRiga(l && l.presoAlle).slice(0, 10)} alle ${oraUtc(l && l.presoAlle)}, fino alle ${oraUtc(l && l.finoAlle)}`);
  return `- identità «${unaRiga(x && x.chi).slice(0, 40)}»: ${conto}; ${limiti.length ? `ultimi limiti: ${limiti.join('; ')}` : 'nessun limite preso'}.`;
}

function rigaDellOra(o) {
  if (!o || !Array.isArray(o.voci)) return [];
  const mostrate = o.voci.slice(0, VOCI_DELL_ORA).map((v) => `${unaRiga(v && v.operazione).slice(0, 80)} (${unaRiga(v && v.chi).slice(0, 40)}) ${Number(v && v.chiamate) || 0}`);
  const altre = o.voci.slice(VOCI_DELL_ORA);
  const resto = altre.length ? `; altre ${altre.length} voci ${altre.reduce((n, v) => n + (Number(v && v.chiamate) || 0), 0)}` : '';
  return [`- chiamate vere dalle ${oraUtc(o.daAlle)} UTC: ${Number(o.chiamate) || 0}${mostrate.length ? `. Per operazione: ${mostrate.join(', ')}${resto}` : ''}.`];
}

const MOTIVI_PUNTA = {
  tempo_scaduto: 'tempo scaduto', limite_secondario: 'limite secondario', limite_conto: 'conto finito', github_unreachable: 'GitHub non raggiunto',
  github_malformed: 'risposta senza la punta', github_app_auth_failed: 'accesso a GitHub non dato', github_no_installation: 'accesso a GitHub non dato',
};
const motivoDellaPunta = (m) => {
  const codice = /^github_(\d{3})$/.exec(String(m || ''));
  return codice ? `risposta ${codice[1]}` : MOTIVI_PUNTA[m] || 'altro motivo';
};

function rigaDellePunte(l) {
  if (!l || !Array.isArray(l.motivi)) return [];
  if (!l.motivi.length) return ['- punte di ramo non lette nell\'ultima ora: 0.'];
  const per = l.motivi.map((m) => `${motivoDellaPunta(m && m.motivo)} ${Number(m && m.fallite) || 0} (l'ultima alle ${oraUtc(m && m.ultimaAlle)} UTC)`);
  return [`- punte di ramo non lette nell'ultima ora: ${Number(l.fallite) || 0} tentativi, ${Number(l.senzaBiglietto) || 0} lavori rimasti senza biglietto per questo. Per motivo: ${per.join(', ')}.`];
}

/** Dove sta l'annullamento automatico di una corsa che nessuno aspetta (#3023): mai elencata in silenzio. PURA. */
export function pezzoAnnullo(a) {
  // Un server di prima di #3023 non lo manda.
  if (!a || typeof a !== 'object') return '';
  if (a.nonDaQui) return `; non si annulla da sé: ${unaRiga(a.nonDaQui).slice(0, 200)}`;
  if (a.illeggibile) return `; annullamento: ${unaRiga(a.illeggibile).slice(0, 200)}`;
  const alle = (ms) => `${new Date(ms).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
  const u = a.ultimo && typeof a.ultimo === 'object' ? a.ultimo : null;
  const ultimo = u ? `, l'ultimo ${u.esito === 'success' ? 'riuscito' : u.esito === 'failure' ? 'fallito' : unaRiga(u.esito || '?')}${Number(u.ms) > 0 ? ` il ${alle(Number(u.ms))}` : ''}${u.url ? ` ${unaRiga(u.url)}` : ''}${motivoDelTentativo(u)}` : '';
  const n = Number(a.tentativi) || 0;
  const tetto = Number(a.tetto) || 0;
  const tentato = n ? `annullamento tentato ${n} ${n === 1 ? 'volta' : 'volte'} nelle ultime 24 ore${ultimo}` : `annullamento non ancora tentato nelle ultime 24 ore${ultimo}`;
  if (a.inCorso) return `; ${tentato}; l'azione ci sta riprovando adesso`;
  if (tetto && n >= tetto) return `; ${tentato}; al tetto di ${tetto}, si riprova${Number(a.riprovaMs) > 0 ? ` dopo il ${alle(Number(a.riprovaMs))}` : ' più avanti'}`;
  return `; ${tentato}; il server lo chiede al prossimo giro`;
}

/**
 * Il perché di un tentativo fallito come l'ha scritto l'azione, coi messaggi di GitHub (#3081), o perché il server non
 * l'ha letto. Viene dalla nostra azione: una riga, accorciata ma detta. PURA.
 */
function motivoDelTentativo(u) {
  if (u.messaggio) {
    const m = unaRiga(u.messaggio);
    return `: «${m.length > MOTIVO_MAX ? `${m.slice(0, MOTIVO_MAX)}…` : m}»`;
  }
  return u.senzaMessaggio ? ` (motivo non letto: ${unaRiga(u.senzaMessaggio).slice(0, 120)})` : '';
}
