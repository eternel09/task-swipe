#!/bin/sh
set -e

# Refuse de démarrer sans configuration : les données sont confidentielles.
if [ -z "$APP_KEY" ]; then
  echo "APP_KEY manquant. Générer une clé : php artisan key:generate --show" >&2
  exit 1
fi

php artisan config:cache
php artisan route:cache

# Attend PostgreSQL puis applique le schéma (sans effet si déjà à jour).
n=0
until php artisan migrate --force; do
  n=$((n + 1))
  if [ "$n" -ge 10 ]; then
    echo "La base PostgreSQL est injoignable. Vérifier DB_HOST, DB_PORT, DB_DATABASE, DB_USERNAME et DB_PASSWORD." >&2
    exit 1
  fi
  echo "Base indisponible, nouvel essai dans 3 s…"
  sleep 3
done

# Crée ou met à jour le premier compte à partir de ADMIN_EMAIL / ADMIN_NAME / ADMIN_PASSWORD.
php artisan hub:user --from-env

exec "$@"
