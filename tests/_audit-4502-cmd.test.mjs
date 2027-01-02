import { test } from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
globalThis.self = globalThis;
for (const f of ['constants.js', 'contenutoEsterno.js', 'capabilities.js', 'themeTokens.js', 'cmdClassify.js', 'zoomPagina.js',
  'urlNav.js', 'autonomia.js', 'preferences.js', 'actionLevels.js', 'guardiano.js', 'agirePagina.js']) require(join(ROOT, 'src', 'shared', f));
const A = globalThis.SN_AUTONOMIA;
const AL = globalThis.SN_ACTION_LEVELS;
const Guardiano = require(join(ROOT, 'src', 'main', 'services', 'guardiano.js'));
const { guarda } = require(join(ROOT, 'src', 'main', 'services', 'azioniGuardate.js'));
const LINUX = { cwd: '/home/mario', home: '/home/mario', win: false, shell: 'sh' };
const WIN = { cwd: 'C:\\Users\\Mario', home: 'C:\\Users\\Mario', win: true, maiuscole: true, shell: 'powershell' };

async function prova(c, p, livello, ign) {
  let chiesto = false;
  Guardiano.giudica = async () => ({ esito: 'passa', motivo: '' });
  Guardiano.ignota = async () => { chiesto = true; return ign ? { costo: ign, paga: false, motivo: 'M' } : null; };
  const action = { type: 'ESEGUI_COMANDO', comando: c, _perimetro: p };
  const ing = AL.ingressi(action, {});
  const decidi = (i) => A.decide({ costo: i.costo, consenso: i.consenso, origine: 'chat', livello, guardato: false });
  const r = await guarda(action, { ing, decidi, origine: 'chat', posto: {}, domanda: 'x', ricordo: false });
  return `${ing.costo} ${r.fermo ? 'fermo' : r.decisione.risposta + (r.decisione.digita ? '!' : '')}${chiesto ? ' G' : ''}`;
}
const L = [
  'docker system prune -a --volumes -f', 'docker system df', 'docker ps', 'docker ps -a', 'docker images', 'docker history --no-trunc img', 'docker volume ls', 'docker logs web', 'docker inspect web',
  'docker compose ps', 'docker compose up -d', 'docker compose down -v', 'docker volume rm dati', 'docker rm -f db', 'docker rmi img', 'docker builder prune -f', 'docker exec db psql -c "drop database prova"',
  'docker exec db ls', 'docker run --rm -v /:/host alpine rm -rf /host', 'podman system prune -a --volumes -f', 'kubectl delete ns prod', 'kubectl get pods',
  'psql -c "drop database prova"', 'sqlite3 a.db "drop table x"', 'mysql -e "drop database x"', 'redis-cli flushall', 'mongosh --eval "db.dropDatabase()"',
  'mkdir nuova', 'touch a.txt', 'git add .', 'git commit -m "x"', 'git status', 'git push', 'git push --force', 'git reset --hard', 'git clean -fdx', 'git checkout .', 'git stash drop', 'git branch -D x',
  'npm install', 'npm install express', 'npm run build', 'npm test', 'npm publish', 'node script.js', 'node -e "x"', 'python3 a.py', 'python3 -c "import shutil"', 'make', 'make clean', 'cargo build',
  'bash script.sh', 'sh -c "mioscript"', 'sh -c "rm -rf x"', 'ssh host "rm -rf /"', 'xargs rm', 'find . -delete', 'find . -exec mioscript {} \\;', 'env mioscript', 'timeout 5 mioscript', 'nohup mioscript &', 'watch mioscript', 'parallel mioscript ::: a',
  'aws s3 rb s3://x --force', 'terraform destroy -auto-approve', 'gh repo delete x --yes', 'heroku apps:destroy x', 'stripe charges create', 'firebase deploy', 'fly apps destroy x', 'gcloud projects delete x',
  'rm a.txt', 'rm -rf x', 'shred a', 'dd if=/dev/zero of=/dev/sda', 'mkfs.ext4 /dev/sda1', 'sudo ls', 'ufw disable', 'crontab -r', 'chmod 777 x', 'ls', 'cat a.txt', 'df -h', 'du -sh *', 'ffmpeg -i a.mp4 b.mp3', 'convert a.png b.jpg', 'tar xf a.tar', 'unzip a.zip', 'zip a.zip a',
  'brew install ffmpeg', 'pip install requests', 'npx create-react-app x', 'npx sconosciuto', 'uvx x', 'mioscript', './mioscript', 'mioscript; docker system prune -a --volumes -f', 'docker ps; mioscript', 'ls | mioscript', 'echo $(mioscript)', 'psql -c "select 1"', 'git -c alias.x="!mioscript" x', 'git gc', 'rclone purge remote:x', 'rsync -a --delete a/ b/', 'systemctl stop nginx', 'kill 123', 'pkill node', 'open https://x.it', 'xdg-open a.pdf', 'code .',
];
const W = ['docker system prune -a --volumes -f', 'docker ps', 'Remove-Item -Recurse x', 'New-Item x', 'mkdir nuova', 'Clear-RecycleBin -Force', 'Get-ChildItem', 'mioprog.exe', 'cmd /c mioprog', 'powershell -Command "mioprog"', 'winget install Gyan.FFmpeg', 'Stop-Process -Name x', 'Set-MpPreference -DisableRealtimeMonitoring $true', 'Invoke-Sqlcmd -Query "drop database x"', 'sqlcmd -Q "drop database x"', 'docker exec db psql -c "drop database x"', 'wsl rm -rf x', 'wsl docker system prune -a', 'vssadmin delete shadows /all', 'Start-Process mioprog', '& "C:\\Program Files\\X\\x.exe" /purge', 'reg delete HKCU\\X /f', 'format D:', 'choco install x'];
test('cmd', async () => {
  for (const [nome, l, p] of [['LINUX', L, LINUX], ['WIN', W, WIN]]) for (const c of l) {
    try {
      console.log(`${nome} | ${c} | N/due ${await prova(c, p, 'default', 2)} | N/muto ${await prova(c, p, 'default', null)} | A/quattro ${await prova(c, p, 'automatico', 4)} | A/muto ${await prova(c, p, 'automatico', null)} | P/due ${await prova(c, p, 'conservativo', 2)}`);
    } catch (e) { console.log(`${nome} | ${c} | ERR ${e.message}`); }
  }
});
