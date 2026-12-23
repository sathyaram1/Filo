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
  const INVIA = /\b(entra|accedi|accesso|login|log in|log on|sign in|signin|continua|avanti|prosegui|procedi|invia|conferma|salva|paga|acquista|ordina|cambia|aggiorna|submit|continue|next|confirm|save|pay|send|change|update|anmelden|einloggen|weiter|absenden|speichern|bezahlen|connexion|se connecter|suivant|valider|envoyer|enregistrer|payer|entrar|iniciar sesion|siguiente|enviar|guardar|pagar|acceder|acessar)\b/;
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
  let timer = null;

  // Cosa c'è ancora a schermo da compilare: un modulo rimasto lì dopo l'invio vuol dire che non è andato.
  function restano() {
    const campi = [];
    for (const r of new Set([document, ...radici.filter((x) => x.host && x.host.isConnected)])) {
      try { campi.push(...r.querySelectorAll('input')); } catch (_) {}
    }
    const visibili = campi.slice(0, 600).filter((el) => M.siVede(el));
    const tipo = (el) => (el.type === 'password' ? '' : M.tipo(el));
    const tipi = new Set(visibili.map(tipo));
    return { accessi: visibili.some((el) => el.type === 'password' && /password/.test(M.tipo(el))), indirizzi: tipi.has('indirizzo.via'), carte: tipi.has('carta.numero') };
  }

  const send = (m) => { try { chrome.runtime.sendMessage({ type: T, ...m }, () => {}); } catch (_) {} };

  // Un sito che non cambia pagina: il modulo che sparisce, per due passi di fila (un caricamento lo nasconde un attimo).
  function sorveglia() {
    const fino = performance.now() + ATTESA_MS;
    let prima = null;
    clearInterval(timer);
    timer = setInterval(() => {
      const r = restano();
      const via = Object.keys(r).filter((k) => !r[k]);
      const andati = via.filter((k) => prima && !prima[k]);
      prima = r;
      if (andati.length) send({ fase: 'esito', andati });
      if (via.length === 3 && andati.length === 3 || performance.now() > fino) clearInterval(timer);
    }, PASSO_MS);
  }

  function inviato(el) {
    if (!el || !el.isConnected) return;
    const l = M.campi(el);
    const m = { accessi: accesso(l, el), indirizzi: indirizzo(l), carte: carta(l) };
    if (!m.accessi && !m.indirizzi && !m.carte) return;
    const r = el.getRootNode();
    if (r !== document && !radici.includes(r)) radici = [...radici.slice(-4), r];
    send({ fase: 'inviato', ...m });
    sorveglia();
  }

  document.addEventListener('input', (e) => { const el = bersaglio(e); if (e.isTrusted && el && 'value' in el) segna(el); }, true);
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
    try { b = e.composedPath().find((n) => n.matches && n.matches('button,[role="button"],a,input[type="submit"],input[type="button"],input[type="image"]')); } catch (_) { b = null; }
    if (!b || NON_INVIA.test(`${b.textContent || ''} ${b.value || ''} ${b.getAttribute('aria-label') || ''} ${b.id} ${b.name || ''}`.slice(0, 300))) return;
    inviato(ultimo);
  }, true);

  // Il main ha una proposta in attesa e la pagina è cambiata: il modulo c'è ancora?
  chrome.runtime.onMessage.addListener((m) => {
    if (!m || m.type !== T_ESITO) return;
    setTimeout(() => {
      const r = restano();
      send({ fase: 'esito', pagina: true, andati: Object.keys(r).filter((k) => !r[k]) });
    }, PASSO_MS);
  });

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
