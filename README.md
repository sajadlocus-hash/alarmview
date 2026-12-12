# AlarmView — راهنمای سریع نصب روی سرور Ubuntu 24.04 (آلمان) + ساخت دیتابیس PostgreSQL

این سورس به طور کامل برای اجرا روی **Ubuntu 24.04 LTS** آماده شده است و دو روش نصب دارد:
1. **روش ۱ (فوق‌سریع — خودکار در ترمینال):** اسکریپت `install-ubuntu.sh` که خودش در ترمینال توکن ربات، آیدی ادمین، دامنه/IP و مشخصات دیتابیس را از شما می‌پرسد، Node.js 22، دیتابیس PostgreSQL و PM2 را نصب می‌کند و ربات را ۲۴ ساعته بالا می‌آورد.
2. **روش ۲ (گام‌به‌گام دستی در ترمینال):** نصب دستی پکیج‌ها، ساخت دیتابیس PostgreSQL و اجرای ویزارد تعاملی `npm run setup` که تمام تنظیمات را در ترمینال از شما می‌گیرد.

---

## روش ۱: نصب یک‌خطی و تعاملی روی سرور Ubuntu 24.04 (پیشنهادی)

وقتی با SSH وارد سرور آلمان (Ubuntu 24.04) شدید، وارد پوشه پروژه شوید و فقط این دستور را بزنید:

```bash
chmod +x install-ubuntu.sh
sudo bash install-ubuntu.sh
```

**این اسکریپت در ترمینال به ترتیب از شما می‌پرسد:**
1. `TELEGRAM_BOT_TOKEN` (توکن ربات از `@BotFather`)
2. `TELEGRAM_ADMIN_ID` (آیدی عددی اکانت تلگرام شما از `@userinfobot`)
3. `TELEGRAM_ADMIN_USERNAME` (یوزرنیم تلگرام بدون `@`)
4. دامنه سرور یا IP سرور (و پورت، پیش‌فرض `3000`)
5. کلید `LIVECOINWATCH_API_KEY` (اختیاری)
6. نام دیتابیس، یوزر و پسورد **PostgreSQL** (خودش PostgreSQL 16 را نصب می‌کند، دیتابیس و جداول را می‌سازد و متصل می‌کند)
7. راه‌اندازی ۲۴ ساعته با **PM2** و (در صورت داشتن دامنه) تنظیم خودکار **Nginx + SSL رایگان**.

---

## روش ۲: آموزش گام‌به‌گام نصب دستی و ساخت دیتابیس PostgreSQL روی Ubuntu 24.04

اگر می‌خواهید مرحله به مرحله خودتان در ترمینال دستورات را وارد کنید:

### مرحله ۱: آپدیت سرور و نصب Node.js 22 LTS + PostgreSQL + PM2

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y curl git build-essential postgresql postgresql-contrib openssl

# نصب Node.js 22 LTS
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs

# نصب PM2 برای روشن ماندن ۲۴ ساعته ربات
sudo npm install -g pm2
```

### مرحله ۲: آموزش ساخت دیتابیس PostgreSQL روی سرور Ubuntu 24.04

سرویس PostgreSQL را روشن کنید و یک دیتابیس (`alarmview_db`) و یوزر (`alarmview_user`) بسازید (به جای `YOUR_DB_PASSWORD` رمز دلخواه خودتان را بگذارید):

```bash
sudo systemctl enable --now postgresql

# ۱) ساخت یوزر و دیتابیس
sudo -u postgres psql -c "CREATE USER alarmview_user WITH PASSWORD 'YOUR_DB_PASSWORD';"
sudo -u postgres psql -c "CREATE DATABASE alarmview_db OWNER alarmview_user;"
sudo -u postgres psql -c "GRANT ALL PRIVILEGES ON DATABASE alarmview_db TO alarmview_user;"

# ۲) دادن دسترسی کامل Schema در PostgreSQL 16 (مخصوص Ubuntu 24.04)
sudo -u postgres psql -d alarmview_db -c "GRANT ALL ON SCHEMA public TO alarmview_user;"
sudo -u postgres psql -d alarmview_db -c "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO alarmview_user;"
sudo -u postgres psql -d alarmview_db -c "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO alarmview_user;"
```

### مرحله ۳: نصب پکیج‌های پروژه و ورود تنظیمات در ترمینال (`npm run setup`)

وارد پوشه سورس ربات شوید و دستورات زیر را بزنید:

```bash
# ۱) نصب پکیج‌ها
npm install

# ۲) اجرای ویزارد ترمینال (همه توکن‌ها، آیدی ادمین و مشخصات دیتابیس را در ترمینال از شما می‌پرسد و .env را می‌سازد)
npm run setup

# ۳) ساخت و بررسی خودکار تمام جداول دیتابیس PostgreSQL
npm run db:init

# ۴) بیلد فرانت‌اند مینی‌اپ و پنل وب
npm run build
```

### مرحله ۴: اجرای دائمی (۲۴ ساعته) ربات روی سرور با PM2

```bash
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup
```

### دستورات مدیریت ربات روی سرور

```bash
# مشاهده وضعیت روشن بودن ربات
pm2 status

# مشاهده لاگ‌های لحظه‌ای ربات و آلارم‌ها
pm2 logs alarmview-bot

# ریستارت ربات پس از تغییر تنظیمات
pm2 restart alarmview-bot

# تغییر دوباره توکن، دامنه یا دیتابیس در ترمینال
npm run setup && pm2 restart alarmview-bot
```
