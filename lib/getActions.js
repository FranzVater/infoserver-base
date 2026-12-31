// Aktionen, die per GET (Link, eingebettetes Bild, fremde Seite) ausgelöst werden dürfen.
// Processors lesen action aus ctx.params, also auch aus der URL; ändernde Aktionen
// müssen aber per POST kommen, sonst genügt ein präparierter Link oder ein
// <img src="…?action=remove…"> auf einer Wiki-Seite (Cookies gehen trotz SameSite=Lax mit).
// Erlaubt sind nur Aktionen, die ein Formular, eine Ansicht oder eine Rückfrage zeigen;
// alles andere verwirft ct/wikipage.js bzw. ct/sitepage.js bei GET (Journal-Eintrag).

const DISPLAY_PREFIX = /^(edit|new|view|show)/;

const GET_ACTIONS = new Set([
   'list', 'alle', 'auswahl', 'cancel', 'tinymce', 'ace',
   // nur Rückfrage, das eigentliche Löschen kommt danach per POST (deleteConfirmed…)
   'delete', 'deleteAsk', 'deleteBeleg', 'deleteChecklist', 'deleteConfig', 'deleteContract',
   'deleteCountry', 'deleteEvent', 'deleteLocation', 'deletePage', 'deleteSymbol', 'deleteTask',
   'deleteTemplate', 'deleteText', 'deleteToDo',
   // nur lesend
   'afterUploadBeleg', 'read_file', 'list_dir', 'git_status',
]);

export function allowedOnGet(action) {
   const a = String(action ?? '');
   return !a || DISPLAY_PREFIX.test(a) || GET_ACTIONS.has(a);
}

// Bei GET eine nicht erlaubte action aus ctx.params entfernen
export function guardGetAction(ctx) {
   if (ctx.method === 'POST') return;
   const actions = [ctx.params?.action ?? []].flat();
   if (actions.every(allowedOnGet)) return;
   process.stderr.write(`Warning: GET-Aktion verworfen: ${JSON.stringify(ctx.params.action)} auf ${ctx.url}\n`);
   delete ctx.params.action;
}
