-- Skin "skin.deck" (Präsentationen mit deck.js) entfernt: wird nirgends mehr benutzt.
-- Entfernt den Skin-Eintrag und is_docs-Einträge von Deck-Skins und Deck-Seiten.
DELETE FROM infoserver.is_skins WHERE id = 'skin.deck' OR skin = 'skin.deck';
DELETE FROM infoserver.is_docs
 WHERE path IN ('works/de/skin.deck', 'works/de/skin.ibv.deck')
    OR pagetemplate = 'pt_deck';
