#!/usr/bin/env bash
# Replaces only this pilot's matching transient unit; no sudo or policy changes.
set -Eeuo pipefail
AFZ_MODE="${1:---check}"
[[ "$AFZ_MODE" == "--check" || "$AFZ_MODE" == "--apply" ]] || { echo "Use --check or --apply" >&2; exit 2; }
AFZ_PILOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
AFZ_UNIT="afz-engineering-auth0-pilot.service"
AFZ_SOURCE="$AFZ_PILOT/systemd/$AFZ_UNIT"
AFZ_TARGET="$HOME/.config/systemd/user/$AFZ_UNIT"
AFZ_NODE="$HOME/.local/bin/node"
AFZ_PRIVATE="$HOME/.config/afz-engineering-auth0"
AFZ_USER_ID="$(id -u)"
[[ "$AFZ_USER_ID" != "0" ]]
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$AFZ_USER_ID}"
export DBUS_SESSION_BUS_ADDRESS="${DBUS_SESSION_BUS_ADDRESS:-unix:path=$XDG_RUNTIME_DIR/bus}"
[[ "$AFZ_PILOT" == "$HOME/AFZ/Engineering/afz-engineering/pilots/auth0-review" ]]
[[ -x "$AFZ_NODE" && -f "$AFZ_PILOT/server.mjs" ]]
[[ -f "$AFZ_PRIVATE/settings.json" && -f "$AFZ_PRIVATE/memberships.json" ]]
[[ "$(loginctl show-user "$AFZ_USER_ID" -p Linger --value)" == "yes" ]]
systemd-analyze --user verify "$AFZ_SOURCE"
[[ "$(systemctl --user show "$AFZ_UNIT" -p WorkingDirectory --value)" == "$AFZ_PILOT" ]]
[[ "$(systemctl --user show "$AFZ_UNIT" -p Transient --value)" == "yes" ]]
systemctl --user is-active --quiet "$AFZ_UNIT"
[[ ! -e "$AFZ_TARGET" && ! -L "$AFZ_TARGET" ]]
printf '%s\n' "PREFLIGHT_OK: matching transient pilot, existing linger, valid unit, no persistent unit"
if [[ "$AFZ_MODE" == "--check" ]]; then
  printf '%s\n' "PLAN: back up this unit, install persistent definition, stop only this pilot, reload, enable/start it and verify local access protection."
  exit 0
fi
umask 077
AFZ_RECEIPT="$AFZ_PRIVATE/service-rollbacks/$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p -- "$AFZ_RECEIPT" "$HOME/.config/systemd/user"
chmod 700 "$AFZ_RECEIPT"
systemctl --user cat "$AFZ_UNIT" > "$AFZ_RECEIPT/original-transient.service"
cp -- "$AFZ_SOURCE" "$AFZ_RECEIPT/installed.service"
AFZ_CHANGED=0
afz_rollback() {
  local AFZ_ERROR=$?
  trap - ERR
  set +e
  if [[ "$AFZ_CHANGED" == "1" ]]; then
    printf '%s\n' "Activation failed; restoring only the original transient pilot." >&2
    if cmp -s -- "$AFZ_SOURCE" "$AFZ_TARGET"; then
      systemctl --user disable --now "$AFZ_UNIT"
      rm -- "$AFZ_TARGET"
      systemctl --user daemon-reload
      systemd-run --user --unit="$AFZ_UNIT" --working-directory="$AFZ_PILOT" --property=Restart=on-failure --property=MemoryMax=192M --property=NoNewPrivileges=yes "$AFZ_NODE" server.mjs
    else
      printf '%s\n' "Unit content changed unexpectedly; preserved it for owner review." >&2
    fi
  fi
  exit "$AFZ_ERROR"
}
trap afz_rollback ERR
install -m 0644 -- "$AFZ_SOURCE" "$AFZ_TARGET"
AFZ_CHANGED=1
systemctl --user stop "$AFZ_UNIT"
systemctl --user daemon-reload
systemctl --user enable "$AFZ_UNIT"
systemctl --user start "$AFZ_UNIT"
[[ "$(systemctl --user show "$AFZ_UNIT" -p Transient --value)" == "no" ]]
[[ "$(systemctl --user show "$AFZ_UNIT" -p FragmentPath --value)" == "$AFZ_TARGET" ]]
[[ "$(systemctl --user is-enabled "$AFZ_UNIT")" == "enabled" ]]
python3 - <<'PY'
import time,urllib.request,urllib.error
for attempt in range(20):
    try:
        assert urllib.request.urlopen('http://127.0.0.1:19870/',timeout=2).status==200
        try:
            urllib.request.urlopen('http://127.0.0.1:19870/api/projects',timeout=2)
            raise AssertionError('Anonymous project API must reject access')
        except urllib.error.HTTPError as error:
            assert error.code==401
        break
    except (OSError,AssertionError):
        if attempt==19: raise
        time.sleep(0.5)
print('LOCAL_HTTP_AND_ACCESS_OK')
PY
trap - ERR
printf '%s\n' "PERSISTENT_PILOT_ENABLED" "Rollback record: $AFZ_RECEIPT"
