#!/usr/bin/env bash
set -euo pipefail

target=/opt/okulist/bot/app/main.py
stage=/home/ubuntu/kozim-bot-miniapp-20261130
expected=8da421a149a3de46457b87e06599495138f33da7222665aadd8e48ef4af92119

test "$(sha256sum "$target" | cut -d' ' -f1)" = "$expected"
test -s "$stage/main.py"
test "$(sha256sum "$stage/main.py" | cut -d' ' -f1)" = b389f7070c0f648b5bf0a7360f645ee2f6b22930a98283d40f4a27df2dfeb4d2
test "$(sudo sed -n 's/^WEBAPP_URL=//p' /opt/okulist/.env)" = https://okulist.ursu.uz
/opt/okulist/venv/bin/python -m py_compile "$stage/main.py"

sudo cp -p "$target" "$stage/main.before.py"
rollback() {
  sudo cp -p "$stage/main.before.py" "$target"
  sudo systemctl restart okulist-bot.service
}
trap rollback ERR

sudo install -m 0644 "$stage/main.py" "$target.new"
sudo mv "$target.new" "$target"
sudo systemctl restart okulist-bot.service
sleep 3
sudo systemctl is-active --quiet okulist-bot.service
cmp "$target" "$stage/main.py"
trap - ERR
echo 'MiniApp only bot deployed'
