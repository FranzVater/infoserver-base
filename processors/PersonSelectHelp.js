
import { t }               from '../lib/texts.js';/**
 * @desc  Renders the static filter-logic help block for PersonSelect's query builder, meant for the page sidebar.
 * @args  –
 * @example  #[PersonSelectHelp>ps_help]#
 */
export default async function PersonSelectHelp(ctx) {
   return `<style>
.ps-help-box h3 {
  margin: 0 0 8px 0;
  font-size: 1em;
  border-bottom: 1px solid var(--border, #ccc);
  padding-bottom: 5px;
}
.ps-help-box p {
  margin: 6px 0;
}
.ps-help-ops {
  border-collapse: collapse;
  width: 100%;
  margin: 6px 0;
}
.ps-help-ops th {
  text-align: left;
  font-family: var(--code-font-family, monospace);
  padding: 2px 6px 2px 0;
  white-space: nowrap;
  color: #555;
  font-weight: bold;
}
.ps-help-ops td {
  padding: 2px 0;
}
.ps-help-example {
  margin-top: 8px;
  background: var(--code-bg, #e8e8e8);
  border-radius: 3px;
  padding: 7px 8px;
  font-size: 0.95em;
}
.ps-help-example + .ps-help-example {
  margin-top: 6px;
}
.ps-ex-line {
  margin: 3px 0;
}
.ps-op-or  { font-weight: bold; color: #1a6aab; }
.ps-op-not { font-weight: bold; color: #a04000; }
.ps-group-bracket {
  border: 1px solid #aaa;
  border-radius: 3px;
  padding: 1px 4px;
  background: #fff;
  white-space: nowrap;
}
.ps-help-arrow {
  text-align: center;
  color: #888;
  margin: 2px 0;
}
</style>

${t('psh_help', ctx?.lang ?? 'de')}
`;
}
