// Rechte von Dokumenten: Besitzer neuer Seiten und Auswahl auf der Seite portal.page.properties.

export const OWNER_BIT = 16;                          // checkAccess(): Recht „owner“
const ADMIN_GROUP = '2005000';
const PUBLIC_GROUP = '1';                              // ohne Anmeldung
const RIGHT_FIELDS = ['audience', 'contribute', 'upload', 'publisher', 'owner', 'observer'];

// „Öffentlich“ darf nur vergeben, wer das Privileg may_openfor_public hat.
export const mayUsePublic = session => !!session?.privileges?.includes('may_openfor_public');

// true, wenn ohne dieses Recht ein Feld neu auf „öffentlich“ gesetzt würde;
// ein schon öffentliches Feld darf beim Speichern bleiben.
export function publicDenied(rights, current, session) {
   return !mayUsePublic(session) && RIGHT_FIELDS.some(k =>
      String(rights[k] ?? '') === PUBLIC_GROUP && String(current?.[k] ?? '') !== PUBLIC_GROUP);
}

// Für Kopien: ohne dieses Recht wird aus „öffentlich“ „alle Angemeldeten“.
export function withoutPublic(rights, session) {
   const out = { ...rights };
   if (!mayUsePublic(session))
      for (const k of RIGHT_FIELDS) if (String(out[k] ?? '') === PUBLIC_GROUP) out[k] = '2';
   return out;
}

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
// alle Angemeldeten, beim Lesen auch Gäste; „öffentlich“ (ohne Anmeldung) nur mit may_openfor_public.
// Der bisherige Wert bleibt wählbar.
export function allowedGroups(field, session, current) {
   const own = [String(session.userid),
      ...(session.groups ?? []).map(String).filter(g => Number(g) >= 2005000 && g !== String(session.userid))];
   const publish = mayUsePublic(session) ? [PUBLIC_GROUP] : [];
   const system  = field === 'audience' ? [...publish, '2', '3'] : ['2'];   // nie anonym schreiben
   const out = ['', ...system, ...own];
   const cur = current == null || String(current) === '0' ? '' : String(current);
   return out.includes(cur) ? out : [...out, cur];
}
