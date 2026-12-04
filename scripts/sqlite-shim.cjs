// Lets the app's DB layer run under Node for tests: maps expo-sqlite to node:sqlite (in memory).
const Module = require('module');
const { DatabaseSync } = require('node:sqlite');

function openDatabaseSync() {
  const db = new DatabaseSync(':memory:');
  const args = (p) => (p === undefined ? [] : Array.isArray(p) ? p : [p]);
  return {
    execSync: (sql) => db.exec(sql),
    runSync: (sql, p) => {
      const r = db.prepare(sql).run(...args(p));
      return { lastInsertRowId: Number(r.lastInsertRowid), changes: r.changes };
    },
    getFirstSync: (sql, p) => db.prepare(sql).get(...args(p)) ?? null,
    getAllSync: (sql, p) => db.prepare(sql).all(...args(p)),
    withTransactionSync: (fn) => {
      db.exec('BEGIN');
      try {
        fn();
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  };
}

const original = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'expo-sqlite') return { openDatabaseSync };
  // Secrets for tests come from env (APPA_ANTHROPIC etc.), never from a file.
  if (request === 'expo-secure-store')
    return {
      getItemAsync: async (k) => process.env[`APPA_${k.replace('appa.', '').toUpperCase()}`] ?? null,
      setItemAsync: async () => {},
      deleteItemAsync: async () => {},
    };
  return original.call(this, request, parent, isMain);
};
