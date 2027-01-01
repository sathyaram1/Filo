Setup e allineamento, ogni riga in una chiamata sua e scritta così (senza `&&`, `cd` o `-C` aggiunti). Il setup finisce
prima di chiedere il biglietto:

```bash
ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci --prefer-offline --no-audit --no-fund && node ./scripts/ensure-electron.mjs
apt-get install -y scrot
node scripts/dispatch.mjs --rimetti-lockfile
git fetch origin main
git rebase origin/main
```

Senza `scrot` si prosegue: le schermate le compone Electron. Se un'altra cade per la rete riprovala una volta; se non riesce
chiudi il giro: un conflitto su un clone fresco non si rattoppa.
