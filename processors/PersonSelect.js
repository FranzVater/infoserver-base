/**
 * @desc  Renders a searchable person-selection widget with session-stored selection and configurable columns.
 * @args  [-backto <url>  Return URL after selection.]  [-col1..col5 <string>  Column field names.]
 * @example  #[PersonSelect -backto _wiki.html]#
 */
import { query }                          from '../lib/db.js';
import { parseArgs }                       from '../lib/parseArgs.js';
import { sessionMemorySet, sessionMemoryGet } from '../lib/session.js';
import { t }                              from '../lib/texts.js';

const esc = s => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');

function COL_LABELS(lang) {
   return {
      pid: t('ps_col_pid', lang, 'ID'),
      name: t('ps_col_name', lang, 'Nachname'),
      firstname: t('ps_col_firstname', lang, 'Vorname'),
      middlename: t('ps_col_middlename', lang, 'Mittelname'),
      displayname: t('ps_col_displayname', lang, 'Anzeigename'),
      email1: t('ps_col_email1', lang, 'E-Mail'),
      phone1: t('ps_col_phone1', lang, 'Telefon'),
      mobile1: t('ps_col_mobile1', lang, 'Mobiltelefon'),
      city: t('ps_col_city', lang, 'Ort'),
      sex: t('ps_col_sex', lang, 'Geschlecht'),
      is_user: t('ps_col_is_user', lang, 'Portal-Benutzer'),
      nickname: t('ps_col_nickname', lang, 'Benutzername'),
   };
}
const REGULAR_COLS  = ['name','firstname','middlename','displayname','email1','phone1','mobile1','city','sex'];
const VALUE_REQUIRED = new Set(['gruppe','gruppe_not','peergruppe','peergruppe_not','tags','tags_not']);

function getIds(params, key) {
   const v = params[key];
   if (!v) return [];
   return (Array.isArray(v) ? v : [v]).map(Number)
      .filter(n => Number.isInteger(n) && n > 0).map(String);
}
function getTagIds(params, key) {
   const v = params[key];
   if (!v) return [];
   return (Array.isArray(v) ? v : [v]).map(s => String(s).trim())
      .filter(s => /^[a-z0-9._-]+$/.test(s));
}

function condFrag(field, row, params) {
   switch (field) {
      case 'alle':         return 'TRUE';
      case 'reguser_yes':  return 'u.pid IS NOT NULL';
      case 'reguser_no':   return 'u.pid IS NULL';
      case 'gruppe': case 'gruppe_not': {
         const ids = getIds(params, `qb_gv_${row}`);
         if (!ids.length) return '';
         const ex = `EXISTS (SELECT 1 FROM is_ugmembers _um WHERE _um.ugid IN (${ids.join(',')}) AND _um.userid = p.pid)`;
         return field === 'gruppe_not' ? `NOT ${ex}` : ex;
      }
      case 'peergruppe': case 'peergruppe_not': {
         const ids = getIds(params, `qb_pgv_${row}`);
         if (!ids.length) return '';
         const ex = `EXISTS (SELECT 1 FROM is_pgmembers _pm WHERE _pm.pgid IN (${ids.join(',')}) AND _pm.ugid = p.pid)`;
         return field === 'peergruppe_not' ? `NOT ${ex}` : ex;
      }
      case 'tags': {
         const ids = getTagIds(params, `qb_tv_${row}`);
         if (!ids.length) return '';
         return `(p.tags IS NOT NULL AND p.tags && ARRAY['${ids.join("','")}'])`;
      }
      case 'tags_not': {
         const ids = getTagIds(params, `qb_tv_${row}`);
         if (!ids.length) return '';
         return `(p.tags IS NULL OR NOT p.tags && ARRAY['${ids.join("','")}'])`;
      }
   }
   return '';
}

function buildWhere(conditions) {
   if (!conditions.length) return '';
   const parts = [];
   for (let i = 0; i < conditions.length; i++) {
      if (i === 0) {
         parts.push(`(${conditions[i].cond})`);
      } else {
         const link = conditions[i - 1].link;
         if      (link === 'or')  parts.push(`OR (${conditions[i].cond})`);
         else if (link === 'not') parts.push(`AND NOT (${conditions[i].cond})`);
         else                     parts.push(`AND (${conditions[i].cond})`);
      }
   }
   return 'WHERE ' + parts.join(' ');
}

// Nur die Filterfelder (qb_*) der Zeilen 0..maxrows-1 übernehmen
function pickFilterParams(src, maxrows) {
   const out = {};
   for (let i = 0; i < maxrows; i++) {
      for (const k of [`qb_f_${i}`, `qb_link_${i}`, `qb_gv_${i}`, `qb_pgv_${i}`, `qb_tv_${i}`]) {
         const v = src[k];
         if (v === undefined || v === '' || (Array.isArray(v) && !v.length)) continue;
         out[k] = Array.isArray(v) ? v.map(String) : String(v);
      }
   }
   return out;
}
function filterQuery(filter, withSubmit = true) {
   const sp = new URLSearchParams();
   if (withSubmit) sp.set('ps_submit', '1');
   for (const [k, v] of Object.entries(filter))
      for (const x of (Array.isArray(v) ? v : [v])) sp.append(k, x);
   return sp.toString();
}

function setPage(qs, newPage) {
   const sp = new URLSearchParams(qs || '');
   sp.set('ps_page', String(newPage));
   return sp.toString();
}
function baseQuery(qs) {
   const sp = new URLSearchParams(qs || '');
   sp.delete('ps_action');
   sp.delete('ps_sel');
   return sp.toString();
}

// ── Sub-renderers ─────────────────────────────────────────────────────────────

function renderFieldSelect(i, params, lang) {
   const cur = params[`qb_f_${i}`] ?? '';
   const opts = [
      ['', t('ps_field_select', lang, '— wählen —')], ['alle', t('ps_field_all', lang, 'Alle Personen')],
      ['reguser_yes', t('ps_field_reguser_yes', lang, 'ist Portal-Benutzer')], ['reguser_no', t('ps_field_reguser_no', lang, 'ist kein Portal-Benutzer')],
      ['gruppe', t('ps_field_gruppe', lang, 'Mitglied der Gruppe')], ['gruppe_not', t('ps_field_gruppe_not', lang, 'kein Mitglied der Gruppe')],
      ['peergruppe', t('ps_field_peergruppe', lang, 'Mitglied der Peergruppe')], ['peergruppe_not', t('ps_field_peergrp_not', lang, 'kein Mitglied der Peergruppe')],
      ['tags', t('ps_field_tags', lang, 'hat Tag')], ['tags_not', t('ps_field_tags_not', lang, 'hat nicht Tag')],
   ];
   let h = `<select id="qb-f-${i}" name="qb_f_${i}" class="ps-qb-field">\n`;
   for (const [val, lbl] of opts)
      h += `  <option value="${val}"${cur === val ? ' selected' : ''}>${esc(lbl)}</option>\n`;
   return h + '</select>';
}

function renderLinkSelect(i, params, lang) {
   const raw = params[`qb_link_${i}`] ?? 'and';
   const cur = ['and','or','not'].includes(raw) ? raw : 'and';
   let h = `<select name="qb_link_${i}" class="ps-qb-link">\n`;
   for (const [val, lbl] of [['and', t('ps_link_and', lang, 'UND')], ['or', t('ps_link_or', lang, 'ODER')], ['not', t('ps_link_not', lang, 'NICHT')]])
      h += `  <option value="${val}"${cur === val ? ' selected' : ''}>${lbl}</option>\n`;
   return h + '</select>';
}

function toArr(v) {
   if (!v) return [];
   return (Array.isArray(v) ? v : [v]).map(String);
}

function renderValCell(i, params, ugRows, pgRows, tagsByCat) {
   const selUg = toArr(params[`qb_gv_${i}`]);
   const selPg = toArr(params[`qb_pgv_${i}`]);
   const selTv = toArr(params[`qb_tv_${i}`]);

   // div statt span: Chosen setzt die Breite seines Containers per
   // width:100% - ein inline <span> schrumpft ohne Inhalt auf Null/sehr
   // schmal und wird erst durch die "Chips" ausgewählter Werte breiter.
   // Ein Block-Element (div) gibt von Anfang an die volle Zellenbreite vor.
   let h = `<div id="qb-val-${i}" class="ps-qb-val">`;

   h += `<div class="qb-v qb-v-gruppe" style="display:none">`;
   h += `<select name="qb_gv_${i}" multiple class="chosen-select-multi" style="width:100%;">\n`;
   for (const r of ugRows) {
      const v = String(r.ugid ?? '');
      h += `<option value="${v}"${selUg.includes(v) ? ' selected' : ''}>${esc(r.nickname ?? '')}</option>\n`;
   }
   h += '</select></div>\n';

   h += `<div class="qb-v qb-v-peer" style="display:none">`;
   h += `<select name="qb_pgv_${i}" multiple class="chosen-select-multi" style="width:100%;">\n`;
   for (const r of pgRows) {
      const v = String(r.pgid ?? '');
      h += `<option value="${v}"${selPg.includes(v) ? ' selected' : ''}>${esc(r.nickname ?? '')}</option>\n`;
   }
   h += '</select></div>\n';

   h += `<div class="qb-v qb-v-tags" style="display:none">`;
   h += `<select name="qb_tv_${i}" multiple class="chosen-select-multi" style="width:100%;">\n`;
   for (const cat of tagsByCat) {
      h += `<optgroup label="${esc(cat.label)}">\n`;
      for (const t of cat.tags)
         h += `  <option value="${esc(t.id)}"${selTv.includes(t.id) ? ' selected' : ''}>${esc(t.label)}</option>\n`;
      h += '</optgroup>\n';
   }
   h += '</select></div>\n';

   return h + '</div>';
}

// ── Hauptprozessor ────────────────────────────────────────────────────────────

export default async function PersonSelect(ctx, argsStr) {
   const opts = parseArgs(argsStr, ctx.params);
   const p    = ctx.params ?? {};
   const sid  = ctx.sid    ?? '';
   const lang = ctx.lang   ?? 'de';
   const colLabels = COL_LABELS(lang);

   const dispCols  = (opts.cols ?? 'name firstname displayname email1').split(/\s+/).filter(Boolean);
   let   pagesize  = parseInt(opts.pagesize  ?? '20', 10);
   let   maxrows   = parseInt(opts.maxrows   ?? '5',  10);
   const sessionKey = opts.session_key ?? 'PersonSelection';
   if (isNaN(pagesize) || pagesize < 1) pagesize = 20;
   if (isNaN(maxrows)  || maxrows  < 1) maxrows  = 5;

   // ── Reset ────────────────────────────────────────────────────────────────
   if (p.ps_reset !== undefined && sid)
      await sessionMemorySet(sid, sessionKey, '').catch(() => {});

   // ── Auswahl speichern ────────────────────────────────────────────────────
   let auswahlMsg = '';
   if (p.ps_action === 'auswahl') {
      const selPids = toArr(p.ps_sel).map(Number)
         .filter(n => Number.isInteger(n) && n > 0).map(String);
      if (sid) await sessionMemorySet(sid, sessionKey, selPids.join(',')).catch(() => {});
      auswahlMsg = selPids.length === 1
         ? t('ps_saved_single', lang, '1 Person ausgewählt und in der Sitzung gespeichert.')
         : `${selPids.length} ${t('ps_saved_multi', lang, 'Personen ausgewählt und in der Sitzung gespeichert.')}`;
   }

   // ── Filter-Presets (global; Anlegen/Löschen nur mit Privileg, nur per POST) ──
   const canEditPresets = ctx.session?.privileges?.includes('admin_person_filters') ?? false;
   let presetMsg = '';
   if (canEditPresets) {
      const post = ctx.body ?? {};
      if (post.ps_preset_save !== undefined) {
         const name = String(post.ps_preset_name ?? '').trim().slice(0, 100);
         const filter = pickFilterParams(post, maxrows);
         if (!name) {
            presetMsg = t('ps_preset_noname', lang, 'Bitte einen Namen für das Preset angeben.');
         } else if (!Object.keys(filter).some(k => k.startsWith('qb_f_'))) {
            presetMsg = t('ps_preset_nofilter', lang, 'Kein Filter zum Speichern definiert.');
         } else {
            await query(
               `INSERT INTO is_person_select_presets (name, params, created_by) VALUES ($1,$2::jsonb,$3)
                ON CONFLICT (name) DO UPDATE SET params = EXCLUDED.params`,
               [name, JSON.stringify(filter), /^\d+$/.test(String(ctx.session.userid)) ? ctx.session.userid : null]).catch(() => {});
            presetMsg = `${t('ps_preset_saved', lang, 'Preset gespeichert:')} ${name}`;
         }
      } else if (post.ps_preset_del !== undefined) {
         const id = parseInt(post.ps_preset_del, 10);
         if (Number.isInteger(id))
            await query('DELETE FROM is_person_select_presets WHERE preset_id=$1', [id]).catch(() => {});
         presetMsg = t('ps_preset_deleted', lang, 'Preset gelöscht.');
      }
   }
   const presetRows = await query('SELECT preset_id, name, params FROM is_person_select_presets ORDER BY lower(name)').catch(() => []);

   // ── DB: Dropdowns ────────────────────────────────────────────────────────
   const [ugRows, pgRows, tagRows] = await Promise.all([
      query('SELECT ugid, nickname FROM is_usergroups ORDER BY nickname').catch(() => []),
      query('SELECT pgid, nickname FROM is_peergroups ORDER BY nickname').catch(() => []),
      query(`SELECT t.tag_id, t.label,
                    COALESCE(t.category::text,'') AS cat,
                    COALESCE(c.label,'')          AS catlabel
             FROM   is_tags t
             LEFT JOIN is_tag_categories c ON c.category_id = t.category
             ORDER BY c.sortkey, c.label, t.sortkey, t.label`).catch(() => []),
   ]);

   const tagsByCat = [];
   let curCat = null, curCatLabel = '', curTags = [];
   for (const row of tagRows) {
      const cat = String(row.cat ?? '');
      if (cat !== curCat) {
         if (curCat !== null && curTags.length)
            tagsByCat.push({ cat: curCat, label: curCatLabel, tags: curTags });
         curCat = cat; curCatLabel = String(row.catlabel ?? ''); curTags = [];
      }
      curTags.push({ id: String(row.tag_id ?? ''), label: String(row.label ?? '') });
   }
   if (curCat !== null && curTags.length)
      tagsByCat.push({ cat: curCat, label: curCatLabel, tags: curTags });

   // ── Bedingungen ──────────────────────────────────────────────────────────
   const submitted     = p.ps_submit !== undefined;
   const conditions    = [];
   const incompleteRows = [];

   if (submitted) {
      for (let i = 0; i < maxrows; i++) {
         const f = p[`qb_f_${i}`] ?? '';
         if (!f) continue;
         const cond = condFrag(f, i, p);
         if (!cond) { if (VALUE_REQUIRED.has(f)) incompleteRows.push(i + 1); continue; }
         const rawLink = p[`qb_link_${i}`] ?? 'and';
         conditions.push({ cond, link: ['and','or','not'].includes(rawLink) ? rawLink : 'and' });
      }
   }

   const where         = buildWhere(conditions);
   const hasConditions = conditions.length > 0;
   const hasIncomplete = incompleteRows.length > 0;

   // ── SELECT-Ausdrücke ─────────────────────────────────────────────────────
   const regDispCols = dispCols.filter(c => REGULAR_COLS.includes(c));
   const selExprs = [
      'p.pid', ...regDispCols.map(c => `p.${c}`),
      '(u.pid IS NOT NULL)::int AS is_user',
      "COALESCE(u.nickname,'') AS nickname",
   ];
   const colIdx = { pid: 0 };
   let ci = 1;
   for (const c of regDispCols) colIdx[c] = ci++;
   colIdx.is_user  = ci;
   colIdx.nickname = ci + 1;

   // ── Ergebnisabfrage ──────────────────────────────────────────────────────
   let page = parseInt(p.ps_page ?? '1', 10);
   if (isNaN(page) || page < 1) page = 1;
   const offset = (page - 1) * pagesize;
   let totalCount = 0, resultRows = [];

   if (submitted && hasConditions && !hasIncomplete) {
      const [cntRows, rows] = await Promise.all([
         query(`SELECT COUNT(*) AS cnt FROM is_persons p LEFT JOIN is_users u ON u.pid=p.pid ${where}`),
         query(`SELECT ${selExprs.join(', ')}
                FROM   is_persons p LEFT JOIN is_users u ON u.pid=p.pid
                ${where}
                ORDER BY p.name, p.firstname
                LIMIT ${pagesize} OFFSET ${offset}`),
      ]).catch(() => [[],[]]);
      totalCount = parseInt(cntRows[0]?.cnt ?? '0', 10) || 0;
      resultRows = rows ?? [];
   }

   const totalPages = Math.max(1, Math.ceil(totalCount / pagesize));
   const pageUrl    = ctx.url.split('?')[0];
   const qs         = ctx.url.includes('?') ? ctx.url.split('?').slice(1).join('?') : '';
   // Nach einem POST (Preset speichern) stehen die Filter nicht in der URL
   const bq         = qs.includes('qb_f_') ? baseQuery(qs) : filterQuery(pickFilterParams(p, maxrows));

   // ── Session: vorherige Auswahl ───────────────────────────────────────────
   let sessionSel = new Set();
   if (sid) {
      const stored = await sessionMemoryGet(sid, sessionKey, '').catch(() => '');
      if (stored) sessionSel = new Set(String(stored).split(',').filter(Boolean));
   }

   // ── HTML ─────────────────────────────────────────────────────────────────
   let out = '<div class="ps-container">\n';
   if (auswahlMsg) out += `<p class="ps-ok-msg">${esc(auswahlMsg)}</p>\n`;

   if (presetMsg) out += `<p class="ps-ok-msg">${esc(presetMsg)}</p>\n`;

   // Gespeicherte Presets: Laden = Link mit den Filterwerten, Löschen = POST
   if (presetRows.length) {
      out += `<div class="ps-presets"><span>${t('ps_preset_label', lang, 'Gespeicherte Filter:')}</span>\n`;
      for (const r of presetRows) {
         const href = `${pageUrl}?${filterQuery(pickFilterParams(r.params ?? {}, maxrows))}`;
         const name = esc(r.name ?? '');
         out += `<span class="ps-preset"><a href="${esc(href)}">${name}</a>`;
         if (canEditPresets) {
            out += `<form method="post" action="${pageUrl}" style="display:inline" onsubmit="return confirm('${esc(t('ps_preset_confirm_del', lang, 'Preset wirklich löschen?'))}');">`;
            out += `<input type="hidden" name="ps_preset_del" value="${esc(String(r.preset_id))}">`;
            out += `<button type="submit" class="ps-preset-del" title="${esc(t('ps_preset_del', lang, 'Preset löschen'))}">&times;</button></form>`;
         }
         out += '</span>\n';
      }
      out += '</div>\n';
   }

   // Formular
   out += `<form method="get" action="${pageUrl}">\n`;
   out += '<input type="hidden" name="ps_submit" value="1">\n';
   out += '<table class="ps-qb-table"><tbody>\n';
   for (let i = 0; i < maxrows; i++) {
      out += `<tr id="qb-row-${i}" class="ps-qb-row">\n`;
      out += i === 0
         ? '  <td class="ps-qb-link-cell ps-qb-link-first"></td>\n'
         : `  <td class="ps-qb-link-cell">${renderLinkSelect(i - 1, p, lang)}</td>\n`;
      out += `  <td class="ps-qb-field-cell">${renderFieldSelect(i, p, lang)}</td>\n`;
      out += `  <td class="ps-qb-val-cell">${renderValCell(i, p, ugRows, pgRows, tagsByCat)}</td>\n`;
      out += '</tr>\n';
   }
   out += '</tbody></table>\n';
   out += '<div class="ps-form-actions">\n';
   out += `  <button type="submit" class="btn btn-primary">${t('ps_but_search', lang, 'Suchen')}</button>\n`;
   out += `  <button type="button" class="btn" onclick="window.location.href='${pageUrl}?ps_reset=1'">${t('ps_but_reset', lang, 'Zurücksetzen')}</button>\n`;
   if (canEditPresets) {
      out += `  <span class="ps-preset-save"><input type="text" name="ps_preset_name" maxlength="100" placeholder="${esc(t('ps_preset_name', lang, 'Name des Presets'))}">\n`;
      out += `  <button type="submit" formmethod="post" name="ps_preset_save" value="1" class="btn">${t('ps_preset_save', lang, 'Filter speichern')}</button></span>\n`;
   }
   out += '</div>\n</form>\n';

   // Ergebnisse
   if (submitted) {
      out += '<div class="ps-results">\n';
      if (hasIncomplete) {
         out += `<p class="ps-warn">${t('ps_warn_incomplete', lang, 'Zeile(n)')} ${incompleteRows.join(', ')}: Bedingungstyp gewählt, aber kein Wert ausgewählt.</p>\n`;
      } else if (!hasConditions) {
         out += `<p class="ps-hint">${t('ps_hint_nocondition', lang, 'Bitte mindestens eine Bedingung definieren.')}</p>\n`;
      } else if (totalCount === 0) {
         out += `<p class="ps-hint">${t('ps_hint_noresult', lang, 'Keine Personen gefunden.')}</p>\n`;
      } else {
         const rangeFrom = offset + 1;
         const rangeTo   = Math.min(offset + pagesize, totalCount);
         out += `<p class="ps-count">Ergebnis: <strong>${totalCount}</strong> Person(en)`;
         if (totalPages > 1) out += ` — Seite ${page} von ${totalPages} (Zeilen ${rangeFrom}–${rangeTo})`;
         out += '</p>\n';

         out += '<form id="ps-sel-form">\n';
         out += '<table class="table_fine ps-result-table"><thead><tr>\n';
         out += '  <th><input type="checkbox" id="ps-chk-all"></th>\n';
         for (const c of dispCols) out += `  <th>${esc(colLabels[c] ?? c)}</th>\n`;
         out += '</tr></thead><tbody>\n';

         for (const row of resultRows) {
            const pid = String(row.pid ?? '');
            out += '<tr>\n';
            out += `  <td><input type="checkbox" name="ps_sel" value="${esc(pid)}"${sessionSel.has(pid) ? ' checked' : ''}></td>\n`;
            for (const c of dispCols) {
               let val = '';
               if (c === 'pid')      val = pid;
               else if (c === 'is_user')  val = row.is_user ? t('ps_field_reguser_yes', lang, 'ja') : '';
               else if (c === 'nickname') val = String(row.nickname ?? '');
               else if (c in colIdx) val = String(row[c] ?? '');
               out += `  <td>${esc(val)}</td>\n`;
            }
            out += '</tr>\n';
         }
         out += '</tbody></table>\n</form>\n';

         // Paginierung
         if (totalPages > 1) {
            out += '<div class="ps-pagination">\n';
            if (page > 1)          out += `<a href="${pageUrl}?${setPage(bq, page - 1)}">&#8592; Zurück</a>&nbsp;\n`;
            out += `<span>Seite ${page} von ${totalPages}</span>\n`;
            if (page < totalPages) out += `&nbsp;<a href="${pageUrl}?${setPage(bq, page + 1)}">Weiter &#8594;</a>\n`;
            out += '</div>\n';
         }

         // Auswahl-Aktionen + JS
         out += '<div class="ps-sel-actions">\n';
         out += `  <button type="button" class="btn btn-primary" id="ps-auswahl-btn">${t('ps_but_select', lang, 'Auswählen')}</button>\n`;
         out += '  <span id="ps-sel-count"></span>\n';
         out += '</div>\n';

         const jsBq = bq.replace(/\\/g,'\\\\').replace(/"/g,'\\"');
         const jsPU = pageUrl.replace(/\\/g,'\\\\').replace(/"/g,'\\"');
         out += `<script>
(function(){
  var chkAll=document.getElementById('ps-chk-all');
  var boxes=document.querySelectorAll('#ps-sel-form input[name="ps_sel"]');
  var cntEl=document.getElementById('ps-sel-count');
  var btn=document.getElementById('ps-auswahl-btn');
  function updCount(){var n=Array.from(boxes).filter(b=>b.checked).length;if(cntEl)cntEl.textContent=n>0?n+' ausgewählt':'';}
  if(chkAll)chkAll.addEventListener('change',function(){boxes.forEach(b=>{b.checked=chkAll.checked;});updCount();});
  boxes.forEach(b=>b.addEventListener('change',updCount));
  updCount();
  if(btn)btn.addEventListener('click',function(){
    var pids=Array.from(boxes).filter(b=>b.checked).map(b=>b.value);
    var q="${jsBq}"+(${JSON.stringify(bq)}?'&':'')+'ps_action=auswahl';
    pids.forEach(function(p){q+='&ps_sel='+encodeURIComponent(p);});
    window.location.href="${jsPU}?"+q;
  });
})();
</script>\n`;
      }
      out += '</div>\n';
   }

   // JS: Wert-Felder ein-/ausblenden
   out += `<script>
(function(){
  var fieldMap={gruppe:'gruppe',gruppe_not:'gruppe',peergruppe:'peer',peergruppe_not:'peer',tags:'tags',tags_not:'tags'};
  function qbUpdate(i,fval){
    var s=document.getElementById('qb-val-'+i);
    if(!s)return;
    s.querySelectorAll('.qb-v').forEach(function(el){el.style.display='none';});
    var cls=fieldMap[fval];
    if(cls){
      var el=s.querySelector('.qb-v-'+cls);
      if(el){
        el.style.display='';
        // Chosen misst die Breite beim Initialisieren - bei noch verstecktem
        // Feld (display:none) kommt sonst ein kaputt gerendertes Widget
        // heraus. Daher erst beim Sichtbarwerden initialisieren (gleiches
        // Muster wie in PersonEditForm.js). Beim initialen Laden ist
        // chosen.jquery.js (am Seitenende eingebunden) noch nicht da - das
        // globale $(".chosen-select-multi").chosen(...) am Seitenende holt
        // es dann nach. try/catch verhindert, dass ein Fehlschlag hier die
        // umschließende IIFE abbricht und dadurch alle nachfolgenden Zeilen
        // (Sichtbar-Schalten + Change-Listener) nie ausgeführt werden.
        if(window.jQuery){
          try { jQuery(el).find('select.chosen-select-multi').chosen({width:'100%',search_contains:true}); }
          catch(e) {}
        }
      }
    }
  }\n`;
   for (let i = 0; i < maxrows; i++) {
      const cur = String(p[`qb_f_${i}`] ?? '').replace(/\\/g,'\\\\').replace(/"/g,'\\"');
      out += `  (function(){var f=document.getElementById('qb-f-${i}');if(!f)return;qbUpdate(${i},"${cur}");f.addEventListener('change',function(){qbUpdate(${i},this.value);});})();\n`;
   }
   out += '})();\n</script>\n';

   out += '</div>\n';
   return out;
}
