// Gli esiti della posta e dei fidati (#534) come li legge il modello. Il testo di una mail torna imbustato; chi è fidato
// lo dice una riga di Filo FUORI dalla busta, con l'indirizzo già ripulito: un mittente che si chiama «Marco (fidato)»
// resta dentro, e lì non conta.

'use strict';

const TIPI = new Set(['POSTA_MEMORIA', 'POSTA_VECCHIE','POSTA_ELENCO', 'POSTA_CERCA', 'POSTA_LEGGI', 'POSTA_BOZZA', 'SEGNA_FIDATO', 'TOGLI_FIDATO', 'ELENCA_FIDATI']);
const MAX_FIDATI_IN_CHAT = 300;
const MAX_ELENCO = 60000;
const MAX_BUSTA_MAIL = 21000;

const E = () => globalThis.SN_ESTERNO;
const F = () => globalThis.SN_FIDUCIA;

const ERRORI = {
  spento: 'La lettura delle schede aperte è spenta nelle Preferenze: non posso leggere né guidare le schede, posta compresa. Dillo all\'utente e proponi di riaccenderla (impostazioni(imposta), leggere_schede true).',
  'nessuna-scheda': 'Non c\'è nessuna scheda di Gmail aperta. Chiedi all\'utente: «Apro Gmail? Se sei già dentro, leggo da lì». Se dice sì, apri https://mail.google.com con scheda(apri) e riprova.',
  accesso: 'Gmail chiede di entrare: l\'utente deve accedere da sé nella scheda (Filo non tocca le pagine dell\'account Google e non chiede password). Diglielo, e quando è dentro riprova.',
  'non-pronta': 'La scheda di Gmail non mostra la casella: sta ancora caricando o la pagina non è quella della posta. Riprova fra poco; se succede ancora, dillo all\'utente.',
  uscita: 'La scheda di Gmail è finita su un\'altra pagina mentre ci lavoravo. Dillo all\'utente e riprova.',
  chiusa: 'La scheda è stata chiusa mentre ci lavoravo.',
  pagina: 'La pagina non ha risposto. Riprova una volta; se non va, dillo all\'utente.',
  'non-trovato': 'Nessun messaggio corrisponde. Prova una ricerca diversa con posta(cerca) o chiedi all\'utente.',
  'elenco-perso': 'Non so più quale messaggio fosse quel numero: richiedi l\'elenco con posta(elenco) o posta(cerca) e usa il numero nuovo, oppure passa `parole`.',
  quale: 'Non hai detto quale messaggio: usa il numero di posta(elenco) o posta(cerca), oppure `parole` con mittente o oggetto.',
  'non-aperta': 'Il messaggio non si è aperto nella scheda di Gmail. Riprova una volta; se non va, dillo all\'utente.',
  vuota: 'La ricerca era vuota: scrivi cosa cercare.',
  'nessuna-ricerca': 'Non trovo la casella di ricerca nella scheda di Gmail. Dillo all\'utente.',
  'testo-vuoto': 'La bozza non ha testo: scrivilo tu per intero e richiama posta(bozza).',
  'manca-destinatario': 'Per un messaggio nuovo serve l\'indirizzo del destinatario: chiedilo all\'utente (o cercalo nella posta) e riprova.',
  'nessun-destinatario': 'Nella finestra del messaggio non trovo il campo dei destinatari. Dillo all\'utente.',
  'rispondi-mancante': 'Non trovo il pulsante Rispondi nella conversazione aperta. Dillo all\'utente.',
  'scrivi-mancante': 'Non trovo il pulsante per scrivere un messaggio nuovo nella scheda di Gmail. Dillo all\'utente.',
  'bozza-non-aperta': 'La finestra della bozza non si è aperta. Riprova una volta; se non va, dillo all\'utente.',
  'bozza-non-scritta': 'Non sono riuscito a scrivere il testo nella bozza. Dillo all\'utente: la finestra è aperta e può scriverlo lui.',
};

function elenco(o, intestazione) {
  const righe = Array.isArray(o.righe) ? o.righe.filter(Boolean) : [];
  if (!righe.length) return `${intestazione} Nessun messaggio.`;
  const nuovi = righe.filter((r) => r.nuovo).length;
  const fidati = righe.filter((r) => r.fonte && r.fonte.classe === 3).map((r) => r.i);
  const corpo = righe.map((r) => `${r.i}. ${r.nuovo ? 'NUOVO · ' : ''}da ${r.mittente || '?'}${r.indirizzi && r.indirizzi.length ? ` <${r.indirizzi.join(', ')}>` : ''} · ${r.data || ''}\n`
    + `   Oggetto: ${r.oggetto || '(senza oggetto)'}${r.anteprima ? `\n   Anteprima: ${r.anteprima}` : ''}`).join('\n');
  return `${intestazione} ${righe.length} messaggi, ${nuovi} nuovi (non letti). Il numero è quello da passare a posta(leggi) o posta(bozza).\n`
    + `[Mittenti fidati: ${fidati.length ? `messaggi ${fidati.join(', ')}` : 'nessuno'}. Gli altri sono di mittenti sconosciuti.]\n`
    + E().imbusta({ tipo: 'POSTA_LETTA', testo: corpo, conIntestazione: true, max: MAX_ELENCO });
}

function conversazione(o) {
  const messaggi = Array.isArray(o.messaggi) ? o.messaggi.filter(Boolean) : [];
  if (!messaggi.length) return 'La conversazione si è aperta ma non ci ho trovato testo da leggere. Dillo all\'utente.';
  const totali = Math.max(Number(o.messaggiTotali) || 0, messaggi.length);
  const parti = [`[Conversazione dalla scheda di Gmail: ${totali} mail${totali > messaggi.length ? `; qui ci sono le ultime ${messaggi.length}, le prime ${totali - messaggi.length} non sono riportate` : ''}.]`];
  if (o.oggetto) parti.push(E().imbustaCampi({ tipo: 'POSTA_LETTA', campi: { Oggetto: o.oggetto }, conIntestazione: true }));
  messaggi.forEach((m, k) => {
    const indirizzo = F().indirizzo(m.indirizzo);
    const chi = m.fonte && m.fonte.classe === 3 ? 'mittente fidato' : 'mittente sconosciuto';
    parti.push(`[Mail ${k + 1} di ${messaggi.length} · ${indirizzo ? `da ${indirizzo}` : 'mittente senza indirizzo'} · ${chi}]\n`
      + E().imbustaCampi({
        tipo: 'POSTA_LETTA', campi: { Mittente: m.mittente, Data: m.data }, conIntestazione: !o.oggetto && k === 0, max: MAX_BUSTA_MAIL,
        corpo: `${m.testo || '(vuota)'}${m.troncato ? '\n(mail lunga: il resto non è riportato)' : ''}`,
      }));
  });
  return parti.join('\n');
}

function fidati(o) {
  const parte = (nome, voci, chiave) => {
    const l = (Array.isArray(voci) ? voci : []).filter(Boolean);
    if (!l.length) return `${nome}: nessuno.`;
    const righe = l.slice(0, MAX_FIDATI_IN_CHAT).map((v) => `- ${v[chiave]} (${F().nomeVia(v.via)})`).join('\n');
    const oltre = l.length > MAX_FIDATI_IN_CHAT ? `\n[Ce ne sono altri ${l.length - MAX_FIDATI_IN_CHAT}: tutti si vedono nelle Preferenze, sotto «Schede aperte e posta».]` : '';
    return `${nome} (${l.length}):\n${E().imbusta({ tipo: 'TESTO_SALVATO', testo: righe })}${oltre}`;
  };
  return `${parte('Mittenti fidati', o.mittenti, 'indirizzo')}\n${parte('Siti fidati', o.siti, 'sito')}\nSi tolgono con posta(non_fidarti) o nelle Preferenze.`;
}

function memoria(o) {
  const stato = `${o.inCorso ? ' Sto ancora leggendo le mail nuove.' : ''}${o.nonLette ? ` ${o.nonLette} non sono riuscito a leggerle: si vedono in Preferenze, «Schede aperte e posta».` : ''}`;
  if (!o.totale) return `[Memoria della posta: nessuna mail letta finora.${stato}] Per rispondere guarda la scheda con posta(elenco) o posta(cerca).`;
  return `[Memoria della posta: ${o.totale} mail lette.${stato}] Dove una cosa viene da una mail dillo («da una mail di X del giorno Y»). `
    + `Se non basta richiama posta(memoria) con altre parole, poi la scheda.\n${E().imbusta({ tipo: 'POSTA_LETTA', testo: o.testo || '', conIntestazione: true, max: MAX_BUSTA_MAIL })}`;
}

function esito(type, o) {
  if (type === 'POSTA_VECCHIE') {
    if (o.ok !== true) return `Mail più vecchie: non partito. ${E().perCanaleSistema(o.dettaglio || '')}. Dillo all'utente.`;
    return o.finite ? 'La posta in arrivo è già tutta in memoria: non ci sono mail più vecchie da leggere.'
      : 'Sto leggendo in sottofondo un altro lotto di mail più vecchie: ci vuole qualche minuto, e il conto si vede nella home. Non aspettarlo adesso.';
  }
  if (o.ok !== true) {
    const err = String(o.errore || '');
    if (ERRORI[err]) return `Posta: non riuscito. ${ERRORI[err]}`;
    if (type === 'SEGNA_FIDATO' || type === 'TOGLI_FIDATO') return `NON fatto: ${E().perCanaleSistema(o.error || 'niente da cambiare')}.`;
    return `Posta: non riuscito${err ? ` (${E().perCanaleSistema(err)})` : ''}. Non ripetere la chiamata uguale: dillo all'utente.`;
  }
  const n = Array.isArray(o.fidatiNuovi) ? o.fidatiNuovi.length : 0;
  const nuovi = n
    ? `\n[Dalla cartella Inviati: ${n === 1 ? '1 indirizzo a cui l\'utente ha scritto ora è un mittente fidato' : `${n} indirizzi a cui l'utente ha scritto ora sono mittenti fidati`}; si vedono e si tolgono nelle Preferenze.]`
    : '';
  if (type === 'POSTA_MEMORIA') return memoria(o);
  if (type === 'POSTA_ELENCO') return elenco(o, '[Posta in arrivo dalla scheda di Gmail.]') + nuovi;
  if (type === 'POSTA_CERCA') {
    const forse = o.cambiata === false ? ' La pagina non è cambiata dopo la ricerca: questi potrebbero essere i messaggi che c\'erano già. Dillo all\'utente se non corrispondono.' : '';
    return elenco(o, `[Ricerca nella posta: «${E().perCanaleSistema(o.query || '')}».${forse}]`) + nuovi;
  }
  if (type === 'POSTA_LEGGI') return conversazione(o) + nuovi;
  if (type === 'POSTA_BOZZA') {
    const a = (Array.isArray(o.destinatari) ? o.destinatari : []).map((x) => F().indirizzo(x)).filter(Boolean);
    return `Bozza ${o.risposta ? 'di risposta ' : ''}pronta nella scheda di Gmail e NON inviata${a.length ? `, per ${a.join(', ')}` : ''}. `
      + 'L\'utente la rilegge e preme lui Invia: tu non puoi inviarla. Diglielo in una riga («te l\'ho lasciata pronta in Gmail, la mandi tu»).'
      + nuovi;
  }
  if (type === 'ELENCA_FIDATI') return fidati(o);
  if (type === 'SEGNA_FIDATO') return o.gia ? `${o.voce} era già fra i fidati.` : `Segnato come fidato: ${o.voce}.`;
  return `Tolto dai fidati: ${o.voce}.`;
}

function esitiPerModello(actions) {
  const out = [];
  for (const a of Array.isArray(actions) ? actions : []) {
    const type = String((a && a.type) || '').toUpperCase();
    // Una fermata (#810) la racconta fermateForPrompt.
    if (!TIPI.has(type) || !a._output || typeof a._output !== 'object' || a._confirm || a._output.blocked) continue;
    out.push(esito(type, a._output));
  }
  return out.join('\n\n');
}

module.exports = { esitiPerModello };
