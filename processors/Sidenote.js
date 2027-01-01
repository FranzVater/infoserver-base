/**
 * @desc  Wraps a text as a side note box. Redirect it into the right column with the slot #[Sidenotes]# of the page template. The text may contain HTML, but not the closing delimiter of a processor call.
 * @args  <text>  Content of the note.
 * @example  #[Sidenote>Sidenotes Nur <b>dienstags</b> geöffnet.]#
 */
export default async function Sidenote(ctx, argsStr) {
   return argsStr ? `<div class="sidenote">${argsStr}</div>\n` : '';
}
