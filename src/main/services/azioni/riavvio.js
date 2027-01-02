// Il riavvio del computer chiesto in chat (#4308). Da qui non parte mai subito: «riavvia» mette l'elenco e il pulsante nella
// carta della home, e quel sì è un clic dell'utente, non una parola che una pagina letta può suggerire.

const Riavvio = require('../riavvioPc');

const R = () => globalThis.SN_RIAVVIO_PC;
const OPERAZIONI = ['riavvia', 'quando', 'ricorda', 'annulla', 'riprendi', 'perche'];
const MAX_MINUTI = 7 * 24 * 60; // oltre una settimana l'aggiornamento è un altro
const MAX_FERMO = 60 * 24 * 60; // «fino a dopo le vacanze» sì; per sempre è l'interruttore nelle Preferenze
const MINUTO = 60 * 1000;

async function azioneRiavvio(action) {
  const op = String(action.operazione || '');
  const no = (error) => ({ executed: false, kept: false, error, output: { operazione: op, error } });
  const si = (output) => ({ executed: true, kept: true, output: { operazione: op, ...output } });
  if (!OPERAZIONI.includes(op)) return no(`operazione: una fra ${OPERAZIONI.join(', ')}`);
  if (require('../../shim/storage').inIncognito()) return no('in incognito non si riavvia il computer: si fa da una finestra normale');
  const minuti = Math.round(Number(action.minuti)) || 0;
  if (op === 'quando' && !(minuti > 0 && minuti <= MAX_MINUTI)) return no(`minuti: fra quanti minuti, da 1 a ${MAX_MINUTI}`);
  if (op === 'annulla' && minuti > MAX_FERMO) return no(`minuti: al massimo ${MAX_FERMO} (60 giorni). Per sempre si spegne riavvioPc.acceso nelle Preferenze`);
  const tra = minuti > 0 ? Math.min(minuti, op === 'annulla' ? MAX_FERMO : MAX_MINUTI) * MINUTO : 0;
  // La risposta che sta chiedendo non è un lavoro che il riavvio interromperebbe.
  const turno = require('../lavoriInCorso').mio();
  let r;
  if (op === 'riavvia') r = await Riavvio.chiedi({ da: 'chat', conferma: true, turno });
  else if (op === 'quando') r = await Riavvio.programma(tra, { turno });
  else if (op === 'ricorda') r = await Riavvio.ricorda(tra);
  else if (op === 'annulla') r = await Riavvio.disdici(tra);
  else if (op === 'riprendi') r = await Riavvio.riprendi();
  else r = await Riavvio.comeVa({ turno });
  if (!r.ok) return no(r.error);
  const { ok, aperti, ...resto } = r;
  return si({ ...resto, nomi: aperti || [] });
}

// Cosa legge il modello dopo.
function perModello(o) {
  if (o.error) return `Niente di fatto: ${o.error}`;
  const nomi = o.nomi && o.nomi.length
    ? `\nProgrammi aperti:\n${globalThis.SN_ESTERNO.imbusta({ tipo: 'TESTO_SALVATO', testo: o.nomi.map((x) => `- ${globalThis.SN_ESTERNO.neutralizza(x, { unaRiga: true })}`).join('\n') })}` : '';
  const ferma = o.impedisce || [];
  const frasi = (motivi) => R().inFila(R().perche(motivi, [], o.perse, o.sveglia), Infinity);
  const quando = (ms) => R().quandoDetto(ms, Date.now());
  // Quale voce delle Preferenze ferma il riavvio da solo: proporre di accendere quella già accesa non cambierebbe niente.
  const spento = `Nelle Preferenze ${[o.acceso ? '' : 'il riavvio da solo (riavvioPc.acceso) è spento', o.soloAvviso ? '«Avvisami soltanto» (riavvioPc.soloAvviso) è acceso' : ''].filter(Boolean).join(' e ')}`;
  if (o.operazione === 'riavvia') {
    return `Non ho ancora riavviato. Nella home, in alto a sinistra, la carta «Windows» mostra cosa si chiude e cosa si perde, col pulsante per riavviare: digli in una riga di premerlo lì. Il sì a parole non basta, e non ripetere l'azione.${o.rischi ? ` Cose che si perdono o si interrompono: ${o.rischi}, sono in cima all'elenco.` : ''}${nomi}`;
  }
  if (o.operazione === 'quando') {
    const sveglia = ferma.includes('sveglia') ? frasi(['sveglia']) : '';
    const altro = frasi(ferma.filter((k) => k !== 'batteria' && k !== 'sveglia'));
    return [
      `Segnato: riavvio ${quando(o.quando)} o dopo, solo se il computer è fermo, in corrente e senza programmi aperti.`,
      sveglia ? `Così com'è però non riavvierò: ${sveglia}, e la sveglia vince. Diglielo e proponi di farlo adesso o dopo la sveglia; se la toglie, la richiesta vale.` : '',
      altro ? `Se restasse com'è adesso non potrei: ${altro}. Diglielo, con i nomi dei programmi da chiudere.` : '',
      ferma.includes('batteria') ? 'È a batteria: digli di attaccare la spina prima di andare via, altrimenti il PC si addormenta e non riavvio.' : '',
      sveglia ? '' : `${ferma.length ? 'Tolto quello, tengo' : 'Adesso non c\'è niente che lo impedirebbe, e tengo'} sveglio il PC fino ad allora: digli di lasciarlo attaccato alla corrente${o.portatile ? ' e col coperchio aperto' : ''}.`,
    ].filter(Boolean).join(' ') + nomi;
  }
  if (o.operazione === 'ricorda') return `La carta torna nella home ${quando(o.quando)}. Digli quell'ora in una riga.`;
  if (o.operazione === 'annulla') {
    return [
      o.daSolo ? `Fatto: da solo non riavvio ${R().finoA(o.fino)}. Digli fino a quando, in una riga.` : `Annullato ciò che era in programma. ${spento}, quindi Filo da solo non riavvia: diglielo.`,
      o.scade ? `Windows però può riavviare da sé ${quando(o.scade)}, e quello Filo non lo può fermare: diglielo.` : '',
    ].filter(Boolean).join(' ');
  }
  if (o.operazione === 'riprendi') {
    return o.daSolo ? `${o.fermo ? 'Il riavvio da solo è di nuovo attivo' : 'Il riavvio da solo non era fermo'}: quando un aggiornamento lo chiede e nessuno usa il PC, Filo riavvia.`
      : `${spento}, quindi Filo da solo non riavvia: chiedigli se vuole cambiarlo.`;
  }
  if (!o.adatto) return 'Su questo computer non si può sapere se un aggiornamento aspetta un riavvio: Filo lo fa solo su Windows.';
  const perche = frasi(ferma);
  const righe = [
    o.aspetta === null ? 'Non riesco a leggere se un aggiornamento di Windows aspetta un riavvio.' : o.aspetta ? 'Un aggiornamento di Windows aspetta un riavvio.' : 'Nessun aggiornamento di Windows aspetta un riavvio.',
    o.scade ? `Windows si riavvia da sé ${quando(o.scade)}.` : '',
    o.daSolo ? `Filo riavvia da solo dopo ${o.minuti} minuti senza nessuno al computer.` : `${spento}, quindi Filo da solo non riavvia.`,
    o.programmato ? `L'utente ha chiesto di farlo ${quando(o.programmato)} o dopo.` : '',
    o.fermo && o.fallito ? `Filo ha provato a riavviare da solo, ma ${R().percheSaltato({ motivi: [o.fallito] })}: non ci riprova ${R().finoA(o.fermo)}.` : o.fermo ? `L'utente l'ha fermato, a parole o con un gesto nell'ultimo minuto: ${R().finoA(o.fermo)} Filo non riavvia da solo.` : '',
    o.saltato ? `Chiesto per ${quando(o.saltato.quando).replace(/^alle/, 'le')}, non è partito: ${R().percheSaltato({ ...o.saltato, aperti: [] })}.` : '',
    perche ? `${o.programmato > Date.now() ? 'A quell\'ora non potrebbe, se restasse com\'è' : 'Adesso non può'}: ${perche}.` : '',
    o.ultimo ? `Ultimo riavvio: ${quando(o.ultimo)}.` : '',
  ];
  return righe.filter(Boolean).join(' ') + nomi;
}

module.exports = {
  RIAVVIO_PC: azioneRiavvio,
};
Object.defineProperty(module.exports, 'perModello', { value: perModello, enumerable: false });
