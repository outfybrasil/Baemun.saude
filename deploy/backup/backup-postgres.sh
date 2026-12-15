#!/usr/bin/env bash
set -euo pipefail

# Backup diário do PostgreSQL da BAEMUN (executar via cron na VPS)
# Exemplo de crontab (todos os dias às 03:00):
#   0 3 * * * /opt/baemun/deploy/backup/backup-postgres.sh >> /var/log/baemun-backup.log 2>&1

BACKUP_DIR="${BACKUP_DIR:-/var/backups/baemun}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
CONTAINER_NAME="${CONTAINER_NAME:-baemun_db}"
POSTGRES_USER="${POSTGRES_USER:-baemun}"
POSTGRES_DB="${POSTGRES_DB:-baemun}"

mkdir -p "$BACKUP_DIR"
TIMESTAMP="$(date +%Y-%m-%d_%H-%M-%S)"
OUTPUT_FILE="$BACKUP_DIR/baemun_${TIMESTAMP}.sql.gz"

echo "[$(date -Iseconds)] Iniciando backup do banco $POSTGRES_DB..."
docker exec "$CONTAINER_NAME" pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --no-acl | gzip > "$OUTPUT_FILE"

# Remove backups mais antigos que RETENTION_DAYS
find "$BACKUP_DIR" -type f -name "baemun_*.sql.gz" -mtime +"$RETENTION_DAYS" -delete

echo "[$(date -Iseconds)] Backup concluído: $OUTPUT_FILE"
