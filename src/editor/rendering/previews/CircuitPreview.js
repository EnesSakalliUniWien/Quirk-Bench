/**
 * Copyright 2017 Google Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import {
  DEFAULT_RENDERER,
  makeCycleRenderer,
} from "../../../draw/gate/GateRenderers.js";
import {
  paintBackground,
  paintOutline,
  paintHoverOverlay,
} from "../../../draw/gate/GateFrame.js";
import { Typography } from "../../../config/Typography.js";
import { CanvasTheme } from "../../../config/CanvasTheme.js";
import { Rect } from "../../../geometry/Rect.js";
import { rectangle } from "../../../draw/shapes/ShapeView.js";
import { fitText } from "../../../draw/text/TextLayout.js";
import { CircuitGeometry } from "../../geometry/CircuitGeometry.js";
import { CircuitStats } from "../../../engine/simulation/CircuitStats.js";
import { PointerInteractionState } from "../../interaction/PointerInteractionState.js";
import { renderCircuitLayers } from "../CircuitLayers.js";

/** Renders circuit previews from a definition, without creating editor state. */
export function drawCircuitTooltip(
  painter,
  circuitDefinition,
  rect,
  showWires,
  time,
  step = undefined,
  sampleStats = undefined,
) {
  const geometry = new CircuitGeometry(
    0,
    circuitDefinition,
    undefined,
    undefined,
    0,
  );
  const neededWidth = geometry.desiredWidth(true);
  const neededHeight = geometry.desiredHeight(true);
  let scaleX = rect.w / neededWidth;
  let scaleY = rect.h / neededHeight;
  if (showWires) {
    const s = Math.min(scaleX, scaleY);
    scaleX = s;
    scaleY = s;
  }
  const stats =
    sampleStats ??
    CircuitStats.withNanDataFromCircuitAtTime(circuitDefinition, time);
  painter.group("circuit-preview", (painter) => {
    painter.position.set(rect.x, rect.y);
    painter.scale.set(Math.min(1, scaleX), Math.min(1, scaleY));
    renderCircuitLayers(
      {
        definition: circuitDefinition,
        geometry,
        highlightedSlot: undefined,
        playheadStep: step,
        highlightStatusAt: () => ({
          isHighlighted: false,
          isResizeShowing: false,
          isResizeHighlighted: false,
        }),
      },
      painter,
      PointerInteractionState.EMPTY,
      stats,
      true,
      showWires,
    );
    if (step !== undefined && step > 0) {
      const at = geometry.gateRect(
        0,
        Math.max(0, step - 1),
        1,
        circuitDefinition.numWires,
      );
      rectangle(painter, at, {
        stroke: { color: CanvasTheme.text.primary, width: 2 },
      });
    }
  });
  return { maxW: neededWidth * scaleX, maxH: neededHeight * scaleY };
}

/**
 * @param {!GateRenderParams} args
 */
export const GATE_CIRCUIT_RENDERER = (args) => {
  const container = args.gate.tag;
  if (container?.kind === "for-loop" || container?.kind === "subcircuit") {
    paintBackground(args, CanvasTheme.surface.gate);
    const { x, y, w, h } = args.rect;
    const title =
      container.kind === "for-loop"
        ? `for × ${container.iterations} · ${args.gate.symbol}`
        : args.gate.symbol;
    fitText(args.painter, title, {
      x: x + w / 2,
      y: y + (container.expanded ? 8 : h / 2),
      align: "center",
      baseline: "middle",
      fill: CanvasTheme.text.primary,
      font: {
        fontSize: container.expanded ? 10 : 12,
        fontFamily: Typography.DEFAULT_FONT_FAMILY,
      },
      width: w - 8,
    });
    if (container.expanded)
      drawCircuitTooltip(
        args.painter,
        container.preview,
        new Rect(x + 4, y + 16, w - 8, h - 18),
        true,
        args.stats.time,
      );
    paintHoverOverlay(args);
    paintOutline(args);
    return;
  }
  const circuit = args.gate.knownCircuit;
  if (circuit === undefined || args.gate.symbol !== "") {
    if (args.gate.stableDuration() === Infinity) {
      DEFAULT_RENDERER(args);
    } else {
      makeCycleRenderer()(args);
    }
    return;
  }

  const toolboxColor =
    args.gate.stableDuration() === Infinity
      ? CanvasTheme.surface.gate
      : CanvasTheme.gate.time;
  paintBackground(args, toolboxColor);
  drawCircuitTooltip(
    args.painter,
    args.gate.knownCircuitNested,
    args.rect,
    false,
    args.stats.time,
  );
  paintHoverOverlay(args);
  paintOutline(args);
};
