// Le pagine delicate (#1004): posta, banche, sanità, pubblica amministrazione, i siti dell'utente e quelli che hanno
// mostrato un campo password o carta. Qui solo COSA una pagina è; cosa ne parte da solo lo decidono i livelli di privacy
// (livelliPrivacy.js). Logica pura: i campi visti li ricorda src/main/services/pagineDelicate.js; prove in tests/unit/pagineDelicate.test.mjs.

(function (global) {
  'use strict';

  // L'elenco di serie: la configurazione remota (sitiDelicati in config/models) sostituisce una categoria per intero,
  // e può aggiungerne di nuove. Un dominio vale anche per i suoi sottodomini.
  const PREDEFINITI = {
    posta: [
      'mail.google.com', 'inbox.google.com', 'outlook.live.com', 'outlook.office.com', 'outlook.office365.com',
      'outlook.cloud.microsoft', 'mail.yahoo.com', 'mail.aol.com', 'mail.proton.me', 'mail.protonmail.com',
      'icloud.com', 'app.tuta.com', 'mail.tutanota.com', 'fastmail.com', 'mail.zoho.com', 'mail.zoho.eu',
      'mail.yandex.com', 'mail.yandex.ru', 'e.mail.ru', 'navigator.gmx.net', 'navigator.gmx.com', 'navigator.web.de',
      'posteo.de', 'mailbox.org', 'hey.com', 'mail.libero.it', 'mail1.libero.it', 'mail.virgilio.it',
      'mail1.virgilio.it', 'mail.tiscali.it', 'webmail.tiscali.it', 'mail.tim.it', 'webmail.aruba.it', 'webmail.pec.it',
      'webmail.register.it', 'legalmail.infocert.it', 'email.it',
    ],
    banche: [
      'intesasanpaolo.com', 'isybank.com', 'unicredit.it', 'bancobpm.it', 'webank.it', 'bper.it', 'mps.it', 'credem.it',
      'bnl.it', 'ing.it', 'finecobank.com', 'bancamediolanum.it', 'chebanca.it', 'mediobancapremier.com', 'widiba.it',
      'hype.it', 'poste.it', 'postepay.it', 'bancasella.it', 'sella.it', 'credit-agricole.it', 'deutsche-bank.it',
      'bancaetica.it', 'bancagenerali.it', 'allianzbank.it', 'popso.it', 'bancaifis.it', 'illimity.com', 'inbank.it',
      'relaxbanking.it', 'nexi.it', 'americanexpress.com', 'paypal.com', 'satispay.com', 'revolut.com', 'n26.com',
      'wise.com', 'bunq.com', 'directa.it', 'degiro.it', 'degiro.com', 'traderepublic.com', 'scalable.capital',
      'chase.com', 'bankofamerica.com', 'wellsfargo.com', 'citi.com', 'capitalone.com', 'usbank.com', 'hsbc.com',
      'hsbc.co.uk', 'barclays.co.uk', 'lloydsbank.com', 'natwest.com', 'santander.com', 'santander.co.uk', 'bbva.es',
      'caixabank.es', 'bnpparibas', 'societegenerale.fr', 'credit-agricole.fr', 'labanquepostale.fr',
      'deutsche-bank.de', 'commerzbank.de', 'sparkasse.de', 'ing.de', 'comdirect.de', 'dkb.de', 'ing.es', 'ing.nl',
      'abnamro.nl', 'rabobank.nl', 'ubs.com', 'postfinance.ch',
    ],
    // Chi ha la sanità nel nome (fascicoli regionali, ASL, ospedali) lo riconosce già sanitaNelNome: qui gli altri.
    sanita: [
      'fascicolosanitario.gov.it', 'fascicolo-sanitario.it', 'sanita.finanze.it',
      'fascicolosanitario.regione.lombardia.it', 'salutelazio.it', 'synlab.it', 'cdi.it', 'lifebrain.it',
      'miodottore.it', 'idoctors.it', 'doctolib.it', 'doctolib.fr', 'doctolib.de', 'mychart.com',
      'nhsapp.service.nhs.uk', 'patientaccess.com', 'unisalute.it',
      'sinfonia.regione.campania.it', 'apss.tn.it', 'trentinosalute.net', 'sabes.it', 'asrem.org', 'asppalermo.org',
      'aspct.it', 'aspag.it', 'aspcl.it', 'asptrapani.it', 'aspbasilicata.it', 'aressardegna.it', 'atssardegna.it',
      'asur.marche.it', 'asst-settelaghi.it', 'ats-milano.it', 'ats-brescia.it', 'ats-bergamo.it', 'ats-brianza.it',
      'ats-insubria.it', 'ats-montagna.it', 'ats-pavia.it', 'ats-valpadana.it', 'aopd.veneto.it', 'aovr.veneto.it',
      'humanitas.it', 'hsr.it', 'grupposandonato.it', 'gavazzeni.it', 'auxologico.it', 'ieo.it', 'multimedica.it',
      'istitutotumori.mi.it', 'istituto-besta.it', 'gaslini.org', 'meyer.it', 'operapadrepio.it', 'ismett.edu',
      'icsmaugeri.it', 'gvmnet.it', 'ifo.it', 'santagostino.it', 'affidea.it', 'bianalisi.it', 'cerbahealthcare.it',
      'cup2000.it', 'cup24.it', 'cupweb.it', 'cupsolidale.it', 'dottori.it', 'topdoctors.it', 'monespacesante.fr',
      'aphp.fr', 'jameda.de', 'quironsalud.com', 'kaiserpermanente.org', 'followmyhealth.com', 'healow.com',
    ],
    // Ci si entra con SPID, CIE o l'accesso di un altro sito: la password si scrive altrove, e il campo qui non si vede.
    pa: [
      'inps.it', 'inail.it', 'agenziaentrate.gov.it', 'agenziaentrate.it', 'agenziaentrateriscossione.gov.it',
      'pagopa.gov.it', 'pagopa.it', 'noipa.mef.gov.it', 'anagrafenazionale.interno.it', 'servizicie.interno.gov.it',
      'portaleautomobilista.gov.it', 'pst.giustizia.it', 'irs.gov', 'ssa.gov', 'tax.service.gov.uk', 'impots.gouv.fr',
      'ameli.fr', 'elster.de', 'agenciatributaria.gob.es', 'sede.seg-social.gob.es',
    ],
  };

  // Come si chiama il motivo in una riga per un modello o per l'utente.
  const NOMI = {
    posta: 'posta', banche: 'banca', sanita: 'sanità', pa: 'pubblica amministrazione', campi: 'password o carta',
    utente: 'scelta da te', sempre: 'riservata', incognito: 'incognito',
  };
  // Quello che `classifica` può dire di una pagina con l'elenco di serie: il resto (riservata, incognito) è una decisione
  // dei livelli, non una classe, e su una scheda archiviata non vale come tale.
  const CLASSI = Object.freeze(['utente', ...Object.keys(PREDEFINITI), 'campi']);

  // L'host di un indirizzo web, come si confronta con gli elenchi: minuscolo, senza «www.» e senza punto finale.
  function host(url) {
    let u = null;
    try { u = new URL(String(url == null ? '' : url)); } catch (_) { return ''; }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return u.hostname.toLowerCase().replace(/\.+$/, '').replace(/^www\./, '');
  }

  function pulisci(lista) {
    if (!Array.isArray(lista)) return [];
    const out = [];
    for (const x of lista) {
      if (typeof x !== 'string') continue;
      const d = x.trim().toLowerCase().replace(/^\*?\.+/, '').replace(/\.+$/, '').replace(/^www\./, '');
      if (d && !out.includes(d)) out.push(d);
    }
    return out;
  }

  // Un dominio vale anche per i suoi sottodomini; un host vuoto non è in nessun elenco.
  function dentro(h, lista) {
    return Boolean(h) && (Array.isArray(lista) ? lista : []).some((d) => h === d || h.endsWith(`.${d}`));
  }

  // Le categorie in uso: quelle di serie, con sopra quelle della configurazione remota (ognuna sostituisce la sua).
  function elenco(remoto) {
    const out = {};
    for (const [k, v] of Object.entries(PREDEFINITI)) out[k] = v.slice();
    if (remoto && typeof remoto === 'object' && !Array.isArray(remoto)) {
      for (const [k, v] of Object.entries(remoto)) if (Array.isArray(v)) out[k] = pulisci(v);
    }
    return out;
  }

  function sitiUtente(settings) {
    const p = settings && settings.security && settings.security.pagineDelicate;
    return pulisci(p && p.siti);
  }

  // I siti che l'utente ha tolto fra quelli segnati da Filo per un campo password o carta: valgono solo per quel motivo.
  function nonDelicati(settings) {
    const p = settings && settings.security && settings.security.pagineDelicate;
    return pulisci(p && p.nonDelicati);
  }

  // La sanità dal nome del sito: ospedali, ASL e fascicoli regionali sono troppi per un elenco. Lo decide il codice e non
  // un modello perché è la risposta a «posso mandare questa pagina a un modello?». Restano fuori i sanitari del bagno
  // (sanitari, sanitaer, sanitair), «sanitation», chi finisce in «-san» + Italia, «hospitality» e Ospedaletti.
  const SANITA_NEL_NOME = new RegExp(['fascicolo', 'sanita(?!r|er|ir|ti|lia|ly)', '(?:azienda|socio|servizio?|polo)-?sanitari',
    'referti', '(?:^|[.-])nhs[.-]', 'ospedal(?!ett)', 'policlinic', 'mychart', 'patient-?portal', 'hospital(?!i[tdz]|et)', 'hopita(?:l|ux)',
    'krankenh(?:aus|aeus)', 'klinikum'].join('|'));
  // «Salute» in inglese è un saluto, e le sigle corte altrove vogliono dire altro: valgono solo sui siti italiani.
  // «ao» conta solo in testa: più avanti è la provincia di Aosta.
  const SANITA_ITALIANA = /salute|(?:^|[.-])(?:a?usl|asl|a?ulss)|^ao[.-]|(?:^|[.-])(?:asst|asp|aou|aorn|aosp|irccs|fse|cup)\d*[.-]/;
  const SITO_ITALIANO = /\.(?:it|ch|sm)$/;
  // Il portale MyChart di molti ospedali è una cartella del loro sito: https://ospedale.example/MyChart/.
  const CARTELLA_MYCHART = /^https?:\/\/[^/?#]+\/mychart(?:[-_]?(?:prd|prod|web))?(?:[/?#]|$)/i;
  function sanitaNelNome(h, url) {
    return SANITA_NEL_NOME.test(h) || (SITO_ITALIANO.test(h) && SANITA_ITALIANA.test(h)) || CARTELLA_MYCHART.test(String(url).trim());
  }

  // Il motivo per cui una pagina è delicata ('utente', una categoria dell'elenco, 'campi'), o null. `campi(host)` dice se
  // il sito ha mostrato un campo password o carta.
  function classifica(url, { sitiUtente: propri = [], elenco: categorie = PREDEFINITI, campi = null, nonDelicati: tolti = [] } = {}) {
    const h = host(url);
    if (!h) return null;
    if (dentro(h, pulisci(propri))) return 'utente';
    for (const [k, lista] of Object.entries(categorie || {})) {
      if (Array.isArray(lista) && dentro(h, lista)) return k;
    }
    if (sanitaNelNome(h, url)) return 'sanita';
    if (typeof campi === 'function' && campi(h) && !dentro(h, pulisci(tolti))) return 'campi';
    return null;
  }

  const piano = (t) => String(t == null ? '' : t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim();

  // «Questo sito», «questa pagina», «scheda: <titolo o sito>» in un elenco di siti detto a parole: la chat vede i titoli
  // delle schede, non gli indirizzi. `schede` [{url, title}], `attiva` la scheda web davanti.
  // Torna { valore } coi siti al posto dei riferimenti, o { rifiuto } se un riferimento non porta a un sito solo.
  // `voceDi`: come l'indirizzo di quella davanti diventa una voce, per un elenco che tiene anche le pagine di Filo.
  function risolviSchede(valore, { schede = [], attiva = '', voceDi = host } = {}) {
    let testo = String(valore == null ? '' : valore);
    const web = (Array.isArray(schede) ? schede : []).filter((t) => t && host(t.url));
    let rifiuto = null;
    const perTitolo = (detto) => {
      const ago = piano(detto);
      if (!ago) { rifiuto = rifiuto || 'manca il titolo della scheda'; return ''; }
      const siti = [...new Set(web.filter((t) => {
        const tit = piano(t.title);
        return piano(host(t.url)) === ago || (tit && (tit.includes(ago) || (tit.length >= 4 && ago.includes(tit))));
      }).map((t) => host(t.url)))];
      if (siti.length === 1) return siti[0];
      rifiuto = rifiuto || (siti.length
        ? `«${detto.trim()}» è il titolo di più schede (${siti.join(', ')}): scrivi il sito`
        : `nessuna scheda aperta ha per titolo «${detto.trim()}»`);
      return '';
    };
    testo = testo.replace(/\b(?:(?:la|della|nella)\s+)?scheda\s*:?\s*[«"“]([^»"”]*)[»"”]/gi, (_m, t) => perTitolo(t));
    testo = testo.replace(/\b(?:(?:la|della|nella)\s+)?scheda\s*:\s*([^,;\n]*)/gi, (_m, t) => perTitolo(t));
    testo = testo.replace(/\b(questo sito|questa pagina|questa scheda|la pagina aperta|il sito aperto)\b/gi, () => {
      const h = voceDi(attiva);
      if (!h) rifiuto = rifiuto || 'non c\'è una pagina web aperta';
      return h;
    });
    return rifiuto ? { rifiuto } : { valore: testo };
  }

  function nome(motivo) {
    return NOMI[motivo] || String(motivo || '');
  }

  // `pulisci` e `dentro` sono la forma unica degli elenchi di siti: li usano anche i livelli di privacy. SANITA_DAL_NOME
  // serve alla prova che la confronta con la copia del telefono (Delicate.kt).
  const SANITA_DAL_NOME = { SANITA_NEL_NOME, SANITA_ITALIANA, SITO_ITALIANO, CARTELLA_MYCHART };
  global.SN_PAGINE_DELICATE = { PREDEFINITI, SANITA_DAL_NOME, CLASSI, host, pulisci, dentro, elenco, sitiUtente, nonDelicati, classifica, nome, risolviSchede };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.SN_PAGINE_DELICATE;
})(typeof globalThis !== 'undefined' ? globalThis : self);
