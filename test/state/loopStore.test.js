import { Suite, assertThat } from "../TestUtil.js";
import {
  addLoop,
  loopStore,
  restoreLoops,
  updateLoop,
} from "../../src/state/loopStore.js";

const suite = new Suite("loopStore");

const KEY = "quirk-bench.for-loops";

// The store and localStorage are shared by every suite in the page.
function withCleanStore(body) {
  localStorage.removeItem(KEY);
  loopStore.setState(loopStore.getInitialState(), true);
  try {
    body();
  } finally {
    localStorage.removeItem(KEY);
    loopStore.setState(loopStore.getInitialState(), true);
  }
}

function assertStoredCopyKept(stored) {
  restoreLoops();
  const state = loopStore.getState();
  assertThat(state.storageReadable).isEqualTo(false);
  assertThat(typeof state.storageError).isEqualTo("string");
  assertThat(state.loops).isEqualTo([]);
  addLoop();
  assertThat(loopStore.getState().loops.length).isEqualTo(1);
  assertThat(localStorage.getItem(KEY)).isEqualTo(stored);
}

suite.test("unreadable saved loops are kept, not overwritten", () =>
  withCleanStore(() => {
    const stored = "not json {";
    localStorage.setItem(KEY, stored);
    assertStoredCopyKept(stored);
  }),
);

suite.test("saved loops that break a rule are refused and left as stored", () =>
  withCleanStore(() => {
    const stored =
      '[{"id":"a","name":"Too many","seed":"s","iterations":101,"mode":"continue"}]';
    localStorage.setItem(KEY, stored);
    assertStoredCopyKept(stored);
  }),
);

suite.test("moving through a loop does not rewrite the saved copy", () =>
  withCleanStore(() => {
    const id = addLoop();
    const stored = localStorage.getItem(KEY);
    updateLoop(id, { iteration: 2, step: 1 });
    const [loop] = loopStore.getState().loops;
    assertThat(loop.iteration).isEqualTo(2);
    assertThat(loop.step).isEqualTo(1);
    assertThat(localStorage.getItem(KEY)).isEqualTo(stored);
  }),
);

suite.test("saved loops come back with their position reset", () =>
  withCleanStore(() => {
    const id = addLoop();
    updateLoop(id, { iteration: 2, step: 1, name: "Kept" });
    loopStore.setState(loopStore.getInitialState(), true);
    restoreLoops();
    const { loops, storageReadable } = loopStore.getState();
    assertThat(storageReadable).isEqualTo(true);
    assertThat(loops.length).isEqualTo(1);
    assertThat(loops[0].id).isEqualTo(id);
    assertThat(loops[0].name).isEqualTo("Kept");
    assertThat(loops[0].iteration).isEqualTo(1);
    assertThat(loops[0].step).isEqualTo(0);
  }),
);
