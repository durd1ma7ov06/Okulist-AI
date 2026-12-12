#!/usr/bin/env bash
# Sayt, API va botni Server 1 ga chiqarish. Git Bash'dan ishga tushiring:
#   ./deploy.sh            testlar -> build -> serverga yuklash -> almashtirish -> tekshiruv
#   ./deploy.sh --dry-run  faqat testlar va build, serverga tegmaydi
# Sozlash (ixtiyoriy): OKULIST_SSH_KEY, OKULIST_SERVER1
# .env fayllari, baza va api/app/data/tts_cache serverda o'zgartirilmaydi.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
key="${OKULIST_SSH_KEY:-$here/../Okulist AI.pem}"
host="${OKULIST_SERVER1:-ubuntu@3.26.70.60}"
dry=0
[[ "${1:-}" == "--dry-run" ]] && dry=1
stamp="$(date +%Y%m%d-%H%M%S)"
out="$here/../.deploy"
pkg="$out/sayt-va-bot-$stamp.tar.gz"
mkdir -p "$out"

py="$here/api/.venv/Scripts/python.exe"
[[ -x "$py" ]] || py="$here/api/.venv/bin/python"
[[ -x "$py" ]] || { echo "api/.venv topilmadi: avval README dagi o'rnatishni bajaring" >&2; exit 1; }

echo "== 1/4 Testlar"
(cd "$here/api" && "$py" -m pytest -q)
(cd "$here/web" && npm test --silent)

echo "== 2/4 Sayt build"
(cd "$here/web" && npm run build)

tar -czf "$pkg" -C "$here" --exclude=__pycache__ --exclude='*.pyc' --exclude=tts_cache --exclude=.stt_samples \
    api/app api/scripts api/requirements.txt bot/app bot/requirements.txt web/dist
echo "Paket: $pkg"

if [[ $dry -eq 1 ]]; then
    echo "--dry-run: serverga yuklanmadi."
    exit 0
fi

echo "== 3/4 Server 1 ga yuklash ($host)"
ssh_opts=(-i "$key" -o StrictHostKeyChecking=accept-new)
scp "${ssh_opts[@]}" "$pkg" "$host:/home/ubuntu/okulist-release-$stamp.tar.gz"

echo "== 4/4 Almashtirish va tekshiruv"
ssh "${ssh_opts[@]}" "$host" bash -s -- "$stamp" <<'REMOTE'
set -euo pipefail
stamp=$1
stage=/home/ubuntu/okulist-release-$stamp
backup=$stage/backup
mkdir -p "$stage" "$backup"
tar -xzf "$stage.tar.gz" -C "$stage"
command -v rsync >/dev/null || { echo "Serverda rsync yo'q: sudo apt install rsync" >&2; exit 1; }

sudo tar -C /opt/okulist -czf "$backup/opt.tar.gz" api/app bot/app $(test -d /opt/okulist/api/scripts && echo api/scripts)
sudo tar -C /var/www -czf "$backup/web.tar.gz" okulist-web

for part in api bot; do
    if ! cmp -s "$stage/$part/requirements.txt" "/opt/okulist/$part/requirements.txt"; then
        echo "DIQQAT: $part/requirements.txt o'zgargan. Kutubxonalarni qo'lda o'rnating:" >&2
        echo "  sudo /opt/okulist/venv/bin/pip install -r /opt/okulist/$part/requirements.txt" >&2
    fi
done

rollback() {
    trap - ERR
    echo "Xato! Oldingi versiya tiklanmoqda..." >&2
    sudo rm -rf /opt/okulist/api/app.failed /opt/okulist/bot/app.failed
    sudo tar -C /opt/okulist -xzf "$backup/opt.tar.gz"
    sudo tar -C /var/www -xzf "$backup/web.tar.gz"
    sudo systemctl restart okulist-api.service okulist-bot.service
    echo "Tiklandi. Zaxira: $backup" >&2
}
trap rollback ERR

for part in api bot; do
    owner=$(stat -c %U:%G "/opt/okulist/$part/app")
    sudo rsync -a --delete --exclude __pycache__ --exclude data/tts_cache \
        "$stage/$part/app/" "/opt/okulist/$part/app/"
    sudo install -m 0644 "$stage/$part/requirements.txt" "/opt/okulist/$part/requirements.txt"
    sudo chown -R "$owner" "/opt/okulist/$part/app"
done

# Hisobot skriptlari (pilot_report.py, validation_metrics.py)
sudo rsync -a --exclude __pycache__ "$stage/api/scripts/" /opt/okulist/api/scripts/
sudo chown -R "$(stat -c %U:%G /opt/okulist/api/app)" /opt/okulist/api/scripts

web_owner=$(stat -c %U:%G /var/www/okulist-web)
# Eski hashli assetlar ochiq turgan brauzer oynalari uchun qoldiriladi.
sudo cp -a "$stage/web/dist/." /var/www/okulist-web/
sudo chown -R "$web_owner" /var/www/okulist-web

sudo systemctl restart okulist-api.service okulist-bot.service

for _ in $(seq 1 45); do
    if curl -fsS --max-time 3 http://127.0.0.1:8001/api/health >/dev/null 2>&1; then break; fi
    sleep 2
done
curl -fsS --max-time 5 http://127.0.0.1:8001/api/health | python3 -c 'import json,sys; assert json.load(sys.stdin)["status"]=="ok"'
sudo systemctl is-active --quiet okulist-bot.service
curl -fsS --max-time 15 https://okulist.ursu.uz/ >/dev/null

trap - ERR
echo "Tayyor: API sog'lom, bot ishlayapti, sayt javob beryapti. Zaxira: $backup"
REMOTE
