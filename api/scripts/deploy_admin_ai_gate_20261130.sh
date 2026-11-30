#!/usr/bin/env bash
set -euo pipefail

target=/opt/okulist/api/app/routers_care.py
stage=/home/ubuntu/kozim-admin-release-20261130
expected=b6f98e9c6a64ed1d3cbbb8487b6a4a5f873735161701836204a9d35c0b9e98a9

test "$(sha256sum "$target" | cut -d' ' -f1)" = "$expected"
test -s "$stage/routers_care.final.py"
/opt/okulist/venv/bin/python -m py_compile "$stage/routers_care.final.py"
if sudo grep -q '^ADMIN_AI_EXTERNAL_ENABLED=true$' /opt/okulist/.env; then
  echo 'External admin AI was enabled; aborting' >&2
  exit 1
fi
sudo cp -p "$target" "$stage/routers_care.before_gate.py"
rollback() {
  sudo cp -p "$stage/routers_care.before_gate.py" "$target"
  sudo systemctl restart okulist-api.service
}
trap rollback ERR
sudo install -m 0644 "$stage/routers_care.final.py" "$target.new"
sudo mv "$target.new" "$target"
sudo systemctl restart okulist-api.service
sleep 4
sudo systemctl is-active --quiet okulist-api.service
curl --fail --silent http://127.0.0.1:8001/api/health >/dev/null
trap - ERR
echo 'Admin AI external gate deployed (disabled by default)'
