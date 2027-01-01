/**
 * @desc  Renders a styled link/button to the communication log (Comlog) for a person, group, OU, or peergroup.
 * @args  -type <string>  Entity type (person|ou|usergroup|peergroup).  -id <int>  Entity ID.  [-label <string>  Button label.]
 * @example  #[ComlogLink -type usergroup -id $(groups)]#
 */
import { queryOne }    from '../lib/db.js';
import { checkAccess } from '../lib/session.js';
import { parseArgs }   from '../lib/parseArgs.js';
import { t, tf } from '../lib/texts.js';

const esc  = s => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const escA = s => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

const VALID_TYPES = new Set(['person', 'ou', 'usergroup', 'peergroup']);

const CSS_JS = `<style id="comlog-link-css">
.comlog-link {
  display:inline-flex; align-items:center; gap:5px;
  padding:4px 10px; border-radius:14px;
  font-size:0.85em; font-family:var(--code-font-family,monospace);
  text-decoration:none; cursor:pointer;
  border:1px solid var(--accent-l,#2e7d32);
  color:var(--accent,#2e7d32);
  background:var(--accent-xl,#e8f5e9);
  transition:background .15s,color .15s;
}
.comlog-link:hover { background:var(--accent-l,#2e7d32); color:#fff; }
.comlog-link:disabled { opacity:.5; cursor:default; }
.comlog-link-count {
  background:var(--accent,#2e7d32); color:#fff;
  border-radius:8px; padding:0 5px;
  font-size:0.75em; font-weight:600;
}
</style>
<script>
(function(){
  if (window.__comlogLinkReady) return;
  window.__comlogLinkReady = true;
  function _clUid() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,function(c){
      var r=Math.random()*16|0;
      return (c==='x'?r:(r&0x3|0x8)).toString(16);
    });
  }
  $(document).on('click', '.comlog-link--new', function() {
    var $btn   = $(this);
    var stype  = $btn.data('stype');
    var sid    = $btn.data('sid');
    var grp    = $btn.data('grp') || '';
    var target = $btn.data('target');
    var cid    = _clUid();
    var body   = { id: cid, subjectType: stype, subjectId: sid, chunks: [] };
    if (grp) { body.audience = grp; body.contribute = grp; body.publisher = grp; }
    $btn.prop('disabled', true).find('.comlog-link-txt').text('…');
    $.ajax({
      url: '/ajax/v1.0/comlogs/comlogs/' + cid,
      method: 'PUT',
      contentType: 'application/json',
      data: JSON.stringify(body),
      success: function() {
        window.location.href = target + '?id=' + encodeURIComponent(cid);
      },
      error: function(xhr) {
        var msg = $btn.data('err-label') || '';
        try { msg = JSON.parse(xhr.responseText).Message || msg; } catch(e) {}
        alert(msg);
        $btn.prop('disabled', false);
        $btn.find('.comlog-link-txt').text($btn.data('orig-label'));
      }
    });
  });
})();
</script>`;

export default async function ComlogLink(ctx, argsStr) {
   const lang        = ctx.lang ?? 'de';
   const opts        = parseArgs(argsStr, ctx.params);
   const subjecttype = String(opts.subjecttype ?? '').toLowerCase().trim();
   const subjectid   = String(opts.subjectid   ?? '').trim();
   const label       = opts.label  ?? t('comlog_label_default', lang);
   const group       = String(opts.group  ?? '').trim();
   const session     = ctx.session;

   let target = String(opts.target ?? '').trim();
   if (!target) target = `/coop/works/${ctx.lang ?? 'de'}/wikipage/portal.admin.comlogs/_wiki.html`;

   if (!subjecttype || !subjectid) return '';
   if (!VALID_TYPES.has(subjecttype)) return '';
   if (!/^\d+$/.test(subjectid) || BigInt(subjectid) <= 0n) return '';
   const validGroup = group && /^\d+$/.test(group) && BigInt(group) > 0n ? group : '';

   const gatePerms = await checkAccess('data/comlogs', session);
   if (typeof gatePerms !== 'number' || gatePerms === 0) return '';

   const canWrite = (gatePerms & 14) !== 0;

   const row = await queryOne(`
      SELECT cl.id, COUNT(r.chunk_id)::int AS cc
      FROM   is_comlogs cl
      LEFT   JOIN is_chunk_refs r
             ON  r.container_type = 'comlogs'
             AND r.container_id   = cl.id
      WHERE  cl.subject_type = $1 AND cl.subject_id = $2
      GROUP  BY cl.id
      ORDER  BY cl.updated_at DESC NULLS LAST
      LIMIT  1`, [subjecttype, subjectid]).catch(() => null);

   const assetsHtml = ctx._comlogLinkAssetsEmitted ? '' : (ctx._comlogLinkAssetsEmitted = true, CSS_JS);

   const escLabel  = esc(label);
   const escTarget = escA(target);

   if (row) {
      const href       = `${target}?id=${encodeURIComponent(String(row.id))}`;
      const chunkCount = Number(row.cc ?? 0);
      const countHtml  = chunkCount > 0
         ? ` <span class="comlog-link-count">${chunkCount}</span>`
         : '';
      return `${assetsHtml}<a class="comlog-link" href="${escA(href)}" title="${escA(tf('comlog_link_open', lang, { label }))}">` +
         `&#x1F4AC; <span class="comlog-link-txt">${escLabel}</span>${countHtml}</a>`;
   }

   if (canWrite) {
      const errLabel = escA(t('comlog_error_create', lang));
      return `${assetsHtml}<button class="comlog-link comlog-link--new"` +
         ` data-stype="${escA(subjecttype)}" data-sid="${escA(subjectid)}"` +
         ` data-grp="${escA(validGroup)}" data-target="${escTarget}"` +
         ` data-orig-label="${escLabel}" data-err-label="${errLabel}" title="${escA(tf('comlog_link_create', lang, { label }))}">` +
         `&#x1F4AC; <span class="comlog-link-txt">${escLabel}</span></button>`;
   }

   return '';
}
