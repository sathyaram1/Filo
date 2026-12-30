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
  const parti = r.cambiati.filter((c) => c.prima).map((c) => ({ deckId: c.deck.id, diff: Mod().differenza(c.prima, c.deck), nome: c.deck.nome })).filter((p) => p.diff);
  const [cosa] = await racconta([{ parti }], deckId);
  const copie = m.parti.filter((p) => p.creato).map((p) => `${rifai ? 'Rifatta' : 'Tolta'} la copia «${p.creato.nome}».`);
  return { ok: true, id: m.id, annullata: !rifai, decks, frase: [rifai ? 'Rifatto.' : 'Annullato.', cosa, ...copie].filter(Boolean).join(' ') };
}

/** Cosa ha fatto ogni modifica, a parole. Le carte coi nomi marcati [[…]] come in ogni risposta della chat. */
async function racconta(modifiche, deckId) {
  const ids = new Set();
  for (const m of modifiche) for (const p of m.parti) {
    if (!p.diff) continue;
    for (const c of p.diff.carte) ids.add(c.id);
    const cmd = p.diff.campi.commander;
    if (cmd && cmd.dopo.commander) ids.add(cmd.dopo.commander);
  }
  const carte = ids.size ? await g().SN_SCRYFALL.cards([...ids], { cacheOnly: true }).catch(() => ({})) : {};
  const nome = (x) => (carte[x] && carte[x].name ? `[[${carte[x].name}]]` : 'una carta');
  const nomi = new Map((await g().SN_DECK_STORE.list()).map((d) => [d.id, d.nome]));
  return modifiche.map((m) => m.parti.flatMap((p) => (p.creato ? [`Fatta la copia «${p.creato.nome}».`]
    : Mod().descrivi(p.diff, nome).map((f) => (p.deckId === deckId ? f : `In «${nomi.get(p.deckId) || 'un altro mazzo'}»: ${f}`)))).join(' '));
}

module.exports = { esegui, elenco, trova, NIENTE };
