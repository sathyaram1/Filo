// Chiamate a GitHub e un commit fatto dalle sue API, senza git e senza un token lasciato sul disco. Lo usa chi lavora
// dentro Actions (scripts/release-librerie.mjs).

const pausa = (ms) => new Promise((r) => { setTimeout(r, ms); });

/** Una richiesta ritentata quando il servizio inciampa. → Response (anche 4xx: decide chi chiama). */
export async function chiedi(url, opzioni = {}, { tentativi = 4, attesa = 5000, prendi = fetch } = {}) {
  for (let i = 1; ; i += 1) {
    let r = null;
    let errore = null;
    try { r = await prendi(url, { signal: AbortSignal.timeout(120_000), ...opzioni }); } catch (e) { errore = e; }
    if (r && r.status < 500 && r.status !== 429) return r;
    if (i >= tentativi) { if (r) return r; throw new Error(`${new URL(url).host} non risponde: ${errore?.message || errore}`); }
    await pausa(attesa * i);
  }
}

/** gh(metodo, percorso sotto il repo, corpo) → JSON, o null col 404. Ogni altro rifiuto è un errore col suo testo. */
export function github({ token, repo }) {
  return async (metodo, percorso, corpo) => {
    const r = await chiedi(`https://api.github.com/repos/${repo}${percorso}`, {
      method: metodo,
      headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    if (r.status === 404) return null;
    const testo = await r.text();
    if (!r.ok) throw new Error(`GitHub ${metodo} ${percorso}: ${r.status} ${testo.slice(0, 300)}`);
    return testo ? JSON.parse(testo) : {};
  };
}

/**
 * Un commit coi file dati (percorso → Buffer) sopra `genitore` (null: un ramo nuovo che nasce vuoto), e `ramo` portato lì.
 * → sha del commit.
 */
export async function commitSuRamo(gh, { ramo, genitore, file, messaggio }) {
  const base = genitore ? (await gh('GET', `/git/commits/${genitore}`)).tree.sha : undefined;
  const tree = [];
  for (const [path, dati] of Object.entries(file)) {
    const blob = await gh('POST', '/git/blobs', { content: dati.toString('base64'), encoding: 'base64' });
    tree.push({ path, mode: '100644', type: 'blob', sha: blob.sha });
  }
  const albero = await gh('POST', '/git/trees', { base_tree: base, tree });
  const { sha } = await gh('POST', '/git/commits', { message: messaggio, tree: albero.sha, parents: genitore ? [genitore] : [] });
  if (await gh('GET', `/git/ref/heads/${ramo}`)) await gh('PATCH', `/git/refs/heads/${ramo}`, { sha, force: true });
  else await gh('POST', '/git/refs', { ref: `refs/heads/${ramo}`, sha });
  return sha;
}
