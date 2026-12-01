import { useColourScheme } from "../useColourScheme.js";
import { useEffect, useRef, useState } from "react";
import { clock } from "../../base/Clock.js";
import { CanvasTheme } from "../../config/CanvasTheme.js";
import { Rect } from "../../geometry/Rect.js";
import { paintInto } from "../../draw/surface/SharedPaintSurface.js";
import { drawCircuitTooltip } from "../../editor/rendering/previews/CircuitPreview.js";
import { drawingArea } from "../../draw/scene/DisplayView.js";
import { rectangle } from "../../draw/shapes/ShapeView.js";
import { useTextScale } from "../useTextScale.js";

/**
 * One retained circuit preview painted through the shared GPU surface, so panels with many figures
 * hold no WebGL contexts of their own. With followsText it is drawn larger or smaller by its host's
 * text size, as the gate details popup's follows the browser's.
 */
export function CircuitFigure({
  circuit,
  time,
  responsive = false,
  animate = false,
  cycleTime,
  followsText = false,
  step,
  stats,
}) {
  const scheme = useColourScheme();
  const canvasRef = useRef(null);
  const host = useRef(null);
  const [width, setWidth] = useState(300);
  const scale = useTextScale(host, followsText);
  // The height in the circuit's units; on screen it is scaled with the drawing.
  const height = Math.max(100, Math.min(240, circuit.numWires * 45 + 40));
  const shownHeight = Math.round(height * scale);
  useEffect(() => {
    if (!responsive) return;
    const observer = new ResizeObserver((entries) =>
      setWidth(Math.max(1, Math.floor(entries[0].contentRect.width))),
    );
    observer.observe(host.current);
    return () => observer.disconnect();
  }, [responsive]);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    let active = true;
    let busy = false;
    const draw = () => {
      if (!active || busy) return;
      busy = true;
      void paintInto(
        canvas,
        width,
        shownHeight,
        (painter) => {
          rectangle(painter, drawingArea(painter), {
            fill: CanvasTheme.surface.gate,
          });
          drawCircuitTooltip(
            painter,
            circuit,
            new Rect(0, 0, width / scale, height),
            true,
            cycleTime ? cycleTime() : time,
            step,
            stats,
          );
          painter.tooltips?.flush();
        },
        () => active,
        scale,
      )
        .catch(() => {})
        .finally(() => {
          busy = false;
        });
    };
    draw();
    const stop = animate ? clock.onFrame(draw) : undefined;
    return () => {
      active = false;
      stop?.();
    };
  }, [
    width,
    height,
    shownHeight,
    scale,
    circuit,
    time,
    animate,
    cycleTime,
    scheme,
    step,
    stats,
  ]);
  return (
    <div
      ref={host}
      className={responsive ? "responsive-circuit-figure" : undefined}
      data-step={step}
      style={{ width: responsive ? "100%" : 300 }}
    >
      <div className="circuit-figure" style={{ width, height: shownHeight }}>
        <canvas
          ref={canvasRef}
          role="img"
          aria-label="The circuit this gate stands for"
          style={{ display: "block", width, height: shownHeight }}
        />
      </div>
    </div>
  );
}
