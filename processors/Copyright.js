/**
 * @desc  Outputs the site copyright notice.
 * @args  –
 * @example  #[Copyright]#
 */
// Falls back to the instance default; a proper Strings lookup can be added later.
export default async function Copyright() {
   return 'Copyright &copy; FranzVater@videt.de\n';
}
