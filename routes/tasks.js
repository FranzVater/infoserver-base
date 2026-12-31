// Routes: tasks (registered on import, see infoserver-node/server.js)
import { queryOne } from '../lib/db.js';
import { app } from '../lib/app.js';

// ── Aufgabenplan: externes Signal (/node/api/tasks/:token/signal) ────────────
// Kein Login nötig — das Token identifiziert die Aufgabe (maschinenweit statt
// session-weit, für externe Programme/Sensoren, z.B. Bodenfeuchtemessung).
// POST body: { active: boolean, value?: string }
app.post('/node/api/tasks/:token/signal', async (req, reply) => {
   const { token } = req.params;
   const body = req.body ?? {};
   if (typeof body.active !== 'boolean') {
      return reply.status(400).send({ Result: 'ERROR', Message: '"active" (boolean) ist erforderlich' });
   }
   const value = body.value !== undefined && body.value !== null ? String(body.value).slice(0, 500) : null;

   const updated = await queryOne(
      `UPDATE is_tasks SET signal_active = $2, signal_value = $3, signal_updated_at = now()
       WHERE signal_token = $1
       RETURNING id`,
      [token, body.active, value]
   );
   if (!updated) return reply.status(404).send({ Result: 'ERROR', Message: 'Unbekanntes Token' });
   return reply.send({ Result: 'OK' });
});
