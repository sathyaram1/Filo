// Ciò che il telefono aggiunge al motore del PC (motore.js, davanti a questo): cosa sta per partire, detto per intero, e un
// tocco che vale solo per ciò che era scritto nella conferma. Le due metà le mette insieme NellaPagina.kt, in una chiusura.
const R = globalThis.SN_AGIRE_PAGINA;
const motore = (cmd) => motoreNellaPagina({ pezzo: 12000, ...cmd }, regoleVisibilita, creaSegreti, cartaValida, ETICHETTE);
const elementoDi = (rif) => {
  const r = (globalThis.__filoMotore || { rif: [] }).rif[Number(rif)];
  const el = r && r.deref();
  return el && el.isConnected ? el : null;
};

// Sul PC queste scritte non hanno un genere loro: fuori da un modulo «Accetto» parte libero. Qui chiedono sempre.
const CANCELLA = /\b(elimina(re)?|cancella(re)?|rimuovi|svuota|disdici|disdire|disattiva|(sposta|metti|butta) nel cestino|cestina|annulla (la |il |l'|tutt[ei] )?(prenotazion|ordin|abbonament|appuntament|iscrizion)[a-z]*|chiudi (l'|il )?(account|conto)|delete|remove|erase|move to (trash|bin)|unsubscribe|deactivate|cancel (my |your |the )?(booking|order|subscription|reservation|appointment|membership)|loschen|entfernen|kundigen|stornieren|supprimer|effacer|eliminar|borrar)\b/;
const CONDIZIONI = /\b(accett[a-z]*|acconsent[a-z]*|autorizzo|presto il consenso|do il consenso|d'accordo|dichiaro|agree|accept|allow all|i consent|zustimmen|akzeptieren|einverstanden|accepter|j'accepte|acepto|aceptar)\b/;
const NON_ACCETTA = /\b(non accett[a-z]*|senza accettare|without accepting|rifiut[a-z]*|reject|decline)\b/;
const MANDA = /\b(invia(re)?|manda(re)?|rispondi|commenta|pubblica(re)?|send|reply|post|publish|comment|senden|envoyer|enviar)\b/;
const MESSAGGIO = /\b(messaggi[oa]?|message|email|mail|commento|comment)\b/;
// Un link che conferma o manda fa partire qualcosa col solo aprirsi.
const LINK_CHE_FA = /^(conferma(re)?|confirm|invia|send|submit|attiva|activate)\b/;

// Fuori da un modulo la pagina non dice cosa fa un tasto, e l'elenco di ciò che impegna non finirebbe mai: parte senza chiedere
// solo ciò che di sicuro guarda o si sposta. Un nome che non sta qui sotto chiede.
const GUARDA = /^(vedi|mostra(mi)?|visualizza|guarda|leggi|scopri|cerca|trova|filtra|nascondi|espandi|riduci|comprimi|ingrandisci|carica (altr[aeio]|di piu)|(verifica|controlla) (la )?disponibilita|torna|indietro|scorri|ordina per|confronta|scarica|stampa|applica (i )?filtri|view|show|see|read|discover|search|find|filter|hide|expand|collapse|zoom|load more|check availability|(go )?back|sort by|compare|download|print|learn more|apply filters)\b/;
const QUANTI = '(person[ae]|ospit[ei]|adult[io]|bambin[io]|nott[ei]|post[io]|camer[ae]|quantita|guests?|people|adults?|nights?|children|rooms?|quantity)';
const DI_COSA = '(finestra|menu|avviso|banner|popup|dialog|window|modal)';
const SI_SPOSTA = new RegExp(`^(${[
  "menu|altro|altri|dettagli|info|informazioni|filtri|mappa|lista|elenco|calendario|galleria|foto|apri|precedente|oggi|domani|stasera|home|salta|no|non ora|piu tardi|no,? grazie|modifica",
  'more|less|details|filters|map|list|calendar|gallery|photos|open|previous|today|tomorrow|skip|not now|later|no,? thanks|edit|dismiss',
  'recensioni|descrizione|orari|contatti|reviews|description|opening hours|contacts',
  `(chiudi|close)( (la |il |l'|the |this )?${DI_COSA}( di dialogo)?)?`,
  "(apri|open|toggle) (il |la |i |l'|the )?(menu|mappa|filtri|calendario|dettagli|map|filters|calendar|details|navigation)( di navigazione| principale| menu)?",
  '(vai (al |alla ))?(mese|giorno|settimana|anno|pagina|foto|immagine) (successiv[oa]|precedente|seguente|dopo|prima)|(go to )?(the )?(next|previous|prev) (month|day|week|year|page|photo|image|slide)',
  '(vai a |vai alla |go to )?(pagina|page) \\d+',
  `(aumenta|diminuisci|increase|decrease) (il |la |the )?((numero|number) (di |of ))?${QUANTI}`,
  'colazione|brunch|pranzo|aperitivo|cena|mattin[ao]|pomeriggio|sera|breakfast|lunch|dinner|morning|afternoon|evening',
  "dehors|terrazz[ao]|giardino|veranda|interno|esterno|all'(aperto|interno|esterno)|al (chiuso|coperto)|sala( interna| esterna| principale)?|indoors?|outdoors?|inside|outside|terrace|patio",
  'continua (come ospite|senza (registrar(mi|si|ti)|account))|continue as (a )?guest',
  '(i |le )?(piu|meno) (recenti|vecchi|vecchie|rilevanti|popolari|venduti|votati|economici|cari)|(prezzo )?(crescente|decrescente)|newest|oldest|most (recent|relevant|popular)',
].join('|')})$`);
// Toglie solo ciò che si guarda: niente va perso.
const FILTRI = /^(rimuovi|togli|svuota|cancella|elimina|azzera|reimposta|remove|clear|reset)( tutt[ie]| all)?( i| il| la| gli| le| the)? (filtr[oi]|ricerca|selezione|filters?|search|selection)( .{1,30})?$/;
// Da sole non dicono cosa fanno: può essere il passo dopo, o l'ultimo.
const AVANTI = new RegExp(`^(avanti|continua|prosegui|procedi|successiv[ao]|ok|okay|ho capito|capito|applica|vai|next|continue|got it|(scegli|seleziona|select|choose)( (la |il |lo |l'|un |una |un'|i |le |the |a |an |your )?(data|date|giorn[oi]|day|or[ae]|orari[oo]?|time|turno|tavolo|table|seats?|taglia|size|colore|colou?r|file|lingua|language|paese|country|citta|city|negozio|store|sede|${QUANTI})( .*)?)?)$`);
// Lì una scritta generica risponde a qualcosa che sta per succedere.
const STA_PER = /\b(verra|verranno|sara|saranno|vuoi|stai per|sei sicur[oa]|confermi|si rinnova|will be|do you want|you are about|you're about|are you sure|renews)\b/;
const DIALOGO = '[role="dialog"], [role="alertdialog"], [aria-modal="true"], dialog';
const ALTRO_INSIEME = /[&+]| (e|ed|and|und|et|y) |interess/;
const MESI = '(gen(naio)?|feb(braio|ruary)?|mar(zo|ch)?|apr(ile?)?|mag(gio)?|giu(gno)?|lug(lio)?|ago(sto)?|set(tembre)?|ott(obre)?|nov(embre|ember)?|dic(embre)?|jan(uary)?|may|june?|july?|aug(ust)?|sept?(ember)?|oct(ober)?|dec(ember)?)';
const SETTIMANA = '(lun|mar|mer|gio|ven|sab|dom|mon|tue|wed|thu|fri|sat|sun)[a-z]*';
const LIBERO = '(,? (non )?(disponibile|available|selezionat[oa]|selected|oggi|today))*';
const UNA_MISURA = new RegExp([
  '[×✕✖x‹›<>«»←→+−–-]', '[\\d\\s.:/–+-]*\\d[\\d\\s.:/–+-]*', '(ore |alle )?\\d{1,2}[:.]\\d{2}( ?(am|pm)| disponibile| \\d+ (posti|tavoli))?',
  `(scegli |seleziona )?(${SETTIMANA}\\.?,? ?)?\\d{1,2}( ${MESI}\\.?)?( \\d{4})?${LIBERO}`, `(choose |select )?(${SETTIMANA}\\.?,? ?)?${MESI} \\d{1,2}(st|nd|rd|th)?(,? \\d{4})?${LIBERO}`, `${MESI}( \\d{4})?`,
  '(eu |it )?(x{0,3}s|m|x{0,4}l)', `\\d+\\+? ${QUANTI}`,
].map((x) => `^${x}$`).join('|'));

const testoDi = (el) => String((el && (el.innerText || el.textContent)) || '').replace(/\s+/g, ' ').trim();
const nomeVisto = (el) => String(el.innerText || el.value || '').replace(/\s+/g, ' ').trim();

// Ciò che la pagina dice attorno a un tasto: cosa parte e a chi spesso sta lì, non in un campo. Prima ciò che lo precede.
const INTORNO = 500;
const NON_DICE = 'script, style, noscript, button, select, textarea, [role="button"], [contenteditable], nav, footer, body > header, [role="banner"], [role="navigation"], [role="contentinfo"]';
function intorno(el) {
  const radice = el.closest(DIALOGO) || (el.getRootNode().host ? el.getRootNode() : document.body);
  const passi = document.createTreeWalker(radice, NodeFilter.SHOW_TEXT);
  const blocco = (x) => { while (x.parentElement && /^(inline|contents)$/.test(getComputedStyle(x).display)) x = x.parentElement; return x; };
  const raccogli = (verso, posto) => {
    const pezzi = [];
    passi.currentNode = el;
    let n = passi[verso]();
    for (let i = 0; n && posto > 0 && i < 5000; n = passi[verso](), i++) {
      const t = n.nodeValue.replace(/\s+/g, ' ');
      const p = n.parentElement;
      if (!p || el.contains(p)) continue;
      if (t === ' ' || !t) { pezzi.push([' ', null]); continue; }
      const etichetta = p.closest('label');
      if (p.closest(NON_DICE) || (etichetta && etichetta.control) || !siVede(p)) continue;
      pezzi.push([t, blocco(p)]);
      posto -= t.length;
    }
    if (verso === 'previousNode') pezzi.reverse();
    let testo = '';
    let era = null;
    for (const [t, b] of pezzi) { testo += (b && era && b !== era ? ' · ' : '') + t; era = b || era; }
    return { testo: testo.replace(/\s+/g, ' ').trim(), altro: !!n };
  };
  const prima = raccogli('previousNode', INTORNO);
  if (prima.altro || prima.testo.length > INTORNO) return `…${prima.testo.slice(-INTORNO).replace(/^\S*\s/, '')}`;
  const resto = Math.min(200, INTORNO - prima.testo.length);
  if (resto < 20) return prima.testo;
  const dopo = raccogli('nextNode', resto);
  const coda = dopo.altro || dopo.testo.length > resto ? `${dopo.testo.slice(0, resto).replace(/\s\S*$/, '')}…` : dopo.testo;
  return [prima.testo, coda].filter(Boolean).join(' · ');
}

// Il totale può stare lontano dal tasto, dopo le condizioni di vendita.
function haUnTotale() {
  const righe = String(document.body.innerText || '').split(/\n+/).map((r) => r.trim()).filter(Boolean);
  return righe.some((r, i) => R.PREZZO_TESTO.test(r) && R.generePrezzo(/\p{L}{3}/u.test(r.replace(/\beuro?\b/gi, '')) ? r : `${righe[i - 1] || ''} ${r}`) === 'totale');
}

const ultimoPasso = (el) => !!el.closest(DIALOGO) || importoAccanto(el) || haUnTotale() || STA_PER.test(R.norma(intorno(el)));

function importoAccanto(el) {
  for (let x = el, i = 0; x && i < 6; x = x.parentElement, i++) {
    const t = testoDi(x);
    if (t.length > 300) return false;
    if (R.PREZZO_TESTO.test(t)) return true;
  }
  return false;
}

function rifiutaICookie(el, scritta) {
  if (!R.RIFIUTA_COOKIE.test(scritta)) return false;
  const avviso = el.closest('[id*="cookie" i], [class*="cookie" i], [id*="consent" i], [class*="consent" i], [role="dialog"], dialog');
  return /cookie/i.test(scritta) || /cookie/i.test(testoDi(avviso));
}

// Un tasto con scritto solo «+», «›» o «14» lo spiega il nome per chi non vede: parla di quanti, di quando o di dove si guarda.
const SOLO_UN_SEGNO = /^[\d\s.:/×✕✖x‹›<>«»←→+−–-]{1,12}$/;
const SPIEGA_IL_SEGNO = new RegExp(`\\b(${QUANTI}|${MESI}|mese|month|giorno|day|settimana|week|anno|year|pagina|page|foto|photo|immagine|image|slide|tavol[oi]|tables?|disponibil[ei]|available|zoom|successiv[ao]|precedente|next|previous|${DI_COSA})\\b`);

function siSposta(el, tr, scritta, visto, nomeDetto) {
  if (tr.campo || /^(range|color|file)$/.test(tr.tag === 'input' ? tr.tipo : '')) return true;
  if (tr.tag === 'a' && !el.hasAttribute('onclick')) {
    const qui = location.href.split('#')[0];
    const [la, dentro] = tr.href.split('#');
    if (/^https?:/i.test(la) && la !== qui) return true;
    if (dentro && la === qui && document.getElementById(dentro)) return true;
  }
  if (tr.espande || !/^(false)?$/.test(el.getAttribute('aria-haspopup') || '')) return true;
  if (!scritta) return false;
  if (/^(tab|option|radio|menuitemradio|checkbox|slider)$/.test(tr.ruolo)) return true;
  if (R.PREZZO_TESTO.test(scritta)) return false;
  // Un modulo che manda ha già il suo genere: qui arrivano solo le ricerche.
  if (tr.inviaModulo || UNA_MISURA.test(scritta) || rifiutaICookie(el, scritta)) return true;
  if (visto && SOLO_UN_SEGNO.test(visto) && SPIEGA_IL_SEGNO.test(nomeDetto)) return true;
  if (ALTRO_INSIEME.test(scritta)) return false;
  return GUARDA.test(scritta) || SI_SPOSTA.test(scritta) || (AVANTI.test(scritta) && !ultimoPasso(el));
}

function siVede(el) {
  const V = regoleVisibilita();
  for (let x = el; x && x.nodeType === 1; x = x.parentElement || (x.parentNode && x.parentNode.host)) if (V.spento(V.stile(x))) return false;
  const r = el.getBoundingClientRect();
  return V.stile(el).visibility === 'visible' && r.width > 0 && r.height > 0;
}

function genereDi(el, tr, nome, valori, visto, nomeDetto) {
  const g = R.classifica(tr);
  const scritta = R.norma(nome);
  const scrive = tr.campo && !/^(select|checkbox|radio)$/.test(tr.campo.tipo);
  if (g.genere === 'acquisto' || scrive || tr.tag === 'video' || tr.tag === 'audio') return g.genere;
  // Se manda un modulo o ciò che Filo ha scritto, il motivo non è la scritta.
  if (FILTRI.test(scritta) && !ALTRO_INSIEME.test(scritta) && (g.costo === 0 || g.perche === 'scritta')) return 'naviga';
  if (CANCELLA.test(scritta)) return 'cancella';
  if (tr.tag !== 'select' && CONDIZIONI.test(scritta) && !NON_ACCETTA.test(scritta)) return 'condizioni';
  if (g.genere === 'accesso') return 'accesso';
  if (MANDA.test(scritta) && (MESSAGGIO.test(scritta) || valori.some((v) => v.lungo))) return 'messaggio';
  if (g.costo > 0) return g.genere;
  if (tr.tag === 'a' && LINK_CHE_FA.test(scritta)) return 'invio';
  if (siSposta(el, tr, scritta, R.norma(visto), nomeDetto)) return 'naviga';
  // Un'icona senza nome può fare qualunque cosa: il modello la vede vuota, e l'utente deve saperlo.
  return scritta ? 'invio' : 'ignoto';
}
const LIBERI = ['naviga', 'carrello'];

// Un conto alla rovescia («hai 09:58 per finire») cambia mentre l'utente legge: vale lo stesso se è sceso quanto il tempo passato.
const cheOraEra = new Map();
const OROLOGIO = /\b(?:\d{1,2}:)?\d{1,2}:\d{2}\b/g;
function stessa(chiesta, ora) {
  if (chiesta === ora || !cheOraEra.has(chiesta)) return chiesta === ora;
  const passati = (Date.now() - cheOraEra.get(chiesta)) / 1000;
  const secondi = (t) => t.split(':').reduce((s, x) => s * 60 + Number(x), 0);
  const adesso = ora.match(OROLOGIO) || [];
  return chiesta.replace(OROLOGIO, '') === ora.replace(OROLOGIO, '')
    && (chiesta.match(OROLOGIO) || []).every((t, i) => t === adesso[i] || Math.abs(secondi(t) - secondi(adesso[i]) - passati) <= 2);
}

// Cosa fa premere `rif`, o scriverci `testo`: tutto ciò che va scritto nella conferma, e la sua impronta.
function guarda(rif, testo) {
  const r = motore({ op: 'tratti', rif });
  if (!r.ok) return r;
  const el = elementoDi(rif);
  const tr = r.tratti;
  // Chi guarda legge ciò che c'è scritto, non il nome dato a chi non vede: se sono diversi contano tutti e due.
  const visto = tr.campo ? '' : nomeVisto(el).slice(0, 300);
  const nome = !visto || R.norma(tr.testo).includes(R.norma(visto)) ? tr.testo : tr.testo && !R.norma(visto).includes(R.norma(tr.testo)) ? `${visto} (${tr.testo})` : visto;
  const nomeDetto = R.norma(tr.testo);
  tr.testo = nome;
  // Dal testo com'è a schermo: a capo comincia un'altra cosa.
  const prezzo = tr.campo ? null : R.PREZZO_TESTO.exec(String(el.innerText || el.value || ''));
  if (prezzo) tr.prezzi.unshift(prezzo[0]);
  const p = motore({ op: 'riassunto', rif });
  const valori = tr.campo ? [] : p.valori;
  const lunghi = document.querySelector('textarea, [contenteditable]') && valori.some((v) => v.valore.length > 40 || /\s\S+\s/.test(v.valore));
  const genere = genereDi(el, tr, nome, valori.map((v) => ({ ...v, lungo: lunghi })), visto, nomeDetto);
  const conto = R.scontrino(tr);
  // «Compra 2 125 €» sono due biglietti o duemila euro: si ripete com'è scritto.
  const dubbio = prezzo && /\d \d/.test(prezzo[0]) ? prezzo[0].trim() : '';
  const qui = location.hostname;
  let verso = '';
  try { verso = p.verso && tr.inviaModulo ? new URL(p.verso).hostname : ''; } catch (_) {}
  // Togliere una spunta non accetta niente, se il sito non manda qualcosa appena cambia.
  const spegne = testo != null && !!tr.campo && /^(checkbox|radio)$/.test(tr.campo.tipo) && !tr.alCambio && R.spegne(testo);
  const chiede = !LIBERI.includes(genere) && !spegne;
  const d = chiede && !tr.campo ? tr.destinatari : null;
  // Uno solo la regola del PC non lo dice: qui sì, se non si legge già fra i valori.
  const uno = d && d.quanti === 1 && !valori.some((v) => R.norma(v.valore).includes(R.norma(d.indirizzi[0]))) ? `Va a ${d.indirizzi[0]}` : '';
  const detto = {
    aChi: uno || globalThis.SN_DESTINATARI.parti(d).map((x) => (typeof x === 'string' ? x.trim() : x.elenco.join(', '))).join('\n'),
    tutti: d ? d.indirizzi : [],
    genere, chiede, nome, valori: chiede ? valori : [], verso: verso === qui ? '' : verso,
    intorno: chiede && !tr.campo ? intorno(el) : '',
    importo: dubbio || conto.importo == null ? dubbio : `${conto.importo.toFixed(2).replace('.', ',')}${conto.valuta ? ` ${conto.valuta === 'EUR' ? '€' : conto.valuta}` : ''}`,
    cosa: genere === 'acquisto' ? conto.articolo : '',
  };
  const link = tr.tag === 'a' && /^https?:/i.test(tr.href) ? tr.href : '';
  const impronta = JSON.stringify([qui, detto]);
  if (cheOraEra.size > 200) cheOraEra.clear();
  cheOraEra.set(impronta, Date.now());
  return {
    ok: true, ...detto, qui, impronta,riservato: r.credenziale, link,
    altrove: !!link && /^_(blank|new)$|^[^_]/i.test(String(el.getAttribute('target') || '')), scelta: !!tr.campo && /^(select|checkbox|radio)$/.test(tr.campo.tipo),
    vede: siVede(el), spento: !!el.disabled || el.getAttribute('aria-disabled') === 'true',
  };
}

function esegui(cmd) {
  if (cmd.op === 'leggi') return motore(cmd);
  if (cmd.op === 'cerca') return { ok: true, trovato: R.norma(document.body ? document.body.innerText : '').includes(R.norma(cmd.testo)) };
  // Risponde con una promessa, che da fuori non si aspetta: chi l'ha chiesto rilegge un attimo dopo.
  if (cmd.op === 'scorri') { motore(cmd); return elementoDi(cmd.rif) || cmd.rif == null ? { ok: true } : { ok: false, errore: 'rif' }; }
  const g = guarda(cmd.rif, cmd.testo);
  if (!g.ok || cmd.op === 'guarda') return g;
  if (!g.vede) return { ok: false, errore: 'nascosto' };
  if (g.spento) return { ok: false, errore: 'spento' };
  if (g.chiede && !stessa(cmd.impronta, g.impronta)) return { ok: false, cambiata: true, ora: g };
  if (cmd.op === 'premi') {
    // Senza un gesto una finestra nuova non si apre: ci va chi ha chiesto.
    if (g.altrove) return { ok: true, vai: g.link };
    const r = motore({ op: 'clicca', rif: cmd.rif, costoMax: 3 });
    return typeof r.then === 'function' ? { ok: true } : r;
  }
  if (cmd.op === 'scrivi') {
    const r = motore({ op: 'scrivi', rif: cmd.rif, testo: cmd.testo, costoMax: 3 });
    // Il motore lo accorcia: qui si confronta con ciò che si voleva scrivere, per intero.
    const el = elementoDi(cmd.rif);
    return r.ok && el && !g.scelta ? { ...r, valore: String(el.isContentEditable ? el.innerText : el.value) } : r;
  }
  return { ok: false, errore: 'op' };
}
