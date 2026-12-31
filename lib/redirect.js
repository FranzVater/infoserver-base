// Weiterleitungsziele aus Formularen/URLs (backto, back, loginpage, ctx.redirect)
// nur innerhalb der eigenen Seite: relative oder mit "/" beginnende Pfade, kein
// Schema (https:, javascript:), kein "//host" bzw. "/\host", keine Steuerzeichen.
export function isLocalUrl(u) {
   const s = String(u ?? '');
   return !!s && !/[\u0000-\u001f\\]/.test(s) && !s.startsWith('//')
       && !/^[a-z][a-z0-9+.-]*:/i.test(s);
}

export function localUrl(u, fallback) {
   return isLocalUrl(u) ? String(u) : fallback;
}
