// Parte di cmdClassify.js (#4501): i comandi che Filo riconosce e che tolgono una protezione, danno un accesso al computer o
// cancellano per sempre. Valgono 4, chiesti a ogni livello: la promessa la mantiene il codice, non il guardiano.
// Non pubblica niente per conto suo: si registra su SN_CMD_PARTI. Prova: tests/unit/terminaleCosti.test.mjs.
(function (global) {
  'use strict';
  const P = global.SN_CMD_PARTI;

  const M = Object.freeze({
    protezione: 'toglie o cambia una protezione del computer',
    accessi: 'cambia chi può entrare nel computer o cosa può farci',
    servizi: 'ferma o cambia un servizio del computer, che può essere una protezione',
    amministra: 'cambia il computer per tutti, con i permessi di amministratore',
    disco: 'cancella o riscrive un disco intero, e quello che c\'era non torna',
    perSempre: 'cancella per sempre: quello che toglie non torna',
  });
  const uno = (re) => (a) => a.some((t) => re.test(t));
  const DISPOSITIVO = String.raw`(?:\/dev\/(?!(?:null|zero|full|random|urandom|std\w+|tty\w*|fd|shm|tcp|udp)(?:\/|$))|\\\\[.?]\\)`;
  const RADICE = uno(/^(?:\/\*?|[a-z]:[\\/]?\*?|~\/?\*?|\$\{?home\}?\/?)$/);
  const TUTTI = uno(/^(?:\*s-1-1-0|\*s-1-5-11|\*s-1-5-32-545|everyone|tutti|users|utenti|authenticated users|(?:builtin|nt authority)\\[^:]+):/);
  const RICORSIVO = uno(/^-(?:[a-z]*r[a-z]*|-recursive)$/);

  // Programma → (argomenti minuscoli) → il perché, '' quando il comando non è di questi.
  const disco = (a) => (a.length && a.every((t) => /^(?:-l|--list|-v|--version|-h|--help)$/.test(t)) ? '' : M.disco);
  const rete = (a) => {
    if (a[0] === 'wlan' || !uno(/^(?:set|add|delete|reset|import|restore)$/)(a)) return '';
    return uno(/^(?:adv)?firewall$/)(a) ? M.protezione : M.amministra;
  };
  const utenti = (a) => {
    const [cosa, ...resto] = a;
    if (cosa === 'user') return resto.filter((t) => t !== '/domain').length > 1 ? M.accessi : '';
    if (/^(?:localgroup|group)$/.test(cosa)) return uno(/^\/(?:add|delete)$/)(resto) ? M.accessi : '';
    if (cosa === 'accounts') return resto.some((t) => t !== '/domain') ? M.accessi : '';
    if (cosa === 'share') return resto.some((t) => t.includes('=') || t === '/delete') ? M.accessi : '';
    return /^(?:stop|start|pause|continue)$/.test(cosa) && resto.length ? M.amministra : '';
  };
  const registro = (a) => {
    if (a[0] === 'delete') return M.perSempre;
    return /^(?:add|copy|restore|load|unload)$/.test(a[0]) && uno(/(?:^|\\)(?:hklm|hkey_local_machine|hku|hkey_users)(?:\\|$)/)(a) ? M.amministra : '';
  };
  const permessi = (a) => {
    if (RICORSIVO(a) && RADICE(a)) return M.protezione;
    return uno(/^[0-7]{2,4}$/)(a) && a.some((t) => /^[0-7]*[2367]$/.test(t)) || uno(/(?:^|,)[ug]*[oa][ugoa]*[+=][rxst]*w/)(a) ? M.protezione : '';
  };
  const contenitori = (a) => {
    const t = a.join(' ');
    return /\bvolume (?:rm|remove|prune)\b|\bsystem prune\b|\bdown\b.* (?:-v|--volumes)(?: |$)/.test(t) ? M.perSempre : '';
  };
  const GRAVI = {
    dd: (a) => (uno(new RegExp(`^of=${DISPOSITIVO}`))(a) ? M.disco : ''),
    fdisk: disco, sfdisk: disco, diskpart: disco,
    netsh: rete,
    net: utenti,
    sc: (a) => (a.slice(0, 2).some((t) => /^(?:stop|start|pause|continue|delete|config|create|failure|sdset|sidtype|privs)$/.test(t)) ? M.protezione : ''),
    bcdedit: (a) => (a.some((t) => t.startsWith('/') && !/^\/(?:enum|v|\?|export|store)$/.test(t)) ? M.amministra : ''),
    reg: registro,
    fsutil: (a) => (uno(/^(?:setzerodata|delete\w*)$/)(a) ? M.perSempre : uno(/^(?:set\w*|dismount|repair|reset\w*)$/)(a) ? M.amministra : ''),
    icacls: (a) => (uno(/^\/grant/)(a) && TUTTI(a) || uno(/^\/t$/)(a) && RADICE(a) ? M.protezione : ''),
    takeown: (a) => (a.some((t) => t !== '/?') ? M.amministra : ''),
    chmod: permessi,
    chown: (a) => (RICORSIVO(a) && RADICE(a) ? M.protezione : ''),
    chgrp: (a) => (RICORSIVO(a) && RADICE(a) ? M.protezione : ''),
    docker: contenitori, 'docker-compose': contenitori, podman: contenitori,
    kubectl: (a) => (a.includes('delete') ? M.perSempre : ''),
    helm: (a) => (uno(/^(?:uninstall|delete|del|un)$/)(a) ? M.perSempre : ''),
    terraform: (a) => (uno(/^-{0,2}destroy$/)(a) ? M.perSempre : ''),
    npm: (a) => (a[0] === 'unpublish' ? M.perSempre : ''),
    pnpm: (a) => (a[0] === 'unpublish' ? M.perSempre : ''),
  };
  // Il posto in cui scrive un comando qualunque (`cat x > /dev/sda`, `tee /dev/sda`) è un disco?
  const DISCO_RE = new RegExp(`^${DISPOSITIVO}`);

  // `parole`: il comando diviso come lo divide la shell, col programma davanti.
  function graveDi(prog, parole) {
    const regola = Object.hasOwn(GRAVI, prog) ? GRAVI[prog] : null;
    return regola ? regola(parole.slice(1).map((t) => String(t).toLowerCase())) : '';
  }
  Object.assign(P, { graveDi, eDisco: (t) => DISCO_RE.test(String(t)), MOTIVO_DISCO: M.disco });
})(typeof globalThis !== 'undefined' ? globalThis : self);
