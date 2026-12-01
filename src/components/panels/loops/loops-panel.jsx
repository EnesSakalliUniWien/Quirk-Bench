import { useMemo } from "react";
import { circuitContainer } from "../../../circuit/CircuitContainer.js";
import { expandedCircuit } from "../../../circuit/expandedCircuit.js";
import { inspectCircuitGate } from "../../../state/circuitInspection.js";
import { useState } from "react";
import { useStore } from "zustand";
import { ArrowUpIcon, ArrowDownIcon, Trash2Icon } from "lucide-react";
import { Serializer } from "../../../serialization/Serializer.js";
import { fromJsonText_CircuitDefinition } from "../../../serialization/circuits/text.js";
import {
  occupiedColumns,
  sliceCircuit,
  outsideDependencies,
} from "../../../circuit/circuitRange.js";
import { CircuitDefinition } from "../../../circuit/model/CircuitDefinition.js";
import { Registers } from "../../../circuit/model/Registers.js";
import { freshSeed } from "../../../engine/simulation/random.js";
import {
  loopCircuit,
  MAX_LOOP_ITERATIONS,
} from "../../../engine/simulation/loopAnalysis.js";
import { appStore } from "../../../state/appStore.js";
import {
  loopStore,
  addLoop,
  updateLoop,
  selectLoop,
  removeLoop,
  moveLoop,
} from "../../../state/loopStore.js";
import { CircuitFigure } from "../../gate/circuit-figure.jsx";
import { Button } from "../../ui/button.jsx";
import { useCompletedResult } from "../shared/usePlayheadStats.js";
import { StateEvolution } from "../shared/state-evolution.jsx";
import { seekLoop } from "./loop-analysis.jsx";

function LoopBox({ loop, index, count, source }) {
  const active = useStore(loopStore, (s) => s.active === loop.id);
  const analysis = useStore(loopStore, (s) => s.analysis);
  const runError = useStore(loopStore, (s) => s.error);
  const selection = useStore(appStore, (s) => s.circuitSelection);
  const [error, setError] = useState(undefined);
  const [custom, setCustom] = useState("");
  const { circuit, expanded } = useMemo(() => {
    let circuit;
    try {
      circuit = loop.json && fromJsonText_CircuitDefinition(loop.json);
      return {
        circuit,
        expanded: circuit && expandedCircuit(circuit).circuit,
      };
    } catch {
      /* The saved definition remains available for reassignment. */
      return { circuit, expanded: undefined };
    }
  }, [loop.json]);
  const width = expanded ? occupiedColumns(expanded) : 0;
  const [showExpanded, setShowExpanded] = useState(true);
  const place = () => {
    try {
      const gate = circuitContainer(circuit, {
        name: loop.name,
        iterations: loop.iterations,
        expanded: true,
      });
      const actions = appStore.getState().selectionActions;
      const result = actions.paste(
        JSON.stringify({ cols: [[Serializer.toJson(gate)]] }),
        { col: occupiedColumns(actions.current()), row: 0 },
      );
      if (result.error) throw new Error(result.error);
      setError(undefined);
      inspectCircuitGate(result.range.colStart, result.range.wireStart);
    } catch (failure) {
      setError(failure.message);
    }
  };
  const change = (changes) =>
    updateLoop(loop.id, { ...changes, iteration: 1, step: 0 });
  const assign = (getCircuit) => {
    try {
      const value = getCircuit();
      loopCircuit(value, loop.iterations, loop.mode);
      change({
        json: JSON.stringify(Serializer.toJson(value)),
        seed: freshSeed(),
      });
      setError(undefined);
    } catch (failure) {
      setError(failure.message);
    }
  };
  const assignSelection = () => {
    const actions = appStore.getState().selectionActions;
    const range = actions?.range();
    if (!range) throw new Error("Select a subcircuit in Circuit first.");
    const original = actions.current();
    if (
      outsideDependencies(original, range).some(
        (dependency) => dependency.kind !== "input",
      )
    )
      throw new Error(
        "Include the selection's controls, swap partner, and required input ranges before assigning it.",
      );
    const sliced = sliceCircuit(original, range);
    const initial = new Map(
      [...original.customInitialValues]
        .filter(([row]) => row >= range.wireStart && row < range.wireEnd)
        .map(([row, value]) => [row - range.wireStart, value]),
    );
    const registers = new Registers(
      original.registers.list
        .filter(
          (r) =>
            r.start >= range.wireStart && r.start + r.length <= range.wireEnd,
        )
        .map((r) => ({ ...r, start: r.start - range.wireStart })),
    );
    return new CircuitDefinition(
      sliced.numWires,
      sliced.columns,
      0,
      new Map(),
      original.customGateSet,
      false,
      initial,
      registers,
    );
  };
  const advance = (whole) => {
    selectLoop(loop.id);
    let { iteration, step } = loop;
    if (step === width && iteration < loop.iterations) {
      iteration++;
      step = 0;
    }
    step = whole ? width : Math.min(width, step + 1);
    updateLoop(loop.id, { iteration, step });
  };
  const customCircuits =
    source?.circuit.customGateSet.gates.filter((gate) => gate.knownCircuit) ??
    [];
  const selectedCustom = customCircuits.find(
    (gate) => gate.serializedId === custom,
  );
  return (
    <article
      className="loop-box"
      data-loop={loop.id}
      data-active={active}
      aria-label={loop.name}
    >
      <header className="loop-box-header">
        <label>
          For loop name
          <input
            aria-label="For loop name"
            maxLength={80}
            value={loop.name}
            onChange={(e) => updateLoop(loop.id, { name: e.target.value })}
          />
        </label>
        <div className="loop-actions">
          <Button
            size="icon"
            aria-label={`Move ${loop.name} up`}
            disabled={index === 0}
            onClick={() => moveLoop(loop.id, -1)}
          >
            <ArrowUpIcon />
          </Button>
          <Button
            size="icon"
            aria-label={`Move ${loop.name} down`}
            disabled={index === count - 1}
            onClick={() => moveLoop(loop.id, 1)}
          >
            <ArrowDownIcon />
          </Button>
          <Button
            size="icon"
            variant="danger"
            aria-label={`Remove ${loop.name}`}
            onClick={() => removeLoop(loop.id)}
          >
            <Trash2Icon />
          </Button>
        </div>
      </header>
      <div className="loop-fields">
        <label>
          Iterations
          <input
            className="loop-count"
            type="number"
            min={1}
            max={MAX_LOOP_ITERATIONS}
            step={1}
            defaultValue={loop.iterations}
            onBlur={(e) => {
              const iterations = Number(e.target.value);
              if (
                !Number.isSafeInteger(iterations) ||
                iterations < 1 ||
                iterations > MAX_LOOP_ITERATIONS
              ) {
                setError(`Choose 1–${MAX_LOOP_ITERATIONS} whole iterations.`);
                e.target.value = String(loop.iterations);
                return;
              }
              if (iterations === loop.iterations) {
                setError(undefined);
                return;
              }
              change({ iterations });
              setError(undefined);
            }}
          />
        </label>
        <label>
          State between iterations
          <select
            className="loop-mode"
            value={loop.mode}
            onChange={(e) => change({ mode: e.target.value })}
          >
            <option value="continue">Continue state</option>
            <option value="restart">Restart state</option>
          </select>
        </label>
      </div>
      <p className="loop-note">
        {loop.mode === "continue"
          ? "Each iteration receives the previous output."
          : "Each iteration starts from the saved input, with a separate measurement sample."}
      </p>
      <div className="loop-actions">
        <Button
          className="loop-assign-current"
          disabled={!source?.circuit.columns.length}
          onClick={() =>
            assign(() => appStore.getState().selectionActions.current())
          }
        >
          Assign current circuit
        </Button>
        <Button disabled={!selection} onClick={() => assign(assignSelection)}>
          Assign selection
        </Button>
      </div>
      {customCircuits.length > 0 && (
        <div className="loop-fields">
          <label>
            Saved subcircuit
            <select
              value={selectedCustom ? custom : ""}
              onChange={(e) => setCustom(e.target.value)}
            >
              <option value="">Choose a subcircuit</option>
              {customCircuits.map((gate) => (
                <option key={gate.serializedId} value={gate.serializedId}>
                  {gate.symbol || gate.name}
                </option>
              ))}
            </select>
          </label>
          <Button
            disabled={!selectedCustom}
            onClick={() => assign(() => selectedCustom.knownCircuit)}
          >
            Assign subcircuit
          </Button>
        </div>
      )}
      {circuit ? (
        <>
          <CircuitFigure
            circuit={showExpanded && expanded ? expanded : circuit}
            time={active ? (analysis?.phase ?? 0) : (source?.phase ?? 0)}
            step={active && showExpanded ? loop.step : undefined}
            responsive
          />
          <div className="loop-actions">
            <Button onClick={() => setShowExpanded(!showExpanded)}>
              {showExpanded ? "Collapse subcircuits" : "Expand subcircuits"}
            </Button>
            <Button
              className="loop-place"
              disabled={loop.mode !== "continue"}
              onClick={place}
            >
              Place in circuit
            </Button>
          </div>
          <p className="loop-note">
            Placed loops use the incoming state on their wires. Restart state is
            available as an independent analysis.
          </p>
          <p className="loop-note">
            Saved subcircuit · {circuit.numWires} wires · {width} columns.
            Assignment keeps its input state; source edits do not alter this
            box.
          </p>
        </>
      ) : (
        <p className="loop-empty">
          Assign a circuit or selection to this independent box.
        </p>
      )}
      {(error || (active && runError)) && (
        <p className="field-error" role="alert">
          {error || runError}
        </p>
      )}
      <div className="loop-actions">
        <Button
          className="loop-analyse"
          variant="primary"
          disabled={!circuit}
          aria-pressed={active}
          onClick={() => selectLoop(loop.id)}
        >
          Analyse
        </Button>
        <Button
          className="loop-step-into"
          disabled={
            !width ||
            (loop.iteration === loop.iterations && loop.step === width)
          }
          onClick={() => advance(false)}
        >
          Step into
        </Button>
        <Button
          className="loop-step-over"
          disabled={
            !width ||
            (loop.iteration === loop.iterations && loop.step === width)
          }
          onClick={() => advance(true)}
        >
          Step over
        </Button>
        <Button
          disabled={!circuit}
          onClick={() => {
            change({ seed: freshSeed() });
            selectLoop(loop.id);
          }}
        >
          New run
        </Button>
      </div>
      {active && circuit && (
        <>
          <p className="loop-position" role="status">
            Iteration {loop.iteration} / {loop.iterations} · step {loop.step} /{" "}
            {width}
          </p>
          <div className="loop-fields">
            <label>
              Inspect iteration
              <select
                aria-label="Inspect iteration"
                value={loop.iteration}
                onChange={(e) =>
                  updateLoop(loop.id, {
                    iteration: Number(e.target.value),
                    step: 0,
                  })
                }
              >
                {Array.from({ length: loop.iterations }, (_, i) => (
                  <option key={i} value={i + 1}>
                    {i + 1}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Internal step
              <input
                aria-label="Loop internal step"
                type="range"
                min={0}
                max={width}
                value={loop.step}
                onChange={(e) =>
                  updateLoop(loop.id, { step: Number(e.target.value) })
                }
              />
            </label>
          </div>
          <p className="loop-note">
            State, Probabilities, Qubits, and Algebra follow this loop. Time
            follows the main Time control.
          </p>
          {analysis && (
            <StateEvolution
              sample={analysis}
              onSeek={seekLoop}
              label={`${loop.name} state evolution`}
            />
          )}
        </>
      )}
    </article>
  );
}

function LoopsPanel() {
  const source = useCompletedResult();
  const loops = useStore(loopStore, (s) => s.loops);
  const storageError = useStore(loopStore, (s) => s.storageError);
  return (
    <section className="loops-panel">
      <header className="loop-box-header">
        <h2>For loops</h2>
        <Button id="new-loop" disabled={loops.length >= 20} onClick={addLoop}>
          New for loop
        </Button>
      </header>
      {storageError && <p role="alert">{storageError}</p>}
      {loops.length === 0 && (
        <p>
          Create an independent box, assign a subcircuit, then inspect its state
          through each iteration.
        </p>
      )}
      {loops.map((loop, index) => (
        <LoopBox
          key={loop.id}
          loop={loop}
          index={index}
          count={loops.length}
          source={source}
        />
      ))}
    </section>
  );
}

export { LoopsPanel };
