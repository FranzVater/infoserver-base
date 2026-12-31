// Configurable mock for lib/db.js.
// Tests call setRows() / setRow() before invoking a processor.
// Reset with resetMocks() after each test.

let _rows    = [];
let _oneRow  = null;
let _calls   = [];

export function setRows(rows)   { _rows   = rows; }
export function setRow(row)     { _oneRow = row;  }
export function getCalls()      { return _calls;  }
export function resetMocks()    { _rows = []; _oneRow = null; _calls = []; }

export async function query(sql, params = []) {
   _calls.push({ sql, params });
   return _rows;
}

export async function queryOne(sql, params = []) {
   _calls.push({ sql, params });
   return _oneRow;
}

export default { query, queryOne };
