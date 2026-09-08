#!/usr/bin/env bash
# Managed by SCU24H deployment files.
set -euo pipefail

if [[ ${EUID} -ne 0 ]]; then
  echo "Run as root." >&2
  exit 1
fi

script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
for command in systemctl curl tar visudo install sshd; do
  command -v "${command}" >/dev/null 2>&1 || { echo "Missing required command: ${command}" >&2; exit 1; }
done

node_source=""
for candidate in /usr/bin/node /usr/local/bin/node /home/ubuntu/.nvm/versions/node/v22.23.1/bin/node; do
  if [[ -x ${candidate} ]] && [[ $("${candidate}" -p 'process.versions.node.split(".")[0]') -ge 22 ]]; then
    node_source=${candidate}
    break
  fi
done
if [[ -z ${node_source} ]]; then
  echo "Node.js 22 or newer is required. Install it before bootstrapping SCU24H." >&2
  exit 1
fi

install -d -o root -g root -m 0755 /usr/local/lib/scu24h
install -o root -g root -m 0755 "${node_source}" /usr/local/lib/scu24h/node

id -u scu24h >/dev/null 2>&1 || useradd --system --home /var/lib/scu24h --shell /usr/sbin/nologin scu24h
id -u scu24h-deploy >/dev/null 2>&1 || useradd --create-home --shell /bin/bash scu24h-deploy

install -d -o root -g root -m 0755 /opt/scu24h /opt/scu24h/releases
install -d -o root -g scu24h -m 0750 /etc/scu24h
install -d -o scu24h -g scu24h -m 0750 /var/lib/scu24h

install_managed() {
  local source=$1 target=$2 mode=$3
  if [[ -f ${target} ]] && ! grep -q '^# Managed by SCU24H deployment files\.$' "${target}"; then
    echo "Refusing to overwrite unmanaged file: ${target}" >&2
    exit 1
  fi
  install -o root -g root -m "${mode}" "${source}" "${target}"
}

install_managed "${script_dir}/scu24h.service" /etc/systemd/system/scu24h.service 0644
install_managed "${script_dir}/scu24h-crawler.service" /etc/systemd/system/scu24h-crawler.service 0644
install_managed "${script_dir}/scu24h-crawler.timer" /etc/systemd/system/scu24h-crawler.timer 0644
install_managed "${script_dir}/scu24h-deploy" /usr/local/sbin/scu24h-deploy 0755
install_managed "${script_dir}/configure-domain.sh" /usr/local/sbin/scu24h-configure-domain 0755
install_managed "${script_dir}/move-sub2api-loopback.sh" /usr/local/sbin/scu24h-move-sub2api-loopback 0755
install_managed "${script_dir}/nginx-site.conf.template" /etc/scu24h/nginx-site.conf.template 0644
install_managed "${script_dir}/nginx-sub2api.conf.template" /etc/scu24h/nginx-sub2api.conf.template 0644
install_managed "${script_dir}/nginx-websocket-map.conf" /etc/scu24h/nginx-websocket-map.conf 0644
install_managed "${script_dir}/sshd-scu24h-deploy.conf" /etc/ssh/sshd_config.d/60-scu24h-deploy.conf 0644

if [[ ! -f /etc/scu24h/scu24h.env ]]; then
  install -o root -g scu24h -m 0640 "${script_dir}/scu24h.env.example" /etc/scu24h/scu24h.env
fi

sudoers_temp=$(mktemp)
trap 'rm -f -- "${sudoers_temp}"' EXIT
printf '%s\n' 'scu24h-deploy ALL=(root) NOPASSWD: /usr/local/sbin/scu24h-deploy' > "${sudoers_temp}"
visudo -cf "${sudoers_temp}"
install -o root -g root -m 0440 "${sudoers_temp}" /etc/sudoers.d/scu24h-deploy

systemctl daemon-reload
sshd -t
systemctl reload ssh.service
echo "Bootstrap complete. Fill /etc/scu24h/scu24h.env, add the deployment public key, then enable GitHub deployment."
