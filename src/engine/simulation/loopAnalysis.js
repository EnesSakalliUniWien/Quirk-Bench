import { expandedCircuit } from "../../circuit/expandedCircuit.js";
import { occupiedColumns } from "../../circuit/circuitRange.js";
import { GateColumn } from "../../circuit/model/GateColumn.js";
import { CircuitStats } from "./CircuitStats.js";

// Bound synchronous expansion and history readback before allocating either.
const MAX_LOOP_ITERATIONS = 100;
const MAX_LOOP_COLUMNS = 512;
const MAX_LOOP_CELLS = 1048576;

function loopCircuit(source, iterations, mode) {
  if (
    !Number.isSafeInteger(iterations) ||
    iterations < 1 ||
    iterations > MAX_LOOP_ITERATIONS
  )
    throw new Error(`Choose 1–${MAX_LOOP_ITERATIONS} whole iterations.`);
  if (mode !== "continue" && mode !== "restart")
    throw new Error("Choose continue state or restart state.");
  const width = occupiedColumns(source);
  if (width === 0 || !source.columns.some((col) => col.gates.some(Boolean)))
    throw new Error("Assign a subcircuit with at least one gate.");
  const count = width * (mode === "continue" ? iterations : 1);
  if (
    count > MAX_LOOP_COLUMNS ||
    (count + 1) * 2 ** source.numWires > MAX_LOOP_CELLS
  )
    throw new Error(
      "This loop is too large to inspect interactively. Use fewer iterations, columns, or wires.",
    );
  const columns = Array.from(
    { length: count },
    (_, col) =>
      source.columns[col % width] ??
      new GateColumn(new Array(source.numWires).fill(undefined)),
  );
  const circuit = source.withColumns(columns);
  for (let col = 0; col < columns.length; col++) {
    for (let row = 0; row < source.numWires; row++) {
      const reason = circuit.gateAtLocIsDisabledReason(col, row);
      if (reason !== undefined)
        throw new Error(
          `Column ${col + 1}, wire ${row + 1}: ${reason.replaceAll("\n", " ")}`,
        );
    }
  }
  return circuit;
}

function loopSample(
  source,
  iterations,
  mode,
  iteration,
  internalStep,
  phase,
  runSeed,
) {
  source = expandedCircuit(source).circuit;
  const circuit = loopCircuit(source, iterations, mode);
  const width = occupiedColumns(source);
  if (
    !Number.isSafeInteger(iteration) ||
    iteration < 1 ||
    iteration > iterations ||
    !Number.isSafeInteger(internalStep) ||
    internalStep < 0 ||
    internalStep > width
  )
    throw new Error("Choose an iteration and step within this loop.");
  const step =
    (mode === "continue" ? (iteration - 1) * width : 0) + internalStep;
  const seed = `${runSeed}:${mode === "continue" ? "continue" : iteration}`;
  const playhead = circuit.withColumns(circuit.columns.slice(0, step));
  const result = CircuitStats.fromCircuitAtTimeWithPlayhead(
    circuit,
    playhead,
    phase,
    seed,
  );
  return { ...result, circuit, wireCount: source.numWires, step, phase, seed };
}

export { loopCircuit, loopSample, MAX_LOOP_ITERATIONS };
