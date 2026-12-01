import { createStore } from "zustand/vanilla";
import { freshSeed } from "../engine/simulation/random.js";

const STORAGE_KEY = "quirk-bench.for-loops";
const loopStore = createStore(() => ({
  loops: [],
  active: undefined,
  analysis: undefined,
  error: undefined,
  storageError: undefined,
  timed: false,
  storageReadable: true,
}));

function saveLoops(loops) {
  loopStore.setState({ loops });
  if (!loopStore.getState().storageReadable) return;
  try {
    const json = JSON.stringify(loops);
    if (json.length > 2000000) throw new Error("Loop storage limit exceeded");
    localStorage.setItem(STORAGE_KEY, json);
    loopStore.setState({ storageError: undefined });
  } catch {
    loopStore.setState({
      storageError:
        "Loop changes are available in this session, but browser storage could not save them.",
    });
  }
}

function restoreLoops() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return;
    if (raw.length > 2000000) throw new Error("Too large");
    const loops = JSON.parse(raw);
    if (
      !Array.isArray(loops) ||
      loops.length > 20 ||
      !loops.every(
        (loop) =>
          typeof loop.id === "string" &&
          typeof loop.name === "string" &&
          loop.name.length <= 80 &&
          typeof loop.seed === "string" &&
          (loop.json === undefined || typeof loop.json === "string") &&
          Number.isSafeInteger(loop.iterations) &&
          loop.iterations >= 1 &&
          loop.iterations <= 100 &&
          ["continue", "restart"].includes(loop.mode),
      )
    )
      throw new Error("Invalid loops");
    if (new Set(loops.map((loop) => loop.id)).size !== loops.length)
      throw new Error("Duplicate loops");
    loopStore.setState({
      loops: loops.map((loop) => ({ ...loop, iteration: 1, step: 0 })),
    });
  } catch {
    loopStore.setState({
      storageReadable: false,
      storageError:
        "Saved loops could not be read. Changes stay in this session to preserve the stored copy.",
    });
  }
}

function addLoop() {
  const { loops } = loopStore.getState();
  if (loops.length >= 20)
    throw new Error("Keep at most 20 loop boxes in this workspace.");
  const loop = {
    id: freshSeed(),
    name: `For loop ${loops.length + 1}`,
    iterations: 2,
    mode: "continue",
    iteration: 1,
    step: 0,
    seed: freshSeed(),
  };
  saveLoops([...loops, loop]);
  return loop.id;
}

function updateLoop(id, changes) {
  const { loops, active } = loopStore.getState();
  const next = loops.map((loop) =>
    loop.id === id ? { ...loop, ...changes } : loop,
  );
  // The position is reset on restore, so only other changes are worth saving.
  if (
    Object.keys(changes).every((key) => key === "iteration" || key === "step")
  )
    loopStore.setState({ loops: next });
  else saveLoops(next);
  if (active === id)
    loopStore.setState({ analysis: undefined, error: undefined });
}

function selectLoop(id) {
  if (loopStore.getState().active === id) return;
  loopStore.setState({ active: id, analysis: undefined, error: undefined });
}

function removeLoop(id) {
  if (loopStore.getState().active === id) selectLoop(undefined);
  saveLoops(loopStore.getState().loops.filter((loop) => loop.id !== id));
}

function moveLoop(id, direction) {
  const loops = [...loopStore.getState().loops];
  const index = loops.findIndex((loop) => loop.id === id);
  const next = index + direction;
  if (index < 0 || next < 0 || next >= loops.length) return;
  [loops[index], loops[next]] = [loops[next], loops[index]];
  saveLoops(loops);
}

export {
  loopStore,
  restoreLoops,
  addLoop,
  updateLoop,
  selectLoop,
  removeLoop,
  moveLoop,
};
