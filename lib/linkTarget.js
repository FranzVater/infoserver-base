// Ziel-Doc eines Links auf eine works-Seite, für die Rechteprüfung von DocLink, NavTile2, NavImg.
// Relative Links ("../docdir/_wiki.html") gelten ab der angezeigten Seite.
// Ergebnis: is_docs.path ("works/de/docdir") oder null (keine works-Seite, fremder Host).
export function worksDocPath(href, pageUrl) {
   if (!href) return null;
   let url;
   try { url = new URL(href, new URL(pageUrl || '/', 'http://local.invalid')); } catch { return null; }
   if (url.host !== 'local.invalid') return null;
   const m = url.pathname.match(/^\/coop\/works\/([^/]+)\/[^/]+\/([^/]+)\//);
   return m ? `works/${m[1]}/${m[2]}` : null;
}
