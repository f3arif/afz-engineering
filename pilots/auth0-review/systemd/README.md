# AFZ Engineering pilot user service

This definition replaces only the matching transient `afz-engineering-auth0-pilot.service` on the canonical ZBook checkout. It uses the same Node executable, working directory, on-failure restart and 192 MiB memory cap. A five-second restart delay avoids a tight restart loop. No credentials are stored in the unit.

The user's existing `Linger=yes` setting allows the user manager to start at boot. The installer checks that setting and never changes it. It does not restart the user manager, reboot the host or modify Tailscale.

From `pilots/auth0-review/`:

```sh
bash tools/install-user-service.sh --check
bash tools/install-user-service.sh --apply
```

The check requires the expected active transient unit, the canonical working directory, local settings/membership files, a valid systemd definition and no existing persistent unit. It performs no installation. Apply saves the old transient definition and installed source in a private rollback directory, installs the persistent definition, stops only this pilot, reloads the user unit definitions, enables the service under default.target and starts it. An activation failure restores this pilot's original transient command when the installed file still matches the reviewed source. The private settings and memberships are never changed.

After installation, verify:

```sh
systemctl --user is-enabled afz-engineering-auth0-pilot.service
systemctl --user show afz-engineering-auth0-pilot.service -p ActiveState -p Transient -p FragmentPath
```

Expected: enabled, active, Transient=no, and the unit in ~/.config/systemd/user/. Confirm the private HTTPS home returns 200 and anonymous project APIs return 401. A completed host reboot is a separate observation; enabled linkage plus existing linger establishes configuration, not an observed reboot test.

For rollback, first confirm that the persistent file still matches this definition and that the recorded prior state was transient. Run as the same normal ZBook user:

```sh
cmp systemd/afz-engineering-auth0-pilot.service "$HOME/.config/systemd/user/afz-engineering-auth0-pilot.service"
systemctl --user disable --now afz-engineering-auth0-pilot.service
rm -- "$HOME/.config/systemd/user/afz-engineering-auth0-pilot.service"
systemctl --user daemon-reload
systemd-run --user --unit=afz-engineering-auth0-pilot --working-directory="$HOME/AFZ/Engineering/afz-engineering/pilots/auth0-review" --property=Restart=on-failure --property=MemoryMax=192M --property=NoNewPrivileges=yes "$HOME/.local/bin/node" server.mjs
```

Verify the original transient pilot serves normally. Preserve the private rollback record. Keep the dedicated private HTTPS handler and credentials in place; this rollback concerns only service persistence.
