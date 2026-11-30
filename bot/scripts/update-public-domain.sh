#!/usr/bin/env bash
set -euo pipefail

env_file=/opt/okulist/.env
backup=/opt/okulist/.env.before-okulist-domain-20261130
old_url=https://3-26-70-60.sslip.io
new_url=https://okulist.ursu.uz

test "$(sudo sed -n 's/^WEBAPP_URL=//p' "$env_file")" = "$old_url"
test "$(sudo grep -c '^ALLOWED_ORIGINS=' "$env_file")" = 1
test ! -e "$backup"
sudo cp -p "$env_file" "$backup"

rollback() {
  sudo cp -p "$backup" "$env_file"
  sudo systemctl restart okulist-api.service okulist-bot.service
}
trap rollback ERR

sudo python3 - "$env_file" "$old_url" "$new_url" <<'PY'
import os
import stat
import sys
import tempfile

path, old_url, new_url = sys.argv[1:]
with open(path, encoding="utf-8") as source:
    lines = source.readlines()

updated = []
webapp_count = 0
origins_count = 0
for line in lines:
    if line.startswith("WEBAPP_URL="):
        if line.strip() != f"WEBAPP_URL={old_url}":
            raise SystemExit("WEBAPP_URL changed during deployment")
        updated.append(f"WEBAPP_URL={new_url}\n")
        webapp_count += 1
    elif line.startswith("ALLOWED_ORIGINS="):
        origins = line.strip().split("=", 1)[1].split(",")
        if new_url not in origins:
            origins.append(new_url)
        updated.append("ALLOWED_ORIGINS=" + ",".join(origins) + "\n")
        origins_count += 1
    else:
        updated.append(line)

if webapp_count != 1 or origins_count != 1:
    raise SystemExit("Expected exactly one WEBAPP_URL and ALLOWED_ORIGINS")

file_stat = os.stat(path)
fd, temp_path = tempfile.mkstemp(prefix=".env.domain.", dir=os.path.dirname(path))
try:
    with os.fdopen(fd, "w", encoding="utf-8") as output:
        output.writelines(updated)
    os.chown(temp_path, file_stat.st_uid, file_stat.st_gid)
    os.chmod(temp_path, stat.S_IMODE(file_stat.st_mode))
    os.replace(temp_path, path)
finally:
    if os.path.exists(temp_path):
        os.unlink(temp_path)
PY

sudo systemctl restart okulist-api.service okulist-bot.service
sudo systemctl is-active --quiet okulist-api.service
sudo systemctl is-active --quiet okulist-bot.service
test "$(sudo sed -n 's/^WEBAPP_URL=//p' "$env_file")" = "$new_url"
sudo sed -n '/^WEBAPP_URL=/p' "$env_file"
trap - ERR
