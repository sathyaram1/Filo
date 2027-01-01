// La home come coda del filo (#869): quali righe vede l'utente, in che ordine, a pezzi, e la ricerca nel filo. Logica
// pura sui dati che il main legge dal filo e dal registro dei cambi; il disegno sta in src/pages/dashboard/dashboard-coda.js.
// Regole: patterns/la-home-e-la-coda-del-filo.md, sentinella tests/unit/filoCoda.test.mjs.

(function (global) {
  'use strict';

  const ORA_MS = 60 * 60 * 1000;
  // Una conversazione della home continua finché non passa un'ora di silenzio, come quelle delle altre app.
  const PAUSA_MS = ORA_MS;
  const PEZZO = 60;
  // Una raffica di cose successe (un timer, poi una mail) è un messaggio solo; oltre, Filo scrive un messaggio nuovo.
  const FUSIONE_MS = 30 * 60 * 1000;
  // Il saluto della giornata non arriva prima di quest'ora: a notte fonda l'apertura di una scheda non è un inizio.
  const ORA_GIORNATA = 5;
  // Le azioni chieste in chat hanno il loro segno sulla bolla, quelle della riflessione la loro voce nella sua riga: nel
  // filo una riga loro la meritano le altre.
  const VIE_COL_SEGNO = new Set(['chat', 'assistente', 'riflessione']);

  const ms = (iso) => { const t = Date.parse(iso); return Number.isFinite(t) ? t : NaN; };
  const giornoDi = (t) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
  const eApp = (c) => !!(c && c.app && global.SN_FILO_APP && global.SN_FILO_APP.eApp(c.app));

  function haContenuto(m) {
    if (!m || typeof m !== 'object') return false;
    return !!(String(m.text == null ? '' : m.text).trim() || (Array.isArray(m.actions) && m.actions.length)
      || Number(m.images) > 0 || (Array.isArray(m.guardate) && m.guardate.length) || (Array.isArray(m.esiti) && m.esiti.length));
  }

  // `trovaChat(id)`: la chat del filo con quell'id, per la risposta citata da un messaggio (#1620).
  function voceMessaggio(c, m, i, qui, trovaChat = null) {
    const v = {
      k: 'msg', key: `m:${c.id}:${i}`, chat: c.id, i, ts: m.ts, role: m.role === 'user' ? 'user' : 'filo',
      text: String(m.text == null ? '' : m.text),
    };
    const R = global.SN_RISPOSTA_A;
    const citate = m.rispostaA && R ? R.risolviTutte(m.rispostaA, trovaChat) : [];
    if (citate.length) v.rispostaA = citate;
    if (Array.isArray(m.actions) && m.actions.length) v.actions = m.actions.slice();
    // Com'è andata ogni azione (#1294): riaperta, la chat la racconta riga per riga, coi bottoni dei file.
    if (Array.isArray(m.esiti) && m.esiti.length) v.esiti = m.esiti.slice();
    if (m.confermaDopo === true) v.confermaDopo = true;
    if (Array.isArray(m.cambi) && m.cambi.length) v.cambi = m.cambi.slice();
    if (Number(m.images) > 0) v.images = Number(m.images);
    if (Array.isArray(m.fotoInMemoria) && m.fotoInMemoria.length) v.fotoInMemoria = m.fotoInMemoria.slice();
    if (Array.isArray(m.guardate) && m.guardate.length) v.guardate = m.guardate.slice();
    if (m.spontaneo) v.spontaneo = true;
    // Un messaggio della salute del computer (#4268): i suoi pulsanti li disegna la home, con lo stato di adesso.
    if (m.spontaneo && m.salute) v.salute = { ...m.salute };
    // Arrivato in una scheda osservata (#2876): la bolla dice da dove, non è dell'utente.
    if (m.role === 'user' && typeof m.osservata === 'string' && m.osservata) v.osservata = m.osservata;
    if (v.osservata && typeof m.osservataDove === 'string' && m.osservataDove) v.osservataDove = m.osservataDove;
    // La richiesta di un suggerimento (#810): rimessa nel campo con «Modifica», resta del modello.
    if (m.role === 'user' && m.daModello) v.daModello = true;
    // Le schede lasciate nel messaggio (#2085): senza, il filo riletto mostra i segni ⟦ ⟧ al posto dei gettoni.
    if (m.role === 'user' && Array.isArray(m.schede) && m.schede.length) v.schede = m.schede.slice();
    // I verdetti dei collegamenti di una frase di Filo (#868.6, #1505): la home li ritrova anche dopo un riavvio.
    if (Array.isArray(m.linkDaConfermare) && m.linkDaConfermare.length) v.linkDaConfermare = m.linkDaConfermare.slice();
    if (m.senzaVerdetto === true) v.senzaVerdetto = true;
    // Le etichette delle fonti (#2383): la bolla riaperta le ridisegna uguali.
    if (m.role === 'filo' && Array.isArray(m.fonti) && m.fonti.length) v.fonti = m.fonti.slice();
    // Le immagini della risposta (#2272): riaperta, la bolla le rimette al loro posto.
    if (m.role === 'filo' && Array.isArray(m.immagini) && m.immagini.length) v.immagini = m.immagini.slice();
    // Sotto un rifiuto (#2923): riaperta, la bolla rimette la riga. I campi li ha già scelti perIlDisco all'archivio.
    if (m.role === 'filo' && m.uscitaRifiuto && typeof m.uscitaRifiuto.parole === 'string') v.uscitaRifiuto = { ...m.uscitaRifiuto };
    // Una cosa che arriva con l'aggiornamento (#3487): riaperta, la bolla rimette il tasto finché quella versione manca.
    if (m.role === 'filo' && m.inArrivo && typeof m.inArrivo.versione === 'string') v.inArrivo = { versione: m.inArrivo.versione };
    if (c.onboarding) v.onboarding = true;
    const disp = Array.isArray(c.dispositivi) ? c.dispositivi[i] : '';
    if (qui && disp && disp !== qui) v.altrove = true;
    return v;
  }

  // Le righe della riflessione (#3450): una per giornata letta, l'ultima versione scritta, con lo stato di adesso dei suoi
  // cambi. Una che non ha fatto niente non ha una riga.
  function righeRiflessione(riflessioni, cambi) {
    const perGiorno = new Map();
    for (const e of Array.isArray(riflessioni) ? riflessioni : []) if (e && e.giorno && Number.isFinite(ms(e.ts))) perGiorno.set(e.giorno, e);
    const perId = perIdDi(cambi);
    const out = [];
    for (const e of perGiorno.values()) {
      let fine = Number.isFinite(ms(e.agg)) ? e.agg : e.ts;
      const miei = new Set();
      const voci = (Array.isArray(e.voci) ? e.voci : []).map((v) => {
        // L'azione di una proposta resta nel main: la pagina ne dice solo l'id.
        const { azione: _azione, firma: _firma, cambi: ids, ...x } = v;
        const suoi = (Array.isArray(ids) ? ids : []).map((id) => perId.get(id)).filter(Boolean);
        for (const c of suoi) miei.add(c.id);
        return {
          ...x,
          ...(suoi.length === 1 && Array.isArray(suoi[0].parti) && suoi[0].frase === v.testo ? { parti: suoi[0].parti } : {}),
          daAnnullare: suoi.filter((c) => c.annullabile && !c.annullatoDa).map((c) => c.id),
          daRifare: suoi.length && suoi.every((c) => c.annullatoDa) ? suoi.map((c) => c.annullatoDa) : [],
        };
      });
      if (!voci.length && !e.crediti) continue;
      // Un annullo non ha una riga sua: la sua ora riporta questa a chi allinea.
      for (const c of perId.values()) if (c.annulla && ms(c.ts) > ms(fine) && miei.has(radice(c, perId).id)) fine = c.ts;
      out.push({
        k: 'riflessione', key: `r:${e.giorno}`, giorno: e.giorno, ts: e.ts, fine,
        titolo: String(e.titolo || ''), voci, ...(e.crediti ? { crediti: true } : {}),
      });
    }
    return out;
  }
  const perIdDi = (cambi) => new Map((Array.isArray(cambi) ? cambi : []).filter((c) => c && c.id).map((c) => [c.id, c]));
  // Il cambio da cui è nata una catena di annulla e rifai.
  function radice(c, perId) {
    let x = c;
    for (let n = 0; x.annulla && perId.has(x.annulla) && n < 100; n++) x = perId.get(x.annulla);
    return x;
  }

  // Tutto ciò che la home sa mostrare, dal più vecchio: messaggi, conversazioni delle altre app (una riga ciascuna),
  // cambi fatti fuori dalla chat, e le pagine visitate ripiegate in gruppi fra un evento e l'altro, mai a cavallo di
  // due giorni.
  function elementi({ chats = [], pagine = [], cambi = [], riflessioni = [], sistema = [], qui = '' } = {}) {
    const altri = [];
    let n = 0;
    // Filo aggiornato mentre non c'era nessuno (#4296): chi nota qualcosa di diverso trova qui perché. Il resto di ciò che
    // fa il computer (rete, batteria) non è una riga.
    for (const e of Array.isArray(sistema) ? sistema : []) {
      if (!e || e.cosa !== 'aggiornamento' || !e.versione || !Number.isFinite(ms(e.ts))) continue;
      altri.push({ k: 'aggiornato', key: `v:${e.versione}:${e.ts}`, ts: e.ts, versione: String(e.versione), _n: n++ });
    }
    for (const r of righeRiflessione(riflessioni, cambi)) altri.push({ ...r, _n: n++ });
    const perId = new Map((Array.isArray(chats) ? chats : []).filter((c) => c && c.id).map((c) => [c.id, c]));
    const trovaChat = (id) => perId.get(id) || null;
    for (const c of Array.isArray(chats) ? chats : []) {
      if (!c || !Array.isArray(c.messages) || !c.messages.length) continue;
      if (eApp(c)) {
        const vista = global.SN_FILO_APP.vista(c);
        altri.push({ k: 'app', key: `a:${c.id}`, chat: c.id, ts: vista.inizio, vista, _n: n++ });
        continue;
      }
      // Una riga tardiva (l'esito arrivato a conversazione lasciata, #1295) sta subito dopo la sua chat, non sotto la
      // conversazione dopo; `fine` è l'arrivo, così chi chiede le novità la riceve lo stesso.
      let prima = NaN;
      c.messages.forEach((m, i) => {
        const t = ms(m.ts);
        if (!Number.isFinite(t)) return;
        const posto = m.tardiva && Number.isFinite(prima) && prima < t ? prima + 1 : t;
        prima = posto;
        if (!haContenuto(m)) return;
        const v = voceMessaggio(c, m, i, qui, trovaChat);
        if (posto !== t) { v.ts = new Date(posto).toISOString(); v.fine = m.ts; }
        altri.push({ ...v, _n: n++ });
      });
    }
    const cambiPerId = perIdDi(cambi);
    for (const e of Array.isArray(cambi) ? cambi : []) {
      if (!e || !e.id || VIE_COL_SEGNO.has(e.via) || !Number.isFinite(ms(e.ts))) continue;
      // Annullare una voce della riflessione si vede già sulla voce.
      if (e.annulla && radice(e, cambiPerId).via === 'riflessione') continue;
      // Un cambio ritoccato dopo (cambi.js, fondi) resta all'ora del primo ritocco: `fine` lo fa tornare a chi allinea.
      const fine = Number.isFinite(ms(e.agg)) && ms(e.agg) > ms(e.ts) ? { fine: e.agg } : {};
      altri.push({
        k: 'cambio', key: `c:${e.id}`, id: e.id, ts: e.ts, ...fine, tipo: e.tipo || '', frase: e.frase || '', ...(Array.isArray(e.parti) ? { parti: e.parti } : {}), provenienza: e.provenienza || '',
        annullabile: !!e.annullabile, annullatoDa: e.annullatoDa || null, annulla: e.annulla || null, _n: n++,
      });
    }
    altri.sort((a, b) => (ms(a.ts) - ms(b.ts)) || (a._n - b._n));
    const visite = (Array.isArray(pagine) ? pagine : []).filter((p) => p && p.id && Number.isFinite(ms(p.ts)))
      .sort((a, b) => ms(a.ts) - ms(b.ts));

    const out = [];
    let gruppo = null;
    const chiudi = () => { if (gruppo) { out.push(gruppo); gruppo = null; } };
    let j = 0;
    for (const a of altri) {
      const t = ms(a.ts);
      while (j < visite.length && ms(visite[j].ts) <= t) aggiungiPagina(visite[j++]);
      chiudi();
      delete a._n;
      out.push(a);
    }
    while (j < visite.length) aggiungiPagina(visite[j++]);
    chiudi();
    return out;

    function aggiungiPagina(p) {
      const t = ms(p.ts);
      if (gruppo && giornoDi(ms(gruppo.ts)) !== giornoDi(t)) chiudi();
      const pagina = {
        id: p.id, ts: p.ts, url: String(p.url || ''), titolo: String(p.titolo || ''),
        ...(p.archivio ? { archivio: p.archivio } : {}), ...(p.urlTagliato ? { urlTagliato: true } : {}),
      };
      if (qui && p.dispositivo && p.dispositivo !== qui) pagina.altrove = true;
      if (!gruppo) gruppo = { k: 'pagine', key: `p:${p.id}`, ts: p.ts, fine: p.ts, pagine: [] };
      gruppo.pagine.push(pagina);
      gruppo.fine = p.ts;
    }
  }

  // La pagina che dà il nome al gruppo: l'ultima con un titolo vero, che è quella dove l'utente si è fermato.
  function nomeDelGruppo(g) {
    const pagine = g && Array.isArray(g.pagine) ? g.pagine : [];
    for (let i = pagine.length - 1; i >= 0; i--) {
      const t = String(pagine[i].titolo || '').trim();
      if (t && t !== pagine[i].url) return t;
    }
    const ultima = pagine[pagine.length - 1];
    return ultima ? sito(ultima.url) : '';
  }

  function sito(url) {
    try { return new URL(String(url)).hostname.replace(/^www\./, ''); } catch (_) { return String(url || ''); }
  }

  // Cosa apre una pagina del filo: una pagina web, e un indirizzo tagliato alla misura (#1525) non come intero
  // (porterebbe altrove), ma il suo sito. Un file di questo computer si riapre col clic, se c'è ancora (#1905.2); tagliato
  // no, che un percorso a metà non ha un «sito». Null se non c'è niente da aprire.
  function daAprire(p) {
    const url = String((p && p.url) || '');
    if (/^file:\/\/\//i.test(url)) return p.urlTagliato ? null : { url, sito: false };
    if (!/^https?:\/\//i.test(url)) return null;
    if (!p.urlTagliato) return { url, sito: false };
    try { return { url: new URL(url).origin + '/', sito: true }; } catch (_) { return null; }
  }

  // Dove sta una conversazione nella coda (#3031): la sua riga se è di un'altra app, se no il primo messaggio che si
  // vede, con la stessa chiave e la stessa ora di elementi(). Null se a schermo non c'è niente.
  function postoDellaChat(c) {
    if (!c || !c.id || !Array.isArray(c.messages) || !c.messages.length) return null;
    const nascosta = c.nascosta ? { nascosta: true } : {};
    if (eApp(c)) return { tipo: 'chat', chat: c.id, app: c.app, ts: global.SN_FILO_APP.vista(c).inizio, ...nascosta };
    const i = c.messages.findIndex((m) => Number.isFinite(ms(m && m.ts)) && haContenuto(m));
    return i < 0 ? null : { tipo: 'chat', chat: c.id, i, ts: c.messages[i].ts, app: null, ...nascosta };
  }

  // Un pezzo della coda: gli ultimi `quanti` prima di `prima` (esclusa), o da poco prima di `fino` in poi, o tutto ciò
  // che è arrivato dopo `dopo`. Due elementi con la stessa ora non finiscono in due pezzi diversi.
  function pezzo(lista, { prima = null, fino = null, dopo = null, quanti = PEZZO } = {}) {
    const el = Array.isArray(lista) ? lista : [];
    if (dopo != null) {
      const t = ms(dopo);
      return { elementi: el.filter((e) => ms(e.ts) > t || (e.fine && ms(e.fine) > t)), inizio: false };
    }
    let fine = el.length;
    if (prima != null) {
      const t = ms(prima);
      fine = el.findIndex((e) => ms(e.ts) >= t);
      if (fine < 0) fine = el.length;
    }
    let inizio = Math.max(0, fine - Math.max(1, Number(quanti) || PEZZO));
    if (fino != null) {
      const t = ms(fino);
      const i = el.findIndex((e) => ms(e.fine || e.ts) >= t);
      if (i >= 0 && i < inizio) inizio = Math.max(0, i - 3);
    }
    while (inizio > 0 && ms(el[inizio - 1].ts) === ms(el[inizio].ts)) inizio--;
    return { elementi: el.slice(inizio, fine), inizio: inizio === 0 };
  }

  // La conversazione della home che una scheda nuova continua: l'ultima, se non è passata un'ora di silenzio o se
  // l'ultima parola è di Filo che ha scritto da sé. L'accoglienza ha una fine sua e non si continua, né una chiusa apposta.
  // Nemmeno quella di una scheda osservata (#2876): è testo di altri, e chi scrive nella home parla di altro.
  function chatCorrente(chats, { ora = Date.now() } = {}) {
    let ultima = null;
    for (const c of Array.isArray(chats) ? chats : []) {
      if (!c || eApp(c) || c.onboarding || !Array.isArray(c.messages) || !c.messages.length) continue;
      if (c.messages.some((m) => m && m.osservata)) continue;
      if (!ultima || (ms(c.updatedAt) || 0) > (ms(ultima.updatedAt) || 0)) ultima = c;
    }
    if (!ultima || ultima.finita) return null;
    const m = ultima.messages[ultima.messages.length - 1];
    const t = ms(ultima.updatedAt);
    // Una parola spontanea di Filo si continua (e si fonde) solo nello stesso giorno: quella di ieri resta sotto «ieri»
    // e il saluto di oggi non riracconta il timer di ieri sera.
    if (m && m.spontaneo) return Number.isFinite(ms(m.ts)) && giornoDi(ms(m.ts)) === giornoDi(ora) ? ultima : null;
    return Number.isFinite(t) && ora - t <= PAUSA_MS ? ultima : null;
  }

  // Due messaggi di Filo scritti di sua iniziativa si fondono solo se sono vicini nel tempo, nello stesso giorno, e nel
  // filo non è successo niente fra l'uno e l'altro: il fuso prende il posto e l'ora del primo, sopra ciò che è venuto dopo.
  function siFonde({ chats = [], pagine = [], cambi = [] } = {}, chat, { ora = Date.now() } = {}) {
    const lista = Array.isArray(chats) ? chats : [];
    const c = lista.find((x) => x && x.id === chat);
    const m = c && Array.isArray(c.messages) ? c.messages[c.messages.length - 1] : null;
    // Il messaggio della salute porta un piano coi suoi pulsanti: riscriverlo li lascerebbe sotto un testo d'altro.
    if (!m || !m.spontaneo || m.salute || m.role !== 'filo') return false;
    const t = ms(m.ts);
    if (!Number.isFinite(t) || ora - t > FUSIONE_MS || giornoDi(t) !== giornoDi(ora)) return false;
    const dopo = (iso) => ms(iso) > t;
    for (const x of lista) {
      if (!x || x.id === chat || !Array.isArray(x.messages)) continue;
      if (x.messages.some((y) => haContenuto(y) && dopo(y.ts))) return false;
    }
    if ((Array.isArray(pagine) ? pagine : []).some((p) => p && dopo(p.ts))) return false;
    return !(Array.isArray(cambi) ? cambi : []).some((e) => e && !VIE_COL_SEGNO.has(e.via) && (dopo(e.ts) || dopo(e.agg)));
  }

  // La giornata comincia alla prima apertura dopo le cinque, se nella home non si è ancora detto niente oggi.
  function serveGiornata(chats, { ora = Date.now() } = {}) {
    if (new Date(ora).getHours() < ORA_GIORNATA) return false;
    const oggi = giornoDi(ora);
    for (const c of Array.isArray(chats) ? chats : []) {
      if (!c || eApp(c) || !Array.isArray(c.messages)) continue;
      if (c.messages.some((m) => Number.isFinite(ms(m && m.ts)) && giornoDi(ms(m.ts)) === oggi)) return false;
    }
    return true;
  }

  // Minuscole e senza accenti: «perché» si trova scrivendo «perche», «Orche» scrivendo «orche».
  function norma(s) {
    return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  }
  function termini(q) {
    return [...new Set(norma(q).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 2))];
  }
  // Le parole e il punteggio sono quelli della ricerca a parole (SN_CHAT_ARCHIVE, #1295.1): due strade, un conto solo.
  function archivio() {
    if (!global.SN_CHAT_ARCHIVE && typeof require === 'function') { try { require('./chatArchive.js'); } catch (_) {} }
    return global.SN_CHAT_ARCHIVE;
  }

  function estratto(testo, ts, largo = 70) {
    const t = String(testo || '').replace(/\s+/g, ' ').trim();
    const A = archivio();
    const p = A.pagliaio(t);
    let at = -1;
    let forza = 0;
    for (const w of ts) {
      const r = A.trovaTermine(p, w);
      if (r.at >= 0 && (r.forza > forza || (r.forza === forza && r.at < at))) { at = r.at; forza = r.forza; }
    }
    if (at < 0 || t.length <= largo * 2) return t.length > largo * 2 ? `${t.slice(0, largo * 2)}…` : t;
    const da = Math.max(0, at - largo);
    const a = Math.min(t.length, at + largo);
    return `${da > 0 ? '…' : ''}${t.slice(da, a)}${a < t.length ? '…' : ''}`;
  }

  // «cerca nel filo X» o «trova X nel filo» scritto nella chat apre la ricerca con X, ma solo se X sono parole da cercare:
  // una frase che chiede altro (una domanda, «e fammi un riassunto») è di Filo. Nel dubbio va a Filo, che il filo lo sa
  // cercare; la ricerca invece un riassunto non lo fa. Un X fra virgolette sono sempre parole.
  const COMANDO_CERCA = /^(?:cerca|cercami|trova|trovami|ricerca)\s+(?:nel\s+filo(?!\p{L})[\s:,]*(.*)|(.+?)\s+nel\s+filo[.!?]*)$/iu;
  const VERBI = 'aggiorna|aggiungi|analizza|apri|avvisa|calcola|cancella|cerca|chiedi|chiudi|condividi|confronta|consiglia|controlla|correggi|crea|elenca|elimina|esporta|estrai|genera|incolla|invia|metti|nascondi|organizza|prepara|proponi|raccogli|racconta|raggruppa|riapri|riassumi|riepiloga|rileggi|rimetti|riprendi|rispondi|riscrivi|scrivi|sintetizza|spiega|sposta|suggerisci|togli|traduci|trascrivi|trasforma|trova';
  // Verbi che sono anche nomi («pane e porta»): chiedono qualcosa solo con un pronome attaccato o un articolo dopo.
  const VERBI_NOMI = 'conta|copia|guarda|leggi|manda|modifica|mostra|ordina|porta|ricorda|salva|scarica|segna|stampa|usa|valuta|verifica';
  const A_ME = 'm(?:i|e(?:lo|la|li|le|ne))';
  const PRONOME = `(?:${A_ME}|(?:glie)?(?:lo|la|li|le|ne)|gli|ci)`;
  const ARTICOLO = '\\s+(?:il|lo|la|i|gli|le|un|uno|una|tutt[oaie]|quell[oaie]|quest[oaie])(?!\\p{L})|\\s+(?:l|un|quell|quest)[\'’]';
  const RICHIESTA = [
    // Parla a Filo, o di quello che si sono detti, ovunque stia nella frase.
    `(?<!\\p{L})(?:mi|ti|vorrei|voglio|puoi|potresti|riesci|ho|hai|abbiamo|avevo|avevi|avevamo|quell[oaie]\\s+che|(?:in|di)\\s+cui|per\\s+favore|per\\s+\\p{L}+[aei]rmi|(?:fam|dam|dim|${VERBI}|${VERBI_NOMI})${A_ME})(?!\\p{L})`,
    // Una domanda o un ordine: in testa, o dopo una virgola o una «e».
    `(?:^|[,;:.!?]\\s*|(?<!\\p{L})(?:e|ed|poi|quindi)\\s+)(?:(?:poi|anche|dopo|infine|subito|quindi)\\s+)*(?:`
      + `(?:che|cosa|chi|come|quando|dove|perch[eé]|qual[ei]?|quant[oaie]|se|dimmi|dillo|fai|fa(?:llo|lla|lli|lle|nne)|(?:${VERBI})${PRONOME}?|(?:${VERBI_NOMI})${PRONOME})(?!\\p{L})`
      + `|(?:cos|com|dov|chi|quand|quant)['’]|(?:${VERBI_NOMI})(?:${ARTICOLO}))`,
  ].map((r) => new RegExp(r, 'iu'));

  // → le parole da mettere nella ricerca ('' per aprirla vuota), o null se la frase non è per lei.
  function paroleDaCercare(testo) {
    // Gli spazi di fila valgono uno: migliaia incollati fermerebbero la home dentro la regola.
    const s = String(testo == null ? '' : testo).trim().replace(/\s+/g, (b) => (b.includes('\n') ? '\n' : ' '));
    const m = COMANDO_CERCA.exec(s);
    if (!m) return null;
    const x = (m[1] || m[2] || '').trim();
    if (!/[\p{L}\p{N}]/u.test(x)) return '';
    const citato = /^[«"“](.+)[»"”][.!?]*$/u.exec(x);
    if (citato && !/[«"“»”]/u.test(citato[1])) return citato[1].trim();
    return /\?\s*$/.test(s) || RICHIESTA.some((r) => r.test(x)) ? null : x;
  }

  // Cerca nel filo senza passare dal modello: parole nei messaggi (anche delle altre app), nei titoli e negli indirizzi
  // delle pagine visitate, e nel contenuto delle schede chiuse (riassunto ed estratto che il loro archivio tiene).
  // Tutte le parole devono esserci; `largo`: solo quelle che distinguono, una parola corta da inizio parola (#1295);
  // `una`: ne basta una. I messaggi dal più pertinente (#1295.1), a pari punti dal più recente; le pagine dalla più recente.
  function cerca({ chats = [], pagine = [], schede = [] } = {}, q, { max = 40, largo = false, una = false } = {}) {
    const A = archivio();
    const forti = A.terminiCheDistinguono(A.paroleDi(q), q);
    const ts = largo ? forti : termini(q);
    if (!ts.length) return { messaggi: [], pagine: [], termini: [] };
    const stretta = A.combaciaStretta(forti);
    const contiene = (testo) => {
      const p = A.pagliaio(testo);
      const trovata = largo ? (w) => A.contieneTermine(p, w) : (w) => stretta(p, w);
      return una ? ts.some(trovata) : ts.every(trovata);
    };
    const perPunti = forti.length ? forti : ts;
    const lista = (Array.isArray(chats) ? chats : []).filter((c) => c && Array.isArray(c.messages));
    // Il peso di ogni parola si misura sulle conversazioni intere, come nella ricerca a parole.
    const pesi = perPunti.length > 1 ? A.pesiDelleParole(perPunti, lista.map((c) => A.pagliaio(A.testoDellaChat(c)))) : null;
    const messaggi = [];
    for (const c of lista) {
      const titolo = c.title ? A.pagliaio(c.title) : null;
      c.messages.forEach((m, i) => {
        // Un gettone (#2085) nell'estratto si legge col suo titolo, senza i segni; una parola spiegata (#2388) col solo
        // termine: si cerca e si copia quello che si legge.
        const G = global.SN_SCHEDE_IN_CHAT;
        const grezzo = A.leggibile((m && m.text) || '');
        const testo = G && G.RE ? grezzo.replace(G.RE, '$1') : grezzo;
        if (!testo.trim() || !contiene(testo)) return;
        messaggi.push({
          k: 'msg', chat: c.id, i, ts: m.ts, role: m.role === 'user' ? 'user' : 'filo', testo: estratto(testo, perPunti),
          // L'estratto è l'anteprima della riga; «Copia il testo» copia il messaggio intero (#869.2).
          intero: testo,
          ...(eApp(c) ? { app: c.app } : {}),
          _punti: A.punteggio(A.pagliaio(testo), perPunti, { pesi, titolo }).punti,
        });
      });
    }
    messaggi.sort((a, b) => b._punti - a._punti || (ms(b.ts) || 0) - (ms(a.ts) || 0));
    for (const m of messaggi) delete m._punti;
    const perUrl = new Map();
    for (const p of Array.isArray(pagine) ? pagine : []) {
      if (!p || !p.url || !contiene(`${p.titolo || ''} ${p.url}`)) continue;
      const prima = perUrl.get(p.url);
      if (!prima || ms(p.ts) > ms(prima.ts)) {
        perUrl.set(p.url, {
          k: 'pagina', id: p.id, url: p.url, titolo: String(p.titolo || ''), ts: p.ts,
          ...(p.archivio ? { archivio: p.archivio } : {}), ...(p.urlTagliato ? { urlTagliato: true } : {}),
        });
      }
    }
    for (const s of Array.isArray(schede) ? schede : []) {
      if (!s || !s.url) continue;
      const dentro = `${s.summary || ''} ${s.snippet || ''}`;
      if (!contiene(`${s.title || ''} ${s.url} ${dentro}`)) continue;
      const ts0 = s.closedAt || s.openedAt || '';
      const prima = perUrl.get(s.url);
      const nelContenuto = !contiene(`${s.title || ''} ${s.url}`);
      const voce = {
        k: 'pagina', url: s.url, titolo: String(s.title || ''), ts: prima && ms(prima.ts) > ms(ts0) ? prima.ts : ts0,
        ...(prima && prima.id ? { id: prima.id } : {}),
        // La scheda chiusa si riapre com'era (scroll, paese): la voce d'archivio la conosce il main (#872).
        ...(s.id ? { archivio: s.id } : {}),
        ...(s.urlTagliato || (prima && prima.urlTagliato) ? { urlTagliato: true } : {}),
        ...(nelContenuto ? { estratto: estratto(dentro, perPunti) } : {}),
      };
      if (!prima || nelContenuto) perUrl.set(s.url, voce);
      // Trovata per titolo fra le visite: si riapre lo stesso dalla voce d'archivio più recente.
      else if (s.id && (!prima.archivio || ms(ts0) > ms(prima.chiusa))) Object.assign(prima, { archivio: s.id, chiusa: ts0 });
    }
    const trovate = [...perUrl.values()].sort((a, b) => (ms(b.ts) || 0) - (ms(a.ts) || 0));
    return { messaggi: messaggi.slice(0, max), pagine: trovate.slice(0, max), termini: ts, tanti: messaggi.length + trovate.length };
  }

  global.SN_FILO_CODA = {
    PAUSA_MS, PEZZO, ORA_GIORNATA, FUSIONE_MS, elementi, nomeDelGruppo, sito, daAprire, postoDellaChat, pezzo, chatCorrente, siFonde,
    serveGiornata, termini, paroleDaCercare, cerca,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
