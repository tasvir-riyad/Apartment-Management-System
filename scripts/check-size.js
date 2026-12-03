const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  const dbSizeRes = await prisma.$queryRawUnsafe(
    'SELECT pg_size_pretty(pg_database_size(current_database())) as total_db_size, pg_database_size(current_database())::text as total_bytes'
  );
  const tables = await prisma.$queryRawUnsafe(`
    SELECT 
      tablename,
      pg_size_pretty(pg_total_relation_size('"' || schemaname || '"."' || tablename || '"')) as size,
      pg_total_relation_size('"' || schemaname || '"."' || tablename || '"')::text as bytes
    FROM pg_tables 
    WHERE schemaname = 'public' 
    ORDER BY pg_total_relation_size('"' || schemaname || '"."' || tablename || '"') DESC
  `);
  console.log(JSON.stringify({ dbSizeRes, tables }, null, 2));
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
