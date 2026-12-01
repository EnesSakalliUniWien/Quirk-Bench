import { inspectCircuitGate } from "../../../state/circuitInspection.js";
import { notify } from "../../ui/toasts.jsx";
import { Menu } from "@base-ui/react/menu";
import { useStore } from "zustand";
import { appStore } from "../../../state/appStore.js";
import { openPanel } from "../../dock.jsx";
import { menuAnchorStyle } from "./menuAnchorStyle.js";
import { wrapSelectionInLoop } from "./selectionCommands.js";

/**
 * The menu a right click, a touch and hold, or the menu key opens on a gate, drawn inside the
 * circuit's scroll content so it sits at the gate (src/app/canvas/canvasPointer.js and
 * useCircuitKeyboard.js write the store). Switch the gate off or on, edit its parameter when it has
 * one, or delete it; the selection's bar and the Gate parameter panel offer the same. The gate is
 * read from its slot when an item is chosen, so a menu left open over a circuit that changed acts on
 * what is there now, or on nothing.
 *
 * @param {!{host: !{current: (null|!HTMLElement)}}} props host is the scroll container the menu is
 *     positioned in.
 */
function GateMenu({ host }) {
  const menu = useStore(appStore, (s) => s.gateMenu);
  const actions = useStore(appStore, (s) => s.gateActions);
  if (menu === undefined || actions === undefined) {
    return null;
  }
  const close = () => appStore.setState({ gateMenu: undefined });
  const anchor = menuAnchorStyle(host.current, menu);
  const gate = actions.gateAt(menu.col, menu.row) ?? menu.gate;
  const change = (action) => {
    try {
      action();
    } catch (error) {
      notify("Circuit unchanged", error.message);
    }
  };
  const editParameter = () => {
    const current = actions.gateAt(menu.col, menu.row);
    if (current?.paramDialog === undefined) {
      return;
    }
    appStore.setState({
      gateParamTarget: { col: menu.col, row: menu.row, gate: current },
    });
    openPanel("gate-param");
  };

  return (
    <Menu.Root open onOpenChange={(open) => !open && close()}>
      <Menu.Trigger
        nativeButton={false}
        render={
          <span
            className="gutter-menu-anchor"
            style={anchor}
            aria-hidden="true"
          />
        }
      />
      <Menu.Portal>
        <Menu.Positioner
          className="app-menu-positioner"
          side="bottom"
          align="start"
          sideOffset={4}
        >
          {/* The anchor is not a control, so a menu a pointer opened hands focus nowhere when it
              closes. One opened from the keyboard hands it back to the circuit, where its keys were
              pressed; the parameter panel an item opens takes it from there when it focuses. */}
          <Menu.Popup
            className="app-menu gate-menu"
            finalFocus={menu.viaKeyboard ? host : false}
            aria-label={`${gate.name} at wire ${menu.row + 1}, column ${menu.col + 1}`}
          >
            <Menu.Group>
              <Menu.GroupLabel className="app-menu-label">
                {gate.name}
              </Menu.GroupLabel>
              <Menu.Item
                className="app-menu-item"
                data-action={gate.deactivated ? "activate" : "deactivate"}
                onClick={() =>
                  actions.setDeactivated(menu.col, menu.row, !gate.deactivated)
                }
              >
                {gate.deactivated ? "Activate" : "Deactivate"}
              </Menu.Item>
              {gate.knownCircuit && (
                <>
                  <Menu.Item
                    className="app-menu-item"
                    data-action="expand"
                    onClick={() =>
                      change(() =>
                        actions.setExpanded(
                          menu.col,
                          menu.row,
                          !gate.tag?.expanded,
                        ),
                      )
                    }
                  >
                    {gate.tag?.expanded
                      ? "Collapse subcircuit"
                      : "Expand subcircuit"}
                  </Menu.Item>
                  {!gate.deactivated &&
                    actions
                      .current()
                      .gateAtLocIsDisabledReason(menu.col, menu.row) ===
                      undefined && (
                      <Menu.Item
                        className="app-menu-item"
                        data-action="inspect"
                        onClick={() => inspectCircuitGate(menu.col, menu.row)}
                      >
                        Step into subcircuit
                      </Menu.Item>
                    )}
                </>
              )}
              <Menu.Item
                className="app-menu-item"
                data-action="wrap-loop"
                onClick={() => {
                  const { selectionActions } = appStore.getState();
                  selectionActions.select({
                    colStart: menu.col,
                    colEnd: menu.col + gate.width,
                    wireStart: menu.row,
                    wireEnd: menu.row + gate.height,
                  });
                  wrapSelectionInLoop(selectionActions);
                }}
              >
                Wrap in for loop
              </Menu.Item>
              {gate.paramDialog !== undefined && (
                <Menu.Item
                  className="app-menu-item"
                  data-action="edit"
                  onClick={editParameter}
                >
                  Edit Parameter…
                </Menu.Item>
              )}
            </Menu.Group>
            <Menu.Separator className="app-menu-separator" />
            <Menu.Item
              className="app-menu-item"
              data-action="delete"
              onClick={() => actions.remove(menu.col, menu.row)}
            >
              Delete
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

export { GateMenu };
