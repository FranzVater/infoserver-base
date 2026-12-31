function ts() {
   return new Date().toISOString().replace('T', ' ').slice(0, 19);
}

function safeJson(a) {
   try { return JSON.stringify(a); } catch { return '[object]'; }
}

function fmt(level, args) {
   return args.map(a => (a instanceof Error) ? a.stack ?? a.message
                       : (typeof a === 'object' && a !== null) ? safeJson(a)
                       : String(a)).join(' ');
}

export function msg  (...args) { process.stdout.write(`${ts()}  MSG  : ${fmt('MSG',   args)}\n`); }
export function warn (...args) { process.stdout.write(`${ts()}  WARN : ${fmt('WARN',  args)}\n`); }
export function error(...args) { process.stderr.write(`${ts()}  ERROR: ${fmt('ERROR', args)}\n`); }
export function debug(...args) { process.stdout.write(`${ts()}  DEBUG: ${fmt('DEBUG', args)}\n`); }

// Fastify-compatible logger (suppresses info/debug/trace — too noisy for request logs)
function makeLogger(prefix) {
   const log = {
      info:  () => {},
      debug: () => {},
      trace: () => {},
      warn:  (...a) => warn(prefix, ...a),
      error: (...a) => error(prefix, ...a),
      fatal: (...a) => error(prefix, ...a),
      child: (bindings) => makeLogger(
         bindings?.reqId ? `[req:${bindings.reqId}]` : prefix
      ),
      silent: () => {},
      level: 'warn',
   };
   return log;
}

export const fastifyLogger = makeLogger('[fastify]');
