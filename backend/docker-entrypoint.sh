#!/bin/sh
set -eu

if [ -z "${DATABASE_URL:-}" ] && [ -n "${DATABASE_CONNECTION_STRING:-}" ]; then
  case "$DATABASE_CONNECTION_STRING" in
    postgresql://*@*)
      # Render injects credentials separately. Keep them out of JDBC URLs and logs.
      host_and_database=${DATABASE_CONNECTION_STRING##*@}
      export DATABASE_URL="jdbc:postgresql://$host_and_database"
      ;;
    *)
      printf '%s\n' 'DATABASE_CONNECTION_STRING must be a PostgreSQL connection string.' >&2
      exit 1
      ;;
  esac
fi

exec java -jar /app/scenehouse.jar
