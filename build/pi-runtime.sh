#!/usr/bin/env bash
# shellcheck disable=SC1091
#
# Puts PiCode's own pi inside the editor that was just built.
#
# Why this step exists: the build compiles the **editor**, but pi is a separate package that
# has to be fetched. Until this script existed, nothing fetched it — it was the old
# extension that installed pi on demand, and taking that extension out left every freshly
# built editor without a pi to talk to. The connector could find it and could not say
# anything but "cannot find this editor's pi".
#
# The owner's rule is what shapes it: *"I want it to work out of the box; I don't want to have
# to configure anything beyond the provider"*. So the runtime ships installed, at a pinned
# version, and no human step is involved.
#
# The version is pinned in `distribution/runtime.json` and not taken from `latest`: an editor
# built today must behave the same in six months.
#
# Run from the repository root, by `build/build.sh` (phase 7), not by hand.

set -eo pipefail

PACK_DIR="${1:?usage: build/pi-runtime.sh <pack dir>}"
PIN="./build/distribution/runtime.json"

if [[ ! -f "${PIN}" ]]; then
  echo "error: ${PIN} is missing; it carries the pinned pi version." >&2
  exit 2
fi

# Read with node rather than jq. This was the last place in the build that wanted jq, and the
# build should not ask a collaborator to install a tool for two lines of JSON.
PACKAGE=$( node -p "require('./build/distribution/runtime.json').package" )
VERSION=$( node -p "require('./build/distribution/runtime.json').version" )

if [[ -z "${PACKAGE}" || "${PACKAGE}" == "null" || "${PACKAGE}" == "undefined" || -z "${VERSION}" || "${VERSION}" == "null" || "${VERSION}" == "undefined" ]]; then
  echo "error: ${PIN} must declare a package and a version." >&2
  exit 2
fi

TARGET="${PACK_DIR}/resources/pi-runtime"
ENTRY="${TARGET}/node_modules/${PACKAGE}/dist/index.js"
# The exact version of pi and of everything it brings: the list that was tested, and the one the
# update button of the app installs from. Without it npm would choose what is newest today.
LIST="./updates/stable/agent/${VERSION}.json"
if [[ ! -f "${LIST}" ]]; then
  echo "error: ${LIST} is missing; run 'node build/piece-lists.mjs agent'." >&2
  exit 2
fi

# The pruning is idempotent and cheap, so it also runs on a tree that already has pi: a build that
# found pi installed would otherwise keep the other platforms' binaries for ever.
prune_platforms() {
  node build/checks.mjs prune-binaries "${TARGET}/node_modules" "${OS_NAME_PLATFORM:-}" "${VSCODE_ARCH:-}"
}

if [[ -f "${ENTRY}" ]]; then
	# The entry existing is NOT enough: an older pinned runtime must be refreshed when the
	# pin moves, or an editor built today would silently ship the version installed months
	# ago. Compare the installed version against the pin and reinstall when they differ.
	INSTALLED=$( node -p "try { require('./' + process.argv[1]).version } catch { '' }" "${TARGET}/node_modules/${PACKAGE}/package.json" 2>/dev/null || true )
	if [[ "${INSTALLED}" == "${VERSION}" ]] && cmp -s "${LIST}" "${TARGET}/package-lock.json"; then
		echo "pi ${VERSION} is already in ${TARGET}"
		prune_platforms
		exit 0
	fi
	echo "pi ${INSTALLED:-<none>} is in ${TARGET} but the pin says ${VERSION}; updating."
fi

# The package names its platform the way node does (`win32`), not the way the build script does
# (`windows`).
case "${OS_NAME:-windows}" in
  windows) OS_NAME_PLATFORM="win32" ;;
  *) echo "error: PiCode only builds on Windows." >&2; exit 2 ;;
esac

echo "installing ${PACKAGE}@${VERSION} into ${TARGET}"
mkdir -p "${TARGET}"
write_list() {
  node -e 'const { readFileSync, writeFileSync } = require("fs"); const [list, dir] = process.argv.slice(1); const text = readFileSync(list, "utf8"); writeFileSync(`${dir}/package-lock.json`, text); writeFileSync(`${dir}/package.json`, `${JSON.stringify({ name: "picode-agent", dependencies: JSON.parse(text).packages[""].dependencies }, undefined, 2)}\n`)' "${LIST}" "${TARGET}"
}
write_list
npm ci --prefix "${TARGET}" --no-audit --no-fund --loglevel=error
# npm notes what it did in these files, and how depends on its version. Every copy of PiCode
# carries the same bytes here, however it got them.
write_list
rm -f "${TARGET}/node_modules/.package-lock.json"

if [[ ! -f "${ENTRY}" ]]; then
  echo "error: ${ENTRY} is missing after installing; the editor would have no pi to run." >&2
  exit 1
fi

prune_platforms

echo "pi ${VERSION} in place: ${ENTRY}"
