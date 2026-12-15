# Deploy da BAEMUN em uma única VPS (Docker Compose)

## 1. Requisitos na VPS
- Ubuntu 22.04+ (1 vCPU / 1 GB RAM já atende com folga)
- Docker + Docker Compose plugin instalados
- Domínio apontado (registro `A`) para o IP da VPS

## 2. Subir a aplicação + PostgreSQL + Nginx

```bash
git clone https://github.com/outfybrasil/Baemun.saude.git /opt/baemun
cd /opt/baemun

cp .env.vps.example .env
# Edite o .env com senhas fortes (POSTGRES_PASSWORD, JWT_SECRET, ADMIN_PASSWORD)
nano .env

docker compose up -d --build
```

O banco de dados inicia isolado na rede interna do Docker (`baemun_internal`), **sem porta pública exposta**, e as migrações + conta da Rachel + grade padrão (Seg–Sex) são criadas automaticamente na primeira inicialização.

- Site institucional: `https://seu-dominio/`
- Agendamento público: `https://seu-dominio/agendar/`
- Painel da Rachel: `https://seu-dominio/admin/`

## 3. Ativar HTTPS (Let's Encrypt / Certbot)

```bash
sudo apt-get update && sudo apt-get install -y certbot
sudo certbot certonly --webroot -w /var/www/certbot -d baemunsaude.com.br -d www.baemunsaude.com.br
```

Depois descomente o bloco `listen 443 ssl` em `deploy/nginx/baemun.conf` e recarregue o Nginx:

```bash
docker compose restart nginx
```

## 4. Ativar backup diário automático do PostgreSQL

```bash
chmod +x /opt/baemun/deploy/backup/backup-postgres.sh
crontab -e
```

Adicione a linha abaixo (backup diário às 03h00 com retenção de 14 dias em `/var/backups/baemun`):

```cron
0 3 * * * /opt/baemun/deploy/backup/backup-postgres.sh >> /var/log/baemun-backup.log 2>&1
```

### Restaurar um backup (se necessário)

```bash
gunzip -c /var/backups/baemun/baemun_DATA.sql.gz | docker exec -i baemun_db psql -U baemun -d baemun
```
