// Le manopole dell'owner in config/credits (#3148 § 8): nomi, limiti e spiegazioni, gli stessi del server
// (functions/src/wallet/limite.js, MANOPOLE). Le usano Gestione → Utenti per disegnare i campi e il main per
// rifiutare un valore fuori regola prima di scriverlo: il server lo farebbe cadere in silenzio sul default.
(function (global) {
  'use strict';

  const NUMERICHE = Object.freeze([
    { chiave: 'limiteSettimanaleUsd', etichetta: 'Limite settimanale', unita: '$', min: 0, max: 10000, intero: false,
      aiuto: 'Quanti dollari di modelli può spendere ogni posto in una settimana con la chiave di Filo. Si azzera il lunedì alle 00:00 UTC. Vale per tutti, tranne chi ha un limite personale; cambiato, arriva subito a tutte le chiavi. Se tutti i limiti insieme superano budget della settimana × moltiplicatore, si abbassano tutti in proporzione.' },
    { chiave: 'sogliaLeggeraPct', etichetta: 'Modalità leggera dal', unita: '%', min: 1, max: 100, intero: false,
      aiuto: 'A questa percentuale del suo limite un posto passa alla modalità leggera (modelli più economici, meno ragionamento, niente precalcoli) fino al lunedì.' },
    { chiave: 'postiMassimi', etichetta: 'Posti massimi', unita: '', min: 0, max: 100000, intero: true,
      aiuto: 'Quanti posti attivi può avere Filo insieme. Pieni, chi arriva entra in lista d’attesa. Entra anche nella formula del limite.' },
    { chiave: 'giorniPostoAttivo', etichetta: 'Giorni per un posto attivo', unita: 'giorni', min: 1, max: 365, intero: true,
      aiuto: 'Un posto conta come attivo se ha usato i modelli in questi ultimi giorni. Uno fermo da più tempo si libera: la sua chiave si spegne, e chi torna ne riceve un’altra se c’è posto, o entra in lista. Abbassato, vale subito.' },
    { chiave: 'giorniPostoMaiUsato', etichetta: 'Giorni per un posto mai usato', unita: 'giorni', min: 1, max: 365, intero: true,
      aiuto: 'Un posto dato a chi non ha ancora chiesto niente si libera dopo questi giorni, e lascia entrare chi è in lista. Chi torna lo richiede da solo. Se è più alto dei giorni per un posto attivo, valgono quelli.' },
    { chiave: 'postiNuoviPerRete', etichetta: 'Posti nuovi per rete a settimana', unita: '', min: 0, max: 10000, intero: true,
      aiuto: 'Quanti posti nuovi può prendere la stessa connessione in una settimana: una famiglia entra, una persona sola che apre installazioni a catena aspetta in lista. A zero nessun limite.' },
    { chiave: 'sogliaFrenoComunePct', etichetta: 'Freno comune sotto il', unita: '%', min: 0, max: 100, intero: false,
      aiuto: 'Quando il credito Anthropic del mese scende sotto questa percentuale, tutti passano alla modalità leggera fino al prossimo rinnovo.' },
    { chiave: 'moltiplicatore', etichetta: 'Moltiplicatore della formula', unita: '×', min: 0.01, max: 1000, intero: false,
      aiuto: 'Nella formula del limite: budget della settimana × moltiplicatore ÷ posti massimi. Sopra 1 perché non tutti i posti spendono tutto il loro limite.' },
    { chiave: 'margineFinitoUsd', etichetta: 'Margine del credito finito', unita: '$', min: 0, max: 10000, intero: false,
      aiuto: 'Quando al credito Anthropic restano meno di questi dollari lo si considera finito: da lì passano solo i modelli leggeri, pagati a parte se il ripiego è acceso.' },
    { chiave: 'invitesMaxUses', etichetta: 'Persone per link', unita: '', min: 0, max: 10000, intero: true,
      aiuto: 'Quante persone possono entrare con lo stesso codice salta-fila. Vale anche per i link già dati.' },
  ]);

  const CHIAVI_MAX = 10;
  const RINNOVO = Object.freeze({ etichetta: 'Giorno di rinnovo', min: 1, max: 31, intero: true });
  const IMPORTO = Object.freeze({ etichetta: 'Importo', min: 0, max: 1000000, intero: false });
  const AIUTO_CHIAVE = 'Il credito mensile di una chiave Anthropic: il giorno del mese in cui si rinnova e quanti dollari porta. La somma delle chiavi fa il budget della formula e la stima del credito che fa scattare il freno comune.';
  const AIUTO_RIPIEGO = 'Finito il credito Anthropic, Filo continua coi modelli leggeri pagandoli su OpenRouter. Spento, la spesa a pagamento ha tetto zero fino al rinnovo.';
  const NOMI = Object.freeze([...NUMERICHE.map((k) => k.chiave), 'chiaviAnthropic', 'ripiegoPagamento']);

  function numerica(chiave) { return NUMERICHE.find((k) => k.chiave === chiave) || null; }

  function numeroLeggibile(n) {
    return new Intl.NumberFormat('it-IT', { useGrouping: true, maximumFractionDigits: 2 }).format(n);
  }

  // Un numero fuori regola dice quale regola, con le parole della pagina: mai un rifiuto muto.
  function controllaNumero(v, r) {
    const capo = r.etichetta ? `${r.etichetta}: ` : '';
    if (typeof v !== 'number' || !Number.isFinite(v)) return { ok: false, testo: `${capo}ci vuole un numero.` };
    if (r.intero && !Number.isInteger(v)) return { ok: false, testo: `${capo}un numero intero, senza virgola.` };
    if (v < r.min || v > r.max) return { ok: false, testo: `${capo}fra ${numeroLeggibile(r.min)} e ${numeroLeggibile(r.max)}.` };
    return { ok: true, valore: v };
  }

  // Valida le manopole ricevute (solo quelle presenti) → { ok, valori } | { ok:false, testo }.
  function controlla(patch) {
    const p = patch && typeof patch === 'object' ? patch : {};
    const valori = {};
    for (const k of NUMERICHE) {
      if (!(k.chiave in p)) continue;
      const e = controllaNumero(p[k.chiave], k);
      if (!e.ok) return e;
      valori[k.chiave] = e.valore;
    }
    if ('chiaviAnthropic' in p) {
      const lista = p.chiaviAnthropic;
      if (!Array.isArray(lista) || !lista.length) return { ok: false, testo: 'Chiavi Anthropic: almeno una.' };
      if (lista.length > CHIAVI_MAX) return { ok: false, testo: `Chiavi Anthropic: al massimo ${CHIAVI_MAX}.` };
      const out = [];
      for (const [i, k] of lista.entries()) {
        const g = controllaNumero(k && k.rinnovoGiorno, { ...RINNOVO, etichetta: `Chiave ${i + 1}, giorno di rinnovo` });
        if (!g.ok) return g;
        const u = controllaNumero(k && k.importoUsd, { ...IMPORTO, etichetta: `Chiave ${i + 1}, importo` });
        if (!u.ok) return u;
        out.push({ rinnovoGiorno: g.valore, importoUsd: u.valore });
      }
      valori.chiaviAnthropic = out;
    }
    if ('ripiegoPagamento' in p) {
      if (typeof p.ripiegoPagamento !== 'boolean') return { ok: false, testo: 'Ripiego a pagamento: acceso o spento.' };
      valori.ripiegoPagamento = p.ripiegoPagamento;
    }
    if (!Object.keys(valori).length) return { ok: false, testo: 'Non c’è niente da salvare.' };
    return { ok: true, valori };
  }

  // La settimana di un posto in percentuale intera, con la regola della pagina dell'uso (SN_LIMITE_SETTIMANALE):
  // null (trattino) se uso o limite non si conoscono o il limite è zero.
  function percentualeSettimana(u) {
    if (!global.SN_LIMITE_SETTIMANALE && typeof require === 'function') {
      try { require('./limiteSettimanale.js'); } catch (_) {}
    }
    const L = global.SN_LIMITE_SETTIMANALE;
    if (!L) return null;
    return L.interaDi(L.percentualeDa(u && u.usoSettimanaUsd, u && u.limiteUsd));
  }

  // 'prima': aveva il portafoglio prima del limite settimanale (era entrato con un invito di allora).
  const ENTRATE = Object.freeze({ libero: 'da sola', attesa: 'dalla lista', owner: 'col tuo link', prima: 'da prima' });
  function entrataDi(u) {
    const come = ENTRATE[u && u.entrata] || '—';
    return u && u.tipo === 'telefono' ? `${come}, dal telefono` : come;
  }

  global.SN_MANOPOLE_LIMITE = Object.freeze({
    NUMERICHE, NOMI, CHIAVI_MAX, RINNOVO, IMPORTO, AIUTO_CHIAVE, AIUTO_RIPIEGO,
    numerica, controlla, controllaNumero, percentualeSettimana, entrataDi,
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
