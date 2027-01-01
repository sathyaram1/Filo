// La salute del computer chiesta in chat (#4268). Al modello tornano numeri e nomi di programmi, mai nomi di file: la
// proposta col pulsante la scrive il codice, in un messaggio sotto la risposta.

const Salute = require('../salute');
const { bersagliMostrati } = require('../porteUscita');

const S = globalThis.SN_SALUTE;
const SS = globalThis.SN_SALUTE_SISTEMA;
const OPERAZIONI = ['guarda', 'stato', 'lascia', 'riammetti', 'rimanda', 'sistema', 'ferma', 'annulla', 'rimetti', 'no', 'spazio', 'trovati', 'leggi_tutto'];
const MAX_GB = 100000;
const MAX_MINUTI = 30 * 24 * 60; // oltre un mese la proposta rinasce comunque da sé

const rifiuto = (operazione, error) => ({ executed: false, kept: false, error, output: { operazione, error } });
const IN_INCOGNITO = 'in incognito non si guarda né si cambia il computer: si fa da una finestra normale';
const inIncognito = () => require('../../shim/storage').inIncognito();

// Il piano della conferma lo sceglie chi poi lo esegue, e il sì vale per quello che la domanda mostrava. Senza un piano da
// eseguire ci si ferma qui.
async function prepara(action, { confirmed = false, sender = null, perEsecuzione = {} } = {}) {
  if (String(action.operazione || '') !== 'sistema') return null;
  const visto = confirmed ? (bersagliMostrati(sender, action) || {}).piano || null : null;
  delete action._piano;
  if (inIncognito()) return rifiuto('sistema', IN_INCOGNITO);
  const { error, ...piano } = await Salute.daConfermare();
  if (error) return rifiuto('sistema', error);
  action._piano = piano;
  if (confirmed && !(visto && ['id', 'testo', 'impronta'].every((k) => visto[k] === piano[k]))) perEsecuzione.richiedi = 'Rifaccio la domanda: intanto il piano è cambiato.';
  return null;
}

async function azioneSalute(action) {
  const op = String(action.operazione || '');
  const no = (error) => rifiuto(op, error);
  const si = (output) => ({ executed: true, kept: true, output: { operazione: op, ...output } });
  if (!OPERAZIONI.includes(op)) return no(`operazione: una fra ${OPERAZIONI.join(', ')}`);
  if (inIncognito()) return no(IN_INCOGNITO);
  const nome = String(action.nome || '').trim().slice(0, 200);
  const gruppo = Object.hasOwn(S.TIPI, String(action.gruppo || '')) || SS.DEL_SISTEMA.has(String(action.gruppo || '')) ? String(action.gruppo) : '';
  const minuti = Math.round(Number(action.minuti)) || 0;
  if (op === 'rimanda') {
    if (!(minuti > 0 && minuti <= MAX_MINUTI)) return no(`minuti: fra quanti minuti riproporlo, da 1 a ${MAX_MINUTI}`);
    const r = await Salute.rimanda(minuti);
    return r.ok ? si({ quando: r.quando }) : no(r.error);
  }
  if (op === 'guarda') {
    const gb = Number(action.gb);
    const r = await Salute.proponi({ chiesto: true, avvii: action.avvii === true, richiesti: gb > 0 ? Math.min(gb, MAX_GB) * S.GB : 0, gruppo: gruppo === 'programma' && nome ? '' : gruppo, nome, minuti: Math.max(0, minuti) });
    if (r.aParte) return si({ proposta: true, aParte: r.aParte });
    const p = r.piano;
    const restano = p ? p.lasciati.filter((v) => v.tipo === 'avvio') : [];
    return si({
      proposta: !!p, testo: p ? '' : r.testo || '', libera: p && p.libera ? S.peso(p.libera) : '', daParte: p && p.dopo ? S.peso(p.dopo) : '', basta: p ? p.arriva : null,
      // Dei programmi da togliere va solo il conto: i nomi li legge l'utente nel corsivo.
      installa: p ? p.voci.filter((v) => v.tipo === 'windows' || v.tipo === 'driver').length : 0, disinstalla: p ? p.voci.filter((v) => v.tipo === 'programma').length : 0,
      fuoriTempo: p && minuti > 0 ? p.lasciati.filter((v) => v.motivo === 'non ci sta nel tempo che hai').length : 0,
      nomi: p ? p.voci.filter((v) => v.tipo === 'avvio').map((v) => v.nome) : [],
      // Di un avvio che non è un programma riconosciuto il nome è quello di un file dell'utente: qui va solo il conto.
      lasciati: restano.filter((v) => v.conosciuto !== false).map((v) => v.nome), ignoti: restano.filter((v) => v.conosciuto === false).length,
    });
  }
  if (op === 'stato') {
    const b = await Salute.inBreve();
    return si({ stato: b.piano ? b.piano.stato : '', nomi: [...new Set([...(b.piano ? b.piano.avvii : []), ...b.avviiSpenti])], spenti: b.avviiSpenti.length, inCustodia: b.inCustodia, daNonToccare: b.daNonToccare });
  }
  if (op === 'spazio') { const r = await Salute.chiHaPreso(); return si({ esito: r.esito, da: r.da ? S.data(r.da) : '' }); }
  if (op === 'trovati') {
    const argomento = { password: 'password', avvio: 'programmi' }[action.gruppo] || '';
    const r = await Salute.dimmi({ argomento, tipo: action.gruppo === 'doppi' ? 'doppi' : '' });
    return si({ trovata: r.trovata, altre: r.altre, argomento, lettura: r.lettura.stato });
  }
  if (op === 'leggi_tutto') { const r = await Salute.leggiTutto(); return r.ok ? si({ aspetta: !!r.aspetta }) : no(r.error); }
  if (op === 'rimetti') {
    const r = await Salute.rimetti({ nome, gruppo });
    return r.ok ? si({ quanti: r.rimessi.length }) : no(r.error);
  }
  let r;
  if (op === 'lascia') r = await Salute.lascia({ nome, gruppo });
  else if (op === 'riammetti') r = await Salute.riammetti({ nome, gruppo });
  else if (op === 'sistema') r = await Salute.sistema(action._piano && action._piano.id);
  else if (op === 'ferma') r = await Salute.ferma('');
  else if (op === 'annulla') r = await Salute.annulla('');
  else r = await Salute.rifiuta('');
  if (!r.ok) return no(r.error);
  return si({ ...(r.domanda ? { domanda: true } : {}), ...(op === 'lascia' ? { quanti: r.lasciati, gia: r.gia } : {}), ...(r.cambiato ? { cambiato: true } : {}), ...(op === 'annulla' ? { testo: r.testo } : {}) });
}

// Cosa legge il modello dopo.
function perModello(o) {
  if (o.error) return `Niente di fatto: ${o.error}.`;
  const nomi = (titolo, n) => (n && n.length ? `\n${titolo}:\n${globalThis.SN_ESTERNO.imbusta({ tipo: 'TESTO_SALVATO', testo: n.map((x) => `- ${globalThis.SN_ESTERNO.neutralizza(x, { unaRiga: true })}`).join('\n') })}` : '');
  if (o.operazione === 'guarda') {
    if (!o.proposta) return `Guardato, niente da togliere. ${o.testo}`;
    if (o.aParte === 'bios') return 'C\'è un BIOS più nuovo. Sotto la tua risposta compare il suo messaggio, col pulsante: dillo in una riga, senza chiedere il sì. Non è ancora stato toccato niente.';
    if (o.aParte === 'programmi') return 'Ci sono programmi che forse non servono. Sotto la tua risposta compare la domanda, con le caselle per scegliere quali togliere: dillo in una riga. Non è ancora stato toccato niente.';
    return `Guardato. Sotto la tua risposta compare il messaggio col piano e il pulsante «Sistema tutto»: di' in una riga che l'hai guardato, senza ripetere numeri né elenchi e senza chiedere il sì. ${o.libera ? `Libera subito ${o.libera}. ` : ''}${o.daParte ? `Mette da parte ${o.daParte}. ` : ''}${o.installa ? `Installa ${o.installa} aggiornamenti o driver. ` : ''}${o.disinstalla ? `Toglie ${o.disinstalla} programmi. ` : ''}${o.fuoriTempo ? `Per il tempo che ha ne restano fuori ${o.fuoriTempo}: digli che si fanno un'altra volta. ` : ''}${o.basta === false ? 'Non basta per lo spazio chiesto: offri di cercare i file più grandi. ' : ''}Non è ancora stato toccato niente.${nomi('Programmi che spegnerebbe all\'accensione', o.nomi)}${nomi('Partono da soli e restano', o.lasciati)}${o.ignoti ? `\nPartono anche ${o.ignoti} voci che non riconosco: l'utente le vede nel corsivo del messaggio.` : ''}`;
  }
  if (o.operazione === 'stato') return `Piano: ${o.stato || 'nessuno'}. File tenuti da parte: ${o.inCustodia}. Programmi spenti all'accensione: ${o.spenti}. Cose da non toccare: ${o.daNonToccare}.${nomi('Programmi nel piano o già spenti', o.nomi)}`;
  if (o.operazione === 'spazio') {
    if (o.esito === 'guarda') return `Sto rimisurando le cartelle per confrontarle col ${o.da}: ci metto qualche minuto, e la risposta arriva in un messaggio sotto. Dillo in una riga.`;
    if (o.esito === 'occupato') return 'Sto già leggendo il disco: appena finisco confronto i pesi, e la risposta arriva in un messaggio sotto. Dillo in una riga.';
    return o.esito === 'prima lettura' ? 'Sto leggendo il disco per la prima volta: non c\'è ancora una misura di prima con cui confrontare, e chi ne ha preso lo so dire dalla prossima. Per le cartelle e i file più grandi di adesso c\'è la ricerca dei file.' : 'Non ho una misura di prima con cui confrontare. Con "leggi_tutto" leggo il disco adesso, e dalla prossima volta so dire chi ne ha preso; per le cartelle e i file più grandi di adesso c\'è la ricerca dei file.';
  }
  if (o.operazione === 'trovati') {
    // Password e programmi all'accensione non vengono dalla lettura del disco.
    const lettura = o.argomento === 'password' ? ' Ho guardato adesso i nomi dei file sulla scrivania, nei documenti, negli scaricati e nelle cartelle che si sincronizzano.' : o.argomento || o.lettura === 'fatta' ? '' : o.lettura === 'lavora' ? ' La lettura di tutto il disco è in corso: di doppioni e file dimenticati dico quando finisce.' : ' Il disco intero non è ancora stato letto: doppioni e file dimenticati si trovano solo così, e con "leggi_tutto" comincio adesso.';
    return `${o.trovata ? `Sotto la tua risposta compare ciò che ho trovato, coi suoi pulsanti: una riga basta.${o.altre ? ` Ce ne ${o.altre === 1 ? 'è un\'altra' : `sono altre ${o.altre}`}: una alla volta.` : ''}` : 'Niente da dire su questo.'}${lettura}`;
  }
  if (o.operazione === 'leggi_tutto') return o.aspetta ? 'Il computer è a batteria: la lettura comincia quando attacchi la corrente.' : 'Partita: dura da pochi minuti a qualche ora, si può usare il computer intanto, e lo stato è in Preferenze, «Salute del computer». Ciò che trova arriva in chat, una cosa al giorno.';
  if (o.domanda) return 'Fatto: il messaggio della domanda è aggiornato. Una riga basta.';
  if (o.operazione === 'sistema') return o.cambiato ? 'Dall\'ultima volta qualcosa è cambiato: il messaggio dice il piano di adesso e aspetta un altro sì. Non ho toccato niente.' : 'Partito: avanza nel suo messaggio, e alla fine arriva il resoconto. Rispondi in poche parole.';
  if (o.operazione === 'lascia') {
    const gia = o.gia ? ` ${o.gia === 1 ? 'Una cosa con quel nome era già stata tolta' : `${o.gia} cose con quel nome erano già state tolte`} prima che lo dicesse: diglielo, e con operazione "rimetti" torna ciò che è ancora da parte.` : '';
    return `Fatto: il messaggio è già aggiornato${o.quanti ? ` (${o.quanti} ${o.quanti === 1 ? 'voce tolta' : 'voci tolte'} dal piano)` : o.gia ? ', e d\'ora in poi non lo proporrò' : '. Nel piano non c\'era niente con quel nome, e d\'ora in poi non lo proporrò'}.${gia} Una riga basta.`;
  }
  if (o.operazione === 'rimanda') return `Il messaggio torna nella home ${new Date(o.quando).toLocaleString('it-IT', { weekday: 'long', hour: '2-digit', minute: '2-digit' })}, e il sì si dà lì. Una riga basta.`;
  if (o.operazione === 'rimetti') return `Rimesso al suo posto: ${o.quanti}.`;
  return o.testo || 'Fatto.';
}

module.exports = {
  SALUTE_COMPUTER: azioneSalute,
  prepara: { SALUTE_COMPUTER: prepara },
};
Object.defineProperty(module.exports, 'perModello', { value: perModello, enumerable: false });
