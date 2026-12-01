import { Serializer } from "../../../serialization/Serializer.js";
import { expandedCircuit } from "../../../circuit/expandedCircuit.js";
import { CircuitStats } from "../../../engine/simulation/CircuitStats.js";
import {
  circuitInspection,
  closeCircuitInspection,
  inspectCircuitGate,
} from "../../../state/circuitInspection.js";
import { useEffect, useMemo, useState } from "react";
import { useStore } from "zustand";
import { fromJsonText_CircuitDefinition } from "../../../serialization/circuits/text.js";
import { occupiedColumns } from "../../../circuit/circuitRange.js";
import { loopSample } from "../../../engine/simulation/loopAnalysis.js";
import {
  loopStore,
  restoreLoops,
  selectLoop,
  updateLoop,
} from "../../../state/loopStore.js";
import { appStore } from "../../../state/appStore.js";
import { useCompletedResult } from "../shared/usePlayheadStats.js";
import { Button } from "../../ui/button.jsx";
import { clock } from "../../../base/Clock.js";
import { motionSettings } from "../../../state/motionSettings.js";

function seekLoop(step) {
  const { active, loops } = loopStore.getState();
  const loop = loops.find((entry) => entry.id === active);
  if (!loop?.json) return;
  const width = occupiedColumns(
    expandedCircuit(fromJsonText_CircuitDefinition(loop.json)).circuit,
  );
  if (loop.mode === "restart") {
    updateLoop(active, { step: Math.max(0, Math.min(width, step)) });
  } else {
    const at = Math.max(0, Math.min(width * loop.iterations, step));
    const iteration = Math.max(1, Math.ceil(at / width));
    updateLoop(active, { iteration, step: at - (iteration - 1) * width });
  }
}

function LoopAnalysis() {
  const source = useCompletedResult();
  useCircuitInspection(source);
  const deps = useStore(appStore, (s) => s.panelDeps);
  const interval = useStore(motionSettings, (s) => s.panelSampleMs);
  const active = useStore(loopStore, (s) => s.active);
  const loop = useStore(loopStore, (s) =>
    s.loops.find((entry) => entry.id === s.active),
  );
  const json = loop?.json;
  const parsed = useMemo(() => {
    try {
      return { circuit: json && fromJsonText_CircuitDefinition(json) };
    } catch (error) {
      return { error: error.message };
    }
  }, [json]);
  const timed = !!parsed.circuit && parsed.circuit.stableDuration() < Infinity;
  const [time, setTime] = useState(0);
  const phase = timed ? time : 0;
  const ready = source !== undefined;
  useEffect(restoreLoops, []);
  useEffect(() => {
    loopStore.setState({ timed });
    if (!timed || !deps) return;
    const sampleTime = () => setTime(deps.cycleTime());
    sampleTime();
    return clock.every(interval, sampleTime);
  }, [timed, deps, interval]);
  const result = useMemo(() => {
    if (parsed.error) return { analysis: undefined, error: parsed.error };
    if (!parsed.circuit || !ready) return undefined;
    try {
      const sample = loopSample(
        parsed.circuit,
        loop.iterations,
        loop.mode,
        loop.iteration,
        loop.step,
        phase,
        loop.seed,
      );
      return { analysis: sample, error: undefined };
    } catch (error) {
      return { analysis: undefined, error: error.message };
    }
  }, [loop, phase, parsed, ready]);
  useEffect(() => {
    loopStore.setState(result ?? { analysis: undefined, error: undefined });
  }, [result, active]);
  return null;
}

function useCircuitInspection(source) {
  const target = useStore(circuitInspection, (s) => s.target);
  const step = useStore(circuitInspection, (s) => s.step);
  const active = useStore(loopStore, (s) => s.active);
  const result = useMemo(() => {
    if (!source || !target) return undefined;
    const sameGate = (gate) =>
      gate &&
      JSON.stringify(Serializer.toJson(gate)) ===
        JSON.stringify(Serializer.toJson(target.gate));
    if (
      !sameGate(appStore.getState().gateActions?.gateAt(target.col, target.row))
    )
      return { changed: true };
    if (!sameGate(source.circuit.columns[target.col]?.gates[target.row]))
      return undefined;
    try {
      const expanded = expandedCircuit(source.circuit);
      const first = expanded.positions.findIndex(
        (p) =>
          p.path[0]?.column === target.col && p.path[0]?.row === target.row,
      );
      const last = expanded.positions.findLastIndex(
        (p) =>
          p.path[0]?.column === target.col && p.path[0]?.row === target.row,
      );
      const start = first >= 0 ? first : expanded.boundaries[target.col];
      const end = first >= 0 ? last + 1 : expanded.boundaries[target.col + 1];
      const at = Math.max(start, Math.min(end, step ?? start));
      const circuit = expanded.circuit;
      const stats = CircuitStats.fromCircuitAtTimeWithPlayhead(
        circuit,
        circuit.withColumns(circuit.columns.slice(0, at)),
        source.phase,
        source.seed,
      );
      return {
        result: {
          ...source,
          ...stats,
          circuit,
          step: at,
          start,
          end,
          positions: expanded.positions,
        },
        error: undefined,
      };
    } catch (error) {
      return { result: undefined, error: error.message };
    }
  }, [source, target, step]);
  useEffect(() => {
    if (active !== undefined || result?.changed) closeCircuitInspection();
    else
      circuitInspection.setState(
        result ?? { result: undefined, error: undefined },
      );
  }, [result, active]);
}

function useAnalysisResult() {
  const circuit = useCompletedResult();
  const active = useStore(loopStore, (s) => s.active);
  const analysis = useStore(loopStore, (s) => s.analysis);
  const inspection = useStore(circuitInspection, (s) => s.result);
  const target = useStore(circuitInspection, (s) => s.target);
  return active === undefined ? (target ? inspection : circuit) : analysis;
}

function useAnalysisSeek() {
  const active = useStore(loopStore, (s) => s.active);
  const playhead = useStore(appStore, (s) => s.playhead);
  const target = useStore(circuitInspection, (s) => s.target);
  return active !== undefined
    ? seekLoop
    : target
      ? (step) => {
          const result = circuitInspection.getState().result;
          if (result && (step < result.start || step > result.end)) {
            const position = result.positions[step - 1];
            const parent = position?.path[0];
            if (parent) {
              inspectCircuitGate(parent.column, parent.row);
              circuitInspection.setState({ step });
            } else {
              closeCircuitInspection();
              playhead?.seek(position ? position.column + 1 : 0);
            }
          } else circuitInspection.setState({ step });
        }
      : (step) => playhead?.seek(step);
}

function AnalysisSource() {
  const loop = useStore(loopStore, (s) =>
    s.loops.find((entry) => entry.id === s.active),
  );
  const error = useStore(loopStore, (s) => s.error);
  const target = useStore(circuitInspection, (s) => s.target);
  const result = useStore(circuitInspection, (s) => s.result);
  const inspectionError = useStore(circuitInspection, (s) => s.error);
  if (!loop && target)
    return (
      <div className="analysis-source">
        <span>
          {target.gate.symbol || target.gate.name} · internal operation{" "}
          {result ? result.step - result.start : 0}
        </span>
        <Button onClick={closeCircuitInspection}>Return to circuit</Button>
        {inspectionError && <p role="alert">{inspectionError}</p>}
      </div>
    );
  if (!loop) return null;
  return (
    <div className="analysis-source">
      <span>
        {loop.name} · iteration {loop.iteration} / {loop.iterations} ·{" "}
        {loop.mode === "continue" ? "continue state" : "restart state"}
      </span>
      <Button onClick={() => selectLoop(undefined)}>Return to circuit</Button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

export {
  LoopAnalysis,
  useAnalysisResult,
  useAnalysisSeek,
  AnalysisSource,
  seekLoop,
};
