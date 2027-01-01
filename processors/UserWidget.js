/**
 * @desc  Renders the header user-widget: a login link for guests or a dropdown menu with profile/logout for logged-in users.
 * @args  –
 * @example  #[UserWidget]#
 */
import { esc } from '../lib/formHelper.js';
import { t }               from '../lib/texts.js';

export default async function UserWidget(ctx) {
   const lang    = ctx.lang ?? 'de';
   const session = ctx.session;
   const back    = esc((ctx.url ?? '').replace(/"/g, '&quot;'));

   const personIcon = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24"
         fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
         aria-hidden="true" style="vertical-align:middle">
      <circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/>
   </svg>`;

   const chevron = `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24"
         fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"
         aria-hidden="true" style="vertical-align:middle;margin-left:3px">
      <polyline points="6 9 12 15 18 9"/>
   </svg>`;

   if (!session?.userid) {
      return `<div class="user-widget">`
           + `<a class="user-widget-login" href="/coop/public/${lang}/pages/site/login.html?back=${back}">`
           + personIcon
           + ` <span>${t('login_submit', lang)}</span>`
           + `</a>`
           + `</div>`;
   }

   const name = esc(session.fullname || session.nickname || t('userwidget_profile', lang));
   return `<div class="user-widget" id="uw-root">`
        + `<button class="user-widget-btn" type="button" aria-haspopup="true" aria-expanded="false">`
        + personIcon
        + ` <span>${name}</span>`
        + chevron
        + `</button>`
        + `<ul class="user-widget-menu" role="menu">`
        + `<li role="menuitem"><a href="/coop/public/${lang}/pages/site/mydata.html">${t('userwidget_my_profile', lang)}</a></li>`
        + `<li role="menuitem"><a href="/coop/public/${lang}/pages/site/logout.html">${t('userwidget_logout', lang)}</a></li>`
        + `</ul>`
        + `</div>`
        + `<script>`
        + `(function(){\n`
        + `  var root = document.getElementById('uw-root');\n`
        + `  var btn  = root.querySelector('.user-widget-btn');\n`
        + `  btn.addEventListener('click', function(e){\n`
        + `    e.stopPropagation();\n`
        + `    var open = root.classList.toggle('uw-open');\n`
        + `    btn.setAttribute('aria-expanded', open);\n`
        + `  });\n`
        + `  document.addEventListener('click', function(){ root.classList.remove('uw-open'); btn.setAttribute('aria-expanded','false'); });\n`
        + `})();\n`
        + `</script>`;
}
