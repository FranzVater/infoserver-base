/**
 * @desc  Returns the current page's HTML content HTML-escaped for display inside the wiki editor textarea.
 * @args  –
 * @example  #[Content]#
 */
import { esc } from '../lib/formHelper.js';

// Returns the raw page content HTML-escaped for display inside the ACE/TinyMCE editor.
export default async function Content(ctx) {
   return esc(ctx.pageContent ?? '');
}
