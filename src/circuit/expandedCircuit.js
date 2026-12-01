import { GateColumn } from "./model/GateColumn.js";
import { INITIAL_STATES_TO_GATES } from "../gates/AllGates.js";

// Inspection expands execution, not the saved circuit. Bound recursion and allocation first.
function expandedCircuit(source, depth = 0) {
  if (depth > 12) throw new Error("Subcircuit nesting exceeds 12 levels.");
  const columns = [];
  const positions = [];
  const boundaries = [0];
  const append = (gates, position) => {
    const span = gates.reduce(
      (max, gate) => Math.max(max, gate?.width ?? 1),
      1,
    );
    if (
      columns.length + span > 512 ||
      (columns.length + span + 1) * 2 ** source.numWires > 1048576
    )
      throw new Error(
        "This expanded circuit is too large to inspect. Use fewer iterations or wires.",
      );
    columns.push(new GateColumn(gates));
    positions.push(position);
    for (let pad = 1; pad < span; pad++) {
      columns.push(GateColumn.empty(source.numWires));
      positions.push(position);
    }
  };
  source.columns.forEach((column, col) => {
    const expandable = (gate, row) =>
      gate?.knownCircuit &&
      !gate.deactivated &&
      source.gateAtLocIsDisabledReason(col, row) === undefined;
    if (!column.gates.some(expandable)) {
      if (column.gates.some(Boolean))
        append(column.gates, { column: col, path: [] });
    } else {
      if (
        column.gates.some(
          (gate, row) =>
            gate && source.gateAtLocIsDisabledReason(col, row) !== undefined,
        )
      )
        throw new Error(
          "Resolve disabled gates in this column before expanding its subcircuits.",
        );
      if (column.gates.some((gate) => gate?.isSwapHalf))
        throw new Error(
          "Move the swap to a separate column before inspecting internal operations.",
        );
      const context = column.gates.map((gate) =>
        gate &&
        (gate.isControl() ||
          (gate.definitelyHasNoEffect() &&
            gate.customColumnContextProvider(0, gate).length))
          ? gate
          : undefined,
      );
      if (column.gates.some((gate) => gate?.isClassicalControl()))
        throw new Error(
          "Inspect the detect-control-reset column as a whole; its controls cannot be repeated across internal steps.",
        );
      if (
        column.gates.some(
          (gate, row) =>
            gate &&
            !context[row] &&
            !expandable(gate, row) &&
            (gate.customBeforeOperation || gate.customAfterOperation),
        )
      )
        throw new Error(
          "Move gates with before/after column effects to a separate column before inspecting internal operations.",
        );
      column.gates.forEach((gate, row) => {
        if (!gate || context[row]) return;
        if (!expandable(gate, row)) {
          const gates = [...context];
          gates[row] = gate;
          append(gates, { column: col, path: [] });
          return;
        }
        const loop = gate.tag?.kind === "for-loop" ? gate.tag : undefined;
        const body = loop?.body ?? gate.knownCircuit;
        const nested = expandedCircuit(body, depth + 1);
        for (
          let iteration = 1;
          iteration <= (loop?.iterations ?? 1);
          iteration++
        ) {
          const path = {
            name: gate.symbol || gate.name,
            iteration,
            iterations: loop?.iterations ?? 1,
            column: col,
            row,
          };
          for (const [wire, state] of body.customInitialValues) {
            for (const operation of INITIAL_STATES_TO_GATES.get(state)) {
              const gates = [...context];
              gates[row + wire] = operation;
              append(gates, { column: col, path: [path] });
            }
          }
          nested.circuit.columns.forEach((inner, index) => {
            if (!inner.gates.some(Boolean)) return;
            const gates = [...context];
            inner.gates.forEach((operation, wire) => {
              if (operation) gates[row + wire] = operation;
            });
            append(gates, {
              column: col,
              path: [path, ...nested.positions[index].path],
            });
          });
        }
      });
    }
    boundaries.push(columns.length);
  });
  return { circuit: source.withColumns(columns), positions, boundaries };
}

export { expandedCircuit };
