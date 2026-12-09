#!/usr/bin/env bash
# TAC on Oracle Cloud: Foundry (Node build), Caddy for HTTPS, TAC launched at start, nightly backups (to Cloudflare R2
# once its "r2" rclone remote is set up), the Arneyan system auto-updater, and the keep-busy job.
# Plan: claude/TAC_Cloud_Hosting_Plan_2026-12-06.md in the Arneyan project. Holds no keys or passwords.
# Usage: bash setup-tac.sh <domain> "<Foundry timed download URL>"
set -euo pipefail
DOMAIN="$1"; FOUNDRY_URL="$2"
HOME_DIR="/home/ubuntu"; APP="$HOME_DIR/foundry"; DATA="$HOME_DIR/foundrydata"
# No prompts from apt or Ubuntu's "restart services?" screen.
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a

sudo -E apt-get update && sudo -E apt-get -y upgrade
sudo -E apt-get -y install unzip curl jq ca-certificates gnupg debian-keyring debian-archive-keyring apt-transport-https

# rclone from rclone.org: Ubuntu's 1.60 gets "501 Not Implemented" from Cloudflare R2
command -v rclone >/dev/null && rclone version | head -1 | grep -q 'v1\.6[0-4]' && sudo apt-get -y remove rclone
command -v rclone >/dev/null || curl -fsSL https://rclone.org/install.sh | sudo bash

# Node 24 (Foundry v14 needs 24 or later)
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo -E apt-get -y install nodejs

# Caddy (HTTPS certificates are automatic)
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --batch --yes --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
sudo -E apt-get update && sudo -E apt-get -y install caddy
printf '%s {\n  reverse_proxy localhost:30000\n}\n' "$DOMAIN" | sudo tee /etc/caddy/Caddyfile >/dev/null
sudo systemctl restart caddy

# Oracle's Ubuntu image blocks web ports in its own firewall too
# (above its catch-all REJECT line, and only once)
for P in 80 443; do
  sudo iptables -C INPUT -m state --state NEW -p tcp --dport $P -j ACCEPT 2>/dev/null && continue
  R=$(sudo iptables -L INPUT -n --line-numbers | awk '$2=="REJECT"{print $1; exit}')
  sudo iptables -I INPUT "${R:-1}" -m state --state NEW -p tcp --dport $P -j ACCEPT
done
sudo -E apt-get -y install iptables-persistent && sudo netfilter-persistent save

# Foundry
mkdir -p "$APP" "$DATA/Config" "$DATA/Data/systems" "$HOME_DIR/backups"
curl -fL -o /tmp/foundry.zip "$FOUNDRY_URL"
unzip -q -o /tmp/foundry.zip -d "$APP" && rm /tmp/foundry.zip
MAIN="$APP/main.js"; [ -f "$MAIN" ] || MAIN="$APP/resources/app/main.js"
cat > "$DATA/Config/options.json" <<EOF
{ "port": 30000, "hostname": "$DOMAIN", "proxySSL": true, "proxyPort": 443, "upnp": false, "compressStatic": true }
EOF

# Foundry as a service; launches the TAC world by itself (world id "tac")
sudo tee /etc/systemd/system/foundry.service >/dev/null <<EOF
[Unit]
Description=Foundry VTT (TAC)
After=network.target
[Service]
User=ubuntu
ExecStart=/usr/bin/node $MAIN --dataPath=$DATA --world=tac
Restart=always
RestartSec=5
[Install]
WantedBy=multi-user.target
EOF
sudo systemctl daemon-reload && sudo systemctl enable --now foundry

# Keep-busy job: stops Oracle counting the server as idle (it reclaims Always Free servers
# whose CPU stays under 20% at the 95th percentile over 7 days). Lowest priority, so Foundry
# always comes first; capped at half of one core (about 25% of a 2-core server).
sudo tee /etc/systemd/system/keep-busy.service >/dev/null <<UNIT
[Unit]
Description=Keep the server above Oracle's idle threshold
After=network.target
[Service]
ExecStart=/usr/bin/sha256sum /dev/zero
Nice=19
CPUSchedulingPolicy=idle
CPUQuota=50%
Restart=always
RestartSec=10
[Install]
WantedBy=multi-user.target
UNIT
sudo systemctl daemon-reload && sudo systemctl enable --now keep-busy

# The Arneyan system: installed now, then kept up to date
cat > "$HOME_DIR/arneyan-update.sh" <<'EOF'
#!/usr/bin/env bash
# Installs the latest Arneyan release when nobody is connected, then restarts Foundry (TAC relaunches itself).
set -euo pipefail
SYS="/home/ubuntu/foundrydata/Data/systems/arneyan"
# The release's own system.json (a plain download, so checking every minute hits no GitHub API limit).
LATEST=$(curl -fsSL https://github.com/texet4523-code/arneyan-codex/releases/latest/download/system.json | jq -r .version)
[ -n "$LATEST" ] && [ "$LATEST" != null ] || exit 0
HAVE=$(jq -r .version "$SYS/system.json" 2>/dev/null || echo none)
[ "$LATEST" = "$HAVE" ] && exit 0
USERS=$(curl -fsS http://localhost:30000/api/status 2>/dev/null | jq -r '.users // 0' || echo 0)
[ "$HAVE" != none ] && [ "$USERS" -gt 0 ] && exit 0      # someone is playing: try again later
TMP=$(mktemp -d)
curl -fsSL -o "$TMP/arneyan.zip" "https://github.com/texet4523-code/arneyan-codex/releases/download/v$LATEST/arneyan.zip"
unzip -q "$TMP/arneyan.zip" -d "$TMP/new"
NEW="$TMP/new"; [ -f "$NEW/system.json" ] || NEW="$TMP/new/arneyan"
[ "$(jq -r .version "$NEW/system.json")" = "$LATEST" ] || { echo "Unexpected zip layout"; exit 1; }
sudo systemctl stop foundry
# The previous version is kept outside Data/systems (Foundry flags a second "arneyan" in there as invalid).
rm -rf "$SYS.old" /home/ubuntu/arneyan.old; [ -d "$SYS" ] && mv "$SYS" /home/ubuntu/arneyan.old
mv "$NEW" "$SYS"
sudo systemctl start foundry
rm -rf "$TMP"
echo "$(date -Is) Arneyan $HAVE -> $LATEST" >> /home/ubuntu/arneyan-update.log
EOF
chmod +x "$HOME_DIR/arneyan-update.sh"

# Nightly backup at 04:30
cat > "$HOME_DIR/backup.sh" <<'EOF'
#!/usr/bin/env bash
# Foundry is stopped for a few seconds so the world databases are copied whole.
# - The worlds go into a dated archive; 14 days kept on the server.
# - Once the "r2" rclone remote exists, the archive is copied to Cloudflare R2 (kept 14 days there too) and the art
#   and other Data folders are mirrored there as one copy. Systems and modules reinstall themselves; the bought
#   battle maps (maps/, about 40 GB, kept on Kieran's PC too) stay out so R2 stays inside its free 10 GB.
set -euo pipefail
B=/home/ubuntu/backups; D=/home/ubuntu/foundrydata/Data; F="$B/tac-$(date +%F).tar.gz"
sudo systemctl stop foundry
tar -czf "$F" -C "$D" worlds
sudo systemctl start foundry
find "$B" -name 'tac-*.tar.gz' -mtime +14 -delete
if rclone listremotes 2>/dev/null | grep -qx 'r2:'; then
  rclone copy "$F" r2:tac-backups/worlds/ --s3-no-check-bucket
  rclone delete r2:tac-backups/worlds/ --min-age 15d
  rclone sync "$D" r2:tac-backups/data/ --s3-no-check-bucket --exclude '/systems/**' --exclude '/modules/**' --exclude '/worlds/**' --exclude '/maps/**'
fi
EOF
chmod +x "$HOME_DIR/backup.sh"

# Updater every minute (one at a time); backup nightly
( crontab -l 2>/dev/null || true; echo "* * * * * flock -n /tmp/arneyan-update.lock $HOME_DIR/arneyan-update.sh >> $HOME_DIR/arneyan-update.log 2>&1"; echo "30 4 * * * $HOME_DIR/backup.sh >> $HOME_DIR/backup.log 2>&1" ) | crontab -
"$HOME_DIR/arneyan-update.sh" || true
echo "Done. Open https://$DOMAIN to enter the licence key and set the admin password."
