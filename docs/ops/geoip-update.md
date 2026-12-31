# GeoIP files (country + city) for visit statistics

The site counts visits per country and per city with offline DB-IP Lite files (CC-BY 4.0, credited on
`/privacy`). The IP is looked up in memory only, never stored or logged.

- `GEOIP_CITY_DB_PATH` — DB-IP «IP to City Lite» (about 130 MB). When set, only this file is loaded: it has the
  country too.
- `GEOIP_DB_PATH` — DB-IP «IP to Country Lite». Fallback when the city file is missing or unreadable.

The app reads the file once, lazily, into one buffer, so expect about +130 MB resident memory with the city file.
It re-reads the file only after a restart, which the script below does.

## Compose (app service)

```yaml
    environment:
      GEOIP_DB_PATH: /geoip/dbip-country-lite.mmdb
      GEOIP_CITY_DB_PATH: /geoip/dbip-city-lite.mmdb
    volumes:
      - /opt/geoip:/geoip:ro
```

## `/opt/ops/geoip-update.sh` (replaces the country-only script; monthly cron)

```bash
#!/usr/bin/env bash
# Downloads DB-IP Country Lite and City Lite (this month, else last month), checks them, keeps .prev, restarts the app.
set -euo pipefail
DIR=/opt/geoip
APP_DIR=/opt/app            # adjust: directory with the compose file
APP_SERVICE=web             # adjust: compose service name
mkdir -p "$DIR"
cd "$DIR"

fetch() { # $1 = country|city, $2 = minimum size in bytes
  local kind=$1 min=$2 month url tmp size
  tmp=$(mktemp "$DIR/.dbip-$kind.XXXXXX")
  for month in "$(date -u +%Y-%m)" "$(date -u -d "$(date -u +%Y-%m-15) -1 month" +%Y-%m)"; do
    url="https://download.db-ip.com/free/dbip-$kind-lite-$month.mmdb.gz"
    if curl -fsSL --max-time 600 "$url" | gunzip -c > "$tmp" 2>/dev/null; then
      size=$(stat -c %s "$tmp")
      if [ "$size" -ge "$min" ] && grep -aq 'MaxMind.com' <(tail -c 200000 "$tmp"); then
        [ -f "dbip-$kind-lite.mmdb" ] && cp -f "dbip-$kind-lite.mmdb" "dbip-$kind-lite.mmdb.prev"
        chmod 644 "$tmp"
        mv -f "$tmp" "dbip-$kind-lite.mmdb"
        echo "geoip: $kind $month ($size bytes)"
        return 0
      fi
      echo "geoip: $kind $month rejected ($size bytes)" >&2
    fi
  done
  rm -f "$tmp"
  echo "geoip: $kind not updated, keeping the current file" >&2
  return 1
}

changed=0
fetch country 3000000 && changed=1 || true
fetch city 50000000 && changed=1 || true

if [ "$changed" = 1 ]; then
  cd "$APP_DIR" && docker compose restart "$APP_SERVICE"
fi
```

Cron (unchanged schedule, e.g. the 3rd of each month):

```
15 4 3 * * /opt/ops/geoip-update.sh >> /var/log/geoip-update.log 2>&1
```

Rollback: `cp /opt/geoip/dbip-city-lite.mmdb.prev /opt/geoip/dbip-city-lite.mmdb` and restart the app, or remove
`GEOIP_CITY_DB_PATH` to go back to country only.
