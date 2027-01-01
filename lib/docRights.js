// Rechte von Dokumenten: Besitzer neuer Seiten und Auswahl auf der Seite portal.page.properties.

export const OWNER_BIT = 16;                          // checkAccess(): Recht „owner“
const ADMIN_GROUP = '2005000';

// Wer eine Seite anlegt, muss ihre Eigenschaften ändern können. Die Rechte kommen vom
// Quelldokument; gehört der Anleger nicht schon zu dessen Besitzern, wird er Besitzer,
// und der bisherige Besitzer behält Zugriff.
export function rightsForNewPage(src, session) {
   const rights = {};
   for (const k of ['audience', 'contribute', 'upload', 'publisher', 'owner', 'observer'])
      rights[k] = src[k] == null ? null : String(src[k]);
   const groups = (session.groups ?? []).map(String);
   if (groups.includes(ADMIN_GROUP) || (rights.owner && groups.includes(rights.owner))) return rights;
   const old = rights.owner;
   rights.owner = String(session.userid);
   if (old && old !== '0') {
      if (rights.contribute !== old) {
         const free = ['contribute', 'audience', 'observer'].find(k => !rights[k] || rights[k] === '0');
         if (free) rights[free] = old;
      }
      rights.publisher ||= old;
   }
   return rights;
}

// Werte, die ein Besitzer ohne Verwaltungsrecht wählen darf: eigene Gruppen, er selbst,
// alle Angemeldeten, beim Lesen auch Gäste; „öffentlich“ (ohne Anmeldung) nur mit content_admin.
// Der bisherige Wert bleibt wählbar.
export function allowedGroups(field, session, current) {
   const own = [String(session.userid),
      ...(session.groups ?? []).map(String).filter(g => Number(g) >= 2005000 && g !== String(session.userid))];
   const publish = session.privileges?.includes('content_admin') ? ['1'] : [];
   const system  = field === 'audience' ? [...publish, '2', '3'] : ['2'];   // nie anonym schreiben
   const out = ['', ...system, ...own];
   const cur = current == null || String(current) === '0' ? '' : String(current);
   return out.includes(cur) ? out : [...out, cur];
}
