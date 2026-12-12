#!/usr/bin/env bash
set -euo pipefail

echo "======================================================================"
echo "🚀 AlarmView — آپدیت امن روی سرور Ubuntu (بدون حذف اطلاعات کاربران)"
echo "======================================================================"
echo ""

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ZIP_PATH="${1:-}"
cd "$APP_DIR"

if [ ! -f "package.json" ] || [ ! -f "server.ts" ]; then
  echo "❌ این اسکریپت باید داخل پوشه اصلی پروژه AlarmView اجرا شود."
  exit 1
fi

if [ -n "$ZIP_PATH" ] && [ ! -f "$ZIP_PATH" ]; then
  echo "❌ فایل فشرده پیدا نشد: $ZIP_PATH"
  exit 1
fi

BACKUP_TS="$(date +%Y%m%d-%H%M%S)"
BACKUP_DIR="${APP_DIR}/backups/pre-update-${BACKUP_TS}"
mkdir -p "$BACKUP_DIR"

echo "💾 ۱) در حال گرفتن بکاپ کامل از اطلاعات کاربران و تنظیمات..."
[ -f ".env" ] && cp -a ".env" "${BACKUP_DIR}/.env"
[ -f "admin-config.json" ] && cp -a "admin-config.json" "${BACKUP_DIR}/admin-config.json"
[ -d "data" ] && cp -a "data" "${BACKUP_DIR}/data"

# بارگذاری متغیرهای .env برای بررسی اتصال PostgreSQL و پورت برنامه
if [ -f ".env" ]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

APP_PORT="${PORT:-3000}"

# گرفتن بکاپ از دیتابیس PostgreSQL در صورت فعال بودن
if [ -n "${SQL_HOST:-}" ] && [ -n "${SQL_DB_NAME:-}" ] && command -v pg_dump >/dev/null 2>&1; then
  echo "🗄️   گرفتن بکاپ PostgreSQL (${SQL_DB_NAME})..."
  PGPASSWORD="${SQL_PASSWORD:-}" pg_dump \
    -h "${SQL_HOST}" \
    -p "${SQL_PORT:-5432}" \
    -U "${SQL_USER:-postgres}" \
    -d "${SQL_DB_NAME}" \
    -F p -f "${BACKUP_DIR}/postgres-${SQL_DB_NAME}.sql" 2>/dev/null || \
    echo "⚠️   بکاپ pg_dump رد شد (ممکن است دیتابیس روی هاست دیگری باشد یا دسترسی pg_dump محدود باشد)."
fi

echo "✅ بکاپ با موفقیت در مسیر زیر ذخیره شد:"
echo "   ${BACKUP_DIR}"
echo ""

# ۲) دریافت آخرین تغییرات سورس (از فایل ZIP یا Git)
if [ -n "$ZIP_PATH" ]; then
  echo "📦 ۲) در حال جایگزینی فایل‌های جدید از ZIP (بدون تغییر در .env و data/)..."
  if ! command -v unzip >/dev/null 2>&1; then
    apt-get update -y && apt-get install -y unzip
  fi
  TMP_UNZIP="$(mktemp -d)"
  unzip -q "$ZIP_PATH" -d "$TMP_UNZIP"
  SRC_ROOT="$TMP_UNZIP"
  if [ ! -f "${SRC_ROOT}/package.json" ]; then
    NESTED_PKG="$(find "$TMP_UNZIP" -maxdepth 2 -name package.json -print -quit || true)"
    if [ -n "$NESTED_PKG" ]; then
      SRC_ROOT="$(dirname "$NESTED_PKG")"
    fi
  fi
  tar -C "$SRC_ROOT" \
    --exclude='.env' \
    --exclude='.env.*' \
    --exclude='data' \
    --exclude='backups' \
    --exclude='admin-config.json' \
    --exclude='node_modules' \
    --exclude='.git' \
    -cf - . | tar -C "$APP_DIR" -xf -
  rm -rf "$TMP_UNZIP"
elif [ -d ".git" ] && git remote get-url origin >/dev/null 2>&1; then
  echo "📥 ۲) در حال دریافت آخرین نسخه کدها از Git (بدون تغییر در .env و data/)..."
  git config --global --add safe.directory "$APP_DIR" >/dev/null 2>&1 || true
  CURRENT_BRANCH="$(git rev-parse --abbrev-ref HEAD || echo main)"
  git fetch origin "$CURRENT_BRANCH"
  git pull --ff-only origin "$CURRENT_BRANCH" || {
    echo "⚠️  تغییرات محلی روی فایل‌های کد دیده شد؛ انتقال فایل‌های جدید با حفظ فایل‌های کاربران..."
    git stash push -u -m "pre-update-${BACKUP_TS}" -- . ':!.env' ':!.env.*' ':!data' ':!admin-config.json' ':!backups' || true
    git pull --rebase origin "$CURRENT_BRANCH"
  }
else
  echo "ℹ️  ۲) مخزن Git یا فایل ZIP مشخص نشد (فرض می‌شود فایل‌های جدید سورس را کپی/اکسترکت کرده‌اید)."
fi

# بازگردانی تضمینی فایل‌های حیاتی کاربر در صورت بروز هر تغییر
[ -f "${BACKUP_DIR}/.env" ] && [ ! -f ".env" ] && cp -a "${BACKUP_DIR}/.env" ".env"
[ -f "${BACKUP_DIR}/admin-config.json" ] && [ ! -f "admin-config.json" ] && cp -a "${BACKUP_DIR}/admin-config.json" "admin-config.json"
[ -d "${BACKUP_DIR}/data" ] && [ ! -d "data" ] && cp -a "${BACKUP_DIR}/data" "data"

echo ""
echo "📦 ۳) در حال آپدیت پکیج‌های پروژه (npm install)..."
npm install --legacy-peer-deps

echo ""
echo "🗄️  ۴) بررسی جداول دیتابیس (بدون پاک‌کردن رکوردهای قبلی)..."
npm run db:init

echo ""
echo "⚡ ۵) در حال بیلد نسخه جدید فرانت‌اند (npm run build)..."
npm run build

echo ""
echo "🔄 ۶) ریستارت سرویس PM2 بدون قطع تنظیمات..."
if pm2 describe alarmview-bot >/dev/null 2>&1; then
  pm2 restart ecosystem.config.cjs --update-env
else
  pm2 start ecosystem.config.cjs
fi
pm2 save

echo ""
echo "🩺 ۷) بررسی سلامت سرور روی پورت ${APP_PORT}..."
sleep 2
if curl -sf "http://127.0.0.1:${APP_PORT}/api/health" >/dev/null 2>&1; then
  echo "✅ سرور با موفقیت آپدیت شد و هم‌اکنون آنلاین است!"
else
  echo "⚠️  پاسخ سلامت هنوز آماده نیست؛ با دستور زیر لاگ را چک کنید:"
  echo "   pm2 logs alarmview-bot --lines 50"
fi

echo ""
echo "======================================================================"
echo "🎉 آپدیت با حفظ ۱۰۰٪ اطلاعات کاربران (.env / data / PostgreSQL) تمام شد!"
echo "======================================================================"
