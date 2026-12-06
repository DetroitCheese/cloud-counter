'use strict';

const { Pool } = require('pg');
const { CounterError, applyCommand } = require('./counter');

let pool;
function getPool() {
  if (!pool) {
    const url = new URL(process.env.DATABASE_URL);
    url.searchParams.set('sslmode', 'verify-full');
    pool = new Pool({ connectionString: url.href, enableChannelBinding: true,
      max: 3, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 7_000, allowExitOnIdle: true });
    pool.on('error', () => console.error('An idle database connection closed.'));
  }
  return pool;
}

const read = 'SELECT snapshot FROM cloud_counter.state WHERE singleton';
function snapshot(result) {
  if (!result.rows[0]) throw new Error('Shared counter has not been initialized');
  return result.rows[0].snapshot;
}

async function getState() {
  return snapshot(await getPool().query(read));
}

async function mutate({ id, command }, db = getPool()) {
  const client = await db.connect();
  let discard = false;
  try {
    await client.query('BEGIN');
    const current = snapshot(await client.query(read + ' FOR UPDATE'));
    const inserted = await client.query(
      'INSERT INTO cloud_counter.requests (id, command) VALUES ($1, $2::jsonb) ON CONFLICT (id) DO NOTHING',
      [id, command]
    );
    let next = current;
    if (inserted.rowCount === 0) {
      const prior = await client.query('SELECT command = $2::jsonb AS matches FROM cloud_counter.requests WHERE id = $1', [id, command]);
      if (!prior.rows[0]?.matches) throw new CounterError(409, 'Request ID was used for a different command.');
    } else {
      next = applyCommand(current, command);
      if (next !== current) {
        await client.query('UPDATE cloud_counter.state SET snapshot = $1::jsonb WHERE singleton', [next]);
      }
    }
    await client.query('COMMIT');
    return next;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { discard = true; }
    throw error;
  } finally {
    client.release(discard);
  }
}

module.exports = { getState, mutate };
