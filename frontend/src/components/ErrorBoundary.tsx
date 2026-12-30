import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: "",
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || "Something unexpected went wrong while rendering NexQ.",
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("NexQ ErrorBoundary caught error:", error, info);
  }

  handleReload = () => {
    this.setState({ hasError: false, message: "" });
    window.location.href = "/";
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: "100vh",
            display: "grid",
            placeItems: "center",
            padding: 20,
            background: "var(--bg)",
            color: "var(--text)",
          }}
        >
          <div className="ui-card ui-card-elevated ui-card-lg" style={{ maxWidth: 460, width: "100%", textAlign: "center" }}>
            <div className="empty-state-icon" style={{ margin: "0 auto 14px", background: "var(--crowd-red-bg)", color: "var(--crowd-red-text)" }}>
              <AlertTriangle size={26} />
            </div>
            <h2 style={{ margin: "0 0 8px", fontSize: 20 }}>We hit an unexpected issue</h2>
            <p style={{ margin: "0 0 18px", color: "var(--text-muted)", fontSize: 14 }}>
              {this.state.message}
            </p>
            <button type="button" className="ui-btn ui-btn-primary ui-btn-full" onClick={this.handleReload}>
              <RotateCcw size={16} /> Return to Discover &amp; Retry
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
