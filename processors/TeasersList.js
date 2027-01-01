/**
 * @desc  Lists all teaser definitions with publisher, viewer, language, and position info and edit links.
 * @args  –
 * @example  #[TeasersList]#
 */
import { query } from '../lib/db.js';
import { esc }   from '../lib/formHelper.js';
import { t }     from '../lib/texts.js';

function groupName(r, prefix) {
   return esc(r[`${prefix}_name`] ?? (r[prefix] ? String(r[prefix]) : ''));
}

export default async function TeasersList(ctx, argsStr) {
   const lang = ctx.lang ?? 'de';
   const rows = await query(
      `SELECT t.id, t.h1, t.h2, t.language, t.active, t.position, t.selector,
              COALESCE(pub_ug.nickname,  pub_pg.nickname,
                       CASE t.publisher WHEN 1 THEN $1 WHEN 2 THEN $2 END) AS publisher_name,
              COALESCE(view_ug.nickname, view_pg.nickname,
                       CASE t.viewer    WHEN 1 THEN $1 WHEN 2 THEN $2 END) AS viewer_name
       FROM is_teasers t
       LEFT JOIN is_usergroups pub_ug  ON pub_ug.ugid  = t.publisher
       LEFT JOIN is_peergroups pub_pg  ON pub_pg.pgid  = t.publisher
       LEFT JOIN is_usergroups view_ug ON view_ug.ugid = t.viewer
       LEFT JOIN is_peergroups view_pg ON view_pg.pgid = t.viewer
       ORDER BY t.language, t.position, t.id`,
      [t('doctype_sys_public', lang), t('doctype_sys_users', lang)]);

   let out = `<div style="margin-bottom:0.75em;">
  <a href="./edit.html?action=new"><button class="action_button">+ ${t('teaser_new', lang)}</button></a>
  <span style="margin-left:1em;color:#666;">${rows.length} ${t('ui_entries', lang)}</span>
</div>\n`;

   out += `<table class="table_fine" style="width:100%;">
<thead><tr>
  <th>${t('ui_col_id', lang)}</th><th>h1</th><th>h2</th><th>${t('ui_col_language', lang)}</th><th>${t('ui_col_active', lang)}</th>
  <th>${t('ui_col_position', lang)}</th><th>${t('ui_col_publisher', lang)}</th><th>${t('ui_col_viewer', lang)}</th><th>${t('ui_col_selector', lang)}</th><th></th>
</tr></thead>
<tbody>\n`;

   for (const r of rows) {
      const editUrl   = `./edit.html?action=edit&id=${esc(String(r.id))}`;
      const deleteUrl = `./edit.html?action=delete&id=${esc(String(r.id))}&backto=./_wiki.html`;
      out += `<tr>
  <td style="font-size:0.85em;color:#666;">${r.id}</td>
  <td>${esc(r.h1 ?? '')}</td>
  <td style="font-size:0.85em;">${esc(r.h2 ?? '')}</td>
  <td style="font-size:0.85em;">${esc(r.language ?? '')}</td>
  <td style="text-align:center;">${r.active ? '&#10003;' : ''}</td>
  <td style="text-align:right;font-size:0.85em;">${r.position ?? ''}</td>
  <td style="font-size:0.85em;">${esc(r.publisher_name ?? '')}</td>
  <td style="font-size:0.85em;">${esc(r.viewer_name ?? '')}</td>
  <td style="font-family:monospace;font-size:0.85em;">${esc(r.selector ?? '')}</td>
  <td style="white-space:nowrap;">
    <a href="${editUrl}"><button type="button" class="btn btn-sm">${t('ui_edit', lang)}</button></a>
    <a href="${deleteUrl}"><button type="button" class="btn btn-sm" style="color:#c33;">${t('ui_delete', lang)}</button></a>
  </td>
</tr>\n`;
   }
   out += `</tbody>`;

   out += `</table>\n`;
   return out;
}
