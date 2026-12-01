import { expandedCircuit } from "./expandedCircuit.js";
import { CircuitDefinition } from "./model/CircuitDefinition.js";
import { GateBuilder } from "./model/Gate.js";
import { occupiedColumns } from "./circuitRange.js";
import { setGateBuilderEffectToCircuit } from "../engine/simulation/CircuitComputeUtil.js";
import { loopCircuit } from "../engine/simulation/loopAnalysis.js";
import { renderCustomGateCircuit } from "../draw/gate/CustomGateCircuitRenderer.js";

// Nested loops multiply: each level passes its own limits while the whole runs far longer.
const MAX_NESTED_OPERATIONS = 10000;
const operationCounts = new WeakMap();

function operations(circuit) {
  let count = operationCounts.get(circuit);
  if (count === undefined) {
    count = 0;
    for (const column of circuit.columns)
      for (const gate of column.gates)
        if (gate)
          count += gate.knownCircuit ? operations(gate.knownCircuit) : 1;
    operationCounts.set(circuit, count);
  }
  return count;
}

function circuitContainer(
  source,
  { name = "Subcircuit", iterations, expanded = false } = {},
) {
  if (
    typeof name !== "string" ||
    name.length > 80 ||
    typeof expanded !== "boolean"
  )
    throw new Error("Invalid subcircuit name or expansion state.");
  const kind = iterations === undefined ? "subcircuit" : "for-loop";
  // A placed loop receives the state on its wires; preparation belongs outside the loop.
  const body =
    kind === "for-loop"
      ? new CircuitDefinition(
          source.numWires,
          source.columns,
          0,
          new Map(),
          source.customGateSet,
          false,
          new Map(),
          source.registers,
        )
      : source;
  const execution =
    iterations === undefined ? body : loopCircuit(body, iterations, "continue");
  if (operations(execution) > MAX_NESTED_OPERATIONS)
    throw new Error(
      "These nested loops repeat too many operations. Use fewer iterations.",
    );
  for (const column of execution.columns)
    for (const gate of column.gates) {
      if (
        gate?.measureEffect === "measure" ||
        gate?.knownCircuit?.columns.some((c) =>
          c.gates.some((g) => g?.measureEffect === "measure"),
        )
      )
        throw new Error(
          "Deferred measurement cannot be embedded in a subcircuit. Keep it after the loop, or use a sampled detector.",
        );
    }
  const preview = expanded ? expandedCircuit(body).circuit : body;
  const gate = setGateBuilderEffectToCircuit(new GateBuilder(), execution)
    .setSerializedId("")
    .setSymbol(name)
    .setTitle(kind === "for-loop" ? `For loop: ${name}` : name)
    .setRenderer(renderCustomGateCircuit)
    .setTag({
      kind,
      body,
      preview,
      iterations: iterations ?? 1,
      expanded,
    }).gate;
  gate.width = expanded
    ? Math.max(3, Math.min(8, occupiedColumns(preview) + 1))
    : kind === "for-loop"
      ? 3
      : 1;
  return gate;
}

export { circuitContainer };
