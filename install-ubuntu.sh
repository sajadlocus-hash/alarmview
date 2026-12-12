#!/usr/bin/env bash
set -euo pipefail

echo "======================================================================"
echo "🇩🇪 AlarmView — نصب خودکار ربات و دیتابیس روی سرور Ubuntu 24.04 (آلمان)"
echo "======================================================================"
echo ""

if [ "$EUID" -ne 0 ]; then
  echo "⚠️  لطفاً اسکریپت را با دسترسی root اجرا کنید:"
  echo "   sudo bash install-ubuntu.sh"
  exit 1
fi

# ------------------------------------------------------------------------------
# 1) دریافت تمام اطلاعات از کاربر در ترمینال
# ------------------------------------------------------------------------------
read -r -p "1) توکن ربات تلگرام از @BotFather (TELEGRAM_BOT_TOKEN): " BOT_TOKEN
while [ -z "$BOT_TOKEN" ]; do
  read -r -p "   ❗️ توکن ربات الزامی است، لطفاً وارد کنید: " BOT_TOKEN
done

read -r -p "2) آیدی عددی ادمین تلگرام از @userinfobot (TELEGRAM_ADMIN_ID): " ADMIN_ID
while [ -z "$ADMIN_ID" ]; do
  read -r -p "   ❗️ آیدی عددی ادمین الزامی است، لطفاً وارد کنید: " ADMIN_ID
done

read -r -p "3) یوزرنیم تلگرام ادمین بدون @ [پیش‌فرض: Meapii]: " ADMIN_USER
ADMIN_USER=${ADMIN_USER:-Meapii}
ADMIN_USER=${ADMIN_USER#@}

SERVER_IP=$(hostname -I | awk '{print $1}')
read -r -p "4) دامنه سرور (مثلاً bot.example.com) یا آی‌پی سرور [پیش‌فرض: ${SERVER_IP}]: " DOMAIN_OR_IP
DOMAIN_OR_IP=${DOMAIN_OR_IP:-$SERVER_IP}

read -r -p "5) پورت داخلی برنامه [پیش‌فرض: 3000]: " APP_PORT
APP_PORT=${APP_PORT:-3000}

read -r -p "6) کلید API لایوکوین‌واچ (LIVECOINWATCH_API_KEY - اختیاری، Enter برای رد کردن): " LCW_KEY

echo ""
echo "----------------------------------------------------------------------"
echo "🗄️  تنظیمات ساخت خودکار دیتابیس PostgreSQL روی سرور"
echo "----------------------------------------------------------------------"
read -r -p "7) آیا دیتابیس PostgreSQL روی همین سرور نصب و ساخته شود؟ (y/n) [پیش‌فرض: y]: " SETUP_PG
SETUP_PG=${SETUP_PG:-y}

DB_HOST=""
DB_PORT="5432"
DB_NAME=""
DB_USER=""
DB_PASS=""

if [[ "$SETUP_PG" =~ ^[Yy]$ ]]; then
  DB_HOST="127.0.0.1"
  read -r -p "   • نام دیتابیس [پیش‌فرض: alarmview_db]: " DB_NAME
  DB_NAME=${DB_NAME:-alarmview_db}

  read -r -p "   • نام یوزر دیتابیس [پیش‌فرض: alarmview_user]: " DB_USER
  DB_USER=${DB_USER:-alarmview_user}

  DEFAULT_DB_PASS=$(openssl rand -hex 12)
  read -r -p "   • پسورد دیتابیس [Enter = ساخت خودکار امن]: " DB_PASS
  DB_PASS=${DB_PASS:-$DEFAULT_DB_PASS}
fi

# تشخیص اینکه کاربر دامنه داده یا IP
IS_DOMAIN="n"
if [[ ! "$DOMAIN_OR_IP" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] && [[ "$DOMAIN_OR_IP" != "localhost" ]]; then
  IS_DOMAIN="y"
fi

SETUP_SSL="n"
SSL_EMAIL=""
if [ "$IS_DOMAIN" = "y" ]; then
  read -r -p "8) آیا وب‌سرور Nginx و گواهی رایگان HTTPS (برای باز شدن Mini App تلگرام) روی دامنه ${DOMAIN_OR_IP} فعال شود؟ (y/n) [پیش‌فرض: y]: " SETUP_SSL
  SETUP_SSL=${SETUP_SSL:-y}
  if [[ "$SETUP_SSL" =~ ^[Yy]$ ]]; then
    read -r -p "   • ایمیل شما برای گواهی Let's Encrypt SSL: " SSL_EMAIL
  fi
  APP_URL="https://${DOMAIN_OR_IP}"
else
  APP_URL="http://${DOMAIN_OR_IP}:${APP_PORT}"
fi

echo ""
echo "⏳ در حال آپدیت مخازن Ubuntu 24.04 و نصب پیش‌نیازها..."
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y curl git ca-certificates gnupg build-essential ufw openssl

# ------------------------------------------------------------------------------
# 2) نصب Node.js 22 LTS و PM2
# ------------------------------------------------------------------------------
if ! command -v node >/dev/null 2>&1 || [[ "$(node -v | cut -d. -f1 | tr -d 'v')" -lt 22 ]]; then
  echo "⏳ در حال نصب Node.js 22 LTS..."
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

echo "✅ Node.js: $(node -v) | NPM: $(npm -v)"

if ! command -v pm2 >/dev/null 2>&1; then
  echo "⏳ در حال نصب PM2 برای اجرای دائمی ربات..."
  npm install -g pm2
fi

# ------------------------------------------------------------------------------
# 3) نصب و ساخت دیتابیس PostgreSQL در Ubuntu 24.04
# ------------------------------------------------------------------------------
if [[ "$SETUP_PG" =~ ^[Yy]$ ]]; then
  echo "⏳ در حال نصب و راه‌اندازی PostgreSQL..."
  apt-get install -y postgresql postgresql-contrib
  systemctl enable --now postgresql

  echo "⏳ در حال ساخت یوزر (${DB_USER}) و دیتابیس (${DB_NAME})..."
  sudo -u postgres psql -v ON_ERROR_STOP=1 <<EOF
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${DB_USER}') THEN
    CREATE ROLE ${DB_USER} WITH LOGIN PASSWORD '${DB_PASS}';
  ELSE
    ALTER ROLE ${DB_USER} WITH LOGIN PASSWORD '${DB_PASS}';
  END IF;
END
\$\$;

SELECT 'CREATE DATABASE ${DB_NAME} OWNER ${DB_USER}'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = '${DB_NAME}')\gexec

GRANT ALL PRIVILEGES ON DATABASE ${DB_NAME} TO ${DB_USER};
EOF

  sudo -u postgres psql -d "${DB_NAME}" -v ON_ERROR_STOP=1 <<EOF
GRANT ALL ON SCHEMA public TO ${DB_USER};
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO ${DB_USER};
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO ${DB_USER};
EOF

  echo "✅ دیتابیس PostgreSQL (${DB_NAME}) با موفقیت ساخته شد."
fi

# ------------------------------------------------------------------------------
# 4) ساخت فایل .env با کلیدهای امنیتی تصادفی
# ------------------------------------------------------------------------------
SESSION_SECRET=$(openssl rand -hex 32)
LCW_ENCRYPTION_KEY=$(openssl rand -hex 32)

cat > .env <<EOF
NODE_ENV=production
PORT=${APP_PORT}
APP_URL=${APP_URL}

TELEGRAM_BOT_TOKEN=${BOT_TOKEN}
BOT_TOKEN=${BOT_TOKEN}
TELEGRAM_ADMIN_ID=${ADMIN_ID}
TELEGRAM_CHAT_ID=${ADMIN_ID}
TELEGRAM_ADMIN_USERNAME=${ADMIN_USER}

LIVECOINWATCH_API_KEY=${LCW_KEY}

SESSION_SECRET=${SESSION_SECRET}
LCW_ENCRYPTION_KEY=${LCW_ENCRYPTION_KEY}

SQL_HOST=${DB_HOST}
SQL_PORT=${DB_PORT}
SQL_DB_NAME=${DB_NAME}
SQL_USER=${DB_USER}
SQL_PASSWORD=${DB_PASS}
SQL_ADMIN_USER=${DB_USER}
SQL_ADMIN_PASSWORD=${DB_PASS}
EOF

chmod 600 .env
echo "✅ فایل .env با موفقیت ساخته شد."

# ------------------------------------------------------------------------------
# 5) نصب پکیج‌های پروژه، ساخت جداول دیتابیس و بیلد فرانت‌اند
# ------------------------------------------------------------------------------
echo "⏳ در حال نصب پکیج‌های پروژه (npm install)..."
npm install --legacy-peer-deps

if [[ "$SETUP_PG" =~ ^[Yy]$ ]]; then
  echo "⏳ در حال ساخت جداول دیتابیس (npm run db:init)..."
  npm run db:init
fi

echo "⏳ در حال بیلد فرانت‌اند (npm run build)..."
npm run build

# ------------------------------------------------------------------------------
# 6) اجرای ۲۴ ساعته با PM2
# ------------------------------------------------------------------------------
echo "⏳ در حال اجرای ربات با PM2..."
pm2 delete alarmview-bot >/dev/null 2>&1 || true
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup systemd -u root --hp /root >/dev/null 2>&1 || true

# ------------------------------------------------------------------------------
# 7) تنظیم Nginx و SSL در صورت داشتن دامنه
# ------------------------------------------------------------------------------
if [[ "$SETUP_SSL" =~ ^[Yy]$ ]] && [ "$IS_DOMAIN" = "y" ]; then
  echo "⏳ در حال نصب و تنظیم Nginx + Certbot SSL برای ${DOMAIN_OR_IP}..."
  apt-get install -y nginx certbot python3-certbot-nginx

  cat > "/etc/nginx/sites-available/alarmview" <<EOF
server {
    listen 80;
    server_name ${DOMAIN_OR_IP};

    location / {
        proxy_pass http://127.0.0.1:${APP_PORT};
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_cache_bypass \$http_upgrade;
    }
}
EOF

  ln -sf /etc/nginx/sites-available/alarmview /etc/nginx/sites-enabled/alarmview
  rm -f /etc/nginx/sites-enabled/default
  nginx -t && systemctl reload nginx

  if [ -n "$SSL_EMAIL" ]; then
    certbot --nginx -d "${DOMAIN_OR_IP}" --non-interactive --agree-tos -m "${SSL_EMAIL}" --redirect || true
  fi
fi

# باز کردن پورت‌ها در فایروال در صورت فعال بودن UFW
if ufw status | grep -q "Status: active"; then
  ufw allow 22/tcp >/dev/null 2>&1 || true
  ufw allow 80/tcp >/dev/null 2>&1 || true
  ufw allow 443/tcp >/dev/null 2>&1 || true
  ufw allow "${APP_PORT}/tcp" >/dev/null 2>&1 || true
fi

echo ""
echo "======================================================================"
echo "🎉 نصب و راه‌اندازی با موفقیت به پایان رسید!"
echo "======================================================================"
echo "• آدرس پنل و مینی‌اپ:  ${APP_URL}"
if [[ "$SETUP_PG" =~ ^[Yy]$ ]]; then
  echo "• دیتابیس PostgreSQL: ${DB_NAME} (User: ${DB_USER})"
fi
echo "• مشاهده وضعیت ربات:  pm2 status"
echo "• مشاهده لاگ زنده:    pm2 logs alarmview-bot"
echo "• تغییر مجدد تنظیمات در ترمینال: npm run setup"
echo "======================================================================"
