// Cosa l'utente ha scritto in un modulo appena inviato (#1762): accesso, indirizzo o carta, dati al main, che propone di
// salvarli solo se l'invio è andato. Qui non torna mai niente di salvato. Il main: src/main/proposteSalvataggio.js.
// Regole: patterns/i-segreti-salvati-escono-solo-nel-campo-scelto.md

(function (global) {
  'use strict';
  if (global.SN_CREDENZIALI) return;
  if (!/^https?:$/.test(location.protocol)) return;
  const M = global.SN_CAMPI_MODULO;
  const K = global.SN_CAMPO_CREDENZIALI;
  const chrome = global.chrome;
  if (!M || !K || !chrome || !chrome.runtime) return;

  const MSG = (global.SN_MSG && global.SN_MSG.MSG) || {};
  const T = MSG.CREDENZIALI_INVIATE || 'credenziali_inviate';
  const T_ESITO = MSG.CREDENZIALI_ESITO || 'credenziali_esito';
  const PASSO_MS = 700;
  const ATTESA_MS = 20000;
  // Il modulo sparito da tanto è andato: una rotella lo nasconde per qualche secondo anche quando la password è sbagliata.
  const QUIETE_MS = 4000;
  // Il modulo ancora lì dopo tanto: non è andato, e il prossimo cambio di pagina non è un accesso riuscito.
  const FERMO_MS = 12000;
  // Un clic su questi non manda il modulo: la password scritta a metà non è un accesso. Parole senza accenti.
  const NON_INVIA = new RegExp(`\\b(${[
    'annulla|cancel|back|indietro|chiudi|close|abbrechen|annuler|cancelar|zuruck|retour|volver|voltar',
    'mostra|show|nascondi|hide|visualizza|vedi|view|reveal|toggle|occhio|eye|afficher|masquer|anzeigen|verbergen|einblenden|ausblenden|mostrar|ocultar|ver',
    'dimenticat\\w*|forgot|forgotten|recupera\\w*|recover|reset|ripristina|pers[ao]|smarrit\\w*|lost|oublie\\w*|olvid\\w*|esquec\\w*|vergessen',
    'aiuto|help|privacy|cookie|cookies|termini|condizioni|terms|lingua|language|scopri|info|contatti|hilfe|aide|ayuda|ajuda',
    'google|facebook|apple|microsoft|github|linkedin|amazon|spid|cie|passkey|qr'].join('|')})\\b`);
  const RECUPERA = /\b(dimenticat|forgot|recuper|recover|reset|ripristina|pers[ao]\b|lost|oublie|olvid|esquec|vergessen)/;
  const INVIA = /\b(entra|accedi|login|log in|log on|sign in|signin|continua|avanti|prosegui|procedi|invia|conferma|salva|paga|acquista|ordina|cambia|aggiorna|submit|continue|next|confirm|save|pay|send|change|update|anmelden|einloggen|weiter|absenden|speichern|bezahlen|connexion|se connecter|suivant|valider|envoyer|enregistrer|payer|entrar|iniciar sesion|siguiente|enviar|guardar|pagar|acceder|acessar)\b/;
  // Accanto a un pulsante d'accesso portano altrove; da soli, mandano la registrazione.
  const REGISTRA = /\b(registrati|registra\w*|iscriviti|sign up|signup|register|crea (un |il tuo )?account|create (an |your )?account|registrieren|s inscrire|inscription|registrarse|crear cuenta|cadastr\w*)\b/;

  // I campi scritti dall'utente, non dalla pagina: solo un modulo con uno di questi si può proporre.
  const scritti = new WeakSet();
  let ultimo = null;
  const segna = (el) => { scritti.add(el); ultimo = el; };

  const bersaglio = (e) => { try { return e.composedPath()[0] || e.target; } catch (_) { return e.target; } };
  const testo = (el) => (String(el.tagName).toLowerCase() === 'select'
    ? String((el.selectedOptions[0] && el.selectedOptions[0].textContent) || '').trim() : String(el.value || ''));

  function accesso(l, el) {
    const pw = l.filter((x) => /password$/.test(x.tipo) && x.el.value);
    if (!pw.some((x) => scritti.has(x.el))) {
      // Il primo dei due passi: il nome utente adesso, la password nella pagina dopo.
      const u = l.find((x) => K.CHI_E.has(x.tipo) && scritti.has(x.el) && x.el.value.trim());
      return u && !pw.length ? { utente: u.el.value.trim() } : null;
    }
    const nuova = pw.find((x) => x.tipo === 'nuova-password');
    const attuale = pw.find((x) => x.tipo === 'password');
    // Un cambio di password senza etichette: due uguali in fondo sono la nuova e la sua conferma.
    const n = pw.length;
    const ripetuta = !nuova && n >= 2 && pw[n - 1].el.value === pw[n - 2].el.value ? pw[n - 1] : null;
    const scelta = nuova || ripetuta || attuale;
    return {
      utente: M.utenteDi(scelta.el) || M.utenteDi(el), password: scelta.el.value,
      attuale: scelta !== attuale && attuale ? attuale.el.value : '',
      nuova: scelta !== attuale,
    };
  }

  function indirizzo(l) {
    const suoi = l.filter((x) => x.tipo.startsWith('indirizzo.') && testo(x.el).trim() && !(x.el.tagName === 'SELECT' && !x.el.value));
    if (!suoi.some((x) => scritti.has(x.el))) return null;
    const out = {};
    for (const x of suoi) {
      const k = x.tipo.slice('indirizzo.'.length);
      if (!out[k]) out[k] = testo(x.el).trim();
    }
    const { completo, civico, ...dati } = out;
    if (completo && !dati.nome && !dati.cognome) {
      const p = completo.split(/\s+/);
      dati.nome = p.slice(0, Math.max(1, p.length - 1)).join(' ');
      dati.cognome = p.length > 1 ? p[p.length - 1] : '';
    }
    if (dati.via) dati.via = K.conCivico(dati.via, civico);
    return dati.via && (dati.citta || dati.cap) ? dati : null;
  }

  function carta(l) {
    const di = (t) => { const x = l.find((y) => y.tipo === t && testo(y.el).trim()); return x ? x.el : null; };
    const num = di('carta.numero');
    if (!num || !scritti.has(num) || !K.cartaVera(num.value)) return null;
    let s = di('carta.scadenza') ? K.leggiScadenza(di('carta.scadenza').value) : null;
    if (!s && di('carta.mese') && di('carta.anno')) {
      const m = di('carta.mese'); const a = di('carta.anno');
      const n = (el) => [el.value, testo(el)].map(K.cifre).find((v) => v && Number(v) > 0) || '';
      s = K.leggiScadenza(`${n(m).slice(0, 2)}/${n(a)}`);
    }
    if (!s) return null;
    const nome = di('carta.nome') || di('indirizzo.completo');
    return { numero: K.cifre(num.value), mese: s.mese, anno: s.anno, nome: nome ? testo(nome).trim() : '' };
  }

  let radici = [];
  const DICE = { accessi: /password$/, indirizzi: /^indirizzo\.via$/, carte: /^carta\.numero$/ };
  const GENERI = Object.keys(DICE);

  // Cosa c'è ancora a schermo da compilare: un modulo rimasto lì dopo l'invio vuol dire che non è andato. `suoi`: i campi
  // appena inviati, che contano anche spenti (un sito li spegne mentre controlla).
  function restano(suoi) {
    const campi = [];
    for (const r of new Set([document, ...radici.filter((x) => x.host && x.host.isConnected)])) {
      try { campi.push(...r.querySelectorAll('input,textarea')); } catch (_) {}
    }
    const visibili = campi.slice(0, 600).filter((el) => M.siVede(el));
    const tipi = M.tipi(visibili);
    const ci = (el) => { try { return el.isConnected && el.getClientRects().length > 0 && getComputedStyle(el).visibility === 'visible'; } catch (_) { return false; } };
    return Object.fromEntries(GENERI.map((g) => [g, visibili.some((el) => DICE[g].test(tipi.get(el) || '')) || (suoi[g] || []).some(ci)]));
  }

  const send = (m) => { try { chrome.runtime.sendMessage({ type: T, ...m }, () => {}); } catch (_) {} };

  let guardia = null;
  const lascia = () => { if (guardia) clearInterval(guardia.timer); guardia = null; };
  // `fermo`: mai sparito. Se la pagina dopo sta ancora arrivando, il main aspetta lei.
  function tornati(l, fermo = false) {
    if (!guardia || !l.length) return;
    for (const g of l) guardia.attesi.delete(g);
    send({ fase: 'esito', tornati: l, fermo });
    if (!guardia.attesi.size) lascia();
  }

  // Dopo un invio, qui (`suoi`: i campi mandati) o nella pagina che l'ha seguito: andato se il modulo manca da un po',
  // tornato se è ancora lì o ricompare, anche a domanda già fatta. Quello che ricompare dopo un gesto l'ha chiesto l'utente.
  // `resta`: un modulo che può restare a schermo anche a cosa fatta, come il cambio di password.
  function guarda(quali, { pagina = false, suoi = {}, resta = [] } = {}) {
    lascia();
    const da = performance.now();
    const g = { attesi: new Map(quali.map((k) => [k, { manca: 0, detto: false, resta: resta.includes(k) }])), pagina, suoi, timer: null };
    guardia = g;
    const passo = () => {
      const ora = performance.now();
      const r = restano(suoi);
      const via = []; const qui = []; const fermi = [];
      for (const [k, s] of g.attesi) {
        if (!r[k]) { if (!s.manca) s.manca = ora; if (!s.detto && ora - s.manca >= QUIETE_MS) { s.detto = true; via.push(k); } continue; }
        if (s.manca || pagina) qui.push(k); else if (!s.resta && ora - da > FERMO_MS) fermi.push(k);
      }
      if (via.length) send({ fase: 'esito', andati: via });
      tornati(qui);
      tornati(fermi, true);
      if (guardia === g && ora - da > ATTESA_MS) lascia();
    };
    g.timer = setInterval(passo, PASSO_MS);
  }
  const mosso = (e) => {
    if (e.isTrusted && guardia && [...guardia.attesi.values()].every((s) => s.detto)) lascia();
  };
  window.addEventListener('pointerdown', mosso, true);
  window.addEventListener('keydown', mosso, true);

  function inviato(el) {
    if (!el || !el.isConnected) return;
    const l = M.campi(el);
    const m = { accessi: accesso(l, el), indirizzi: indirizzo(l), carte: carta(l) };
    if (!m.accessi && !m.indirizzi && !m.carte) return;
    const r = el.getRootNode();
    if (r !== document && !radici.includes(r)) radici = [...radici.slice(-4), r];
    send({ fase: 'inviato', ...m });
    const quali = GENERI.filter((g) => (g === 'accessi' ? m.accessi && m.accessi.password : m[g]));
    if (!quali.length) return;
    guarda(quali, {
      suoi: Object.fromEntries(quali.map((g) => [g, l.filter((x) => DICE[g].test(x.tipo)).map((x) => x.el)])),
      resta: ['indirizzi', 'carte', ...(m.accessi && m.accessi.nuova ? ['accessi'] : [])],
    });
  }

  // Il modulo è ancora lì e l'utente lo corregge, o se ne va per un'altra strada: quell'invio non è andato.
  function ripensato(el) {
    if (!guardia || guardia.pagina) return;
    const l = [...guardia.attesi].filter(([k, s]) => !s.manca && (el ? guardia.suoi[k].includes(el) : !s.resta)).map(([k]) => k);
    tornati(l);
  }

  const semplice = (v) => String(v || '').replace(/([a-z])([A-Z])/g, '$1 $2').normalize('NFD').replace(/\p{M}+/gu, '')
    .toLowerCase().replace(/[^\p{L}\d]+/gu, ' ').trim();
  const PREMIBILI = 'button,[role="button"],a,input[type="submit"],input[type="button"],input[type="image"]';
  function scritta(b) {
    const img = b.querySelector && b.querySelector('img[alt]');
    return semplice([b.textContent, b.tagName === 'INPUT' ? b.value || b.alt : '', b.getAttribute('aria-label'), b.title, img && img.alt].join(' ').slice(0, 300));
  }
  const collegamento = (b) => b.tagName === 'A' && /^(https?|mailto|tel):/i.test(b.href || '') && !/^#/.test(b.getAttribute('href') || '');

  // Il clic su `b` manda il modulo di `el`? L'invio di un <form> lo dice già il suo evento: questo serve ai siti che
  // fanno da sé, e nel dubbio è no.
  function manda(b, el) {
    const detto = scritta(b);
    if (!detto || collegamento(b) || NON_INVIA.test(`${detto} ${semplice(b.id)} ${semplice(b.name)}`)) return false;
    if (b.form && b.form !== el.form) return false;
    let casa = el.form;
    for (let n = el.parentElement, i = 0; !casa && n && i < 8; n = n.parentElement, i++) if (n.contains(b)) casa = n;
    if (!casa || !(casa.contains(b) || b.form === casa)) return INVIA.test(detto) && !REGISTRA.test(detto);
    const altri = Array.from(casa.querySelectorAll(PREMIBILI)).filter((x) => x !== b && !b.contains(x) && !x.contains(b));
    const dAccesso = altri.some((x) => { const t = scritta(x); return INVIA.test(t) && !NON_INVIA.test(t) && !REGISTRA.test(t); });
    if (REGISTRA.test(detto)) return !dAccesso;
    return INVIA.test(detto) || !dAccesso;
  }

  document.addEventListener('input', (e) => { const el = bersaglio(e); if (e.isTrusted && el && 'value' in el) { segna(el); ripensato(el); } }, true);
  document.addEventListener('change', (e) => { const el = bersaglio(e); if (e.isTrusted && el && el.tagName === 'SELECT') scritti.add(el); }, true);
  document.addEventListener('submit', (e) => {
    const f = bersaglio(e);
    const suoi = f && f.elements ? Array.from(f.elements).filter((x) => scritti.has(x)) : [];
    if (e.isTrusted && suoi.length) inviato(suoi[suoi.length - 1]);
  }, true);
  document.addEventListener('keydown', (e) => {
    if (e.isTrusted && e.key === 'Enter' && !e.isComposing && scritti.has(bersaglio(e)) && bersaglio(e).tagName === 'INPUT') inviato(bersaglio(e));
  }, true);
  document.addEventListener('click', (e) => {
    if (!e.isTrusted || !ultimo) return;
    let b = null;
    try { b = e.composedPath().find((n) => n.matches && n.matches(PREMIBILI)); } catch (_) { b = null; }
    if (!b) return;
    if (manda(b, ultimo)) inviato(ultimo);
    else if (collegamento(b) || RECUPERA.test(scritta(b))) ripensato(null);
  }, true);

  // Il main ha una proposta in attesa e la pagina è cambiata: il modulo c'è ancora?
  chrome.runtime.onMessage.addListener((m) => { if (m && m.type === T_ESITO) guarda(GENERI, { pagina: true }); });

  // ── Il tasto destro su un campo: il main dice quante voci ci sono e se il sito è escluso, mai quali ──
  const AGGIUNGI = { password: 'Aggiungi la password di questo sito', indirizzi: 'Aggiungi un indirizzo', carte: 'Aggiungi una carta' };
  const APRI = { password: 'Apri le password', indirizzi: 'Apri gli indirizzi', carte: 'Apri le carte' };
  let menu = null;
  function primaDelMenu(target) {
    menu = null;
    const P = global.SN_PROPOSTA_EMAIL;
    const el = target && target.closest ? target.closest('input, textarea') : null;
    const tipo = el && P ? P.tipoDi(el) : '';
    if (!tipo) return Promise.resolve();
    return Promise.resolve(chrome.runtime.sendMessage({ type: MSG.CREDENZIALI_STATO || 'credenziali_stato', tipo }))
      .then((r) => { menu = r && r.ok ? { el, tipo, ...r } : null; }, () => {});
  }
  /** L'azione per la griglia: `{ verbo, label, onClick, varianti }`, o null se il campo non è di quelli salvati. */
  function azioneDelCampo() {
    if (!menu) return null;
    const { el, tipo, genere, quante, escluso, salva } = menu;
    const chiedi = (fai) => () => { try { chrome.runtime.sendMessage({ type: MSG.CREDENZIALI_SITO || 'credenziali_sito', fai, tipo }, () => {}); } catch (_) {} };
    const varianti = [{ label: APRI[genere], onClick: chiedi('apri') }];
    if (quante > 0) varianti.push({ label: AGGIUNGI[genere], onClick: chiedi('aggiungi') });
    if (salva) {
      varianti.push(escluso ? { label: 'Chiedi di nuovo di salvare su questo sito', onClick: chiedi('riammetti') }
        : { label: 'Non salvare mai per questo sito', onClick: chiedi('mai') });
    }
    return quante > 0
      ? { verbo: 'fill', label: 'Inserisci', onClick: () => global.SN_PROPOSTA_EMAIL.apri(el), varianti }
      : { verbo: 'add', label: AGGIUNGI[genere], onClick: chiedi('aggiungi'), varianti };
  }

  // Un campo che ha riempito Filo vale come scritto dall'utente: l'ha scelto lui.
  global.SN_CREDENZIALI = { riempito: segna, primaDelMenu, azioneDelCampo };
})(typeof globalThis !== 'undefined' ? globalThis : self);
