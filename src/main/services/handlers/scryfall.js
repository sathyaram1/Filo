// Client Scryfall per il deck builder e il commander: la pagina non parla mai con Scryfall
// direttamente, così rate limit e cache restano condivisi fra tutte le superfici.

const { soloFilo, daFilo } = require('./origine');
const creaChatDeiMazzi = require('../chatDeiMazzi');
const Esporta = require('../deckEsporta');
const { JUDGE_MAX_CARDS } = require('../chatDeiMazziStrumenti');
require('../../../shared/numeri.js');

module.exports = function register(on, ctx) {
  const { MSG } = ctx;
  const Scry = globalThis.SN_SCRYFALL;
  const Decks = globalThis.SN_DECKS;
  const Store = globalThis.SN_DECK_STORE;
  const IE = globalThis.SN_DECK_IMPORT_EXPORT;

  // Identity dai colori del commander: senza commander nessun vincolo, si cerca in tutto.
  async function identityOf(deckId) {
    if (!deckId) return null;
    const deck = await Store.get(String(deckId));
    const colors = deck && deck.commanderMeta && deck.commanderMeta.colors;
    return Array.isArray(colors) ? colors : null;
  }

  on(MSG.SCRYFALL_SEARCH, async (msg) => {
    try {
      const identity = await identityOf(msg?.deckId);
      const r = await Scry.search(String(msg?.query || ''), { identity });
      return { ok: true, ...r };
    } catch (e) {
      return { ok: false, error: e?.message || 'ricerca fallita' };
    }
  });

  on(MSG.SCRYFALL_NAMED, async (msg) => {
    try {
      const card = await Scry.named(msg?.name);
      return card ? { ok: true, card } : { ok: false, error: 'not_found' };
    } catch (e) {
      return { ok: false, error: e?.message || 'lookup fallito' };
    }
  });

  on(MSG.SCRYFALL_CARDS, async (msg) => {
    try {
      const maxAgeMs = msg?.freshPrices ? Scry.PRICE_TTL_MS : Infinity;
      const cards = msg?.query
        ? await Scry.cardsOfSearch(msg?.ids || [], String(msg.query), { maxCards: JUDGE_MAX_CARDS })
        : await Scry.cards(msg?.ids || [], { maxAgeMs, cacheOnly: !!msg?.cacheOnly });
      return { ok: true, cards };
    } catch (e) {
      return { ok: false, error: e?.message || 'fetch carte fallito' };
    }
  });

  on(MSG.SCRYFALL_SYMBOLS, async () => {
    try {
      return { ok: true, symbols: await Scry.symbols() };
    } catch (e) {
      return { ok: false, error: e?.message || 'symbology non disponibile' };
    }
  });

  on(MSG.SCRYFALL_PRINTS, async (msg) => {
    try {
      const prints = await Scry.prints(msg?.name);
      return prints === null ? { ok: false, error: 'nome mancante' } : { ok: true, prints };
    } catch (e) {
      return { ok: false, error: e?.message || 'ristampe non disponibili' };
    }
  });

  // Ricerca e chat sono lo stesso pannello: il modello decide con gli strumenti se il messaggio è una ricerca, una
  // modifica al mazzo o conversazione (chatDeiMazzi.js). Solo dalle superfici di Filo: il turno può cambiare il mazzo.
  const ChatDeiMazzi = creaChatDeiMazzi(ctx);
  on(MSG.DECKS_CHAT_STOP, soloFilo(async (msg, sender) => ChatDeiMazzi.ferma(msg, sender)));
  on(MSG.DECKS_CHAT, soloFilo(async (msg, sender) => ChatDeiMazzi.turno(msg, sender)));

  // Imposta, cambia o toglie (scryfallId vuoto, #302) il commander (§8.4) con la regola unica di
  // Decks.replaceCommander: `previous` dice alla pagina quale carta è rientrata nel mazzo. La legalità non blocca
  // qui: è una riga delle statistiche (§9.1).
  on(MSG.DECKS_SET_COMMANDER, async (msg) => {
    const deck = await Store.get(String(msg?.id || ''));
    if (!deck) return { ok: false, error: 'not_found' };
    try {
      const wantId = String(msg?.scryfallId || '').trim();
      let card = null;
      if (wantId) {
        card = await Scry.card(wantId);
        if (!card) return { ok: false, error: 'card_not_found' };
      }
      // Lo scambio si fa sul mazzo salvato adesso: quello letto prima di Scryfall può essere già superato.
      let swap = null;
      const saved = await Store.edit(deck.id, (fresh) => {
        swap = Decks.replaceCommander(fresh, card ? card.id : '', card
          ? { name: card.name, colors: card.colorIdentity, artCrop: card.artCrop } : null);
        return swap.deck;
      });
      if (!saved) return { ok: false, error: 'save_failed' };
      return {
        ok: true, deck: saved,
        ...(swap.previousId ? { previous: { id: swap.previousId, name: swap.previousName } } : {}),
      };
    } catch (e) {
      return { ok: false, error: e?.message || 'set commander fallito' };
    }
  });

  // Parser RIGIDO e deterministico, mai l'LLM: la preview risolve ogni nome PRIMA di scrivere
  // qualcosa, l'utente vede cosa entrerà e conferma con APPLY.
  on(MSG.DECKS_IMPORT_PREVIEW, async (msg) => {
    try {
      const deck = await Store.get(String(msg?.id || ''));
      if (!deck) return { ok: false, error: 'not_found' };
      const parsed = IE.parseDecklist(String(msg?.text || ''));

      const entries = [];
      for (const e of parsed.entries) {
        const card = await Scry.named(e.name).catch(() => null);
        entries.push({ name: e.name, qty: e.qty, card });
      }
      let commander = null;
      if (parsed.commanderName) {
        const card = await Scry.named(parsed.commanderName).catch(() => null);
        commander = { name: parsed.commanderName, card };
      }
      return { ok: true, entries, commander, dirtyLines: parsed.dirtyLines };
    } catch (e) {
      return { ok: false, error: e?.message || 'analisi fallita' };
    }
  });

  // Solo scryfall_id già verificati dalla preview, mai un nome libero; il commander si scrive
  // solo se il mazzo non ne ha già uno.
  on(MSG.DECKS_IMPORT_APPLY, async (msg) => {
    try {
      const deck = await Store.get(String(msg?.id || ''));
      if (!deck) return { ok: false, error: 'not_found' };
      const rawEntries = Array.isArray(msg?.entries) ? msg.entries : [];
      // Una qty <= 0 o non numerica significa «non includere»: si scarta, NON si forza a 1 — 0 è
      // falsy e diventava una copia fantasma.
      const entries = rawEntries
        .map((e) => ({ scryfall_id: String((e && e.scryfallId) || ''), qty: Math.floor(Number(e && e.qty)) }))
        .filter((e) => e.scryfall_id && Number.isFinite(e.qty) && e.qty > 0);
      const commanderId = String(msg?.commanderId || '');
      const card = commanderId && !deck.commander ? await Scry.card(commanderId).catch(() => null) : null;
      // Sul mazzo salvato adesso: quello letto prima di Scryfall può essere già superato.
      let addedCount = 0;
      let updatedCount = 0;
      const saved = await Store.edit(deck.id, (fresh) => {
        const r = Decks.importCards(fresh, entries);
        ({ addedCount, updatedCount } = r);
        if (!card || fresh.commander) return r.deck;
        return Decks.setCommander(r.deck, card.id, { name: card.name, colors: card.colorIdentity, artCrop: card.artCrop });
      });
      return saved ? { ok: true, deck: saved, addedCount, updatedCount } : { ok: false, error: 'save_failed' };
    } catch (e) {
      return { ok: false, error: e?.message || 'import fallito' };
    }
  });

  // Esporta nello STESSO formato testuale dell'import (§11.1); con `file` lo scrive anche nei Download, come la chat (#977).
  on(MSG.DECKS_EXPORT, async (msg, sender, origin) => {
    try {
      const deck = await Store.get(String(msg?.id || ''));
      if (!deck) return { ok: false, error: 'not_found' };
      const foto = await Esporta.fotografa(deck);
      const base = { ok: true, text: foto.testo, avvisi: Esporta.avvisi(foto) };
      if (!msg?.file) return base;
      if (!daFilo(origin, sender)) return { ok: false, error: 'forbidden' };
      try { return { ...base, file: await Esporta.salva(foto, ctx.winOf ? ctx.winOf(sender) : null) }; } catch (e) {
        return { ok: false, error: 'file', frase: `Non ho salvato il file: ${Esporta.perche(e)}` };
      }
    } catch (e) {
      return { ok: false, error: e?.message || 'export fallito' };
    }
  });
};
