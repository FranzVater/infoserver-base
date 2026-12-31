/**
 * @desc  CRUD form for creditors — thin alias for StammdatenLieferant with oukind pre-set to lieferant.
 * @args  [-oukind <string>  Pre-selected OU kind (default: lieferant).]
 * @example  #[KreditorEdit -oukind lieferant]#
 */
import StammdatenLieferant from './StammdatenLieferant.js';

export default async function KreditorEdit(ctx, argsStr) {
   return StammdatenLieferant(ctx, argsStr);
}
