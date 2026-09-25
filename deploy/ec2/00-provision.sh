#!/usr/bin/env bash
# Run ONCE on a fresh EC2 instance (Ubuntu 24.04 LTS), as the default user via sudo.
#   curl -fsSL https://raw.githubusercontent.com/<org>/<repo>/main/deploy/ec2/00-provision.sh | bash
# or scp it up and run `bash 00-provision.sh`.
set -euo pipefail

echo "▶ Phase 1: system update + base packages"
sudo apt-get update -y
sudo apt-get upgrade -y
sudo apt-get install -y ca-certificates curl git ufw unattended-upgrades

echo "▶ Phase 2: install Docker Engine + Compose plugin"
if ! command -v docker >/dev/null; then
  sudo install -m 0755 -d /etc/apt/keyrings
  sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  sudo chmod a+r /etc/apt/keyrings/docker.asc
  echo \
    "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu \
    $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | \
    sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
  sudo apt-get update -y
  sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  sudo usermod -aG docker "$USER"
fi
sudo systemctl enable --now docker

echo "▶ Phase 3: firewall (deny all inbound except SSH/HTTP/HTTPS)"
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw --force enable

echo "✅ Provisioning complete. Log out/in (or 'newgrp docker') so the docker group membership takes effect, then run 01-deploy.sh."
