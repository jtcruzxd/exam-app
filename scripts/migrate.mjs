import { readFileSync } from 'node:fs';
import postgres from 'postgres';

// Load DATABASE_URL from .env.local
const env = readFileSync(new URL('../.env.local', import.meta.url), 'utf8');
const match = env.match(/^DATABASE_URL=(.+)$/m);
if (!match) {
  console.error('DATABASE_URL not found in .env.local');
  process.exit(1);
}

const sql = postgres(match[1].trim(), { ssl: 'require', max: 1 });

const files = process.argv.slice(2);
if (files.length === 0) {
  console.error('Usage: node scripts/migrate.mjs <sql-file> [more sql files...]');
  process.exit(1);
}

for (const file of files) {
  const raw = readFileSync(file, 'utf8');
  // strip comment-only lines is unnecessary; postgres handles comments
  console.log(`Running ${file}...`);
  await sql.unsafe(raw);
  console.log(`Done: ${file}`);
}

await sql.end();
console.log('Migration complete.');
