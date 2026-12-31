-- Platzhalter-Prozessoren aus der Tcl-Version, die nur '' lieferten, sind gelöscht.
-- Seiten rufen sie nur ohne Argumente oder als Slot auf (#[X>StyleControl …]#, #[StyleControl]#, #[Sidenotes]#);
-- lib/expand.js gibt einen Aufruf ohne Argumente und ohne Prozessor als '' aus, Slots kommen
-- aus ctx.fragments. CallOS hat in der Tcl-Version Shell-Befehle aus dem Seiteninhalt
-- ausgeführt und kommt nicht wieder. Wiederholbar.
DELETE FROM infoserver.is_processors
 WHERE processor IN ('Banner', 'CallOS', 'DocFooter', 'Footer', 'NavigationDynamic',
                     'NavigationLeftTiles', 'RegisterDynamicIP', 'Sidenotes', 'StyleControl', 'Title');
