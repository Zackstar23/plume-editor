#!/usr/bin/env bash
# One-time setup for signed releases. Run it once, on your Mac, from the repo folder:
#
#   ./scripts/setup-signing.sh
#
# It creates two keys, keeps them in ~/.plume-signing (back that folder up), and stores them as
# GitHub Actions secrets so the release workflow can use them:
#
# 1. An update-signing key. Every update is signed with it, and Plume refuses any download whose
#    signature doesn't match the public key built into the app. The public key is written into
#    src-tauri/tauri.conf.json, so commit that change.
# 2. A self-signed code-signing certificate. Signing every build with the same certificate gives Plume
#    a stable identity, so macOS remembers the folders you allow it to use across updates instead of
#    asking again. (It doesn't remove the first-launch "Open Anyway" step; that needs Apple's paid
#    Developer ID.)
#
# Needs: GitHub CLI (brew install gh; gh auth login), Node.js, openssl.
# Set DRY_RUN=1 to create the keys without touching GitHub.
set -euo pipefail
cd "$(dirname "$0")/.."

REPO="${REPO:-Zackstar23/plume-editor}"
DIR="${PLUME_SIGNING_DIR:-$HOME/.plume-signing}"
CERT_NAME="Plume Self-Signed Code Signing"
mkdir -p "$DIR" && chmod 700 "$DIR"

secret() {   # name, then the value on stdin
  if [ -n "${DRY_RUN:-}" ]; then echo "  (dry run) would set secret $1"; cat >/dev/null; else gh secret set "$1" --repo "$REPO" >/dev/null; echo "  set secret $1"; fi
}

if [ -z "${DRY_RUN:-}" ]; then
  command -v gh >/dev/null || { echo "Install the GitHub CLI first: brew install gh && gh auth login"; exit 1; }
  gh auth status >/dev/null 2>&1 || { echo "Sign in to GitHub first: gh auth login"; exit 1; }
fi

echo "1/2 Update-signing key"
if [ ! -f "$DIR/updater.key" ]; then
  openssl rand -base64 24 | tr -d "\n" > "$DIR/updater.password"
  npx --yes @tauri-apps/cli@2 signer generate --ci -w "$DIR/updater.key" -p "$(cat "$DIR/updater.password")" >/dev/null
  echo "  created $DIR/updater.key"
else
  echo "  using the existing $DIR/updater.key"
fi
secret TAURI_SIGNING_PRIVATE_KEY < "$DIR/updater.key"
secret TAURI_SIGNING_PRIVATE_KEY_PASSWORD < "$DIR/updater.password"
PUBKEY="$(cat "$DIR/updater.key.pub")" node -e '
  const fs = require("fs"), p = "src-tauri/tauri.conf.json", c = JSON.parse(fs.readFileSync(p, "utf8"));
  c.plugins.updater.pubkey = process.env.PUBKEY.trim();
  fs.writeFileSync(p, JSON.stringify(c, null, 2) + "\n");'
echo "  wrote the public key into src-tauri/tauri.conf.json"

echo "2/2 Code-signing certificate"
if [ ! -f "$DIR/codesign.p12" ]; then
  openssl rand -base64 24 | tr -d "\n" > "$DIR/codesign.password"
  openssl req -x509 -newkey rsa:2048 -sha256 -days 3650 -nodes \
    -keyout "$DIR/codesign.key" -out "$DIR/codesign.crt" -subj "/CN=$CERT_NAME" \
    -addext "basicConstraints=critical,CA:false" -addext "keyUsage=critical,digitalSignature" \
    -addext "extendedKeyUsage=critical,codeSigning" 2>/dev/null
  # 3DES and SHA-1 MAC: the p12 format macOS's `security import` reads
  openssl pkcs12 -export -inkey "$DIR/codesign.key" -in "$DIR/codesign.crt" -name "$CERT_NAME" \
    -keypbe PBE-SHA1-3DES -certpbe PBE-SHA1-3DES -macalg sha1 \
    -out "$DIR/codesign.p12" -passout "pass:$(cat "$DIR/codesign.password")"
  echo "  created $DIR/codesign.p12 (valid for 10 years)"
else
  echo "  using the existing $DIR/codesign.p12"
fi
base64 < "$DIR/codesign.p12" | tr -d '\n' | secret APPLE_CERTIFICATE
secret APPLE_CERTIFICATE_PASSWORD < "$DIR/codesign.password"
printf '%s' "$CERT_NAME" | secret APPLE_SIGNING_IDENTITY

echo
echo "Done. Next:"
echo "  1. Back up $DIR somewhere safe. If the update key is lost, installed copies of Plume can't take updates any more."
echo "  2. Commit the new public key:  git add src-tauri/tauri.conf.json && git commit -m 'Add the update-signing public key'"
