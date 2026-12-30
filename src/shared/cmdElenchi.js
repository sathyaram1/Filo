// Parte di cmdClassify.js (#3782): i file che una lettura apre perché li nomina un'opzione (`date -f`, `wc --files0-from`,
// `du -X`, `tree --infofile`): le loro righe finiscono stampate, quindi si misurano come quelli di cat.
// Si registra su SN_CMD_PARTI dopo cmdRete.js, da cui prende chi legge le opzioni.
(function (global) {
  'use strict';
  const P = global.SN_CMD_PARTI;
  const { leggiOpzioni, forsePowerShell } = P;
  const lista = (s) => s.split(/\s+/).filter(Boolean);

  // `corte`: `f=file` è la forma corta di --file, una lettera da sola non ha una forma lunga. `valore` e `senza` sono
  // tutte le opzioni del programma, `apre` quelle il cui valore è un file che si legge riga per riga. Il resto del gruppo
  // dopo una lettera di `attaccate` è il suo valore, che può mancare (`date -Is`).
  function tabella({ corte = '', valore = '', senza = '', apre = '', attaccate = '' }) {
    const mappa = new Map();
    const conValore = new Set(lista(valore));
    const nude = new Set(lista(senza));
    for (const x of lista(corte)) {
      const prende = x.endsWith(':');
      const [lettera, lunga] = x.replace(/:$/, '').split('=');
      // Il trattino davanti: un nome di una lettera non deve combaciare con una lunga accorciata.
      const nome = lunga || `-${lettera}`;
      mappa.set(lettera, nome);
      if (!lunga) (prende ? conValore : nude).add(nome);
    }
    return { corte: mappa, valore: conValore, senza: nude, apre: new Set(lista(apre)), attaccate: new Set(attaccate) };
  }
  const SOMME = tabella({
    corte: 'b=binary c=check t=text w=warn z=zero a=algorithm l=length', valore: 'algorithm length',
    senza: 'binary check text warn zero tag quiet status strict ignore-missing untagged base64 raw debug help version',
  });
  const TABELLE = {
    date: tabella({
      corte: 'd=date f=file r=reference s=set R=rfc-email u=utc I j n v: z: V', valore: 'date file reference set rfc-3339',
      senza: 'rfc-email rfc-822 rfc-2822 utc universal uct iso-8601 debug resolution help version', apre: 'file', attaccate: 'I',
    }),
    file: tabella({
      corte: `f=files-from m=magic-file e=exclude F=separator P=parameter b=brief c=checking-printout C=compile d=debug E h=no-dereference
        i=mime I k=keep-going l=list L=dereference n=no-buffer N=no-pad 0=print0 p=preserve-date r=raw s=special-files
        S=no-sandbox v=version z=uncompress Z=uncompress-noreport`,
      valore: 'files-from magic-file exclude exclude-quiet separator parameter',
      senza: `brief checking-printout compile debug no-dereference mime mime-type mime-encoding extension apple keep-going list
        dereference no-buffer no-pad print0 preserve-date raw special-files no-sandbox version uncompress uncompress-noreport help`,
      apre: 'files-from magic-file',
    }),
    wc: tabella({ corte: 'c=bytes m=chars l=lines w=words L=max-line-length', valore: 'files0-from total', senza: 'bytes chars lines words max-line-length debug help version', apre: 'files0-from' }),
    du: tabella({
      corte: `X=exclude-from B=block-size d=max-depth t=threshold I: 0=null a=all A=apparent-size b=bytes c=total D=dereference-args
        g h=human-readable H k l=count-links L=dereference m n P=no-dereference r s=summarize S=separate-dirs x=one-file-system`,
      valore: 'files0-from exclude-from exclude block-size max-depth threshold time-style',
      senza: `null all apparent-size bytes total dereference-args human-readable count-links dereference no-dereference summarize
        separate-dirs one-file-system inodes si time help version`,
      apre: 'files0-from exclude-from',
    }),
    tree: tabella({
      corte: 'L: P: I: H: T: o: a d l f x J X S n C A N q Q p u g s h D F i v t c U r R 0',
      valore: 'filelimit charset sort timefmt hintro houtro infofile gitfile output scheme authority compress',
      senza: `noreport dirsfirst filesfirst inodes device si du prune matchdirs metafirst ignore-case gitignore info nolinks hyperlink
        opt-toggle fflinks fromfile fromtabfile help version acl selinux`,
      apre: 'hintro houtro infofile gitfile',
    }),
    md5sum: SOMME, sha1sum: SOMME, sha256sum: SOMME, cksum: SOMME,
  };
  // Dopo queste gli operandi non sono da misurare per nome: sono gli elenchi stessi.
  const OPERANDI_SONO_ELENCHI = new Set(['fromfile', 'fromtabfile', 'check']);

  // { file: i file che l'opzione fa leggere, ignoto: un'opzione non dichiarata porta un valore che può essere un file };
  // null per un programma senza tabella, o dove il nome è di un altro (`date` in PowerShell è Get-Date, `tree` di cmd).
  function daElenco(prog, testi, c) {
    const tab = TABELLE[prog];
    if (!tab || (c.win && prog === 'date' && forsePowerShell(c))) return null;
    // Sul Mac `date -f` è il formato da leggere, non un file.
    const suoi = prog === 'date' && c.maiuscole && !c.win ? testi.map((t) => (t === '-f' ? '-d' : t)) : testi;
    const { opzioni, operandi, ignota } = leggiOpzioni(tab, suoi);
    const file = opzioni.filter((o) => tab.apre.has(o.nome) && o.valore && o.valore !== '-').map((o) => o.valore);
    if (opzioni.some((o) => OPERANDI_SONO_ELENCHI.has(o.nome))) file.push(...operandi.filter((x) => x !== '-'));
    // Il file delle firme può essere un elenco, separato dai due punti (`-m a:b`).
    const aperti = prog === 'file' && !c.win ? file.flatMap((f) => f.split(':').filter(Boolean)) : file;
    return { file: aperti, ignoto: ignota && (operandi.length > 0 || suoi.some((t) => /^--[^=]+=./.test(t))) };
  }

  Object.assign(P, { daElenco });
})(typeof globalThis !== 'undefined' ? globalThis : self);
