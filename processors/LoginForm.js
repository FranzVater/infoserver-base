
import { t }               from '../lib/texts.js';/**
 * @desc  Renders a compact inline login form shown to unauthenticated users in the sidebar or content area.
 * @args  –
 * @example  #[LoginForm]#
 */
export default async function LoginForm(ctx) {
   if (ctx.session?.userid) return '';
   if (ctx.docfile === 'login.html') return '';
   const lang      = ctx.lang ?? 'de';
   const back      = (ctx.url ?? '').replace(/"/g, '&quot;');
   const loginpage = `/coop/public/${lang}/pages/site/login.html`;
   const error     = ctx.params?.error ? `<p class="loginlabel" style="color:#c00">${t('loginform_error', lang)}</p>` : '';
   return `${error}<h3 class="loginlabel loginblock">${t('loginform_title', lang)}</h3>
<form action="/node/login" method="post" accept-charset="UTF-8">
   <input type="hidden" name="back"      value="${back}">
   <input type="hidden" name="loginpage" value="${loginpage}">
   <table>
      <tr><td class="loginlabel" style="color:#000;vertical-align:middle;">${t('ui_col_name', lang)}: </td>
          <td><input name="User" type="text" size="25" maxlength="30" autocomplete="username"></td></tr>
      <tr><td class="loginlabel" style="color:#000;vertical-align:middle;">${t('nc_field_password', lang)}: </td>
          <td><input name="Password" type="password" size="25" maxlength="30" autocomplete="current-password"></td></tr>
      <tr><td></td>
          <td><input type="submit" value=" ${t('login_submit', lang)} " class="btn btn-primary"></td></tr>
      <tr><td colspan="2"><a class="loginlabel" href="/coop/public/${lang}/pages/site/passwordforgotten.html">${t('login_forgotten', lang)}</a></td></tr>
   </table>
</form>`;
}
