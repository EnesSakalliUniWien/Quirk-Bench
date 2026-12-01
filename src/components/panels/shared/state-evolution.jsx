import { useMemo, useState } from "react";
import { stepStates } from "../../../engine/simulation/stepAlgebra.js";
import { probabilitiesOf } from "../probabilities/stepTables.js";
import { Matrix } from "../../../engine/math/matrix/Matrix.js";
import { stateGrid } from "../../../draw/renderers/dataRenderers.js";
import { ketLabel } from "../../../circuit/registerLabels.js";
import { measurementReadings } from "../state/measurementReadings.js";
import { DataView } from "../../math/data-view.jsx";
import { EvolutionChart } from "../algebra/evolution-chart.jsx";
import { useAnalysisResult, useAnalysisSeek } from "../loops/loop-analysis.jsx";
import { appStore } from "../../../state/appStore.js";
import { CircuitFigure } from "../../gate/circuit-figure.jsx";
import {
  circuitInspection,
  closeCircuitInspection,
  inspectCircuitGate,
} from "../../../state/circuitInspection.js";
import { useStore } from "zustand";

import { Button } from "../../ui/button.jsx";

function probabilities(state) {
  const values = probabilitiesOf(state);
  return Matrix.generate(1, state.height(), (r) => values[r]);
}

function StateSnapshot({ state, wireCount, measured, label, survival }) {
  const data = useMemo(
    () => state && (measured ? probabilities(state) : stateGrid(state)),
    [state, measured],
  );
  return (
    <figure className="evolution-snapshot">
      <figcaption>{label}</figcaption>
      {!state || survival === 0 || state.hasNaN() ? (
        <p>No conditional output state</p>
      ) : (
        <DataView
          kind={measured ? "probabilities" : "state"}
          data={data}
          width={144}
          height={Math.min(112, Math.max(52, data.height() * 20))}
          options={{ wireCount }}
          label={`${label}: ${measured ? "probabilities after deferred measurement" : "joint-state amplitudes"}`}
        />
      )}
    </figure>
  );
}

function StateEvolution({ sample, onSeek, label = "Circuit state evolution" }) {
  const [chosen, setChosen] = useState("");
  const stats = sample?.fullStats;
  const circuit = sample?.circuit;
  const wires = sample?.wireCount;
  // This strip stays small; the dedicated analysis panels handle larger histories.
  const fits =
    circuit &&
    wires <= 8 &&
    circuit.columns.length <= 128 &&
    (circuit.columns.length + 1) * 2 ** wires <= 32768;
  const states = useMemo(
    () => (stats && fits ? stepStates(stats, wires) : undefined),
    [stats, wires, fits],
  );
  const readings = useMemo(
    () =>
      sample
        ? measurementReadings({
            ...sample,
            stats: sample.fullStats,
            step: circuit.columns.length,
          })
        : [],
    [sample, circuit],
  );
  const deferred = circuit ? circuit.colIsMeasuredMask(Infinity) !== 0 : false;
  const probStates = useMemo(
    () => (states && deferred ? states.map(probabilities) : undefined),
    [states, deferred],
  );
  if (!sample || !circuit.columns.length) return null;
  const reading =
    readings.find((r) => r.key === chosen) ??
    readings.findLast((r) => r.col < sample.step) ??
    readings[0];
  return (
    <section className="state-evolution" aria-label={label}>
      <header className="evolution-heading">
        <strong>State evolution</strong>
        <span>
          Column {sample.step} / {circuit.columns.length}
        </span>
      </header>
      {!states ? (
        <p className="loop-note">
          This history exceeds the compact strip limit. Use State,
          Probabilities, or Algebra for analysis.
        </p>
      ) : (
        <>
          <p className="loop-note">
            {deferred
              ? "Basis-state probabilities at each column. Deferred measurement has no sampled outcome; inspect Qubits for mixed-state information."
              : "Each row is a joint basis state. Disc radius shows magnitude; hand direction and colour show phase. The highlighted column follows Steps."}
          </p>
          {deferred ? (
            <div className="evolution-probabilities">
              {states.map((state, index) => (
                <figure key={index} data-current={index === sample.step}>
                  <Button
                    aria-label={`Inspect column ${index}`}
                    aria-pressed={index === sample.step}
                    onClick={() => onSeek(index)}
                  >
                    {index}
                  </Button>
                  <DataView
                    kind="probabilities"
                    data={probStates[index]}
                    width={64}
                    height={128}
                    options={{ wireCount: wires }}
                    label={`Basis probabilities at column ${index}`}
                  />
                </figure>
              ))}
            </div>
          ) : (
            <EvolutionChart
              states={states}
              wireCount={wires}
              current={sample.step}
              onSeek={onSeek}
              formatKet={(index) => ketLabel(circuit.registers, wires, index)}
            />
          )}
          <label className="evolution-seek">
            Inspect column
            <input
              type="range"
              min={0}
              max={circuit.columns.length}
              value={sample.step}
              onChange={(event) => onSeek(Number(event.target.value))}
            />
          </label>
          {reading && (
            <div className="evolution-measurement">
              <label>
                Measurement
                <select
                  aria-label="Inspect measurement"
                  value={reading.key}
                  onChange={(event) => setChosen(event.target.value)}
                >
                  {readings.map((r) => (
                    <option key={r.key} value={r.key}>
                      {r.name} · {r.location}
                    </option>
                  ))}
                </select>
              </label>
              <div className="evolution-comparison">
                <StateSnapshot
                  state={states[reading.col]}
                  wireCount={wires}
                  measured={circuit.colIsMeasuredMask(reading.col) !== 0}
                  survival={stats.survivalRate(reading.col - 1)}
                  label="Before column"
                />
                <div className="evolution-outcome">
                  <span>{reading.name}</span>
                  <strong className="evolution-measurement-result">
                    {sample.step <= reading.col
                      ? "Not reached"
                      : reading.result}
                  </strong>
                  <span>
                    {sample.step <= reading.col
                      ? "Advance Steps to reveal this result."
                      : reading.note}
                  </span>
                  <div className="loop-actions">
                    <Button
                      className="evolution-before"
                      aria-pressed={sample.step === reading.col}
                      onClick={() => onSeek(reading.col)}
                    >
                      Before
                    </Button>
                    <Button
                      className="evolution-after"
                      aria-pressed={sample.step === reading.col + 1}
                      onClick={() => onSeek(reading.col + 1)}
                    >
                      After
                    </Button>
                  </div>
                </div>
                {sample.step > reading.col ? (
                  <StateSnapshot
                    state={states[reading.col + 1]}
                    wireCount={wires}
                    measured={circuit.colIsMeasuredMask(reading.col + 1) !== 0}
                    survival={stats.survivalRate(reading.col)}
                    label="After column"
                  />
                ) : (
                  <p className="evolution-pending">After column: not reached</p>
                )}
              </div>
              <p className="loop-note">
                Before and After include every operation in this column. Time
                stays independent.
              </p>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function CircuitInspection({ target, error, result, seek }) {
  const [editError, setEditError] = useState(undefined);
  const path =
    result?.positions[Math.max(result.start, result.step - 1)]?.path ?? [];
  const over = () => {
    const current = result.positions[result.step]?.path[0];
    let next = result.step + 1;
    while (
      next < result.end &&
      result.positions[next]?.path[0]?.column === current?.column &&
      result.positions[next]?.path[0]?.row === current?.row &&
      result.positions[next]?.path[0]?.iteration === current?.iteration
    )
      next++;
    seek(Math.min(result.end, next));
  };
  return (
    <section className="circuit-inspection" aria-label="Subcircuit inspection">
      <header className="evolution-heading">
        <strong>{target.gate.symbol || target.gate.name}</strong>
        <Button onClick={closeCircuitInspection}>Close inspection</Button>
      </header>
      {error && <p role="alert">{error}</p>}
      {editError && <p role="alert">{editError}</p>}
      {target.gate.tag?.kind === "for-loop" && (
        <label>
          Iterations
          <input
            key={`${target.col}:${target.row}:${target.gate.tag.iterations}`}
            aria-label="Circuit loop iterations"
            type="number"
            min="1"
            max="100"
            defaultValue={target.gate.tag.iterations}
            onBlur={(event) => {
              const value = Number(event.target.value);
              if (value === target.gate.tag.iterations) {
                setEditError(undefined);
                return;
              }
              try {
                appStore
                  .getState()
                  .gateActions.setLoopIterations(target.col, target.row, value);
                inspectCircuitGate(target.col, target.row);
                setEditError(undefined);
              } catch (failure) {
                setEditError(failure.message);
                event.target.value = String(target.gate.tag.iterations);
              }
            }}
          />
        </label>
      )}
      {result && (
        <>
          <div className="inspection-navigation">
            <p className="inspection-position" role="status">
              {path
                .map(
                  (p) =>
                    `${p.name} · iteration ${p.iteration} / ${p.iterations}`,
                )
                .join(" → ")}{" "}
              · operation {result.step - result.start} /{" "}
              {result.end - result.start}
            </p>
            <div className="loop-actions">
              <Button onClick={() => seek(result.start)}>Start</Button>
              <Button
                className="circuit-step-into"
                disabled={result.step >= result.end}
                onClick={() => seek(result.step + 1)}
              >
                Step into
              </Button>
              <Button
                className="circuit-step-over"
                disabled={result.step >= result.end}
                onClick={over}
              >
                Step over iteration
              </Button>
            </div>
          </div>
          <CircuitFigure
            circuit={result.circuit}
            time={result.phase}
            step={result.step}
            stats={result.fullStats}
            responsive
          />
          <p className="loop-note">
            Internal operations use the incoming circuit state. State,
            Probabilities, Qubits, and Algebra follow this position; Time stays
            independent.
          </p>
        </>
      )}
    </section>
  );
}

function CircuitEvolution() {
  const sample = useAnalysisResult();
  const seek = useAnalysisSeek();
  const target = useStore(circuitInspection, (s) => s.target);
  const error = useStore(circuitInspection, (s) => s.error);
  const result = useStore(circuitInspection, (s) => s.result);
  return (
    <>
      {target && (
        <CircuitInspection
          key={`${target.col}:${target.row}`}
          target={target}
          error={error}
          result={result}
          seek={seek}
        />
      )}
      <StateEvolution sample={sample} onSeek={seek} />
    </>
  );
}

export { StateEvolution, CircuitEvolution };
