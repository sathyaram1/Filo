// L'ambito di una verifica (pieno, corto, riallineamento, chiusura): quale testo di
// ruolo riceve e come si scrive il suo perimetro. Lo usano dispatch (routine) e
// verify-local (giro locale): una regola sola per le due strade.

import { createRequire } from 'node:module';

// Un valore che non conosco vale «pieno»: mai meno verifica per un valore storto.
export const VERIFIER_SCOPE_FILE = {
  pieno: 'verifier.md',
  // Il mandato corto della classe «nascosto» (#2506).
  corto: 'verifier-corto.md',
  riallineamento: 'verifier-riallineamento.md',
  chiusura: 'verifier-chiusura.md',
  // Solo la lettura del diff, che il server chiede prima di aprire una decisione sul manutentore (#3251).
  lettura: 'verifier-lettura.md',
};

// Gli ambiti che lasciano la richiesta al lettore del diff: la sua presenza rende la lettura dovuta (#1363, #3251).
export const AMBITI_CON_LETTURA = Object.freeze(['pieno', 'lettura']);

/** L'ambito riconosciuto, e se quello ricevuto era sconosciuto. PURA. */
export function verifierScope(raw) {
  const s = String(raw ?? '').trim();
  if (!s || s === 'pieno') return { scope: 'pieno', sconosciuto: false };
  if (Object.hasOwn(VERIFIER_SCOPE_FILE, s)) return { scope: s, sconosciuto: false };
  return { scope: 'pieno', sconosciuto: true };
}

export const unaRiga = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();

// Lo sha finisce dentro un comando da copiare: solo esadecimale, o niente. Così il nome di un ramo.
const soloSha = (v) => (/^[0-9a-f]{7,40}$/i.test(unaRiga(v)) ? unaRiga(v) : '');
const soloRamo = (v) => (/^claude\/[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*$/.test(unaRiga(v)) ? unaRiga(v) : '');

// Livello E sede, come il lettore della critica li pretende: un perimetro
// scritto senza sede insegnerebbe a chi verifica una forma che poi viene respinta. Il modulo condiviso si carica solo
// qui, quando chi chiama non passa il suo: la copia degli strumenti fissati importa questo file anche senza src/.
function formatoMinimo(list) {
  if (!globalThis.SN_VERIFIER_ROUND) createRequire(import.meta.url)('../../src/shared/verifierRound.js');
  return list.map((f) => `- ${globalThis.SN_VERIFIER_ROUND.findingTag(f)} ${unaRiga(f.text)}`).join('\n');
}

// La correzione passata anche dal ramo omonimo del server (#1062): il suo diff sta nel checkout di filo-security.
function lineaServer(ramo, sha) {
  if (!ramo) return [];
  return [sha
    ? `La correzione è passata anche dal ramo del server ${ramo}: nel checkout di filo-security il diff è \`git diff ${sha}..${ramo}\`.`
    : `Il ramo del server ${ramo} è nato con la correzione: nel checkout di filo-security il diff è \`git diff origin/main...${ramo}\`.`];
}

/**
 * La riga che la consegna di un riallineamento mette in testa al report quando la punta non si è mossa (`dal` = il
 * commit verificato ricevuto alla presa). La scrive lo strumento, così chi verifica non deve interpretare il testo
 * libero del report per sapere che non c'è niente da confrontare (#3723). '' se la punta è un'altra. PURA.
 */
export function rigaRiallineamentoInvariato({ dal, punta }) {
  const [a, b] = [soloSha(dal).toLowerCase(), soloSha(punta).toLowerCase()];
  return a.length === 40 && a === b ? `Riallineamento senza modifiche nell'app: la punta è ancora il commit verificato ${b}.` : '';
}

/** Il report, con quella riga in testa se il riallineamento non ha mosso l'app. PURA. */
export function reportDelRiallineamento(report, { dal, punta }) {
  const riga = rigaRiallineamentoInvariato({ dal, punta });
  return riga ? [riga, String(report || '').trim()].filter(Boolean).join('\n\n') : report;
}

/** Il report dichiara che il riallineamento ha lasciato la punta su `sha`? Solo la prima riga: più sotto è testo libero. PURA. */
export function riallineamentoInvariato(report, sha) {
  const attesa = rigaRiallineamentoInvariato({ dal: sha, punta: sha });
  return !!attesa && String(report || '').split('\n')[0].trim() === attesa;
}

// Il commit «verificato» di un riallineamento che non fa da confronto (#1968): lo decide chi ha git sotto mano.
function rigaVerificato(sha, scartato) {
  if (!sha) return 'Commit che aveva passato la verifica: non comunicato.';
  if (scartato === 'punta') {
    return `Commit che aveva passato la verifica: il server ha mandato \`${sha}\`, che è la punta di questo ramo: `
      + 'il diff da lì a `HEAD` è vuoto e non mostra cosa ha cambiato il riallineamento. Il confronto manca: dichiaralo nella critica. '
      // Senza un commit da cui partire chi verifica restava fermo (#1514, #2236): gli si dà il diff che c'è.
      + 'Al suo posto leggi il lavoro intero sopra main, `git diff origin/main...HEAD`, a cominciare dai file che il report qui sotto nomina in conflitto.';
  }
  if (scartato === 'assente') {
    return `Commit che aveva passato la verifica: \`${sha}\`, ma in questa copia non c'è e da origin non è arrivato. `
      + `Riprova con \`git fetch origin ${sha}\`, poi il diff da leggere è \`git diff ${sha}..HEAD\`; se non arriva, il confronto manca: dichiaralo nella critica.`;
  }
  return `Commit che aveva passato la verifica: \`${sha}\` — il diff da leggere è \`git diff ${sha}..HEAD\`.`;
}

// La punta ferma dell'app non dice niente del ramo del server, che si riallinea con una fusione di main sua: un conflitto
// risolto lì passerebbe senza che nessuno l'abbia guardato. `remerge-diff` mostra solo le righe scritte a mano.
function righeParteServer({ clone }) {
  return ['**Resta la parte del server**, che questo confronto non vede: chi ha rifatto la base può averci fuso `main` e risolto dei conflitti.',
    `\`git -C "${clone}" log --merges --remerge-diff origin/main..HEAD\` mostra di ogni fusione solo ciò che è stato scritto a mano:`,
    'quelle zone le verifichi, e le prove del server si lanciano come dice la sezione «Lavoro server». Ciò che non regge è un rilievo.'];
}

// Il rebase dichiarato nel report che sul ramo non c'è (#2101). Sulla punta verificata il giro non ha niente da provare:
// senza rilievi il lavoro torna alla fusione, che rifà il riallineamento se serve ancora.
// Il report può non nominare lo sha di main: allora lo dice la base vecchia della punta (`baseVecchia`), non la punta
// da sola, che è anche il commit riallineato mandato per errore come verificato (#1968).
function righeRebaseMancante(mancante, scartato, baseVecchia, server) {
  const shas = (Array.isArray(mancante) ? mancante : []).map(soloSha).filter(Boolean);
  if (!shas.length && !(scartato === 'punta' && baseVecchia)) return [];
  const nominati = shas.map((s) => `\`${s}\``).join(', ');
  const testa = shas.length
    ? `**Il riallineamento non è su questo ramo.** Il report qui sotto dice di aver rifatto la base su \`main\` (${nominati}), ma la punta non contiene quel commit.`
    : '**Il riallineamento non è su questo ramo.** La punta poggia su una base di `main` più vecchia di commit che `main` aveva già quando è stata scritta: nessun rebase l\'ha toccata.';
  if (scartato === 'punta' && server) {
    return ['', testa,
      'La punta è ancora il commit che aveva passato la verifica: nell\'app non c\'è niente da verificare, e i suoi controlli e le',
      'sue prove dei giri non si rilanciano.',
      ...righeParteServer(server),
      'Nel riassunto scrivi anche che nell\'app il riallineamento non è arrivato sul ramo: il lavoro torna alla fusione, che lo rifà se serve.'];
  }
  if (scartato === 'punta') {
    return ['', testa,
      'La punta è ancora il commit che aveva passato la verifica: in questo giro non c\'è niente da verificare, e i controlli',
      'automatici e le prove dei giri rifarebbero prove già fatte. Non lanciarli: registra la critica senza rilievi, con un riassunto',
      'che dica che il riallineamento non è arrivato sul ramo e che il lavoro è ancora quello verificato, poi rilascia.',
      'Il lavoro torna alla fusione: se passa è fuso, se si ferma di nuovo il riallineamento si rifà, e la consegna ora lo',
      'registra solo se il ramo su origin contiene `main`.'];
  }
  return ['', testa,
    'Quello che c\'è dopo il commit verificato non viene da un rebase: verificalo come sempre, e nella critica scrivi un',
    'rilievo interno di livello 2 che dica che il riallineamento dichiarato manca dal ramo.'];
}

/**
 * Il perimetro di un giro stretto, scritto come testo in coda al compito: un
 * JSON nel payload si può non guardare, un'istruzione no. '' per il giro
 * pieno. `scartato`: perché il commit verificato non fa da confronto ('punta', 'assente'); `mancante`: i commit di
 * main che il report dichiara e la punta non contiene; `baseVecchia`: la punta è nata su un main già superato;
 * `invariato`: il riallineamento ha lasciato la punta sul commit verificato; `server`: `{ clone }` se il lavoro ha, o può
 * avere, una parte in filo-security. PURA.
 */
export function perimetroNote(scope, perimetro, formatFindings = formatoMinimo, { scartato = '', mancante = [], baseVecchia = false, invariato = false, server = null } = {}) {
  const p = perimetro && typeof perimetro === 'object' ? perimetro : {};
  if (scope === 'chiusura') {
    const rilievi = Array.isArray(p.rilievi) ? p.rilievi.filter((r) => r && unaRiga(r.text)) : [];
    const sha = soloSha(p.shaPrima);
    return [
      '## Perimetro di questo giro',
      '',
      'Rilievi corretti nel giro prima:',
      rilievi.length
        ? formatFindings(rilievi)
        : '  (non comunicati: ricavali dall\'ultima critica dei giri passati, e dillo nella tua)',
      '',
      sha
        ? `Commit di partenza della correzione: \`${sha}\` — il diff da leggere è \`git diff ${sha}..HEAD\`.`
        : 'Commit di partenza della correzione: non comunicato.',
      // Un ramo riallineato fuori da qui (in cloud, o a mano) porta main nel diff: va detto.
      ...(sha ? ['Se in quel diff trovi modifiche che non c\'entrano coi rilievi, dopo la correzione il ramo è stato',
        'riallineato a `main`: ti interessano solo dove toccano la correzione.'] : []),
      ...lineaServer(soloRamo(p.ramoServer), soloSha(p.shaPrimaServer)),
    ].join('\n');
  }
  if (scope === 'riallineamento') {
    const sha = soloSha(p.shaVerificato);
    const report = String(p.reportRebase ?? '').trim();
    const conDiff = !!sha && scartato !== 'punta';
    const rebaseMancante = righeRebaseMancante(mancante, scartato, baseVecchia, server);
    if (invariato) {
      const elencati = righeFileDelServer(p);
      return [
        '## Perimetro di questo giro',
        '',
        `**Il riallineamento non ha cambiato niente nell'app.** La punta di questo ramo è ancora \`${sha}\`, il commit che aveva`,
        'passato la verifica: i file risolti sono zero e non c\'è un diff da leggere. Le prove dei giri dell\'app sono già passate su',
        'questo commit: non rilanciarle. Restano gli unit, che lanci con `npm run finish:check`: un rosso lì si giudica come dice',
        'questo testo.',
        ...(server ? ['', ...righeParteServer(server)] : []),
        ...(elencati.length ? ['', 'Restano anche i file che il server elenca qui sotto: per ognuno prova che la cosa chiesta e quella arrivata da `main` funzionino.'] : []),
        ...(server || elencati.length ? [] : ['Se è verde registra la critica senza rilievi, e nel riassunto scrivi che il lavoro è ancora quello verificato.']),
        '',
        'Cosa ha scritto chi ha rifatto la base:',
        report.split('\n').map((l) => `> ${l}`).join('\n'),
        ...elencati,
      ].join('\n');
    }
    return [
      '## Perimetro di questo giro',
      '',
      // Sulla punta verificata senza rebase la riga del confronto mancante chiederebbe un rilievo che non serve.
      rebaseMancante.length && scartato === 'punta' ? `Commit che aveva passato la verifica: \`${sha}\`, la punta di questo ramo.` : rigaVerificato(sha, scartato),
      ...rebaseMancante,
      '',
      'Cosa ha scritto chi ha rifatto la base (dove c\'erano i conflitti, se ha toccato la logica, quali unit erano rossi dopo il rebase):',
      report
        ? report.split('\n').map((l) => `> ${l}`).join('\n')
        : conDiff
          ? '  (nessun report: le zone in conflitto le ricavi dal diff; senza nemmeno quello, dichiaralo nella critica)'
          : '  (nessun report e nessun confronto: cerca le zone fra i file del lavoro, `git diff --stat origin/main...HEAD`, e nella critica dichiara che il confronto mancava)',
      ...righeFileDelServer(p),
    ].join('\n');
  }
  if (scope === 'corto') {
    const righe = Array.isArray(p.tabella) ? p.tabella.filter((r) => r && Number(r.criterio)) : [];
    const sha = soloSha(p.shaConsegna);
    return [
      '## Perimetro di questo giro',
      '',
      `La tabella dei criteri che chi ha lavorato ha consegnato${sha ? ` sul commit \`${sha}\`` : ''}: per ogni criterio cosa dichiara e dove sta la prova. È una dichiarazione, non un fatto.`,
      '',
      ...(righe.length
        ? righe.map((r) => `- ${Number(r.criterio)}. ${unaRiga(r.esito)}: ${unaRiga(r.prova || r.motivo)}`)
        : ['  (non arrivata: senza la tabella verifichi la richiesta e i danni irreparabili lo stesso, e lo dici nel riassunto)']),
    ].join('\n');
  }
  if (scope === 'lettura') {
    const sha = soloSha(p.sha);
    return [
      '## Perimetro di questo giro',
      '',
      sha
        ? `Il controllo di sicurezza ha letto il commit \`${sha}\`: la lettura va fatta su quello, che è la punta del ramo. Se la punta è un'altra, non registrare: dichiaralo nel rilascio come guasto.`
        : 'Il commit del controllo di sicurezza non è arrivato: la lettura si fa sulla punta del ramo, e la registrazione la confronta col server.',
    ].join('\n');
  }
  return '';
}

// I file che il server ha confrontato da sé (#2344): la verifica si ferma lì, il resto del lavoro è identico a quello passato.
// `p.server`: gli stessi elenchi per il ramo di filo-security, col suo commit verificato (#4341). `oltre`: quanti file ogni
// elenco non riporta, perché erano troppi (#2706): con un elenco parziale la verifica non si ferma lì.
function righeFileDelServer(p) {
  const nomi = (v) => (Array.isArray(v) ? v.map(unaRiga).filter(Boolean) : []);
  const elenchi = (z) => {
    const mancano = (campo) => Math.max(0, Math.floor(Number(z.oltre && z.oltre[campo])) || 0);
    const conflitto = nomi(z.fileInConflitto);
    const codice = nomi(z.codice).filter((f) => !conflitto.includes(f));
    const riga = (cosa, file, altri) => (file.length || altri
      ? [`- ${cosa}: ${[...file.map((f) => `\`${f}\``), ...(altri ? [`altri ${altri} non elencati`] : [])].join(', ')}`] : []);
    return {
      parziale: mancano('fileInConflitto') + mancano('codice') > 0,
      righe: [
        ...riga('in conflitto con `main`', conflitto, mancano('fileInConflitto')),
        ...riga('con le modifiche del lavoro cambiate dal riallineamento', codice, mancano('codice')),
      ],
    };
  };
  const parziale = (sha) => `L'elenco è parziale: i file erano troppi, e quelli che mancano qui sotto li cerchi ${sha ? `con \`git diff --stat ${sha}..HEAD\`` : 'nel diff del ramo'}. Un file fuori dall'elenco può essere cambiato anche lui.`;
  const app = elenchi(p);
  const s = p.server && typeof p.server === 'object' ? p.server : {};
  const server = elenchi(s);
  const sha = soloSha(s.shaVerificato);
  const conDiff = sha ? `, con \`git diff ${sha}..HEAD -- <file>\`` : '';
  return [
    ...(app.righe.length ? ['', `Il server ha confrontato le modifiche del lavoro prima e dopo il riallineamento. ${app.parziale
      ? parziale(soloSha(p.shaVerificato))
      : 'Guarda solo questi file: negli altri il lavoro è identico a quello che aveva passato la verifica.'}`, ...app.righe] : []),
    ...(server.righe.length ? ['', `Anche il ramo del server è cambiato dopo la verifica. ${server.parziale
      ? `Nel checkout di filo-security guarda questi file${conDiff}. ${parziale(sha)}`
      : `Nel checkout di filo-security guarda solo questi file${conDiff}: negli altri il lavoro è identico.`}`, ...server.righe] : []),
  ];
}
