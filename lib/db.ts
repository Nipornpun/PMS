import mysql, { Pool } from "mysql2/promise";

const MYSQL_HOST = process.env.MYSQL_HOST || "localhost";
const MYSQL_USER = process.env.MYSQL_USER || "root";
const MYSQL_PASSWORD = process.env.MYSQL_PASSWORD || "";
const MYSQL_DB = process.env.MYSQL_DB || "";

const pools = new Map<string, Pool>();

function getKey(db: string) {
  return `${MYSQL_HOST}|${MYSQL_USER}|${db}`;
}

export function getPool(db: string = MYSQL_DB) {
  const key = getKey(db);
  let pool = pools.get(key);
  if (!pool) {
    pool = mysql.createPool({
      host: MYSQL_HOST,
      user: MYSQL_USER,
      password: MYSQL_PASSWORD,
      database: db,
      waitForConnections: true,
      connectionLimit: 5,
      queueLimit: 0,
      namedPlaceholders: true,
    });
    pools.set(key, pool);
  }
  return pool;
}

// Returns the booking table name for the selected database
export function getCustomerTable(db?: string): string {
  const d = (db || MYSQL_DB || "").toLowerCase();
  // Special case: the backup database uses a different table name
  if (d === "hhakfo_back") return "customer_back";
  return "customer";
}

export async function ping(db?: string) {
  const pool = getPool(db || MYSQL_DB);
  const [rows] = await pool.query("SELECT VERSION() AS version, DATABASE() AS db");
  return (rows as any[])[0];
}

export async function listTables(db?: string): Promise<string[]> {
  const pool = getPool(db || MYSQL_DB);
  const [rows] = await pool.query("SHOW TABLES");
  const arr = rows as any[];
  if (!arr.length) return [];
  const col = Object.keys(arr[0])[0];
  return arr.map((r) => r[col] as string);
}

