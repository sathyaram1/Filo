// Quanto resta a schermo un avviso a scomparsa e quando aspetta: una regola sola per ogni pila
// nell'angolo (barra, pagine, editor, mazzi, Gestione). Non disegna niente.
// Sentinella: tests/unit/avvisiTempo.test.mjs.

(function (global) {
  'use strict';
  // Sulle pagine filo:// il preload e la pagina condividono il mondo: ricaricato, azzererebbe la preferenza.
  if (global.SN_AVVISI) return;

  // La durata delle Preferenze è quella dell'avviso standard: chi chiede di più o di meno per il suo
  // testo (una conferma breve, un avviso con un pulsante) resta in proporzione, così una preferenza sola
  // allunga o accorcia tutto senza cambiare niente a chi non la tocca. Uguale al default di
  // DEFAULT_SETTINGS.notifications.durationSec.
  const STANDARD_SEC = 5;
  // Uscito il puntatore, a chi era agli sgoccioli restano almeno questi ms per finire di leggere.
  const RIPRESA_MS = 2000;

  // Le Preferenze promettono un tempo per «Copiato» e uno per un avviso con «Annulla» (#1877.2): ogni conferma di copia
  // parte da CONFERMA_MS, ogni avviso con «Annulla» da PULSANTE_MS e gli altri con un pulsante da almeno quello.
  const CONFERMA_MS = 2200;
  const PULSANTE_MS = 7000;

  let preferenzaSec = STANDARD_SEC;
  // Una durata propria per le conferme brevi o per gli avvisi con un pulsante (Avanzate, #1289): null = in proporzione.
  let breviSec = null;
  let pulsanteSec = null;

  function secondi(v) {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? n : STANDARD_SEC;
  }
  function propri(v) {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? n : null;
  }
  // Il valore di una durata propria come lo salvano le Preferenze e la chat: vuoto o storto = in proporzione.
  const MAX_SEC = 120;
  function secondiPropri(v) {
    const n = propri(typeof v === 'string' ? v.replace(',', '.').trim() : v);
    return n === null ? null : Math.min(MAX_SEC, Math.round(n * 10) / 10);
  }

  function imposta(notifications) {
    if (!notifications || typeof notifications !== 'object') return;
    preferenzaSec = secondi(notifications.durationSec);
    breviSec = propri(notifications.breviSec);
    pulsanteSec = propri(notifications.pulsanteSec);
  }

  // Chi ha un pulsante lo dice; senza, sotto la durata standard è una conferma breve.
  function classe(ms, pulsante) {
    if (pulsante) return 'pulsante';
    const n = Number(ms);
    return n > 0 && n < STANDARD_SEC * 1000 ? 'breve' : 'standard';
  }

  // I due avvisi di cui le Preferenze promettono il tempo si riconoscono da quello che mostrano, non da chi li manda
  // (#1877.3): una conferma di copia («Copiato», «Link copiato», «Novità della 1.2 copiate») e un avviso con «Annulla».
  // «Il link non si è copiato: riprova» è un errore, non una conferma: il «copiato» sta oltre la terza parola.
  const COPIA_RE = /^\s*(?:\S+\s+){0,3}copiat[oaie]\b/i;
  function eCopia(testo) {
    return typeof testo === 'string' && COPIA_RE.test(testo);
  }
  function conAnnulla(azioni) {
    return Array.isArray(azioni) && azioni.some((a) => a && /^\s*annulla\s*$/i.test(String(a.label ?? a.etichetta ?? '')));
  }

  // `ms` è il tempo che chi mostra l'avviso sceglie con la durata standard. 0 = resta finché qualcuno
  // non lo chiude: lo chiede chi lo mostra (un lavoro in corso) o l'utente con la durata a 0.
  // `opzioni`: i secondi della preferenza (chi la tiene da sé) o { sec, pulsante, brevi, conPulsante, testo, azioni }:
  // `brevi` e `conPulsante` sono le durate proprie delle Preferenze quando chi chiama non è passato da imposta();
  // `testo` e `azioni` ([{ label }]) sono quello che l'avviso mostra, e per una conferma di copia o un «Annulla» il
  // tempo chiesto da chi lo manda non conta.
  function durata(ms, opzioni) {
    if (ms === 0) return 0;
    const o = opzioni !== null && typeof opzioni === 'object' ? opzioni : { sec: opzioni };
    const annulla = conAnnulla(o.azioni);
    const chiesto = annulla ? PULSANTE_MS : !o.pulsante && eCopia(o.testo) ? CONFERMA_MS : Number(ms) > 0 ? Number(ms) : STANDARD_SEC * 1000;
    const c = classe(chiesto, o.pulsante || annulla);
    const base = c === 'pulsante' ? Math.max(chiesto, PULSANTE_MS) : chiesto;
    const propria = c === 'breve' ? ('brevi' in o ? propri(o.brevi) : breviSec)
      : c === 'pulsante' ? ('conPulsante' in o ? propri(o.conPulsante) : pulsanteSec) : null;
    if (propria !== null) return Math.round(propria * 1000);
    const p = o.sec === undefined ? preferenzaSec : secondi(o.sec);
    if (p === 0) return 0;
    return Math.max(1, Math.round(base * p / STANDARD_SEC));
  }

  // Quanto restano «Copiato» e un avviso con «Annulla» con queste impostazioni: lo mostrano le Preferenze.
  function esempi(notifications) {
    const n = notifications && typeof notifications === 'object' ? notifications : {};
    const o = { sec: secondi(n.durationSec), brevi: n.breviSec, conPulsante: n.pulsanteSec };
    return {
      breve: durata(CONFERMA_MS, o),
      pulsante: durata(PULSANTE_MS, { ...o, pulsante: true }),
      inProporzione: { breve: durata(CONFERMA_MS, { sec: o.sec, brevi: null }), pulsante: durata(PULSANTE_MS, { sec: o.sec, pulsante: true, conPulsante: null }) },
    };
  }

  // Quanto resta una conferma scritta al posto del testo di un tasto o di una riga, con le impostazioni di adesso. Con la
  // durata 0 la sua di serie, perché un tasto fermo su «Copiato» non direbbe più cosa fa: la regola vive solo qui, per
  // il tasto Copia delle risposte e per SN_AVVISI.conferma.
  function tempoConferma(ms = CONFERMA_MS) {
    return durata(ms) || Number(ms) || CONFERMA_MS;
  }

  // I tempi di una pila aspettano tutti insieme finché il puntatore sta su uno dei suoi avvisi: uno
  // che sparisse farebbe scivolare gli altri sotto il cursore.
  function orologio() {
    let fermo = false;
    const conti = new Set();
    const sotto = new Set();

    function parti(c) {
      c.scade = Date.now() + c.restano;
      c.timer = setTimeout(() => {
        c.timer = null;
        conti.delete(c);
        try { c.fn(); } catch (_) {}
      }, c.restano);
    }

    function ferma(on) {
      on = !!on;
      if (on === fermo) return;
      fermo = on;
      for (const c of conti) {
        if (on) {
          if (!c.timer) continue;
          clearTimeout(c.timer);
          c.timer = null;
          c.restano = Math.max(0, c.scade - Date.now());
        } else if (!c.timer) {
          c.restano = Math.max(c.restano, RIPRESA_MS);
          parti(c);
        }
      }
    }

    function avvia(ms, fn) {
      if (!(Number(ms) > 0) || typeof fn !== 'function') return { annulla() {} };
      const c = { restano: Number(ms), scade: 0, timer: null, fn };
      conti.add(c);
      if (!fermo) parti(c);
      return {
        annulla() {
          if (c.timer) clearTimeout(c.timer);
          c.timer = null;
          conti.delete(c);
        },
      };
    }

    // Per le pile disegnate nella stessa pagina: l'avviso dice da sé quando il puntatore entra ed esce.
    // Solo gesti veri: in una pagina web lo script del sito non deve poter tenere fermo un avviso.
    // Ferma il puntatore che si muove, non mouseenter: un avviso comparso sotto un cursore fermo (sul
    // tasto appena premuto) riceve mouseenter senza che nessuno lo legga, e non se ne andrebbe più (#954).
    function segui(el) {
      if (!el || el.__snOrologio) return el;
      el.__snOrologio = true;
      el.addEventListener('mousemove', (e) => {
        if (!e.isTrusted) return;
        sotto.add(el);
        ferma(true);
      });
      el.addEventListener('mouseleave', (e) => { if (e.isTrusted) lascia(el); });
      return el;
    }

    // Va chiamata anche quando l'avviso esce dal documento: sparendo sotto il cursore non manda mouseleave.
    function lascia(el) {
      sotto.delete(el);
      ripulisci();
    }

    // Un avviso portato via insieme al suo contenitore (una pagina che rifà il DOM) non è più sotto niente.
    function ripulisci() {
      for (const x of sotto) if (x.isConnected === false) sotto.delete(x);
      if (!sotto.size) ferma(false);
    }

    return { avvia, ferma, segui, lascia, ripulisci, fermo: () => fermo };
  }

  // Un avviso prende il puntatore, quindi anche il tasto destro: il menu deve parlare dell'avviso (le sue
  // azioni e «Chiudi», come nella barra), non della pagina sotto. Chi lo disegna dice qui come si chiude e,
  // se le sue azioni non sono pulsanti, quali sono ([{ label, fn }]).
  const CHIUDI = Symbol('snChiudiAvviso');
  function chiudibile(el, chiudi, azioni) {
    if (el && typeof chiudi === 'function') {
      el[CHIUDI] = { chiudi, azioni: Array.isArray(azioni) ? azioni.filter((a) => a && a.label && typeof a.fn === 'function') : null };
    }
    return el;
  }
  function avvisoSotto(nodo) {
    for (let n = nodo; n; n = n.parentElement) {
      const d = n[CHIUDI];
      if (d) return { el: n, chiudi: d.chiudi, azioni: d.azioni };
    }
    return null;
  }

  // Un avviso disegnato da una pagina fuori da una pila (Scaricamenti, Novità, la home…) segue la stessa regola
  // (#1289): durata delle Preferenze per la sua classe, fermo col puntatore sopra, e con la durata 0 si chiude
  // con un clic o dal tasto destro. Rimostrato, lo stesso elemento riparte da capo.
  let orologioPagina = null;
  function pulsantiDi(el) {
    try { return el.querySelectorAll ? Array.from(el.querySelectorAll('button'), (b) => ({ label: b.textContent })) : null; } catch (_) { return null; }
  }
  // `etichetta`: la conferma è scritta al posto del testo di un pulsante o di una riga («Copiato»), e il tempo è quello
  // di tempoConferma().
  function aTempo(el, ms, chiudi, { pulsante = false, etichetta = false } = {}) {
    if (!el || typeof chiudi !== 'function') return { annulla() {} };
    if (!orologioPagina) orologioPagina = orologio();
    const o = orologioPagina;
    if (el.__snATempo) el.__snATempo.annulla();
    const fine = () => {
      if (el.__snATempo) el.__snATempo.annulla();
      el.__snATempo = null;
      el.__snChiudiATempo = null;
      // Chiuso, l'elemento torna quello di prima: un pulsante che diceva «Copiato» riprende il suo tasto destro.
      delete el[CHIUDI];
      o.lascia(el);
      chiudi();
    };
    el.__snChiudiATempo = fine;
    if (!el.__snATempoClic) {
      el.__snATempoClic = true;
      el.addEventListener('click', (e) => {
        if (e.target && e.target.closest && e.target.closest('button, a, input, select, textarea')) return;
        if (el.__snChiudiATempo) el.__snChiudiATempo();
      });
    }
    chiudibile(el, fine);
    // Il puntatore arrivato PRIMA dell'avviso è quello che ha cliccato, non uno che legge (#954): rimostrato sotto
    // un cursore fermo, lo stesso elemento aspetterebbe per sempre (#2858). Ferma solo un movimento da qui in poi.
    o.lascia(el);
    o.segui(el);
    const t = etichetta ? tempoConferma(ms) : durata(ms, { pulsante, testo: el.textContent, azioni: pulsantiDi(el) });
    const h = t > 0 ? o.avvia(t, fine) : { annulla() {} };
    el.__snATempo = h;
    return {
      annulla: () => {
        h.annulla();
        if (el.__snATempo !== h) return;
        el.__snATempo = null;
        el.__snChiudiATempo = null;
        delete el[CHIUDI];
        o.lascia(el);
      },
      chiudi: fine,
    };
  }

  // Una conferma «Copiato» scritta al posto del testo di un tasto o di una riga: il tempo è quello che promettono le
  // Preferenze, uguale in ogni pagina.
  function conferma(el, chiudi) {
    return aTempo(el, CONFERMA_MS, chiudi, { etichetta: true });
  }

  // Oltre il tetto di una pila le più vecchie non si buttano (#1477): aspettano fuori vista, col tempo fermo, dietro un
  // «+N» che le mostra tutte. Quante delle `n` vive (le più vecchie) aspettano, e se la pila resta aperta: solo finché
  // sono oltre il tetto. Una regola per la barra, le pagine web e l'editor; sentinella in tests/unit/avvisiTempo.test.mjs.
  function inAttesa(n, max, aperta) {
    const oltre = Math.max(0, (Number(n) || 0) - (Number(max) || 0));
    const resta = !!aperta && oltre > 0;
    return { attesa: resta ? 0 : oltre, aperta: resta };
  }
  const PILA = Object.freeze({
    altre: (n) => `+${n} ${n === 1 ? 'avviso' : 'avvisi'}`,
    mostra: 'Mostra tutti',
    riduci: 'Riduci',
    tutti: 'Chiudi tutti',
  });

  // Una pila disegnata nella pagina (siti, editor) col «+N» in cima e, aperta, Riduci e Chiudi tutti. `host()` è il
  // contenitore, `vive()` gli avvisi che contano nel tetto dal più vecchio, `chiudi(el)` lo chiude come la sua X; la testa
  // si chiama `<classe>-testa`, `vero(e)` dice se un clic è dell'utente, `segna(el)` la marca come pezzo di Filo. Chi
  // mostra un avviso dice come fermarne e farne ripartire il tempo con `attesa(el, { ferma, riparti })`.
  const TEMPO = Symbol('snTempoInPila');
  const pile = new Set();
  function attesa(el, tempo) {
    if (el && tempo && typeof tempo.ferma === 'function' && typeof tempo.riparti === 'function') el[TEMPO] = tempo;
    return el;
  }
  function pila({ max, host, vive, chiudi, classe, vero = (e) => !!(e && e.isTrusted), segna = null }) {
    let aperta = false;
    let testa = null;
    const tasti = {};
    function creaTesta(doc) {
      testa = doc.createElement('div');
      testa.className = `${classe}-testa`;
      for (const nome of ['tutti', 'altre', 'riduci']) {
        const b = doc.createElement('button');
        b.type = 'button';
        b.dataset.pila = nome;
        b.textContent = nome === 'altre' ? '' : PILA[nome];
        // Il mousedown non sposta il fuoco da dove si scriveva, e la pagina non lo vede come un clic suo.
        b.addEventListener('mousedown', (e) => { e.stopPropagation(); e.preventDefault(); });
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          e.preventDefault();
          if (vero(e)) comando(nome);
        });
        testa.appendChild(b);
        tasti[nome] = b;
      }
      tasti.altre.title = PILA.mostra;
      if (typeof segna === 'function') segna(testa);
    }
    function disponi() {
      const h = host();
      if (!h) return;
      const live = vive();
      const s = inAttesa(live.length, max, aperta);
      aperta = s.aperta;
      live.forEach((el, i) => {
        const aspetta = i < s.attesa;
        if (aspetta === (el.dataset.snAttesa === '1')) return;
        const t = el[TEMPO];
        if (aspetta) el.dataset.snAttesa = '1'; else delete el.dataset.snAttesa;
        try { if (t) { if (aspetta) t.ferma(); else t.riparti(); } } catch (_) {}
      });
      if (!s.attesa && !aperta) { if (testa) testa.remove(); return; }
      if (!testa) creaTesta(h.ownerDocument || document);
      tasti.altre.hidden = aperta;
      tasti.riduci.hidden = !aperta;
      tasti.tutti.hidden = !aperta;
      const scritta = PILA.altre(s.attesa);
      if (tasti.altre.textContent !== scritta) tasti.altre.textContent = scritta;
      if (h.firstChild !== testa) h.insertBefore(testa, h.firstChild);
    }
    function comando(nome) {
      if (nome === 'altre') aperta = true;
      else if (nome === 'riduci') aperta = false;
      else if (nome === 'tutti') for (const el of vive()) { try { chiudi(el); } catch (_) {} }
      disponi();
    }
    // Le voci del tasto destro sul «+N» e su un avviso della pila: le stesse dei tasti della testa.
    function comandi() {
      const n = vive().length;
      const s = inAttesa(n, max, aperta);
      const out = [];
      if (s.attesa) out.push({ label: PILA.mostra, fn: () => comando('altre') });
      if (s.aperta) out.push({ label: PILA.riduci, fn: () => comando('riduci') });
      if (n > 1) out.push({ label: PILA.tutti, fn: () => comando('tutti') });
      return out;
    }
    const api = {
      disponi,
      comando,
      comandi,
      contiene: (nodo) => { const h = host(); return !!(h && nodo && h.contains(nodo)); },
      inTesta: (nodo) => !!(testa && nodo && testa.contains(nodo)),
    };
    pile.add(api);
    return api;
  }
  // La pila a cui appartiene un nodo (un avviso, il «+N»), per il tasto destro.
  function pilaDi(nodo) {
    for (const p of pile) if (p.contiene(nodo)) return p;
    return null;
  }

  // Il respiro fra la pila della barra e la riga per scrivere che la spinge in su (#1288): lo usano chi posa la pila e
  // la home, che fa partire da lì il volo di una carta verso la sua colonna.
  const MARGINE_SOPRA_RIGA = 8;

  global.SN_AVVISI = {
    STANDARD_SEC, RIPRESA_MS, CONFERMA_MS, PULSANTE_MS, MAX_SEC, MARGINE_SOPRA_RIGA,
    imposta, durata, classe, eCopia, conAnnulla, esempi, tempoConferma, secondiPropri, orologio, chiudibile, avvisoSotto, aTempo, conferma,
    inAttesa, PILA, pila, pilaDi, attesa,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
