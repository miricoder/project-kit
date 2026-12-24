import { Component, type ReactNode } from "react";
import { readLayout, setLayout } from "./layout.ts";

/**
 * Slice 104: if the Release 1 layout ever fails to draw, NORTH switches this device to the classic layout and
 * tries again, so you are never locked out of your data by a layout bug.
 */
export class LayoutGuard extends Component<{ children: ReactNode }, { failed: boolean; n: number }> {
  state = { failed: false, n: 0 };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) {
    if (readLayout() === "r1") {
      console.warn("NORTH: the new layout failed, switching to classic:", error instanceof Error ? error.message : error);
      try { sessionStorage.setItem("north.layout.fellback", "1"); } catch { /* per-device convenience */ }
      setLayout("classic");
      this.setState((s) => ({ failed: false, n: s.n + 1 }));
    }
  }
  render() {
    if (this.state.failed) return <p role="alert" style={{ padding: 24 }}>NORTH hit a problem drawing this screen. Your data is safe on this device. Reload to try again.</p>;
    return <div key={this.state.n} style={{ display: "contents" }}>{this.props.children}</div>;
  }
}
