import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import dotenv from 'dotenv';
import { getPool, query } from '../lib/db';

dotenv.config({ path: resolve(process.cwd(), '.env.local') });

async function main() {
  const sqlPath = resolve(
    process.cwd(),
    'supabase/migrations/20261225000000_charan_studio_neon.sql'
  );
  const sql = readFileSync(sqlPath, 'utf8');

  const pool = getPool();
  await pool.query(sql);

  const tables = await query<{ table_name: string }>(
    `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name`
  );

  console.log('Applied schema successfully. Public tables:');
  for (const t of tables) {
    console.log(` - ${t.table_name}`);
  }
  await pool.end();
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
