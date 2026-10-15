#!/usr/bin/env bash
# Managed by SCU24H Aliyun deployment files.
set -Eeuo pipefail
[[ ${EUID} -eq 0 ]] || { echo 'Run as root.' >&2; exit 1; }
export PATH="/opt/scu24h/runtime/current/bin:${PATH}"
export PLAYWRIGHT_BROWSERS_PATH=/opt/scu24h/browsers
tools_dir=/opt/scu24h/browser-runtime/1.64.1
install -d -o root -g root -m 0755 "${tools_dir}" "${PLAYWRIGHT_BROWSERS_PATH}"
npm --prefix "${tools_dir}" install --save-exact playwright@1.64.1 --ignore-scripts --no-audit --no-fund
node "${tools_dir}/node_modules/playwright/cli.js" install --with-deps --no-shell chromium
browser_executable=$(node -e 'console.log(require(process.argv[1]).chromium.executablePath())' "${tools_dir}/node_modules/playwright")
[[ ${browser_executable} == /opt/scu24h/browsers/chromium-*/chrome-linux*/chrome && -x ${browser_executable} ]]
chown -R root:root "${PLAYWRIGHT_BROWSERS_PATH}" "${tools_dir}"
# Allow user namespaces only for this root-owned executable; retain the global restriction.
profile=/etc/apparmor.d/scu24h-chromium
if [[ -e ${profile} ]] && ! grep -q '^# Managed by SCU24H Aliyun deployment files\.$' "${profile}"; then
  echo 'Refusing to replace an unmanaged browser profile.' >&2; exit 1
fi
cat > "${profile}" <<EOF
# Managed by SCU24H Aliyun deployment files.
abi <abi/4.0>,
include <tunables/global>
profile scu24h-chromium "${browser_executable}" flags=(unconfined) {
  userns,
}
EOF
chmod 0644 "${profile}"
apparmor_parser -r "${profile}"
echo 'SCU24H Chromium installed with a dedicated sandbox profile.'
