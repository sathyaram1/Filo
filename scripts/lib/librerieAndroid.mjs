// Gli avvisi di sicurezza sulle librerie dell'app Android (#4394). Qui si guardano soltanto: aggiornarne una vuol dire
// rifare le impronte, diciotto minuti da un deposito che rifiuta metà delle richieste. Prove: tests/unit/librerie.test.mjs.

const INSIEME = 50;

/**
 * Le librerie, strumenti di costruzione compresi, di cui Gradle scarica il codice: [[gruppo, 'gruppo:nome@versione']]. Di
 * alcune (okhttp, room) il codice sta in `okhttp-android`, ma gli avvisi nominano `okhttp`: valgono tutte e due. PURA.
 */
function componenti(impronte) {
  const tutti = [...impronte.matchAll(/<component group="([^"]+)" name="([^"]+)" version="([^"]+)">([\s\S]*?)<\/component>/g)]
    .map(([, gruppo, nome, versione, dentro]) => ({ gruppo, nome, versione, codice: /<artifact name="[^"]+\.[ja]ar"/.test(dentro) }));
  return tutti.filter((c) => c.codice || tutti.some((x) => x.codice && x.gruppo === c.gruppo && x.versione === c.versione && x.nome.startsWith(`${c.nome}-`)))
    .map((c) => [c.gruppo, `${c.gruppo}:${c.nome}@${c.versione}`]);
}

/** La risposta non dice quale delle chieste è toccata: si dimezza finché ne resta una. → [[gruppo, chi, id]] */
async function toccate(chieste, leggi) {
  const affects = encodeURIComponent(chieste.map(([, chi]) => chi).join(','));
  const trovati = await leggi(`https://api.github.com/advisories?ecosystem=maven&per_page=100&affects=${affects}`);
  if (!trovati.length) return [];
  if (chieste.length === 1) return trovati.map((a) => [...chieste[0], String(a.ghsa_id)]);
  const mezzo = Math.ceil(chieste.length / 2);
  return [...await toccate(chieste.slice(0, mezzo), leggi), ...await toccate(chieste.slice(mezzo), leggi)];
}

/** Una voce per gruppo, perché le librerie di un gruppo si aggiornano insieme: la forma di `fuori` in librerie.mjs. */
export async function avvisiAndroid(impronte, leggi, accettati = []) {
  const tutte = componenti(impronte);
  if (!tutte.length) throw new Error('nessuna libreria nelle impronte di Android');
  const gruppi = new Map();
  for (let i = 0; i < tutte.length; i += INSIEME) {
    for (const [gruppo, chi, id] of await toccate(tutte.slice(i, i + INSIEME), leggi)) {
      if (accettati.includes(id)) continue;
      const g = gruppi.get(gruppo) || { nome: gruppo, tipo: 'android', esito: 'android', prima: [], avvisi: [] };
      gruppi.set(gruppo, { ...g, prima: [...new Set([...g.prima, chi])], avvisi: [...new Set([...g.avvisi, id])] });
    }
  }
  return [...gruppi.values()];
}
