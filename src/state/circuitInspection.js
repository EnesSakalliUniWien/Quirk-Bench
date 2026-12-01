import { createStore } from "zustand/vanilla";
import { appStore } from "./appStore.js";
import { selectLoop } from "./loopStore.js";

const circuitInspection = createStore(() => ({
  target: undefined,
  step: undefined,
  result: undefined,
  error: undefined,
}));

function inspectCircuitGate(col, row) {
  const actions = appStore.getState().gateActions;
  const gate = actions?.gateAt(col, row);
  if (
    !gate?.knownCircuit ||
    gate.deactivated ||
    actions.current().gateAtLocIsDisabledReason(col, row) !== undefined
  )
    return false;
  selectLoop(undefined);
  circuitInspection.setState({
    target: { col, row, gate },
    step: undefined,
    result: undefined,
    error: undefined,
  });
  appStore.getState().playhead?.seek(col);
  return true;
}

function closeCircuitInspection() {
  circuitInspection.setState({
    target: undefined,
    step: undefined,
    result: undefined,
    error: undefined,
  });
}

export { circuitInspection, inspectCircuitGate, closeCircuitInspection };
