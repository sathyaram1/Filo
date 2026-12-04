// L'indice delle schede chiuse (#825): i vettori del modello in uso, fatti in sottofondo. Una regola sola: finché ci sono
// schede senza vettore e un modello disponibile, l'indice riparte da sé (riprova con attesa che cresce, si rifà a ogni
// cambio di configurazione); un errore irrisolvibile lo ferma e lo dice. Prove: tests/unit/indiceArchivio.test.mjs.

const BLOCCO = 50;
const IN_PARALLELO = 4;
// Dopo un giro finito male (troppe richieste a lungo, rete giù) si riprova con un'attesa che cresce fino al tetto.
const RIPRESA_PRIMA_MS = 30_000;
const RIPRESA_MAX_MS = 15 * 60_000;
// Un errore irrisolvibile non si riprova da solo prima di questo: niente ciclo, ma i crediti ricaricati si vedono.
const FERMO_MS = 60 * 60_000;

function statoDi(err) {
  const s = Number(err && err.status);
  return Number.isFinite(s) ? s : 0;
}

// 'lento' (troppe richieste), 'passeggero' (server o rete), 'fatale' (crediti, modello, chiave, limite di spesa).
function tipoErrore(err, { reteGiu = null, crediti = null } = {}) {
  const s = statoDi(err);
  if (crediti && crediti(err)) return 'fatale';
  if (s === 429) return 'lento';
  if (s >= 500 || s === 408) return 'passeggero';
  if (!s) {
    const testo = `${(err && err.code) || ''} ${(err && err.message) || ''}`;
    const rete = (typeof reteGiu === 'function' && reteGiu(err))
      || /fetch failed|ENOTFOUND|ECONN|ETIMEDOUT|EAI_AGAIN|socket hang up|network/i.test(testo);
    if (rete) return 'passeggero';
  }
  return 'fatale';
}

// Perché si è fermato, per l'avviso: 'crediti', 'modello' (non esiste più), 'limite' (di spesa), 'rifiuto'.
function motivoFermo(err, { crediti = null } = {}) {
  if (crediti && crediti(err)) return 'crediti';
  if (err && err.code === 'LIMIT_REACHED') return 'limite';
  const s = statoDi(err);
  if (s === 404 || /model.{0,40}(not (found|exist)|does not exist|unknown|invalid)|no endpoints/i.test(String((err && err.message) || ''))) return 'modello';
  return 'rifiuto';
}

/**
 * dip: lista(), aggiorna(id, patch), impostazioni(), tentativo(settings) → { model } | null, acceso(settings),
 * filtro(settings) → fuori, restaQui(it, fuori), embed(texts, settings, tentativo) → { vectors, model },
 * quantizza(v), coda (SN_CODA_ADATTIVA), avvisa(motivo, err), inArricchimento (Set), incognito(),
 * crediti(err), reteGiu(err), ora(), e per le prove blocco, parallelo, ripresaPrimaMs, ripresaMaxMs, fermoMs, attesa.
 */
function creaIndice(dip) {
  const blocco = dip.blocco || BLOCCO;
  const parallelo = dip.parallelo || IN_PARALLELO;
  const ripresaPrimaMs = dip.ripresaPrimaMs || RIPRESA_PRIMA_MS;
  const ripresaMaxMs = dip.ripresaMaxMs || RIPRESA_MAX_MS;
  const fermoMs = dip.fermoMs || FERMO_MS;
  const ora = dip.ora || Date.now;
  const inArricchimento = dip.inArricchimento || new Set();

  let inCorso = null;
  let timer = null;
  let modelloInUso = null;
  let ripreseFallite = 0;
  // { modello, at }: l'ultimo errore irrisolvibile, finché la configurazione non cambia.
  let fermo = null;
  const avvisati = new Set();

  const conVettoreDi = (it, modello) => Array.isArray(it.embedding) && it.embedding.length > 0 && it.embedModel === modello;
  function daIndicizzare(items, modello, fuori) {
    return items.filter((it) => !conVettoreDi(it, modello) && (it.title || it.summary || it.snippet) && !dip.restaQui(it, fuori));
  }

  function programma(ritardo) {
    if (dip.incognito && dip.incognito()) return;
    clearTimeout(timer);
    timer = setTimeout(() => { timer = null; indicizza().catch(() => {}); }, Math.max(0, ritardo));
    if (timer && timer.unref) timer.unref();
  }

  // Una corsa alla volta: chi arriva mentre gira aspetta la stessa. Ridà l'esito della coda.
  function reindex(settings, items, tentativo = null) {
    if (inCorso) return inCorso;
    if (!items.length) return Promise.resolve({ fatti: 0, scartati: [], fermo: null });
    inCorso = (async () => {
      const blocchi = [];
      for (let i = 0; i < items.length; i += blocco) blocchi.push(items.slice(i, i + blocco));
      const scritture = [];
      const fai = async (batch) => {
        const texts = batch.map((it) => `${it.title || ''}\n${it.summary || it.snippet || ''}`.replace(/\s+/g, ' ').trim().slice(0, 4000));
        const emb = await dip.embed(texts, settings, tentativo);
        if (!emb) { const e = new Error('nessun modello per l\'indice'); e.code = 'SENZA_MODELLO'; throw e; }
        return emb;
      };
      const esito = await dip.coda.esegui(blocchi, fai, {
        parallelo,
        tentativi: 4,
        classifica: (err) => (err && err.code === 'SENZA_MODELLO' ? 'fatale' : tipoErrore(err, dip)),
        ...(dip.attesa ? { attesa: dip.attesa } : {}),
        suEsito: (emb, batch) => {
          for (let k = 0; k < batch.length; k++) {
            const v = emb.vectors && emb.vectors[k];
            if (v && v.length) scritture.push(Promise.resolve(dip.aggiorna(batch[k].id, { embedding: dip.quantizza(v), embedModel: emb.model })).catch(() => {}));
          }
        },
      });
      await Promise.all(scritture);
      return esito;
    })().finally(() => { inCorso = null; });
    // Chiunque l'abbia fatta partire (il sottofondo o una ricerca), una corsa finita male si riprova o si ferma qui.
    const modello = (tentativo || dip.tentativo(settings) || {}).model || null;
    inCorso.then((esito) => dopoIlGiro(modello, esito), () => {});
    return inCorso;
  }

  function fermati(modello, err) {
    fermo = { modello, at: ora() };
    const motivo = motivoFermo(err, dip);
    const chiave = `${modello}|${motivo}`;
    if (avvisati.has(chiave)) return;
    avvisati.add(chiave);
    try { dip.avvisa && dip.avvisa(motivo, err, modello); } catch (_) {}
  }

  async function indicizza() {
    // Una corsa già in giro può essere del modello di prima: finita quella, si guarda una volta ancora.
    for (let giro = 0; giro < 2; giro++) {
      const settings = await dip.impostazioni();
      const a = dip.tentativo(settings);
      modelloInUso = a ? a.model : null;
      if (!a || !dip.acceso(settings)) return;
      if (fermo && fermo.modello === a.model && ora() - fermo.at < fermoMs) return;
      const fuori = await dip.filtro(settings);
      const stale = daIndicizzare(await dip.lista(), a.model, fuori).filter((it) => !inArricchimento.has(it.id));
      if (!stale.length) { ripreseFallite = 0; return; }
      const unaNuova = !inCorso;
      const esito = await reindex(settings, stale, a);
      if (!unaNuova) continue;
      dopoIlGiro(a.model, esito);
      return;
    }
  }

  function dopoIlGiro(modello, esito) {
    if (!esito) return;
    if (esito.fermo && tipoErrore(esito.fermo, dip) === 'fatale') {
      if (esito.fermo.code !== 'SENZA_MODELLO') fermati(modello, esito.fermo);
      return;
    }
    if (esito.fermo || (esito.scartati && esito.scartati.length)) {
      ripreseFallite++;
      programma(Math.min(ripresaMaxMs, ripresaPrimaMs * 2 ** (ripreseFallite - 1)));
      return;
    }
    ripreseFallite = 0;
    fermo = null;
  }

  // Ogni cambio di configurazione (impostazioni dell'utente, modelli predefiniti arrivati dal server, l'accesso):
  // il modello si ricontrolla, e un modello diverso o un indice fermo ripartono.
  async function cambioConfigurazione(ritardo = 2000) {
    const settings = await dip.impostazioni();
    const a = dip.tentativo(settings);
    const modello = a ? a.model : null;
    if (!modello) { modelloInUso = null; return; }
    // Un indice fermo riprova anche col modello di prima: la configurazione cambiata può essere la cura (una chiave nuova).
    if (modello !== modelloInUso || fermo) {
      fermo = null;
      ripreseFallite = 0;
      programma(ritardo);
    }
  }

  // La ricerca ha appena parlato col modello: un indice fermo per crediti o rete può ripartire.
  function modelloRisponde(modello) {
    if (fermo && fermo.modello === modello) { fermo = null; programma(0); }
  }

  return {
    programma, indicizza, reindex, cambioConfigurazione, modelloRisponde, daIndicizzare, conVettoreDi,
    stato: () => ({ modelloInUso, fermo, ripreseFallite, inCorso: Boolean(inCorso), programmato: timer != null }),
  };
}

module.exports = { creaIndice, tipoErrore, motivoFermo, BLOCCO, IN_PARALLELO, RIPRESA_PRIMA_MS, RIPRESA_MAX_MS, FERMO_MS };
