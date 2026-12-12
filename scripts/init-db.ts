import 'dotenv/config';
import { createPool, ensurePostgresSchema, isSqlConfigured } from '../src/db/index.ts';

async function main() {
  console.log('\n======================================================');
  console.log('🗄️  AlarmView — ساخت و بررسی جداول دیتابیس PostgreSQL');
  console.log('======================================================\n');

  if (!isSqlConfigured()) {
    console.log(
      'ℹ️  متغیرهای SQL_HOST و SQL_DB_NAME در فایل .env تنظیم نشده‌اند.',
    );
    console.log(
      '   ربات در حال حاضر از دیتابیس فایل‌محور (پوشه data/) استفاده می‌کند.',
    );
    console.log(
      '   برای تنظیم تعاملی دیتابیس در ترمینال دستور زیر را بزنید:\n   npm run setup\n',
    );
    process.exit(0);
  }

  console.log(
    `⏳ در حال اتصال به PostgreSQL (${process.env.SQL_HOST}:${process.env.SQL_PORT || '5432'} / DB: ${process.env.SQL_DB_NAME})...`,
  );

  const ok = await ensurePostgresSchema();
  if (!ok) {
    console.error(
      '\n❌ خطا در اتصال یا ساخت جداول دیتابیس PostgreSQL. لطفاً مشخصات SQL_* در فایل .env را بررسی کنید.\n',
    );
    process.exit(1);
  }

  const pool = createPool();
  const res = await pool.query<{ tablename: string }>(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`,
  );

  console.log('\n✅ اتصال برقرار شد و تمام جداول با موفقیت ساخته شدند:');
  for (const row of res.rows) {
    console.log(`   • ${row.tablename}`);
  }
  console.log('\n🎉 دیتابیس سرور آماده استفاده است!\n');
  await pool.end();
}

void main();
