
import { t }               from '../lib/texts.js';/**
 * @desc  Renders the standalone login form page with username/password fields and a forgot-password link.
 * @args  –
 * @example  #[Login]#
 */
export default async function Login(ctx) {
   const lang      = ctx.lang ?? 'de';
   const back      = String(ctx.params?.back ?? '');
   // ctx.url enthält die aktuelle Query-String (z.B. ?error=1&back=...&lang=de
   // nach einem Fehlversuch) — als loginpage nur den reinen Pfad verwenden,
   // sonst hängt /node/login bei jedem weiteren Versuch eine zusätzliche
   // Query-String an und die URL wächst mit jedem Fehlversuch weiter.
   const loginpage = (ctx.url ?? '').split('?')[0];
   const error = ctx.params?.error ? `<div class="error">${t('login_error', lang)}</div>` : '';
   return `${error}
<form method="post" action="/node/login" accept-charset="UTF-8">
<input type="hidden" name="back" value="${back.replace(/"/g, '&quot;')}">
<input type="hidden" name="loginpage" value="${loginpage.replace(/"/g, '&quot;')}">
<table border="0" cellspacing="4" cellpadding="2">
<tr><td>${t('ps_col_nickname', lang)}</td><td><input type="text" name="User" autofocus autocomplete="username" size="30"></td></tr>
<tr><td>${t('nc_field_password', lang)}</td><td><input type="password" name="Password" autocomplete="current-password" size="30"></td></tr>
<tr><td></td><td><input type="submit" value="${t('login_submit', lang)}"></td></tr>
</table>
</form>
<p><a href="/coop/public/${lang}/pages/site/passwordforgotten.html">${t('login_forgotten', lang)}?</a></p>`;
}
