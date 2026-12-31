/**
 * @desc  Admin interface for managing Nextcloud share sync configurations (create, edit, delete, trigger sync).
 * @args  –
 * @example  #[NcShareAdmin]#
 */
import { query, queryOne } from '../lib/db.js';
import { esc }             from '../lib/formHelper.js';
import { config }          from '../lib/config.js';
import { mkdir }           from 'fs/promises';
import { spawn }           from 'child_process';
import { existsSync }      from 'fs';
import { randomUUID }      from 'node:crypto';
import path                from 'node:path';
import { t }               from '../lib/texts.js';

const WORKBASE   = path.join(config.workbase, 'de');
const SYNCSCRIPT = config.ncSyncScript;

function encPw(pw) {
   if (!pw) return '';
   return Buffer.from(pw, 'utf8').toString('base64');
}

function decPw(enc) {
   if (!enc) return '';
   try { return Buffer.from(enc, 'base64').toString('utf8'); } catch { return ''; }
}

function statusDot(syncOk, lastSync, lang = 'de') {
   if (!lastSync) return `<span style="color:#888" title="${t('nc_status_never', lang, 'Noch nie synchronisiert')}">&#9679;</span>`;
   if (syncOk === 't' || syncOk === 'true' || syncOk === '1')
      return `<span style="color:green" title="${t('nc_status_ok', lang, 'OK:')} ${esc(lastSync)}">&#9679;</span>`;
   return `<span style="color:red" title="${t('nc_status_error', lang, 'Fehler:')} ${esc(lastSync)}">&#9679;</span>`;
}

function validLocalname(s) {
   return /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/.test(s);
}

function deriveLocalname(authType, token, ncPath) {
   if (authType === 'link') return token;
   const s = ncPath.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '') || 'share';
   return s;
}

function runSyncBackground(shareId) {
   if (!existsSync(SYNCSCRIPT)) return;
   const args = shareId ? [String(shareId)] : [];
   const child = spawn(SYNCSCRIPT, args, {
      detached: true, stdio: 'ignore', env: { ...process.env, INSTANCE_DIR: config.instanceDir },
   });
   child.unref();
}

function groupSelect(fname, current, grouplist, allowEmpty = true, lang = 'de') {
   let h = `<select name="${esc(fname)}">`;
   if (allowEmpty) {
      const sel = !current ? ' selected' : '';
      h += `<option value=""${sel}>${t('nc_no_select', lang, '— keine —')}</option>`;
   }
   for (const r of grouplist) {
      const sel = String(r.ugid) === String(current) ? ' selected' : '';
      h += `<option value="${esc(String(r.ugid))}"${sel}>${esc(r.nickname)} (${esc(String(r.ugid))})</option>`;
   }
   h += `</select>`;
   return h;
}

function row(label, content) {
   return `<tr><td style="width:200px;padding:4px 8px;vertical-align:top"><label>${label}</label></td>`
        + `<td style="padding:4px 8px">${content}</td></tr>\n`;
}

async function renderList(ctx, lang = 'de') {
   const pageUrl = ctx.url;
   const rows = await query(
      `SELECT share_id, nc_name, auth_type, nc_url, localname, language,
              sync_interval_min, enabled,
              COALESCE(last_sync::text,''), COALESCE(sync_ok::text,''), COALESCE(sync_msg,'')
       FROM is_shares ORDER BY nc_name`
   );

   let ret = `<div class="nca-section">\n<h3>${t('nc_title_list', lang, 'Nextcloud-Shares')}</h3>\n`;
   ret += `<p><a class="btn btn-primary" href="${esc(pageUrl)}?nca_action=new">${t('nc_but_new', lang, 'Neuen Share anlegen')}</a></p>\n`;

   if (!rows.length) {
      ret += `<p class="ps-hint">${t('nc_no_shares', lang, 'Keine Shares konfiguriert.')}</p>\n`;
   } else {
      ret += `<table class="table_fine" style="width:100%">\n<thead><tr>`;
      ret += `<th>${t('nc_col_status', lang, 'Status')}</th><th>${t('nc_col_name', lang, 'Name')}</th><th>${t('nc_col_type', lang, 'Typ')}</th><th>${t('nc_col_server', lang, 'NC-Server')}</th>`;
      ret += `<th>${t('nc_col_local', lang, 'Lokal')}</th><th>${t('nc_col_interval', lang, 'Intervall')}</th><th>${t('nc_col_active', lang, 'Aktiv')}</th><th>${t('nc_col_actions', lang, 'Aktionen')}</th>`;
      ret += `</tr></thead>\n<tbody>\n`;
      for (const r of rows) {
         const [share_id, nc_name, auth_type, nc_url, localname, , interval, enabled, last_sync, sync_ok, sync_msg] = Object.values(r);
         const dot   = statusDot(sync_ok, last_sync, lang);
         const typ   = auth_type === 'link' ? t('nc_type_link', lang, 'Link') : t('nc_type_user', lang, 'Benutzer');
         const aktiv = (enabled === 't' || enabled === 'true') ? t('nc_active_yes', lang, 'ja') : t('nc_active_no', lang, 'nein');
         const msgE  = esc(String(sync_msg ?? '').slice(0, 200));
         const syncConfirm = JSON.stringify(t('nc_confirm_sync', lang, 'Jetzt synchronisieren?'));
         const delConfirm  = JSON.stringify(t('nc_confirm_delete', lang, 'Eintrag wirklich löschen?') + '\n' + t('nc_ok_deleted_note', lang, 'Lokales Verzeichnis bleibt erhalten.'));
         ret += `<tr>\n`;
         ret += `  <td title="${msgE}">${dot}</td>\n`;
         ret += `  <td>${esc(nc_name)}</td>\n`;
         ret += `  <td>${typ}</td>\n`;
         ret += `  <td style="font-size:0.85em">${esc(nc_url)}</td>\n`;
         ret += `  <td style="font-size:0.85em">${esc('nc.' + localname)}</td>\n`;
         ret += `  <td>${esc(String(interval))} min</td>\n`;
         ret += `  <td>${aktiv}</td>\n`;
         ret += `  <td nowrap>\n`;
         ret += `    <a href="${esc(pageUrl)}?nca_action=edit&amp;nca_id=${esc(String(share_id))}">${t('nc_act_edit', lang, 'Bearbeiten')}</a> &nbsp;\n`;
         ret += `    <a href="${esc(pageUrl)}?nca_action=manualsync&amp;nca_id=${esc(String(share_id))}" onclick="return confirm(${syncConfirm})">${t('nc_act_sync', lang, 'Sync')}</a> &nbsp;\n`;
         ret += `    <a href="${esc(pageUrl)}?nca_action=remove&amp;nca_id=${esc(String(share_id))}" style="color:red" onclick="return confirm(${delConfirm})">${t('nc_act_delete', lang, 'Löschen')}</a>\n`;
         ret += `  </td>\n</tr>\n`;
      }
      ret += `</tbody></table>\n`;
   }
   ret += `</div>\n`;
   return ret;
}

async function renderForm(ctx, shareId, msg = '', lang = 'de') {
   const pageUrl = ctx.url;
   const isNew   = !shareId;

   const fd = {
      nc_name: '', auth_type: 'link', nc_url: '', token: '', nc_path: '/',
      language: 'de', localname: '', sync_interval_min: '60',
      audience: '', owner: '3000136', publisher: '', enabled: '1', sync_direction: 'down',
   };

   if (!isNew) {
      const r = await queryOne(
         `SELECT nc_name, auth_type, nc_url, token, nc_path, localname, language,
                 sync_interval_min, enabled,
                 COALESCE(audience::text,''), COALESCE(owner::text,''),
                 COALESCE(publisher::text,''), sync_direction
          FROM is_shares WHERE share_id = $1`, [shareId]
      );
      if (r) {
         Object.assign(fd, {
            nc_name: r.nc_name, auth_type: r.auth_type, nc_url: r.nc_url, token: r.token,
            nc_path: r.nc_path, localname: r.localname, language: r.language,
            sync_interval_min: String(r.sync_interval_min),
            enabled: (r.enabled === 't' || r.enabled === 'true') ? '1' : '0',
            audience: r.audience ?? '', owner: r.owner ?? '', publisher: r.publisher ?? '',
            sync_direction: r.sync_direction ?? 'down',
         });
      }
   }

   const grouplist = await query('SELECT ugid, nickname FROM is_usergroups ORDER BY nickname');
   const title     = isNew ? t('nc_title_new', lang, 'Neuen Nextcloud-Share anlegen') : t('nc_title_edit', lang, 'Share bearbeiten');
   const actionVal = isNew ? 'create' : 'update';

   let ret = `<div class="nca-section">\n<h3>${esc(title)}</h3>\n`;
   if (msg) ret += `<div class="error">${esc(msg)}</div>\n`;

   ret += `<form method="get" action="${esc(pageUrl)}">\n`;
   ret += `<input type="hidden" name="nca_action" value="${esc(actionVal)}">\n`;
   if (!isNew) ret += `<input type="hidden" name="nca_id" value="${esc(String(shareId))}">\n`;

   ret += `<table class="ps-qb-table" style="width:100%;max-width:700px">\n`;
   ret += row(t('nc_field_name', lang, 'Name (intern)'), `<input type="text" name="nc_name" value="${esc(fd.nc_name)}" size="50" required>`);

   const selLink = fd.auth_type === 'link' ? ' selected' : '';
   const selUser = fd.auth_type === 'user' ? ' selected' : '';
   ret += row(t('nc_field_type', lang, 'Share-Typ'),
      `<select name="auth_type" id="nca-auth-type" onchange="ncaToggleAuthType(this.value)">` +
      `<option value="link"${selLink}>${t('nc_type_link_label', lang, 'Öffentlicher Link-Share')}</option>` +
      `<option value="user"${selUser}>${t('nc_type_user_label', lang, 'NC-Benutzer-Authentifizierung')}</option>` +
      `</select>`);

   ret += row(t('nc_field_url', lang, 'Nextcloud-URL'), `<input type="url" name="nc_url" value="${esc(fd.nc_url)}" size="50" required placeholder="https://cloud.beispiel.de">`);
   ret += row(`<span id="nca-token-label">${t('nc_field_token', lang, 'Share-Token')}</span>`, `<input type="text" name="token" id="nca-token" value="${esc(fd.token)}" size="40" required>`);

   const displayPath = fd.auth_type === 'user' ? '' : 'display:none';
   ret += `<tr id="nca-row-ncpath" style="${displayPath}">`;
   ret += `<td style="padding:4px 8px"><label>${t('nc_field_ncpath', lang, 'Pfad im NC')}</label></td>`;
   ret += `<td style="padding:4px 8px"><input type="text" name="nc_path" value="${esc(fd.nc_path)}" size="40" placeholder="/Ordner/Unterordner"></td>`;
   ret += `</tr>\n`;

   const pwHint = isNew ? t('nc_pw_hint_new', lang, 'Leer lassen wenn kein Passwort') : t('nc_pw_hint_edit', lang, 'Leer lassen = unveraendert');
   ret += row(t('nc_field_password', lang, 'Passwort'), `<input type="password" name="password" size="40" autocomplete="new-password"><br><small>${pwHint}</small>`);

   if (isNew) {
      ret += row(`${t('nc_field_localname', lang, 'Lokaler Verzeichnisname')}<br><small>(nc.<b>name</b>)</small>`,
         `<input type="text" name="localname" id="nca-localname" value="${esc(fd.localname)}" size="40" required pattern="[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}"><br><small>${t('nc_localname_hint', lang, 'Wird aus Token abgeleitet, anpassbar')}</small>`);
   } else {
      ret += row(t('nc_field_localname', lang, 'Lokaler Verzeichnisname'), `<code>nc.${esc(fd.localname)}</code> <small>${t('nc_localname_fixed', lang, '(nicht änderbar)')}</small><input type="hidden" name="localname" value="${esc(fd.localname)}">`);
   }

   ret += row(t('nc_field_language', lang, 'Sprache'), `<input type="text" name="language" value="${esc(fd.language)}" size="5">`);
   ret += row(t('nc_field_interval', lang, 'Sync-Intervall (Minuten)'), `<input type="number" name="sync_interval_min" value="${esc(fd.sync_interval_min)}" min="5" max="1440" size="6">`);

   const selDown = fd.sync_direction === 'down' ? ' selected' : '';
   const selBoth = fd.sync_direction === 'both' ? ' selected' : '';
   ret += row(t('nc_field_direction', lang, 'Sync-Richtung'),
      `<select name="sync_direction">` +
      `<option value="down"${selDown}>${t('nc_dir_down', lang, '1-Wege: Nextcloud → lokal')}</option>` +
      `<option value="both"${selBoth}>${t('nc_dir_both', lang, '2-Wege: bidirektional (rclone bisync)')}</option>` +
      `</select>`);

   ret += row(t('nc_field_audience', lang, 'Leserecht (audience)'),       groupSelect('audience',  fd.audience,  grouplist, true,  lang));
   ret += row(t('nc_field_owner', lang, 'Owner-Gruppe (is_docs)'),        groupSelect('owner',     fd.owner,     grouplist, false, lang));
   ret += row(t('nc_field_publisher', lang, 'Publisher-Gruppe (is_docs)'),groupSelect('publisher', fd.publisher, grouplist, true,  lang));

   const chk = fd.enabled === '1' ? ' checked' : '';
   ret += row(t('nc_field_enabled', lang, 'Aktiv'), `<input type="checkbox" name="enabled" value="1"${chk}>`);

   ret += `</table>\n`;
   ret += `<div class="ps-form-actions" style="margin-top:0.8rem">\n`;
   ret += `  <button type="submit" class="btn btn-primary">${isNew ? t('nc_but_create', lang, 'Anlegen') : t('nc_but_save', lang, 'Speichern')}</button>\n`;
   ret += `  <a href="${esc(pageUrl)}">${t('nc_but_cancel', lang, 'Abbrechen')}</a>\n`;
   ret += `</div>\n</form>\n`;

   ret += `<script>\n(function(){\n`;
   ret += `  function ncaToggleAuthType(v){\n`;
   ret += `    var rowP=document.getElementById('nca-row-ncpath');\n`;
   ret += `    var lblT=document.getElementById('nca-token-label');\n`;
   ret += `    rowP.style.display=(v==='user')?'':'none';\n`;
   ret += `    lblT.textContent=(v==='link')?${JSON.stringify(t('nc_token_label_link', lang, 'Share-Token'))}:${JSON.stringify(t('nc_token_label_user', lang, 'NC-Benutzername'))};\n`;
   ret += `  }\n`;
   ret += `  window.ncaToggleAuthType=ncaToggleAuthType;\n`;
   ret += `  ncaToggleAuthType('${fd.auth_type === 'link' ? 'link' : 'user'}');\n`;
   if (isNew) {
      ret += `  var tokFld=document.getElementById('nca-token');\n`;
      ret += `  var locFld=document.getElementById('nca-localname');\n`;
      ret += `  var locEdited=false;\n`;
      ret += `  locFld.addEventListener('input',function(){ locEdited=true; });\n`;
      ret += `  tokFld.addEventListener('input',function(){\n`;
      ret += `    if(!locEdited){ locFld.value=tokFld.value; }\n`;
      ret += `  });\n`;
   }
   ret += `})();\n</script>\n</div>\n`;
   return ret;
}

async function doCreate(ctx, lang = 'de') {
   const p = ctx.params ?? {};
   const get = (k, def = '') => String(p[k] ?? def).trim();

   let nc_name           = get('nc_name');
   let auth_type         = get('auth_type', 'link');
   let nc_url            = get('nc_url');
   let token             = get('token');
   let nc_path           = get('nc_path', '/');
   const password        = get('password');
   let localname         = get('localname');
   const language        = get('language', 'de');
   let sync_interval_min = parseInt(get('sync_interval_min', '60'), 10);
   let sync_direction    = get('sync_direction', 'down');
   const audience        = get('audience');
   const owner           = get('owner', '3000136');
   const publisher       = get('publisher');
   const enabled         = p.enabled ? 'true' : 'false';

   if (!nc_name || !nc_url || !token) return renderForm(ctx, null, t('nc_err_required', lang, 'Name, NC-URL und Token sind Pflichtfelder.'), lang);
   if (!['link','user'].includes(auth_type)) auth_type = 'link';
   if (!['down','both'].includes(sync_direction)) sync_direction = 'down';
   if (isNaN(sync_interval_min) || sync_interval_min < 5) sync_interval_min = 60;

   const linkMatch = auth_type === 'link' ? token.match(/\/s\/([^/?&#]+)/) : null;
   if (linkMatch) token = linkMatch[1];

   if (!localname) localname = deriveLocalname(auth_type, token, nc_path);
   if (localname.startsWith('nc.')) localname = localname.slice(3);
   if (!validLocalname(localname)) return renderForm(ctx, null, t('nc_err_localname', lang, 'Ungültiger Verzeichnisname: nur Buchstaben, Ziffern, Punkt, Bindestrich erlaubt.'), lang);

   const existing = await queryOne('SELECT share_id FROM is_shares WHERE localname = $1', [localname]);
   if (existing) return renderForm(ctx, null, `nc.${localname} ${t('nc_err_localname_exists', lang, 'Verzeichnisname existiert bereits.')}`, lang);

   const localDir = `${WORKBASE}/nc.${localname}`;
   try { await mkdir(localDir, { recursive: true }); } catch {}
   if (!existsSync(localDir)) return renderForm(ctx, null, `${t('nc_err_mkdir', lang, 'Konnte Verzeichnis nicht erstellen:')} ${localDir}`, lang);

   const pwEnc = encPw(password);

   const audNum = parseInt(audience, 10) > 0 ? parseInt(audience, 10) : null;
   const ownNum = parseInt(owner,    10) > 0 ? parseInt(owner,    10) : 3000136;
   const pubNum = parseInt(publisher,10) > 0 ? parseInt(publisher,10) : null;

   try {
      await query(
         `INSERT INTO is_shares
            (nc_name, auth_type, nc_url, token, nc_path, password, localname, language,
             sync_interval_min, sync_direction, enabled, audience, owner, publisher)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
         [nc_name, auth_type, nc_url, token, nc_path, pwEnc, localname, language,
          sync_interval_min, sync_direction, enabled, audNum, ownNum, pubNum]
      );
      const docPath = `nc/${language}/nc.${localname}`;
      await query(
         `INSERT INTO is_docs (path, title, doctype, uuid, audience, contribute, publisher, upload, owner, pagetemplate, skin)
          SELECT $1,$2,$3,$4,$5,0,$6,0,$7,'',''
          WHERE NOT EXISTS (SELECT 1 FROM is_docs WHERE path = $1)`,
         [docPath, nc_name, 'nc_share', randomUUID(), audNum ?? 0, pubNum ?? 0, ownNum]
      );
   } catch (e) {
      return renderForm(ctx, null, `${t('nc_err_db', lang, 'Datenbankfehler:')} ${e.message}`, lang);
   }

   runSyncBackground(null);
   let out = `<div class="success">Share '<b>${esc(nc_name)}</b>' ${t('nc_ok_created', lang, 'angelegt. Erster Sync läuft im Hintergrund.')}</div>\n`;
   out += await renderList(ctx, lang);
   return out;
}

async function doUpdate(ctx, lang = 'de') {
   const p = ctx.params ?? {};
   const get = (k, def = '') => String(p[k] ?? def).trim();

   const shareId = parseInt(get('nca_id'), 10);
   if (!shareId) return renderList(ctx);

   let nc_name           = get('nc_name');
   let auth_type         = get('auth_type', 'link');
   let nc_url            = get('nc_url');
   let token             = get('token');
   let nc_path           = get('nc_path', '/');
   const password        = get('password');
   const localname       = get('localname');
   const language        = get('language', 'de');
   let sync_interval_min = parseInt(get('sync_interval_min', '60'), 10);
   let sync_direction    = get('sync_direction', 'down');
   const audience        = get('audience');
   const owner           = get('owner');
   const publisher       = get('publisher');
   const enabled         = p.enabled ? 'true' : 'false';

   if (!nc_name || !nc_url || !token) return renderForm(ctx, shareId, t('nc_err_required', lang, 'Name, NC-URL und Token sind Pflichtfelder.'), lang);
   if (!['down','both'].includes(sync_direction)) sync_direction = 'down';
   if (isNaN(sync_interval_min) || sync_interval_min < 5) sync_interval_min = 60;

   const linkMatch = auth_type === 'link' ? token.match(/\/s\/([^/?&#]+)/) : null;
   if (linkMatch) token = linkMatch[1];

   const setCols = ['nc_name', 'auth_type', 'nc_url', 'token', 'nc_path', 'language',
                    'sync_interval_min', 'sync_direction', 'enabled'];
   const vals    = [nc_name, auth_type, nc_url, token, nc_path, language,
                    sync_interval_min, sync_direction, enabled];

   if (password) { setCols.push('password'); vals.push(encPw(password)); }

   const audNum = parseInt(audience, 10) > 0 ? parseInt(audience, 10) : null;
   const ownNum = parseInt(owner,    10) > 0 ? parseInt(owner,    10) : null;
   const pubNum = parseInt(publisher,10) > 0 ? parseInt(publisher,10) : null;
   if (audNum) { setCols.push('audience');  vals.push(audNum); }
   if (ownNum) { setCols.push('owner');     vals.push(ownNum); }
   if (pubNum) { setCols.push('publisher'); vals.push(pubNum); }

   vals.push(shareId);
   const setClause = setCols.map((c, i) => `${c}=$${i + 1}`).join(',');

   try {
      await query(`UPDATE is_shares SET ${setClause} WHERE share_id=$${vals.length}`, vals);
      const docPath = `nc/${language}/nc.${localname}`;
      const docUpdates = [];
      const dv = [];
      if (audNum) { docUpdates.push(`audience=$${dv.length + 1}`); dv.push(audNum); }
      if (ownNum) { docUpdates.push(`owner=$${dv.length + 1}`);    dv.push(ownNum); }
      if (pubNum) { docUpdates.push(`publisher=$${dv.length + 1}`); dv.push(pubNum); }
      if (docUpdates.length) {
         dv.push(docPath);
         await query(`UPDATE is_docs SET ${docUpdates.join(',')} WHERE path=$${dv.length}`, dv);
      }
   } catch (e) {
      return renderForm(ctx, shareId, `${t('nc_err_db', lang, 'Datenbankfehler:')} ${e.message}`, lang);
   }

   let out = `<div class="success">Share '<b>${esc(nc_name)}</b>' ${t('nc_ok_updated', lang, 'aktualisiert.')}</div>\n`;
   out += await renderList(ctx, lang);
   return out;
}

async function doRemove(ctx, lang = 'de') {
   const shareId = parseInt(String(ctx.params?.nca_id ?? ''), 10);
   if (!shareId) return renderList(ctx, lang);

   const r = await queryOne('SELECT localname, language, nc_name FROM is_shares WHERE share_id = $1', [shareId]);
   if (!r) return renderList(ctx, lang);

   const { localname, language, nc_name } = r;
   const docPath = `nc/${language}/nc.${localname}`;

   try {
      await query('DELETE FROM is_shares WHERE share_id = $1', [shareId]);
      await query('DELETE FROM is_docs WHERE path = $1', [docPath]);
   } catch (e) {
      return `<div class="error">${t('nc_err_db', lang, 'Datenbankfehler:')} ${esc(e.message)}</div>\n` + await renderList(ctx, lang);
   }

   let out = `<div class="success">Share '<b>${esc(nc_name)}</b>' ${t('nc_ok_deleted', lang, 'gelöscht.')}<br><small>${t('nc_ok_deleted_note', lang, 'Lokales Verzeichnis bleibt erhalten.')} nc.${esc(localname)}</small></div>\n`;
   out += await renderList(ctx, lang);
   return out;
}

async function doSync(ctx, lang = 'de') {
   const shareId = parseInt(String(ctx.params?.nca_id ?? ''), 10);
   if (!shareId) return '';
   runSyncBackground(shareId);
   return `<div class="success">Share ${shareId}: ${t('nc_sync_started', lang, 'Sync gestartet (läuft im Hintergrund).')}</div>\n`;
}

export default async function NcShareAdmin(ctx, argsStr) {
   const lang   = ctx.lang ?? 'de';
   const action = String(ctx.params?.nca_action ?? 'list');
   const nca_id = ctx.params?.nca_id ?? '';

   switch (action) {
      case 'new':        return renderForm(ctx, null, '', lang);
      case 'create':     return doCreate(ctx, lang);
      case 'edit':       return renderForm(ctx, nca_id, '', lang);
      case 'update':     return doUpdate(ctx, lang);
      case 'remove':     return doRemove(ctx, lang);
      case 'manualsync': return (await doSync(ctx, lang)) + (await renderList(ctx, lang));
      default:           return renderList(ctx, lang);
   }
}
