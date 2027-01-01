/**
 * @desc  Büro-Dashboard "Zu tun nach Zielen": offene ToDos gruppiert nach den Ziel-Tags, als ganze
 *        Bildschirmseite (Seitenvorlage pt_empty). Angemeldet: ToDos der eigenen Gruppen; über einen
 *        Freigabelink der Seite (z.B. für den Bürofernseher): die Gruppen dessen, der den Link angelegt hat.
 * @args  [-groups <id,id,…>  Nur ToDos dieser Gruppen (soweit sichtbar).]  [-status <n,n>  ToDo-Status (Standard 1,2).]
 *        [-category <string>  Tag-Kategorie der Ziele (Standard ziele).]  [-title <string>  Überschrift.]
 *        [-refresh <min>  Neu laden nach Minuten (Standard 10).]  [-kurz "<tag_id>=<Kurzname>;…"  Kurznamen der Ziele.]
 * @example  #[TodoDashboard -groups 2005300 -kurz "ziele.finanzieren=Finanzierung & Fundraising"]#
 */
import { readFileSync }     from 'node:fs';
import { query }            from '../lib/db.js';
import { parseArgs }        from '../lib/parseArgs.js';
import { fetchGroups }      from '../lib/session.js';
import { t }               from '../lib/texts.js';

const TEMPLATE = readFileSync(new URL('../lib/todoDashboard.html', import.meta.url), 'utf8');
const ids      = s => String(s ?? '').split(',').map(x => x.trim()).filter(x => /^\d+$/.test(x));

// Gruppen, deren ToDos gezeigt werden: Session oder Ersteller des Freigabelinks;
// ohne Pseudo-Gruppen (1–3) und ohne die Person selbst (keine persönlichen ToDos am Bildschirm)
async function visibleGroups(ctx) {
   let pid = ctx.session?.userid, groups = ctx.session?.groups;
   if (!pid && ctx.shareMode && ctx.shareCreator) {
      pid    = ctx.shareCreator;
      groups = await fetchGroups(pid);
   }
   if (!pid) return [];
   return (groups ?? []).map(String).filter(g => /^\d+$/.test(g) && Number(g) > 3 && g !== String(pid));
}

export default async function TodoDashboard(ctx, argsStr) {
   const opts     = parseArgs(argsStr, ctx.params ?? {});
   const status   = ids(opts.status || '1,2');
   const category = String(opts.category || 'ziele');
   const refresh  = Math.max(1, parseInt(opts.refresh ?? '10', 10) || 10);
   const kurz     = new Map(String(opts.kurz ?? '').split(';').map(s => s.split('=').map(x => x.trim()))
                       .filter(([k, v]) => k && v));

   const mine = await visibleGroups(ctx);
   const sel  = ids(opts.groups);
   const gids = sel.length ? sel.filter(g => mine.includes(g)) : mine;

   const ziele = (await query(
      `SELECT tag_id AS id, label, sortkey AS sort FROM is_tags WHERE category = $1 ORDER BY sortkey, label`,
      [category])).map(z => kurz.has(z.id) ? { ...z, kurz: kurz.get(z.id) } : z);

   const rows = gids.length ? await query(
      `SELECT t.uuid, t.text, t.duedate::text AS zieldatum,
              (SELECT nickname FROM is_allnames WHERE id = t.responsible) AS verantwortlich,
              (SELECT nickname FROM is_allnames WHERE id = t.owner)       AS gruppe,
              (SELECT text FROM is_symbols WHERE realm = 'todo' AND symbol = 'priority' AND numvalue = t.priority) AS prioritaet,
              (SELECT text FROM is_symbols WHERE realm = 'todo' AND symbol = 'state'    AND numvalue = t.state)    AS status,
              ARRAY(SELECT tg.label FROM is_tags tg WHERE tg.tag_id = ANY(t.tags) ORDER BY tg.sortkey, tg.label) AS tags
       FROM is_todo t
       WHERE t.owner = ANY($1::bigint[]) AND t.state = ANY($2::int[])
       ORDER BY t.priority NULLS LAST, t.duedate NULLS LAST`,
      [gids, status.length ? status : [1, 2]]) : [];

   const data = {
      titel:           opts.title || t('tododash_title', ctx.lang ?? 'de'),
      stand:           new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Berlin' }).replace(' ', 'T'),
      refresh_minuten: refresh,
      ziele,
      todos: rows.map(r => ({
         text:           r.text ?? '',
         verantwortlich: r.verantwortlich ?? '',
         zieldatum:      r.zieldatum || null,
         prioritaet:     r.prioritaet ?? '',
         status:         r.status ?? '',
         gruppe:         r.gruppe ?? '',
         tags:           r.tags ?? [],
         link:           `/coop/works/${ctx.lang ?? 'de'}/wikipage/portal.todos.edit/_wiki.html?uuid=${encodeURIComponent(r.uuid)}`,
      })),
   };
   const json = JSON.stringify(data).replace(/</g, '\\u003c');   // kein </script> o.ä. im Skriptblock
   return TEMPLATE.replace('type="application/json">__DASHBOARD_DATA__<', () => `type="application/json">${json}<`);
}
