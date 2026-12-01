import { Suite, assertThat, assertThrows } from "../../TestUtil.js";
import { CircuitDefinition } from "../../../src/circuit/model/CircuitDefinition.js";
import { GateColumn } from "../../../src/circuit/model/GateColumn.js";
import { Gates } from "../../../src/gates/AllGates.js";
import {
  loopCircuit,
  loopSample,
} from "../../../src/engine/simulation/loopAnalysis.js";
import { qubitReadings } from "../../../src/engine/simulation/qubitMarginals.js";

const suite = new Suite("loopAnalysis");
const circuit = (...gates) =>
  new CircuitDefinition(
    1,
    gates.map((gate) => new GateColumn([gate])),
  );
const { X, H } = Gates.HalfTurns;

suite.testUsingWebGL(
  "the saved initial state is applied once in continue mode",
  () => {
    const source = new CircuitDefinition(
      1,
      [new GateColumn([X])],
      0,
      new Map(),
      undefined,
      false,
      new Map([[0, "1"]]),
    );
    const sample = loopSample(source, 2, "continue", 2, 1, 0, "input");
    assertThat(
      sample.stats.controlledWireProbabilityJustAfter(0, Infinity),
    ).isApproximatelyEqualTo(1);
  },
);

suite.testUsingWebGL(
  "zero survival remains an unavailable state across loop iterations",
  () => {
    const source = circuit(Gates.PostSelectionGates.PostSelectOn);
    const sample = loopSample(source, 2, "continue", 2, 1, 0, "zero");
    assertThat(sample.stats.survivalRate(1)).isEqualTo(0);
  },
);

suite.test(
  "a repeat that makes a gate invalid does not silently skip it",
  () => {
    assertThrows(() =>
      loopCircuit(circuit(H, Gates.Special.Measurement), 2, "continue"),
    );
  },
);

suite.testUsingWebGL(
  "continue carries state and restart restores the input",
  () => {
    const source = circuit(X);
    const continued = loopSample(source, 2, "continue", 2, 1, 0, "test");
    const restarted = loopSample(source, 2, "restart", 2, 1, 0, "test");
    assertThat(
      continued.stats.controlledWireProbabilityJustAfter(0, Infinity),
    ).isApproximatelyEqualTo(0);
    assertThat(
      restarted.stats.controlledWireProbabilityJustAfter(0, Infinity),
    ).isApproximatelyEqualTo(1);
    assertThat(source.columns.length).isEqualTo(1);
  },
);

suite.testUsingWebGL(
  "revisiting an iteration preserves its sampled measurement",
  () => {
    const source = circuit(H, Gates.Detectors.ZDetector);
    const first = loopSample(source, 3, "restart", 2, 2, 0, "repeatable");
    loopSample(source, 3, "restart", 1, 2, 0, "repeatable");
    const again = loopSample(source, 3, "restart", 2, 2, 0, "repeatable");
    assertThat(first.stats.customStatsForSlot(1, 0)).isEqualTo(
      again.stats.customStatsForSlot(1, 0),
    );
    assertThat(
      first.seed ===
        loopSample(source, 3, "restart", 1, 2, 0, "repeatable").seed,
    ).isEqualTo(false);
  },
);

suite.testUsingWebGL(
  "deferred measurement retains mixed physical state in restart loops",
  () => {
    const sample = loopSample(
      circuit(H, Gates.Special.Measurement),
      2,
      "restart",
      2,
      2,
      0,
      "deferred",
    );
    assertThat(qubitReadings(sample.stats, 1)[0].purity).isApproximatelyEqualTo(
      0.5,
    );
  },
);

suite.test(
  "invalid counts and excessive execution are rejected before expansion",
  () => {
    for (const count of [0, -1, 1.5, Infinity, NaN, 1000000]) {
      assertThrows(() => loopCircuit(circuit(X), count, "continue"));
    }
    assertThrows(() => loopCircuit(circuit(X), 2, "unknown"));
    assertThrows(() => loopCircuit(circuit(), 2, "continue"));
  },
);
