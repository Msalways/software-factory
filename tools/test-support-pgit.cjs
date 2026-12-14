// Test support: a fake `pgit` on PATH that behaves like the owner's wrapper (~/.local/bin/pgit), since pgit
// cannot be assumed on CI. Like the wrapper it refuses -C, --git-dir and --work-tree; on clone and init it runs
// git and turns each new .git in the current folder (and its direct children) into .pgit, excluded from status;
// otherwise it walks up to the nearest .pgit and runs git with GIT_DIR/GIT_WORK_TREE set and a fixed identity.
// Every call is appended to $FAKE_PGIT_LOG as "<cwd> <args>". POSIX shell; not used by any factory tool.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {spawnSync} = require('node:child_process');

const SHIM = `#!/bin/sh
[ -n "$FAKE_PGIT_LOG" ] && echo "$(pwd -P) $*" >> "$FAKE_PGIT_LOG"
for arg in "$@"; do
  case "$arg" in
    -C|--git-dir|--git-dir=*|--work-tree|--work-tree=*) echo "pgit: -C, --git-dir and --work-tree are not allowed; cd into the repo instead" >&2; exit 1 ;;
  esac
done
export GIT_CONFIG_COUNT=2 GIT_CONFIG_KEY_0=user.name GIT_CONFIG_VALUE_0=fake-personal GIT_CONFIG_KEY_1=user.email GIT_CONFIG_VALUE_1=personal@example.invalid
if [ "$1" = clone ] || [ "$1" = init ]; then
  unset GIT_DIR GIT_WORK_TREE
  git "$@" || exit $?
  for d in "$PWD/.git" "$PWD"/*/.git; do
    [ -d "$d" ] && [ ! -e "$(dirname "$d")/.pgit" ] || continue
    mv "$d" "$(dirname "$d")/.pgit"
    echo .pgit >> "$(dirname "$d")/.pgit/info/exclude"
  done
  exit 0
fi
dir=$(pwd -P)
while :; do
  if [ -d "$dir/.pgit" ]; then export GIT_DIR="$dir/.pgit" GIT_WORK_TREE="$dir"; exec git "$@"; fi
  [ "$dir" = / ] && break
  dir=$(dirname "$dir")
done
echo "pgit: not inside a personal repo (no .pgit folder found)" >&2
exit 1
`;

// Puts the fake pgit first on PATH for this test process (and the tools it spawns). Returns its call log.
function installFakePgit() {
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-pgit-'));
  fs.writeFileSync(path.join(bin, 'pgit'), SHIM, {mode: 0o755});
  const log = path.join(bin, 'calls.log');
  fs.writeFileSync(log, '');
  process.env.PATH = bin + path.delimiter + process.env.PATH;
  process.env.FAKE_PGIT_LOG = log;
  return {bin, log, calls: () => fs.readFileSync(log, 'utf8').split('\n').filter(Boolean)};
}

// Runs a command and throws on failure; returns trimmed stdout.
function sh(cmd, args, cwd, env) {
  const r = spawnSync(cmd, args, {cwd, encoding: 'utf8', env: env ? {...process.env, ...env} : process.env});
  if (r.status !== 0) throw Error(`${cmd} ${args.join(' ')} (in ${cwd}): ${r.stderr || r.error}`);
  return r.stdout.trim();
}

module.exports = {installFakePgit, sh};
