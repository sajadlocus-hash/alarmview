import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

const ENV_PATH = path.resolve(process.cwd(), '.env');

function parseExistingEnv(): Record<string, string> {
  const out: Record<string, string> = {};
  if (!fs.existsSync(ENV_PATH)) return out;
  const content = fs.readFileSync(ENV_PATH, 'utf8');
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim();
    out[key] = val;
  }
  return out;
}

async function ask(
  rl: readline.Interface,
  promptText: string,
  defaultValue = '',
): Promise<string> {
  const hint = defaultValue ? ` [${defaultValue}]` : '';
  const answer = (await rl.question(`${promptText}${hint}: `)).trim();
  return answer || defaultValue;
}

async function main() {
  const rl = readline.createInterface({ input, output });
  const existing = parseExistingEnv();

  console.log('\n====================================================================');
  console.log('🚀 راه‌اندازی تعاملی ربات و سرور AlarmView در ترمینال (Ubuntu 24.04)');
  console.log('====================================================================');
  console.log('هر سوال را پاسخ دهید و Enter بزنید (مقدار پیش‌فرض داخل کروشه است).\n');

  const botToken = await ask(
    rl,
    '1) توکن ربات تلگرام از @BotFather (TELEGRAM_BOT_TOKEN)',
    existing.TELEGRAM_BOT_TOKEN || '',
  );

  const adminId = await ask(
    rl,
    '2) آیدی عددی ادمین تلگرام از @userinfobot (TELEGRAM_ADMIN_ID)',
    existing.TELEGRAM_ADMIN_ID || '',
  );

  const adminUsername = await ask(
    rl,
    '3) یوزرنیم تلگرام ادمین بدون @ (TELEGRAM_ADMIN_USERNAME)',
    existing.TELEGRAM_ADMIN_USERNAME || 'Meapii',
  );

  const port = await ask(
    rl,
    '4) پورت اجرای سرور (PORT)',
    existing.PORT || '3000',
  );

  const appUrl = await ask(
    rl,
    '5) آدرس عمومی سایت یا دامنه HTTPS برای مینی‌اپ (APP_URL)',
    existing.APP_URL || `http://localhost:${port}`,
  );

  const lcwKey = await ask(
    rl,
    '6) کلید API لایوکوین‌واچ (LIVECOINWATCH_API_KEY - اختیاری)',
    existing.LIVECOINWATCH_API_KEY || '',
  );

  console.log('\n--------------------------------------------------------------------');
  console.log('🗄️  تنظیمات دیتابیس PostgreSQL روی سرور');
  console.log('--------------------------------------------------------------------');
  const usePostgresAns = await ask(
    rl,
    '7) آیا می‌خواهید دیتابیس PostgreSQL سرور را متصل کنید؟ (y/n)',
    existing.SQL_HOST ? 'y' : 'y',
  );
  const usePostgres = /^y(es)?$/i.test(usePostgresAns);

  let sqlHost = '';
  let sqlPort = '5432';
  let sqlDbName = '';
  let sqlUser = '';
  let sqlPassword = '';

  if (usePostgres) {
    sqlHost = await ask(
      rl,
      '   • آدرس هاست دیتابیس (SQL_HOST)',
      existing.SQL_HOST || '127.0.0.1',
    );
    sqlPort = await ask(
      rl,
      '   • پورت دیتابیس (SQL_PORT)',
      existing.SQL_PORT || '5432',
    );
    sqlDbName = await ask(
      rl,
      '   • نام دیتابیس (SQL_DB_NAME)',
      existing.SQL_DB_NAME || 'alarmview_db',
    );
    sqlUser = await ask(
      rl,
      '   • یوزر دیتابیس (SQL_USER)',
      existing.SQL_USER || 'alarmview_user',
    );
    sqlPassword = await ask(
      rl,
      '   • رمز عبور دیتابیس (SQL_PASSWORD)',
      existing.SQL_PASSWORD || crypto.randomBytes(12).toString('hex'),
    );
  }

  rl.close();

  const sessionSecret =
    existing.SESSION_SECRET &&
    existing.SESSION_SECRET !==
      'change_this_to_a_long_random_secret_at_least_32_chars' &&
    existing.SESSION_SECRET.length >= 32
      ? existing.SESSION_SECRET
      : crypto.randomBytes(32).toString('hex');

  const encryptionKey =
    existing.LCW_ENCRYPTION_KEY &&
    existing.LCW_ENCRYPTION_KEY !==
      'change_this_to_another_random_key_at_least_32_chars' &&
    existing.LCW_ENCRYPTION_KEY.length >= 32
      ? existing.LCW_ENCRYPTION_KEY
      : crypto.randomBytes(32).toString('hex');

  const envLines = [
    '# ==============================================================================',
    '# AlarmView — تنظیمات سرور تولید شده توسط ترمینال (npm run setup)',
    '# ==============================================================================',
    `NODE_ENV=production`,
    `PORT=${port}`,
    `APP_URL=${appUrl}`,
    '',
    '# --- Telegram Bot & Owner ---',
    `TELEGRAM_BOT_TOKEN=${botToken}`,
    `BOT_TOKEN=${botToken}`,
    `TELEGRAM_ADMIN_ID=${adminId}`,
    `TELEGRAM_CHAT_ID=${adminId}`,
    `TELEGRAM_ADMIN_USERNAME=${adminUsername.replace(/^@/, '')}`,
    '',
    '# --- LiveCoinWatch API ---',
    `LIVECOINWATCH_API_KEY=${lcwKey}`,
    '',
    '# --- Security Keys (Auto-Generated) ---',
    `SESSION_SECRET=${sessionSecret}`,
    `LCW_ENCRYPTION_KEY=${encryptionKey}`,
    `ADMIN_EMAIL=${existing.ADMIN_EMAIL || ''}`,
    '',
    '# --- PostgreSQL Database ---',
    `SQL_HOST=${sqlHost}`,
    `SQL_PORT=${sqlPort}`,
    `SQL_DB_NAME=${sqlDbName}`,
    `SQL_USER=${sqlUser}`,
    `SQL_PASSWORD=${sqlPassword}`,
    `SQL_ADMIN_USER=${sqlUser}`,
    `SQL_ADMIN_PASSWORD=${sqlPassword}`,
    '',
  ];

  fs.writeFileSync(ENV_PATH, envLines.join('\n'), { mode: 0o600 });
  console.log(`\n✅ فایل تنظیمات .env با موفقیت ذخیره شد (${ENV_PATH}).`);

  if (usePostgres && sqlHost && sqlDbName) {
    process.env.SQL_HOST = sqlHost;
    process.env.SQL_PORT = sqlPort;
    process.env.SQL_DB_NAME = sqlDbName;
    process.env.SQL_USER = sqlUser;
    process.env.SQL_PASSWORD = sqlPassword;

    console.log('⏳ در حال تست اتصال به PostgreSQL و ساخت جداول...');
    const { ensurePostgresSchema, createPool } = await import('../src/db/index.ts');
    const ok = await ensurePostgresSchema();
    if (ok) {
      console.log('✅ جداول دیتابیس PostgreSQL با موفقیت ساخته و آماده شدند!');
    } else {
      console.log(
        '⚠️ اتصال به PostgreSQL برقرار نشد. مطمئن شوید سرویس postgresql روشن است و دیتابیس/یوزر را طبق راهنما ساخته‌اید، سپس دستور npm run db:init را بزنید.',
      );
    }
    await createPool().end().catch(() => {});
  }

  console.log('\n🎉 تنظیمات تمام شد! برای بیلد و اجرای ربات روی سرور:');
  console.log('   npm run build && npm run start:server\n');
}

void main();
