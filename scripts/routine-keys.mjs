// routine-keys.mjs — le parole d'ordine delle routine, dalla parte dell'owner.
//
// PERCHÉ ESISTE (spec docs/ROUTINE-AUTH-SPEC.md)
//   Ogni macchina che fa girare una routine ha la SUA parola d'ordine. Con
//   quella chiede un biglietto usa-e-getta, e con il biglietto lavora: il
//   lavoro glielo sceglie il server, e il server valida ogni consegna. Se una
//   macchina va persa si revoca la sua parola d'ordine e basta — le altre
//   continuano, e non c'è niente da cambiare altrove.
//
//   La parola d'ordine si vede UNA VOLTA SOLA, al momento in cui nasce. Sul
//   server ne resta solo l'impronta: nemmeno chi entrasse lì può rileggerla, ed
//   è il punto — non "una comodità in meno". Se la perdi non si recupera: se ne
//   crea un'altra e si revoca la vecchia.
//
// UN SEGRETO, UN POTERE
//   `routine` apre solo il chiedere lavoro. `build` apre solo la lettura delle
//   chiavi da incastonare nella versione che si distribuisce. `manutentore` apre
//   gli ordini del manutentore; `owner-non-fidato` quelli più le domande per
//   l'owner, da una sede che legge testo di chiunque (#2011); `sessione` il
//   biglietto delle sessioni locali, al posto del token admin. Nessuna ne apre
//   due, e va DICHIARATO: una credenziale che non dice a cosa serve non apre
//   niente. Le stesse cose si fanno da Gestione → Automazioni.
//
// USO (o `npm run routine:chiavi -- <comando> …`)
//   node scripts/routine-keys.mjs elenco
//   node scripts/routine-keys.mjs crea <nome> <routine|sessione|manutentore|owner-non-fidato|build> ["a cosa serve"]
//   node scripts/routine-keys.mjs revoca <nome>
//   node scripts/routine-keys.mjs account <nome> <A|B>
//   node scripts/routine-keys.mjs rete <nome> <limitata|aperta>
//   node scripts/routine-keys.mjs lavori <nome> <server|normali>
//   node scripts/routine-keys.mjs ambiente <nome> <riservati|rete_aperta|normale>

import { findAdminRefreshToken, mintIdToken } from './lib/firestore-auth.mjs';
import '../src/shared/routineChiavi.js';

const REGIONE = 'europe-west1';
const PROGETTO = 'filo-8b9cb';
const INDIRIZZO = `https://${REGIONE}-${PROGETTO}.cloudfunctions.net/routineKeys`;

// Dove va la parola appena nata: la stessa frase che mostra Gestione → Automazioni.
const { DOVE_VA, POTERI, IMPOSTAZIONI, validaImpostazione } = globalThis.SN_ROUTINE_CHIAVI;

const DETTO = {
  account: (nome, v) => `"${nome}" gira sull'account ${v}: da adesso il suo consumo conta lì.`,
  rete: (nome, v) => (v === 'limitata'
    ? `"${nome}" è a rete limitata: i suoi biglietti possono nascere puliti. Vale solo se l'ambiente della routine su claude.ai ha davvero la rete limitata.`
    : `"${nome}" è a rete aperta: i suoi biglietti nascono sporchi e non prende lavori server.`),
  lavori: (nome, v) => (v === 'server'
    ? `"${nome}" è la chiave della routine server: riceve solo lavori server fidati, e solo a rete limitata.`
    : `"${nome}" prende i lavori normali: mai un lavoro server, salvo il controllo di sicurezza a rete limitata.`),
  ambiente: (nome, v) => ({
    riservati: `"${nome}" è la chiave dell'ambiente dei riservati: riceve solo compiti, e lei sola il testo riservato. Vale solo se l'ambiente della routine su claude.ai esce davvero soltanto verso il server.`,
    rete_aperta: `"${nome}" è la chiave dell'ambiente a rete aperta: i suoi biglietti nascono sporchi, riceve solo compiti già non fidati e mai testo riservato né lavori server. Si spegne e si limita da Gestione → Automazioni, anche quando parte a mano.`,
    normale: `"${nome}" è in un ambiente normale: non riceve testo riservato.`,
  }[v]),
};

async function chiama(data) {
  const refresh = findAdminRefreshToken();
  if (!refresh) {
    console.error('Non trovo le tue credenziali di proprietario (FILO_ADMIN_REFRESH_TOKEN): le stesse cose si fanno da Gestione → Automazioni.');
    process.exit(1);
  }
  const idToken = await mintIdToken(refresh);
  const res = await fetch(INDIRIZZO, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
    body: JSON.stringify({ data }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = body?.error?.message || `errore ${res.status}`;
    console.error(`Non riuscito: ${msg}`);
    process.exit(1);
  }
  return body.result || {};
}

function quando(iso) {
  if (!iso) return '';
  try { return new Date(iso).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' }); }
  catch (_) { return String(iso); }
}

async function main() {
  // Qui non esistono opzioni, e le azioni non si annullano: una parola che
  // sembra un'opzione — «--dry-run», che ogni strumento vicino accetta —
  // veniva ignorata in silenzio e la parola d'ordine revocata davvero
  // (feedback #565).
  const USO = 'Uso: node scripts/routine-keys.mjs [elenco | crea <nome> <potere> "<descrizione>" | revoca <nome> | account <nome> <A|B>'
    + ' | rete <nome> <limitata|aperta> | lavori <nome> <server|normali> | ambiente <nome> <riservati|rete_aperta|normale>]';
  // Chiedere aiuto non è un errore, e questo è lo strumento dove sbagliare
  // costa di più: l'aiuto si stampa e basta (feedback #565).
  if (process.argv.slice(2).some((a) => a === '--help' || a === '-h')) { console.log(USO); return; }
  const { controllaArgomenti } = await import('./lib/argomenti.mjs');
  const male = controllaArgomenti(process.argv.slice(2), { opzioni: [] });
  if (male) {
    console.error(`RIFIUTATO: ${male.replace(/ Ammesse:.*$/, ' Qui non ci sono opzioni.')}`);
    console.error(USO);
    process.exit(1);
  }
  const [cmd, nome, potere, ...resto] = process.argv.slice(2);

  if (cmd === 'elenco' || !cmd) {
    const { keys = [] } = await chiama({ op: 'list' });
    if (!keys.length) { console.log('Nessuna parola d\'ordine attiva.'); return; }
    for (const k of keys) {
      // Il server dice `revoked`: guardare un campo che non manda (una data di
      // revoca) faceva sembrare attive anche quelle spente — e su un elenco di
      // credenziali quello e' l'errore peggiore possibile.
      const stato = k.revoked ? 'REVOCATA' : 'attiva';
      // L'account claude.ai della routine: senza, il suo consumo non va su nessun account (crediti, #1156).
      const account = k.scope === 'routine' ? `account ${k.account || '—'}`.padEnd(10) : ''.padEnd(10);
      // Solo a rete limitata i biglietti nascono puliti; la chiave server prende i lavori server e i primi fidati (#1253, #2500).
      const rete = k.scope === 'routine' ? `rete ${k.rete || 'aperta'}`.padEnd(14) : ''.padEnd(14);
      const lavori = k.scope === 'routine' && k.lavori === 'server' ? 'lavori server  ' : ''.padEnd(15);
      // L'ambiente dei riservati (#1153): solo lì il server consegna testo riservato, e solo compiti. Quello a rete
      // aperta (#2013): solo compiti che possono essere sporchi.
      const ambiente = k.scope === 'routine' && (k.ambiente === 'riservati' || k.ambiente === 'rete_aperta') ? `${k.ambiente}  ` : '';
      console.log(`${String(k.slug).padEnd(24)} ${String(k.scope || '?').padEnd(16)} ${account} ${rete} ${lavori}${ambiente}${stato}`
        + (k.lastUsedAt ? `  ultimo uso ${quando(k.lastUsedAt)}` : '')
        + (k.label ? `  — ${k.label}` : ''));
    }
    return;
  }

  if (cmd === 'crea') {
    if (!nome || !potere) {
      console.error(`Uso: node scripts/routine-keys.mjs crea <nome> <${POTERI.join('|')}> ["a cosa serve"]`);
      process.exit(1);
    }
    const r = await chiama({ op: 'issue', slug: nome, scope: potere, label: resto.join(' ') });
    console.log(`\nParola d'ordine per "${r.slug}" (potere: ${r.scope}):\n`);
    // Da sola sulla riga, senza rientro: si copia con la riga, e i quattro spazi finivano nel segreto (#1210).
    console.log(`${r.passphrase}\n`);
    console.log('Copiala ADESSO dove serve: non si potrà più rileggere.');
    console.log(DOVE_VA[potere] || DOVE_VA.routine);
    // Senza account il consumo della routine non entra nella riserva dei crediti (#1156): lo si dice qui, dove nasce.
    if (potere === 'routine') {
      console.log(`\nPoi dille su che account claude.ai gira, o il suo consumo resta fuori dalla riserva dei crediti:\n`
        + `    node scripts/routine-keys.mjs account ${r.slug} <A|B>`);
    }
    return;
  }

  if (cmd === 'revoca') {
    if (!nome) { console.error('Uso: node scripts/routine-keys.mjs revoca <nome>'); process.exit(1); }
    await chiama({ op: 'revoke', slug: nome });
    console.log(`"${nome}" revocata: da adesso non apre più niente.`);
    return;
  }

<<<<<<< ramo
  // Valori ammessi e richiesta al server: gli stessi di Gestione → Automazioni (SN_ROUTINE_CHIAVI.IMPOSTAZIONI).
  if (Object.prototype.hasOwnProperty.call(IMPOSTAZIONI, cmd)) {
    const v = validaImpostazione({ op: cmd, slug: nome, valore: potere });
    if (!v.ok || resto.length) {
      console.error(`Uso: node scripts/routine-keys.mjs ${cmd} <nome> <${IMPOSTAZIONI[cmd].valori.join('|')}>`);
=======
  if (cmd === 'account') {
    if (!nome || (potere !== 'A' && potere !== 'B') || resto.length) {
      console.error('Uso: node scripts/routine-keys.mjs account <nome> <A|B>');
      process.exit(1);
    }
    await chiama({ op: 'account', slug: nome, account: potere });
    console.log(`"${nome}" gira sull'account ${potere}: da adesso il suo consumo conta lì.`);
    return;
  }

  if (cmd === 'rete') {
    if (!nome || (potere !== 'limitata' && potere !== 'aperta') || resto.length) {
      console.error('Uso: node scripts/routine-keys.mjs rete <nome> <limitata|aperta>');
      process.exit(1);
    }
    await chiama({ op: 'rete', slug: nome, rete: potere });
    console.log(potere === 'limitata'
      ? `"${nome}" è a rete limitata: i suoi biglietti possono nascere puliti. Vale solo se l'ambiente della routine su claude.ai ha davvero la rete limitata.`
      : `"${nome}" è a rete aperta: i suoi biglietti nascono sporchi e non prende lavori server.`);
    return;
  }

  if (cmd === 'lavori') {
    if (!nome || (potere !== 'server' && potere !== 'normali') || resto.length) {
      console.error('Uso: node scripts/routine-keys.mjs lavori <nome> <server|normali>');
      process.exit(1);
    }
    await chiama({ op: 'lavori', slug: nome, lavori: potere });
    console.log(potere === 'server'
      ? `"${nome}" è la chiave della routine server: riceve i lavori server fidati e il primo lavoro di ogni feedback fidato, e solo a rete limitata.`
      : `"${nome}" prende i lavori normali: mai un lavoro server, salvo il controllo di sicurezza a rete limitata; il primo lavoro di un feedback fidato solo se le routine server sono spente.`);
    return;
  }

  if (cmd === 'ambiente') {
    if (!nome || !['riservati', 'rete_aperta', 'normale'].includes(potere) || resto.length) {
      console.error('Uso: node scripts/routine-keys.mjs ambiente <nome> <riservati|rete_aperta|normale>');
>>>>>>> main
      process.exit(1);
    }
    await chiama(v.dati);
    console.log(DETTO[cmd](nome, potere));
    return;
  }

  console.error('Uso: node scripts/routine-keys.mjs <elenco|crea|revoca|account|rete|lavori|ambiente> …');
  process.exit(1);
}

main().catch((e) => { console.error(e?.message || e); process.exit(1); });
