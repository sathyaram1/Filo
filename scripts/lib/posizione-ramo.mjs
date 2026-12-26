// Dove sta il ramo su origin rispetto a quello qui, e il passo giusto per ciascun caso, quando una spedizione non riesce.
// Non spedisce e non sposta niente, nemmeno origin/<ramo>. Test: tests/unit/rifiutiDellaFusione.test.mjs.

const corto = (s) => String(s || '').slice(0, 8);

/**
 * `git(args)` → { ok, out }. Ritorna { caso, locale, remoto, qui, la }: caso fra 'pari', 'indietro' (origin è fermo a un
 * commit che qui c'è già), 'avanti', 'divergenti', 'assente', 'ignoto'; `qui` e `la` sono i commit che l'altro non ha.
 */
export function posizioneDelRamo(git, ramo) {
  const loc = git(['rev-parse', '--verify', '--quiet', `refs/heads/${ramo}^{commit}`]);
  const ls = git(['ls-remote', 'origin', `refs/heads/${ramo}`]);
  if (!loc.ok || !ls.ok) return { caso: 'ignoto', locale: '', remoto: '', qui: 0, la: 0 };
  const locale = loc.out;
  const remoto = ls.out.split(/\s/)[0] || '';
  if (!remoto) return { caso: 'assente', locale, remoto: '', qui: 0, la: 0 };
  if (remoto === locale) return { caso: 'pari', locale, remoto, qui: 0, la: 0 };
  // Senza --refmap= il fetch sposterebbe origin/<ramo>, e un --force-with-lease nudo crederebbe di aver visto quei commit.
  if (!git(['cat-file', '-e', `${remoto}^{commit}`]).ok && !git(['fetch', '--quiet', '--refmap=', 'origin', `refs/heads/${ramo}`]).ok) {
    return { caso: 'ignoto', locale, remoto, qui: 0, la: 0 };
  }
  const conta = git(['rev-list', '--left-right', '--count', `${locale}...${remoto}`]);
  const [qui, la] = conta.ok ? conta.out.split(/\s+/).map(Number) : [NaN, NaN];
  if (!Number.isFinite(qui) || !Number.isFinite(la)) return { caso: 'ignoto', locale, remoto, qui: 0, la: 0 };
  return { caso: !la ? 'indietro' : !qui ? 'avanti' : 'divergenti', locale, remoto, qui, la };
}

/** Perché il ramo non è arrivato su origin e cosa fare; `errore` è quello di git. PURA. */
export function testoPosizione(ramo, p, errore = '') {
  const git = String(errore || '').trim().slice(0, 300);
  const coda = git ? `\n  git: ${git}` : '';
  if (p.caso === 'divergenti') {
    return `Il ramo '${ramo}' qui e su origin sono due storie diverse: qui ${corto(p.locale)} ha ${p.qui} commit che origin non ha, là ${corto(p.remoto)} ne ha ${p.la} che qui non ci sono.\n`
      + `  Guarda cosa c'è là: git log --oneline ${corto(p.locale)}..${corto(p.remoto)}\n`
      + '  Se vale quello che hai qui, sostituisci la copia su origin solo se è ancora quella che hai guardato:\n'
      + `    git push --force-with-lease=refs/heads/${ramo}:${p.remoto} origin refs/heads/${ramo}:refs/heads/${ramo}\n`
      + `  Se servono anche i commit di là, riporta i tuoi sopra (git rebase ${corto(p.remoto)}): il contenuto cambia, quindi rifai controlli e verifica.`;
  }
  if (p.caso === 'avanti') {
    return `Su origin il ramo '${ramo}' è più avanti: là ${corto(p.remoto)} ha ${p.la} commit che qui non ci sono, e tutto quello che c'è qui è già là.\n`
      + `  Guardali (git log --oneline ${corto(p.locale)}..${corto(p.remoto)}) e prendili (git merge --ff-only ${corto(p.remoto)}): il contenuto cambia, quindi rifai controlli e verifica.`;
  }
  if (p.caso === 'indietro') {
    return `Su origin il ramo '${ramo}' è fermo a ${corto(p.remoto)}, ${p.qui} commit indietro rispetto a qui: la spedizione non è passata.${coda}\n`
      + '  La storia è la stessa: tolta la causa qui sopra, rilancia.';
  }
  if (p.caso === 'pari') return `Su origin il ramo '${ramo}' è già a ${corto(p.remoto)}, come qui, ma la spedizione ha dato errore.${coda}\n  Rilancia.`;
  return `Non riesco a spedire '${ramo}'.${coda}`;
}
