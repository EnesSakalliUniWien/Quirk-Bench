import assert from "node:assert/strict";
import {
  test,
  withQuirkPage,
  waitForPanel,
  currentCircuit,
} from "./harness.js";

async function withLoopPage(browser, circuit, body) {
  const context = await browser.createBrowserContext();
  try {
    await withQuirkPage(context, circuit, body);
  } finally {
    await context.close();
  }
}

test("assigning a selected subcircuit preserves its saved input and excludes other columns", async (browser) => {
  await withLoopPage(
    browser,
    { cols: [["H"], ["X"], ["Z"]], init: [1] },
    async (page) => {
      const source = await page.evaluate(() => location.hash);
      await page.focus("#canvasDiv");
      await page.keyboard.press("Home");
      await page.keyboard.down("Shift");
      await page.keyboard.press("ArrowRight");
      await page.keyboard.up("Shift");
      await page.waitForSelector(".selection-bar");
      await page.click("#loops-button");
      await waitForPanel(page, "loops", true);
      await page.click("#new-loop");
      await page.locator("::-p-text(Assign selection)").click();
      await page.waitForFunction(
        () => JSON.parse(localStorage.getItem("quirk-bench.for-loops"))[0].json,
      );
      const saved = await page.evaluate(() =>
        JSON.parse(
          JSON.parse(localStorage.getItem("quirk-bench.for-loops"))[0].json,
        ),
      );
      assert.deepEqual(saved.cols, [["H"], ["X"]]);
      assert.deepEqual(saved.init, [1]);
      assert.equal(await page.evaluate(() => location.hash), source);
    },
  );
});

test("loop boxes retain assignments, reorder independently, and restore source analysis", async (browser) => {
  await withLoopPage(browser, { cols: [["X"]] }, async (page) => {
    await page.click("#loops-button");
    await waitForPanel(page, "loops", true);
    await page.click("#new-loop");
    await page.click(".loop-assign-current");
    await page.click(".loop-analyse");
    await page.waitForSelector(".loop-position");
    await page.click(".loop-analyse");
    await page.$eval(".loop-box .state-evolution", (element) =>
      element.scrollIntoView({ block: "center" }),
    );
    await page.waitForSelector(
      '.loop-box .state-evolution [data-painted="true"]',
    );
    const aligned = await page.$eval(".loop-box .evolution-grid", (grid) => {
      const buttons = [...grid.querySelectorAll(".evolution-steps button")];
      const canvases = [...grid.querySelectorAll(".evolution-columns canvas")];
      return (
        buttons.length === canvases.length &&
        buttons.every((button, index) => {
          const control = button.getBoundingClientRect();
          const plot = canvases[index].getBoundingClientRect();
          return (
            Math.abs(control.x + control.width / 2 - plot.x - plot.width / 2) <
            1
          );
        })
      );
    });
    assert.ok(aligned, "Each state column must align with its step control");
    await page.click("#new-loop");
    await page.click('[aria-label="Move For loop 2 up"]');
    assert.equal(
      await page.$eval(".loop-box input", (el) => el.value),
      "For loop 2",
    );
    await page.reload();
    await page.waitForSelector("#loops-button");
    await page.click("#loops-button");
    await waitForPanel(page, "loops", true);
    assert.equal(await page.$$eval(".loop-box", (els) => els.length), 2);
    assert.equal(
      await page.$eval(".loop-box input", (el) => el.value),
      "For loop 2",
    );
    assert.equal(await page.$$eval(".loop-box canvas", (els) => els.length), 1);
    await page.click('[aria-label="Remove For loop 2"]');
    await page.click(".loop-analyse");
    await page.click("#state-button");
    await waitForPanel(page, "state", true);
    await page.click(".analysis-source button");
    await page.waitForFunction(
      () => !document.querySelector(".analysis-source"),
    );
    await page.waitForFunction(() =>
      document.querySelector(".state-panel").textContent.includes("|01⟩"),
    );
  });
});

test("a saved time-dependent loop keeps independent Time controls after the source is cleared", async (browser) => {
  await withLoopPage(browser, { cols: [["X^t"]] }, async (page) => {
    await page.click("#time-play-button");
    await page.waitForFunction(
      () => document.querySelector("#time-hold").textContent === "paused",
    );
    await page.click("#loops-button");
    await waitForPanel(page, "loops", true);
    await page.click("#new-loop");
    await page.click(".loop-assign-current");
    await page.click(".loop-analyse");
    await page.click('[aria-label="Clear circuit"]');
    await page.waitForFunction(
      () =>
        document.querySelector('[aria-label="Scrub to an operation"]').max ===
        "0",
    );
    assert.ok(
      await page.$("#time-scrub"),
      "Time must remain available for the assigned loop",
    );
    await page.$eval("#time-scrub", (el) => {
      el.value = "0.25";
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await page.click(".loop-step-over");
    await page.waitForFunction(() =>
      document
        .querySelector(".loop-position")
        .textContent.includes("step 1 / 1"),
    );
    assert.equal(await page.$eval("#time-scrub", (el) => el.value), "0.25");
    await page.click("#time-play-button");
    await page.focus("#canvasDiv");
    await page.keyboard.press("Space");
    await page.waitForFunction(
      () => document.querySelector("#time-hold").textContent === "paused",
    );
    await page.keyboard.press("Space");
    await page.waitForFunction(
      () => document.querySelector("#time-hold").textContent !== "paused",
    );
    assert.equal(
      await page.$eval(
        '[aria-label="Scrub to an operation"]',
        (el) => el.value,
      ),
      "0",
    );
  });
});

test("loop boxes inspect repeated states without changing the source circuit", async (browser) => {
  await withLoopPage(browser, { cols: [["X"]] }, async (page) => {
    const source = await page.evaluate(() => location.hash);
    await page.click("#loops-button");
    await waitForPanel(page, "loops", true);
    await page.click("#new-loop");
    await page.click(".loop-assign-current");
    await page.click(".loop-analyse");
    await page.waitForSelector(".loop-position");
    await page.click(".loop-step-over");
    await page.waitForFunction(() =>
      document
        .querySelector(".loop-position")
        .textContent.includes("Iteration 1 / 2 · step 1 / 1"),
    );
    await page.click("#state-button");
    await waitForPanel(page, "state", true);
    await page.waitForFunction(() =>
      document.querySelector(".state-panel").textContent.includes("|01⟩"),
    );
    await page.click('[data-tab-panel-id="loops"]');
    await waitForPanel(page, "loops", true);
    await page.click(".loop-step-over");
    await page.waitForFunction(() =>
      document
        .querySelector(".loop-position")
        .textContent.includes("Iteration 2 / 2"),
    );
    await page.click('[data-tab-panel-id="state"]');
    await waitForPanel(page, "state", true);
    await page.waitForFunction(() =>
      document.querySelector(".state-panel").textContent.includes("|00⟩"),
    );
    assert.equal(await page.evaluate(() => location.hash), source);
    await page.click('[data-tab-panel-id="loops"]');
    await waitForPanel(page, "loops", true);
    await page.select(".loop-mode", "restart");
    await page.click(".loop-step-over");
    await page.click(".loop-step-over");
    await page.waitForFunction(() =>
      document
        .querySelector(".loop-position")
        .textContent.includes("Iteration 2 / 2"),
    );
    await page.click('[data-tab-panel-id="state"]');
    await waitForPanel(page, "state", true);
    await page.waitForFunction(() =>
      document.querySelector(".state-panel").textContent.includes("|01⟩"),
    );
    assert.equal(await page.evaluate(() => location.hash), source);
  });
});

test("state evolution exposes measurement before and after without resampling", async (browser) => {
  await withLoopPage(
    browser,
    { cols: [["H"], ["ZDetector"]] },
    async (page) => {
      await page.waitForSelector(".state-evolution [data-painted=true]");
      const outcome = await page.$eval(
        ".evolution-measurement-result",
        (e) => e.textContent,
      );
      await page.click(".evolution-before");
      await page.waitForFunction(
        () =>
          document.querySelector('[aria-label="Scrub to an operation"]')
            .value === "1",
      );
      await page.click(".evolution-after");
      await page.waitForFunction(
        () =>
          document.querySelector('[aria-label="Scrub to an operation"]')
            .value === "2",
      );
      await page.waitForFunction(
        (expected) =>
          document.querySelector(".evolution-measurement-result")
            .textContent === expected,
        {},
        outcome,
      );
      assert.equal(
        await page.$eval(".evolution-measurement-result", (e) => e.textContent),
        outcome,
      );
    },
  );
});

const PAIR = {
  cols: [["~pair"]],
  gates: [{ id: "~pair", name: "Pair", circuit: { cols: [["H"], ["X"]] } }],
};

async function gateMenu(page) {
  await page.focus("#canvasDiv");
  await page.keyboard.press("Home");
  await page.keyboard.down("Shift");
  await page.keyboard.press("F10");
  await page.keyboard.up("Shift");
  await page.waitForSelector(".gate-menu");
}

test("subcircuits expand outside loops and Step into follows their internal operations", async (browser) => {
  await withLoopPage(browser, PAIR, async (page) => {
    await gateMenu(page);
    await page.click('.gate-menu [data-action="expand"]');
    await page.waitForFunction(() => location.hash.includes("container"));
    let json = await currentCircuit(page);
    assert.equal(json.cols[0][0].container.kind, "subcircuit");
    assert.equal(json.cols[0][0].container.expanded, true);
    await gateMenu(page);
    await page.click('.gate-menu [data-action="inspect"]');
    await page.waitForSelector(".circuit-step-into");
    await page.click(".circuit-step-into");
    await page.waitForFunction(() =>
      document
        .querySelector(".inspection-position")
        ?.textContent.includes("operation 1 / 2"),
    );
    assert.equal(
      await page.$eval(
        ".circuit-inspection .responsive-circuit-figure",
        (e) => e.dataset.step,
      ),
      "1",
    );
    await page.click("#state-button");
    await waitForPanel(page, "state", true);
    await page.waitForSelector(".analysis-source");
    await page.click(".analysis-source button");
    await gateMenu(page);
    await page.click('.gate-menu [data-action="expand"]');
    json = await currentCircuit(page);
    assert.equal(json.cols[0][0].container.expanded, false);
  });
});

test("assigned subcircuits step internally and can be placed as persistent circuit loops", async (browser) => {
  await withLoopPage(browser, PAIR, async (page) => {
    await page.click("#loops-button");
    await waitForPanel(page, "loops", true);
    await page.click("#new-loop");
    await page.click(".loop-assign-current");
    await page.click(".loop-step-into");
    await page.waitForFunction(() =>
      document
        .querySelector(".loop-position")
        ?.textContent.includes("step 1 / 2"),
    );
    await page.click(".loop-place");
    await page.waitForSelector(".circuit-step-into");
    let json = await currentCircuit(page);
    const placed = json.cols
      .flat()
      .find((g) => g?.container?.kind === "for-loop");
    assert.equal(placed.container.iterations, 2);
    assert.equal(placed.container.body.cols[0][0], "~pair");
    await page.click(".circuit-step-over");
    await page.waitForFunction(() =>
      document
        .querySelector(".inspection-position")
        ?.textContent.includes("operation 2 / 4"),
    );
    await page.click(".circuit-step-into");
    await page.waitForFunction(() =>
      document
        .querySelector(".inspection-position")
        ?.textContent.includes("iteration 2 / 2"),
    );
    await page.reload();
    await page.waitForSelector("#canvasDiv");
    json = await currentCircuit(page);
    assert.ok(json.cols.flat().some((g) => g?.container?.kind === "for-loop"));
  });
});

test("leaving an unchanged loop box iteration count keeps its step position", async (browser) => {
  await withLoopPage(browser, PAIR, async (page) => {
    await page.click("#loops-button");
    await waitForPanel(page, "loops", true);
    await page.click("#new-loop");
    await page.click(".loop-assign-current");
    await page.click(".loop-step-into");
    await page.waitForFunction(() =>
      document
        .querySelector(".loop-position")
        ?.textContent.includes("step 1 / 2"),
    );
    await page.focus(".loop-count");
    await page.keyboard.press("Tab");
    await page.click(".loop-step-into");
    await page.waitForFunction(() =>
      document
        .querySelector(".loop-position")
        ?.textContent.includes("step 2 / 2"),
    );
  });
});

test("leaving an unchanged circuit loop iteration count keeps its inspected operation", async (browser) => {
  await withLoopPage(browser, PAIR, async (page) => {
    await page.click("#loops-button");
    await waitForPanel(page, "loops", true);
    await page.click("#new-loop");
    await page.click(".loop-assign-current");
    await page.click(".loop-place");
    await page.waitForSelector(".circuit-step-into");
    await page.click(".circuit-step-into");
    await page.waitForFunction(() =>
      document
        .querySelector(".inspection-position")
        ?.textContent.includes("operation 1 / 4"),
    );
    await page.focus('[aria-label="Circuit loop iterations"]');
    await page.keyboard.press("Tab");
    await page.click(".circuit-step-into");
    await page.waitForFunction(() =>
      document
        .querySelector(".inspection-position")
        ?.textContent.includes("operation 2 / 4"),
    );
  });
});

test("a selection becomes one circuit loop and undo restores its gates", async (browser) => {
  await withLoopPage(browser, { cols: [["H"], ["X"], ["Z"]] }, async (page) => {
    await page.focus("#canvasDiv");
    await page.keyboard.press("Home");
    await page.keyboard.down("Shift");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.up("Shift");
    await page.click('.selection-bar [data-action="wrap-loop"]');
    await page.waitForFunction(() => location.hash.includes("container"));
    const json = await currentCircuit(page);
    assert.deepEqual(json.cols[0][0].container.body.cols, [["H"], ["X"]]);
    assert.ok(json.cols.flat().includes("Z"));
    await page.click('[aria-label="Undo"]');
    await page.waitForFunction(() => !location.hash.includes("container"));
    assert.deepEqual((await currentCircuit(page)).cols, [["H"], ["X"], ["Z"]]);
  });
});

test("failed internal inspection reports its reason in linked panels", async (browser) => {
  await withLoopPage(
    browser,
    { ...PAIR, cols: [["Swap", "Swap", "~pair"]] },
    async (page) => {
      await page.focus("#canvasDiv");
      await page.keyboard.press("Home");
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Enter");
      await page.waitForSelector('.circuit-inspection [role="alert"]');
      await page.click("#state-button");
      await waitForPanel(page, "state", true);
      await page.waitForSelector('.analysis-source [role="alert"]');
      assert.match(
        await page.$eval(
          '.analysis-source [role="alert"]',
          (e) => e.textContent,
        ),
        /swap to a separate column/,
      );
    },
  );
});

test("seeking outside an inspected subcircuit returns to the requested circuit position", async (browser) => {
  await withLoopPage(
    browser,
    { ...PAIR, cols: [["X"], ["~pair"], ["Z"]] },
    async (page) => {
      await page.focus("#canvasDiv");
      await page.keyboard.press("Home");
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("Enter");
      await page.waitForSelector(".circuit-step-into");
      await page.click('#circuit-area [aria-label="Inspect column 0"]');
      await page.waitForSelector(".circuit-inspection", { hidden: true });
      await page.waitForFunction(() =>
        document
          .querySelector("#playhead-position")
          .textContent.includes("operation 0 / 3"),
      );
    },
  );
});

test("inspecting one of two subcircuits in a column isolates it and switching loops updates iterations", async (browser) => {
  const twoLoops = {
    cols: [
      [
        {
          name: "First",
          container: {
            kind: "for-loop",
            body: { cols: [["H"], ["X"]] },
            iterations: 2,
            expanded: false,
          },
        },
        {
          name: "Second",
          container: {
            kind: "for-loop",
            body: { cols: [["Z"], ["Y"]] },
            iterations: 5,
            expanded: false,
          },
        },
      ],
    ],
  };
  await withLoopPage(browser, twoLoops, async (page) => {
    await page.focus("#canvasDiv");
    await page.keyboard.press("Home");
    await page.keyboard.press("Enter");
    await page.waitForSelector(".circuit-step-into");
    assert.match(
      await page.$eval(".inspection-position", (e) => e.textContent),
      /First .* operation 0 \/ 4/,
    );
    assert.equal(
      await page.$eval(
        '[aria-label="Circuit loop iterations"]',
        (e) => e.value,
      ),
      "2",
    );
    await page.focus("#canvasDiv");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() =>
      document
        .querySelector(".inspection-position")
        ?.textContent.includes("Second"),
    );
    assert.match(
      await page.$eval(".inspection-position", (e) => e.textContent),
      /Second .* operation 0 \/ 10/,
    );
    assert.equal(
      await page.$eval(
        '[aria-label="Circuit loop iterations"]',
        (e) => e.value,
      ),
      "5",
    );
    await page.focus('[aria-label="Circuit loop iterations"]');
    await page.keyboard.press("Tab");
    const json = await currentCircuit(page);
    assert.equal(json.cols[0][1].container.iterations, 5);
  });
});

test("deactivated subcircuits cannot be stepped into", async (browser) => {
  await withLoopPage(browser, PAIR, async (page) => {
    await gateMenu(page);
    await page.click('.gate-menu [data-action="deactivate"]');
    await page.waitForFunction(() => location.hash.includes("off"));
    await gateMenu(page);
    assert.equal(await page.$('.gate-menu [data-action="inspect"]'), null);
    await page.keyboard.press("Escape");
    await page.focus("#canvasDiv");
    await page.keyboard.press("Enter");
    assert.equal(await page.$(".circuit-inspection"), null);
  });
});
