#!/usr/bin/env bash
set -euo pipefail

stage=/home/ubuntu/kozim-admin-release-20261130
api=/opt/okulist/api
web=/var/www/okulist-web
backup="$stage/backup"
archive="$stage/release.tar.gz"

test -s "$archive"
test "$(sha256sum "$web/index.html" | cut -d' ' -f1)" = 6c295e90cb85dc911c0c3a124d01a3894d706a467b713a35db3c70e665382ebc
for entry in \
  'main.py db6d060c9f4e5e68c67712760752365bedc5aba44b9f9847ff446391ff866bc6' \
  'models.py b017281b395c30765841d033ef13cd6e23d92a3234c19364ec2b22645bd1ccc6' \
  'db.py f900aa6938d0a411699564c8cb3e7a84be5bd5b503df903975d8570559e53054' \
  'routers_care.py 3c4876eff3b708e7803e78e5fc59897e1aef61f9c6775ff39eb3e09052b27389' \
  'schemas.py 200476315917121f42697d3a565ef453fcb370bc283a8ffb020d2ddea5d8d478'; do
  read -r name expected <<< "$entry"
  test "$(sha256sum "$api/app/$name" | cut -d' ' -f1)" = "$expected"
done

tar -xzf "$archive" -C "$stage"
for file in main.py models.py db.py routers_care.py schemas.py; do
  test -s "$stage/api/app/$file"
  /opt/okulist/venv/bin/python -m py_compile "$stage/api/app/$file"
done
test -s "$stage/web/dist/assets/index-CUqoJ9N8.js"
test -s "$stage/web/dist/assets/index-0003lg2p.css"
grep -q 'index-CUqoJ9N8.js' "$stage/web/dist/index.html"
test -s "$stage/web/dist/qanday-ishlaydi/index.html"

sudo mkdir -p "$backup/api"
for file in main.py models.py db.py routers_care.py schemas.py; do
  sudo cp -p "$api/app/$file" "$backup/api/$file"
done
sudo cp -p "$web/index.html" "$backup/index.html"
sudo cp -p "$web/qanday-ishlaydi/index.html" "$backup/how-index.html"
sudo python3 -c 'import sqlite3; src=sqlite3.connect("file:/opt/okulist/api/kozim_prod.db?mode=ro",uri=True); dst=sqlite3.connect("/home/ubuntu/kozim-admin-release-20261130/backup/kozim_prod.db"); src.backup(dst); dst.close(); src.close()'

rollback() {
  echo 'Deployment failed; restoring API and web entry files' >&2
  for file in main.py models.py db.py routers_care.py schemas.py; do
    sudo cp -p "$backup/api/$file" "$api/app/$file"
  done
  sudo cp -p "$backup/index.html" "$web/index.html"
  sudo cp -p "$backup/how-index.html" "$web/qanday-ishlaydi/index.html"
  sudo systemctl restart okulist-api.service
}
trap rollback ERR

for file in main.py models.py db.py routers_care.py schemas.py; do
  sudo install -m 0644 "$stage/api/app/$file" "$api/app/$file.new"
  sudo mv "$api/app/$file.new" "$api/app/$file"
done
sudo install -m 0644 "$stage/api/alembic/versions/0004_profile_gender.py" "$api/alembic/versions/0004_profile_gender.py"
sudo systemctl restart okulist-api.service
sleep 4
sudo systemctl is-active --quiet okulist-api.service
curl --fail --silent http://127.0.0.1:8001/api/health >/dev/null

sudo install -m 0644 "$stage/web/dist/assets/index-CUqoJ9N8.js" "$web/assets/index-CUqoJ9N8.js"
sudo install -m 0644 "$stage/web/dist/assets/index-0003lg2p.css" "$web/assets/index-0003lg2p.css"
sudo install -m 0644 "$stage/web/dist/qanday-ishlaydi/index.html" "$web/qanday-ishlaydi/index.html.new"
sudo mv "$web/qanday-ishlaydi/index.html.new" "$web/qanday-ishlaydi/index.html"
sudo install -m 0644 "$stage/web/dist/index.html" "$web/index.html.new"
sudo mv "$web/index.html.new" "$web/index.html"

test "$(sha256sum "$web/index.html" | cut -d' ' -f1)" = "$(sha256sum "$stage/web/dist/index.html" | cut -d' ' -f1)"
curl --fail --silent --max-time 12 https://okulist.ursu.uz/api/health >/dev/null
trap - ERR
echo 'Admin dashboard deployed and healthy'
