#!/usr/bin/env bash
set -euo pipefail

stage=/home/ubuntu/okulist-kiosk-release-20261130
archive="$stage/kiosk-server2-release-20261130.zip"
site=/etc/nginx/sites-available/okulist-kiosk
root=/var/www/okulist-kiosk
backup="$stage/backup"
expected_archive=8653d38429791a97ce80530a161af6ac0b12a965782ac692139af4811f48b2d8
expected_site=d8ad98b7b16a3e9882ab026c08eb1f206109c5ec5c928a06e1627c851e8f277b
expected_index=81b4d700277c461b3a1b8109b1b5373a7f2944efd936e6654b74a25df1c4ac3f
new_index=79103dd4e8122d87cd0563ab1589f709bf8fa498bc23e602127544f578395b5a

test -s "$archive"
test "$(sha256sum "$archive" | cut -d' ' -f1)" = "$expected_archive"
test "$(sha256sum "$site" | cut -d' ' -f1)" = "$expected_site"
test "$(sha256sum "$root/index.html" | cut -d' ' -f1)" = "$expected_index"
test -f /etc/ssl/certs/ca-certificates.crt

mkdir -p "$backup" "$stage/extracted"
python3 - "$archive" "$stage/extracted" <<'PY'
import sys
from pathlib import Path
from zipfile import ZipFile

archive, target = sys.argv[1:]
with ZipFile(archive) as source:
    for entry in source.infolist():
        path = Path(target, entry.filename).resolve()
        if not path.is_relative_to(Path(target).resolve()):
            raise ValueError("Unsafe archive path")
    source.extractall(target)
PY

test -s "$stage/extracted/dist/index.html"
test "$(sha256sum "$stage/extracted/dist/index.html" | cut -d' ' -f1)" = "$new_index"
test -s "$stage/extracted/dist/assets/index-yHC-jIJd.js"

sudo cp -p "$site" "$backup/okulist-kiosk.conf"
sudo tar -C /var/www -czf "$backup/okulist-kiosk-root.tar.gz" okulist-kiosk

rollback() {
    trap - ERR
    echo 'Deployment failed; restoring Nginx configuration and static files' >&2
    sudo cp -p "$backup/okulist-kiosk.conf" "$site"
    sudo tar -C /var/www -xzf "$backup/okulist-kiosk-root.tar.gz"
    sudo nginx -t
    sudo systemctl reload nginx
}
trap rollback ERR

python3 - "$site" "$stage/okulist-kiosk.conf.new" <<'PY'
import sys
from pathlib import Path

source = Path(sys.argv[1]).read_text()
needle = "    location / {\n        try_files $uri $uri/ /index.html;\n    }"
if source.count(needle) != 1 or "location /api/" in source:
    raise SystemExit("Unexpected Nginx site configuration")
proxy = """    location /api/ {
        proxy_pass https://okulist.ursu.uz;
        proxy_ssl_server_name on;
        proxy_ssl_name okulist.ursu.uz;
        proxy_ssl_verify on;
        proxy_ssl_trusted_certificate /etc/ssl/certs/ca-certificates.crt;
        proxy_set_header Host okulist.ursu.uz;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_connect_timeout 10s;
        proxy_read_timeout 60s;
    }

"""
Path(sys.argv[2]).write_text(source.replace(needle, proxy + needle))
PY

sudo install -m 0644 "$stage/okulist-kiosk.conf.new" "$site"
sudo nginx -t
sudo systemctl reload nginx

curl --fail --silent --show-error --max-time 15 \
    https://16-176-216-76.sslip.io/api/health \
    | python3 -c 'import json,sys; assert json.load(sys.stdin)["status"] == "ok"'

for folder in assets audio mediapipe models; do
    sudo mkdir -p "$root/$folder"
    sudo cp -a "$stage/extracted/dist/$folder/." "$root/$folder/"
done
sudo install -m 0644 "$stage/extracted/dist/logo.png" "$root/logo.png"
sudo install -m 0644 "$stage/extracted/dist/index.html" "$root/index.html.new"
sudo mv "$root/index.html.new" "$root/index.html"
sudo find "$root" -type d -exec chmod 755 '{}' +
sudo find "$root" -type f -exec chmod 644 '{}' +

test "$(sha256sum "$root/index.html" | cut -d' ' -f1)" = "$new_index"
curl --fail --silent --show-error --max-time 15 \
    https://16-176-216-76.sslip.io/ | grep -q 'index-yHC-jIJd.js'

trap - ERR
echo 'Kiosk Nginx proxy and static build deployed; /api/health is JSON.'
