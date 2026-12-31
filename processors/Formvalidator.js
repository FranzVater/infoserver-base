/**
 * @desc  Injects a client-side form validation script that blocks submission when mandatory fields are empty.
 * @args  –
 * @example  #[Formvalidator]#
 */
import { t } from '../lib/texts.js';

export default async function Formvalidator(ctx) {
   const lang = ctx?.lang ?? 'de';
   const msg  = JSON.stringify(t('formval_mandatory', lang, 'Bitte alle Pflichtfelder ausfüllen.'));
   return `<script>
(function(){
   document.addEventListener('submit', function(e) {
      var form = e.target;
      var ok = true;
      form.querySelectorAll('[data-mandatory]').forEach(function(el) {
         if (!el.value.trim()) { el.style.borderColor='red'; ok = false; }
         else el.style.borderColor='';
      });
      if (!ok) { e.preventDefault(); alert(${msg}); }
   }, true);
})();
</script>`;
}
