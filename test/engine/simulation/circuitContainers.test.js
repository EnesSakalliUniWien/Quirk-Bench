import { Suite, assertThat, assertThrows } from "../../TestUtil.js";
import { CircuitDefinition } from "../../../src/circuit/model/CircuitDefinition.js";
import { GateColumn } from "../../../src/circuit/model/GateColumn.js";
import { GateBuilder } from "../../../src/circuit/model/Gate.js";
import { Gates } from "../../../src/gates/AllGates.js";
import { Serializer } from "../../../src/serialization/Serializer.js";
import { CircuitStats } from "../../../src/engine/simulation/CircuitStats.js";
import { setGateBuilderEffectToCircuit } from "../../../src/engine/simulation/CircuitComputeUtil.js";
import { circuitContainer } from "../../../src/circuit/CircuitContainer.js";
import { expandedCircuit } from "../../../src/circuit/expandedCircuit.js";

const suite = new Suite("circuitContainers");
const one = (...gates) =>
  new CircuitDefinition(
    1,
    gates.map((g) => new GateColumn([g])),
  );
const X = Gates.HalfTurns.X;
const H = Gates.HalfTurns.H;

suite.test(
  "loop definition and expansion survive circuit serialization",
  () => {
    const gate = circuitContainer(one(X), {
      name: "Flip",
      iterations: 3,
      expanded: true,
    });
    const source = one(H, gate, H);
    const restored = Serializer.fromJson(
      CircuitDefinition,
      Serializer.toJson(source),
    );
    const found = restored.columns
      .flatMap((c) => c.gates)
      .find((g) => g?.tag?.kind === "for-loop");
    assertThat(found.tag.iterations).isEqualTo(3);
    assertThat(found.tag.body.columns[0].gates[0]).isEqualTo(X);
    assertThat(found.tag.expanded).isEqualTo(true);
    // A circuit read back has at least two wires; the loop still spans only its body's one.
    assertThat(found.height).isEqualTo(1);
  },
);

suite.test(
  "nested loops are refused once their repeats multiply past the limit",
  () => {
    const inner = circuitContainer(one(X), { iterations: 100 });
    const middle = circuitContainer(one(inner), { iterations: 100 });
    assertThrows(() => circuitContainer(one(middle), { iterations: 100 }));
  },
);

suite.testUsingWebGL(
  "a circuit loop uses the incoming state and feeds following gates",
  () => {
    const source = one(X, circuitContainer(one(X), { iterations: 2 }), H);
    const actual = CircuitStats.fromCircuitAtTime(source, 0, "loop");
    const expected = CircuitStats.fromCircuitAtTime(one(X, X, X, H), 0, "loop");
    assertThat(actual.finalState).isApproximatelyEqualTo(expected.finalState);
  },
);

suite.testUsingWebGL(
  "expanded custom gates preserve controls and the full output",
  () => {
    const pair = setGateBuilderEffectToCircuit(
      new GateBuilder(),
      one(H, X),
    ).gate;
    const source = new CircuitDefinition(2, [
      new GateColumn([X, undefined]),
      new GateColumn([Gates.Controls.Control, pair]),
    ]);
    const expanded = expandedCircuit(source);
    assertThat(expanded.boundaries).isEqualTo([0, 1, 3]);
    const actual = CircuitStats.fromCircuitAtTime(
      expanded.circuit,
      0,
      "controls",
    );
    const expected = CircuitStats.fromCircuitAtTime(source, 0, "controls");
    assertThat(actual.finalState).isApproximatelyEqualTo(expected.finalState);
  },
);

suite.testUsingWebGL(
  "expanding a sampled detector preserves the random draw sequence",
  () => {
    const body = one(H, Gates.Detectors.ZDetector);
    const source = one(circuitContainer(body, { iterations: 3 }));
    const expanded = expandedCircuit(source);
    const actual = CircuitStats.fromCircuitAtTime(
      expanded.circuit,
      0,
      "sample",
    );
    const expected = CircuitStats.fromCircuitAtTime(source, 0, "sample");
    assertThat(actual.finalState).isApproximatelyEqualTo(expected.finalState);
  },
);

suite.test("container bounds reject invalid repetitions", () => {
  for (const iterations of [0, 1.5, 101])
    assertThrows(() => circuitContainer(one(X), { iterations }));
});

suite.test(
  "containers refuse deferred measurement and expansion refuses split swap pairs",
  () => {
    assertThrows(() =>
      circuitContainer(one(Gates.Special.Measurement), { iterations: 2 }),
    );
    const pair = circuitContainer(one(H, X));
    const mixed = new CircuitDefinition(3, [
      new GateColumn([Gates.Special.SwapHalf, Gates.Special.SwapHalf, pair]),
    ]);
    assertThrows(() => expandedCircuit(mixed));
  },
);

suite.testUsingWebGL(
  "placing a loop omits its saved preparation and repeated expansion retains phase",
  () => {
    const prepared = new CircuitDefinition(
      1,
      one(H, Gates.HalfTurns.Z).columns,
      0,
      new Map(),
      undefined,
      false,
      new Map([[0, 1]]),
    );
    const loop = circuitContainer(prepared, { iterations: 3 });
    assertThat(loop.tag.body.customInitialValues.size).isEqualTo(0);
    const source = one(X, loop, H);
    const actual = CircuitStats.fromCircuitAtTime(
      expandedCircuit(source).circuit,
      0,
      "phase",
    );
    const expected = CircuitStats.fromCircuitAtTime(source, 0, "phase");
    assertThat(actual.finalState).isApproximatelyEqualTo(expected.finalState);
  },
);

suite.test(
  "expansion refuses detect-control-reset columns and keeps spacers after wide gates",
  () => {
    const pair = circuitContainer(one(H, X));
    const detectColumn = new CircuitDefinition(2, [
      new GateColumn([Gates.Detectors.ZDetectControlClear, pair]),
    ]);
    assertThrows(() => expandedCircuit(detectColumn));

    const rx = Gates.RotationGates.Rx;
    const body = new CircuitDefinition(1, [
      new GateColumn([rx]),
      GateColumn.empty(1),
      GateColumn.empty(1),
      new GateColumn([H]),
    ]);
    const loop = circuitContainer(body, { iterations: 2, expanded: true });
    const expanded = expandedCircuit(one(loop)).circuit;
    assertThat(expanded.columns.length).isEqualTo(2 * (rx.width + 1));
    assertThat(expanded.columns[0].gates[0]).isEqualTo(rx);
    assertThat(expanded.columns[1].isEmpty()).isEqualTo(true);
    assertThat(expanded.columns[2].isEmpty()).isEqualTo(true);
    assertThat(expanded.columns[rx.width].gates[0]).isEqualTo(H);
    assertThat(expanded.columns[rx.width + 1].gates[0]).isEqualTo(rx);
    assertThat(expanded.columns[rx.width + 2].isEmpty()).isEqualTo(true);
    assertThat(expanded.columns[rx.width + 3].isEmpty()).isEqualTo(true);
    assertThat(expanded.columns[2 * rx.width + 1].gates[0]).isEqualTo(H);
  },
);

suite.test(
  "serializing a container does not duplicate custom gates already in the outer circuit",
  () => {
    const restored = Serializer.fromJson(CircuitDefinition, {
      cols: [["~pair"]],
      gates: [{ id: "~pair", name: "Pair", circuit: { cols: [["H"], ["X"]] } }],
    });
    const loop = circuitContainer(
      new CircuitDefinition(
        1,
        [new GateColumn([H])],
        0,
        new Map(),
        restored.customGateSet,
      ),
      { name: "H", iterations: 2, expanded: true },
    );
    const json = Serializer.toJson(
      restored.withColumns([new GateColumn([loop, undefined])]),
    );
    assertThat(json.cols[0][0].container.body.gates).isEqualTo(undefined);
  },
);
