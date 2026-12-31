-- Buchstruktur liegt jetzt in <docdir>/_toc.txt (siehe tools/books_to_toc.js).
-- Vorher tools/books_to_toc.js ausführen, sonst gehen DB-only-Bücher verloren.
DROP TABLE IF EXISTS infoserver.is_book_items;
DROP TABLE IF EXISTS infoserver.is_books;
