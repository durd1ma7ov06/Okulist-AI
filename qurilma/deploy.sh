#!/usr/bin/env bash
# Qurilma (kiosk) ilovasini Server 2 ga chiqarish. Git Bash'dan ishga tushiring:
#   ./deploy.sh            testlar -> build -> serverga yuklash -> almashtirish -> tekshiruv
#   ./deploy.sh --dry-run  faqat testlar va build, serverga tegmaydi
# Sozlash (ixtiyoriy): OKULIST_SSH_KEY, OKULIST_SERVER2, OKULIST_KIOSK_URL
# Nginx konfiguratsiyasiga tegilmaydi (/api/ proksi allaqachon sozlangan).
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
key="${OKULIST_SSH_KEY:-$here/../Okulist Qurilma.pem}"
host="${OKULIST_SERVER2:-ubuntu@16.176.216.76}"
url="${OKULIST_KIOSK_URL:-https://16-176-216-76.sslip.io}"
dry=0
[[ "${1:-}" == "--dry-run" ]] && dry=1
stamp="$(date +%Y%m%d-%H%M%S)"
out="$here/../.deploy"
pkg="$out/qurilma-$stamp.tar.gz"
mkdir -p "$out"

echo "== 1/4 Testlar"
(cd "$here" && npm test --silent)

echo "== 2/4 Build (o'z domenidagi /api, kalitsiz)"
# Muhit o'zgaruvchilari .env fayldagidan ustun turadi: dev kaliti buildga tushmaydi.
(cd "$here" && VITE_API_BASE_URL= VITE_KIOSK_KEY= npm run build)

tar -czf "$pkg" -C "$here" dist
echo "Paket: $pkg"

if [[ $dry -eq 1 ]]; then
    echo "--dry-run: serverga yuklanmadi."
    exit 0
fi

echo "== 3/4 Server 2 ga yuklash ($host)"
ssh_opts=(-i "$key" -o StrictHostKeyChecking=accept-new)
scp "${ssh_opts[@]}" "$pkg" "$host:/home/ubuntu/okulist-kiosk-release-$stamp.tar.gz"

echo "== 4/4 Almashtirish va tekshiruv"
ssh "${ssh_opts[@]}" "$host" bash -s -- "$stamp" "$url" <<'REMOTE'
set -euo pipefail
stamp=$1
url=$2
root=/var/www/okulist-kiosk
stage=/home/ubuntu/okulist-kiosk-release-$stamp
mkdir -p "$stage"
tar -xzf "$stage.tar.gz" -C "$stage"
test -s "$stage/dist/index.html"

sudo tar -C /var/www -czf "$stage/backup-root.tar.gz" okulist-kiosk
rollback() {
    trap - ERR
    echo "Xato! Oldingi versiya tiklanmoqda..." >&2
    sudo tar -C /var/www -xzf "$stage/backup-root.tar.gz"
}
trap rollback ERR

owner=$(stat -c %U:%G "$root")
# Avval assetlar, keyin index.html: ochiq iPad sahifasi buzilmaydi.
sudo cp -a "$stage/dist/." "$root/"
sudo install -m 0644 "$stage/dist/index.html" "$root/index.html"
sudo chown -R "$owner" "$root"
sudo find "$root" -type d -exec chmod 755 '{}' +
sudo find "$root" -type f -exec chmod 644 '{}' +

curl -fsS --max-time 15 "$url/api/health" | python3 -c 'import json,sys; assert json.load(sys.stdin)["status"]=="ok"'
asset=$(grep -o 'assets/index-[A-Za-z0-9_-]*\.js' "$stage/dist/index.html" | head -1)
curl -fsS --max-time 15 "$url/" | grep -q "$asset"

trap - ERR
echo "Tayyor: qurilma yangilandi ($asset), /api proksi ishlayapti."
REMOTE
