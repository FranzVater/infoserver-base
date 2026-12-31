/**
 * @desc  Renders the static filter-logic help block for PersonSelect's query builder, meant for the page sidebar.
 * @args  –
 * @example  #[PersonSelectHelp>ps_help]#
 */
export default async function PersonSelectHelp() {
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

<div class="sidenote ps-help-box">
  <h3>Filter-Logik</h3>
  <p>Die Verknüpfung auf der linken Seite einer Zeile beschreibt, wie diese Zeile angehängt wird:</p>
  <table class="ps-help-ops">
    <tr><th>UND</th><td>beide müssen zutreffen</td></tr>
    <tr><th>ODER</th><td>mindestens eine</td></tr>
    <tr><th>NICHT</th><td>nächste darf <em>nicht</em> zutreffen</td></tr>
  </table>
  <p><strong>ODER</strong> trennt die Kette in Gruppen. Jede Gruppe wird alternativ verknüpft:</p>
  <div class="ps-help-example">
    <div class="ps-ex-line">Z1 UND Z2 <span class="ps-op-or">ODER</span> Z3 UND Z4</div>
    <div class="ps-help-arrow">&#8595;</div>
    <div class="ps-ex-line">
      <span class="ps-group-bracket">Z1 und Z2</span>
      &nbsp;<span class="ps-op-or">oder</span>&nbsp;
      <span class="ps-group-bracket">Z3 und Z4</span>
    </div>
  </div>
  <p><strong>NICHT</strong> schließt die nächste Bedingung aus der aktuellen Gruppe aus:</p>
  <div class="ps-help-example">
    <div class="ps-ex-line">Z1 UND Z2 <span class="ps-op-not">NICHT</span> Z3</div>
    <div class="ps-help-arrow">&#8595;</div>
    <div class="ps-ex-line">
      <span class="ps-group-bracket">Z1 und Z2 und <span class="ps-op-not">nicht</span> Z3</span>
    </div>
  </div>
</div>
`;
}
