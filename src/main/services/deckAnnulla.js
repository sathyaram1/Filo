// Annulla e Rifai sui mazzi (#977): una regola sola per il tasto sotto la risposta, Ctrl/Cmd+Z e «annulla» scritto in chat.
// Le modifiche stanno nel registro di deckStore.js; dopo un riavvio, nelle risposte salvate della chat.
'use strict';

const g = () => globalThis;
const Mod = () => g().SN_DECK_MODIFICHE;

const NIENTE = { annulla: 'Non c\'è niente da annullare in questo mazzo.', rifai: 'Non c\'è niente da rifare in questo mazzo.' };

/** Le modifiche note di un mazzo, dalla più recente: il registro, e prima di lui quelle che la chat ha salvato. */
async function elenco(deckId) {
  const vive = g().SN_DECK_STORE.modifiche(deckId).reverse();
  const viste = new Set(vive.map((m) => m.id));
  const salvate = (await g().SN_DECK_CHATS_SVC.get(deckId))
    .filter((m) => m.modifica && !viste.has(m.modifica.id)).map((m) => m.modifica).reverse();
  return [...vive, ...salvate];
}

async function trova(deckId, id, verso) {
  const tutte = await elenco(deckId);
  if (id) return tutte.find((m) => m.id === id) || null;
  if (verso !== 'rifai') return tutte.find((m) => !m.annullata) || null;
  // Si rifà l'ultima annullata, finché dopo non è stato fatto altro.
  const ultima = Math.max(0, ...tutte.map((m) => m.nata || 0));
  return tutte.filter((m) => m.annullata && (m.tolta || 0) > ultima).sort((a, b) => b.tolta - a.tolta)[0] || null;
}

// La copia di un mazzo si annulla togliendola, se nessuno l'ha ancora usata.
async function copiaUsata(p) {
  const d = await g().SN_DECK_STORE.get(p.deckId);
  return !!d && (d.versione !== p.creato.versione || (await g().SN_DECK_CHATS_SVC.get(p.deckId)).length > 0);
}

/**
 * `{ deckId, id?, verso: 'annulla'|'rifai' }`. Senza `id` l'ultima. Torna { ok, id, annullata, decks, frasi } oppure
 * { ok: false, frase } col motivo.
 */
async function esegui({ deckId, id = '', verso = 'annulla' }) {
  const rifai = verso === 'rifai';
  const m = await trova(deckId, id, verso);
  if (!m || !!m.annullata !== rifai) return { ok: false, frase: NIENTE[verso] || NIENTE.annulla };
  const Store = g().SN_DECK_STORE;
  for (const p of m.parti) {
    if (p.creato && !rifai && await copiaUsata(p)) return { ok: false, frase: `«${p.creato.nome}» intanto è stato usato: se non ti serve più, eliminalo dal suo menu.` };
  }
  let fatto = false;
  const r = await Store.cambia((mondo) => {
    for (const p of m.parti) {
      const d = mondo.get(p.deckId);
      if (p.creato) {
        if (rifai && !d) { mondo.set(p.deckId, p.creato); fatto = true; }
        if (!rifai && d) { mondo.delete(p.deckId); fatto = true; }
        continue;
      }
      if (!d) continue;
      const next = Mod().applica(d, p.diff, verso);
      if (next !== d) { mondo.set(p.deckId, next); fatto = true; }
    }
  }, { registra: false });
  if (!fatto) return { ok: false, frase: rifai ? 'Non c\'è più niente da rifare: il mazzo è già così.' : 'Non c\'è più niente da annullare: quelle carte sono già cambiate di nuovo.' };
  const viva = Store.modifiche(deckId).find((x) => x.id === m.id);
  if (viva) Store.segna(viva, !rifai);
  // Il tasto sotto la risposta segue, qualunque sia la strada dell'annullo.
  for (const d of new Set([deckId, ...m.parti.map((p) => p.deckId)])) {
    await g().SN_DECK_CHATS_SVC.edit(d, { op: 'annullata', id: m.id, annullata: !rifai }).catch(() => {});
  }
  const decks = Object.fromEntries(r.cambiati.map((c) => [c.deck.id, c.deck]));
  const frasi = [];
  const ids = r.cambiati.flatMap((c) => [c.deck.commander, ...c.deck.carte.map((x) => x.scryfall_id), ...(c.prima ? c.prima.carte.map((x) => x.scryfall_id) : [])]).filter(Boolean);
  const carte = ids.length ? await g().SN_SCRYFALL.cards([...new Set(ids)], { cacheOnly: true }).catch(() => ({})) : {};
  const nome = (x) => (carte[x] && carte[x].name ? `[[${carte[x].name}]]` : 'una carta');
  for (const c of r.cambiati) {
    const diff = c.prima && Mod().differenza(c.prima, c.deck);
    if (diff) frasi.push(...Mod().descrivi(diff, nome).map((f) => (c.deck.id === deckId ? f : `In «${c.deck.nome}»: ${f}`)));
  }
  for (const p of m.parti) if (p.creato) frasi.push(rifai ? `Rifatta la copia «${p.creato.nome}».` : `Tolta la copia «${p.creato.nome}».`);
  return { ok: true, id: m.id, annullata: !rifai, decks, frasi };
}

module.exports = { esegui, elenco, trova, NIENTE };
