// Shared by the admin tables (UsersAdminTable, PersonsAdminTable, GroupsAdminTable,
// PeergroupsAdminTable). Page content is not trusted: anyone who may edit a page
// (or holds a writable share link) can set processor arguments, so columns only
// come from a fixed list per table and there is no free WHERE clause.

// "-columns" holds pairs "column Label"; columns outside `allowed` are dropped.
export function parseColumns(spec, allowed) {
   const parts = String(spec ?? '').trim().split(/\s+/).filter(Boolean);
   const cols = [], labels = [], bad = [];
   for (let i = 0; i < parts.length; i += 2) {
      const c = parts[i];
      if (!allowed.has(c)) { bad.push(c); continue; }
      cols.push(c);
      labels.push(parts[i + 1] ?? c);
   }
   return { cols, labels, bad };
}

// Visible hint for the page author about ignored arguments.
export function argWarnings(name, bad, opts) {
   let out = '';
   if (bad.length) out += `<div class="warn">${name}: Spalte nicht erlaubt: ${bad.map(escHtml).join(', ')}</div>\n`;
   if (opts.where !== undefined) out += `<div class="warn">${name}: -where wird nicht mehr unterstützt</div>\n`;
   return out;
}

// Admin tables list personal data of all users: only for group admins,
// like the edit forms they link to (PersonEditForm, UserEditForm, UsergroupEditForm).
export const ADMIN_PRIV = 'group_admin';
export const isGroupAdmin = ctx => !!ctx.session?.privileges?.includes(ADMIN_PRIV);

function escHtml(v) {
   return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
