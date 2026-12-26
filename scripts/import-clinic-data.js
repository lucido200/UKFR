require('./load-env')();

const fs = require('node:fs/promises');
const path = require('node:path');
const { Pool } = require('@neondatabase/serverless');

const dataFile = path.join(__dirname, '..', 'data', 'clinic.json');
const requiredConfirmation = '--confirm';

function isEmptyStore(store) {
  const keys = ['users', 'applications', 'patients', 'staff', 'prearrivals', 'sessions', 'consultDetails'];
  return Object.keys(store).every((key) => keys.includes(key))
    && keys.slice(0, -1).every((key) => Array.isArray(store[key]) && store[key].length === 0)
    && store.consultDetails
    && typeof store.consultDetails === 'object'
    && !Array.isArray(store.consultDetails)
    && Object.keys(store.consultDetails).length === 0;
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL fehlt.');
  if (!process.argv.includes(requiredConfirmation)) {
    throw new Error(`Zum Import muss ${requiredConfirmation} angegeben werden.`);
  }

  const store = JSON.parse(await fs.readFile(dataFile, 'utf8'));
  if (!store || typeof store !== 'object' || Array.isArray(store)) {
    throw new Error('clinic.json enthält keinen gültigen Portal-Datensatz.');
  }
  for (const key of ['users', 'applications', 'patients', 'staff']) {
    if (!Array.isArray(store[key])) throw new Error(`clinic.json hat kein gültiges Feld "${key}".`);
  }
  if (!Array.isArray(store.prearrivals)) store.prearrivals = [];
  if (!Array.isArray(store.sessions)) store.sessions = [];
  if (!store.consultDetails || typeof store.consultDetails !== 'object' || Array.isArray(store.consultDetails)) {
    store.consultDetails = {};
  }
  store.sessions = [];

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const client = await pool.connect();
    try {
      await client.query(`
        CREATE TABLE IF NOT EXISTS portal_state (
          id SMALLINT PRIMARY KEY CHECK (id = 1),
          data JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      await client.query('BEGIN');
      await client.query(
        'INSERT INTO portal_state (id, data) VALUES (1, $1::jsonb) ON CONFLICT (id) DO NOTHING',
        [JSON.stringify({ users: [], applications: [], patients: [], staff: [], prearrivals: [], sessions: [], consultDetails: {} })],
      );
      const current = await client.query('SELECT data FROM portal_state WHERE id = 1 FOR UPDATE');
      if (!isEmptyStore(current.rows[0].data)) {
        throw new Error('Die Neon-Datenbank enthält bereits Portal-Daten; der Import wurde abgebrochen.');
      }
      await client.query(
        'UPDATE portal_state SET data = $1::jsonb, updated_at = NOW() WHERE id = 1',
        [JSON.stringify(store)],
      );
      await client.query('COMMIT');
      console.log('Portal-Daten importiert. Gespeicherte Browser-Sitzungen wurden nicht übernommen.');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(`Datenimport fehlgeschlagen: ${error.message}`);
  process.exitCode = 1;
});
