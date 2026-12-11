#!/bin/sh
# Encrypted MongoDB backup of north_${NORTH_ENV:-prod} only, to the owner's backup folder.
# Requires `age` and the owner's public key in NORTH_BACKUP_RECIPIENT. Retention: NORTH_BACKUP_DAYS (default 7).
set -eu
ENV="${NORTH_ENV:-prod}"; DIR="${NORTH_BACKUP_DIR:?set NORTH_BACKUP_DIR}"; DAYS="${NORTH_BACKUP_DAYS:-7}"
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
docker compose -f infra/docker-compose.yml exec -T mongo sh -c "mongodump --quiet --archive --db north_${ENV} --uri \"\$(cat /run/secrets/mongodb_uri)\"" \
  | age -r "${NORTH_BACKUP_RECIPIENT:?owner age public key}" > "${DIR}/north_${ENV}_${STAMP}.archive.age"
find "${DIR}" -name "north_${ENV}_*.archive.age" -mtime +"${DAYS}" -delete
echo "backup north_${ENV}_${STAMP} written; files older than ${DAYS} days removed"
