-- Leere Handbuch-Hüllen entfernt: manual.user.portal, manual.user.portal.book, manual.admin.portal.book.
DELETE FROM infoserver.is_docs
 WHERE path IN ('works/de/manual.user.portal', 'works/de/manual.user.portal.book', 'works/de/manual.admin.portal.book');
