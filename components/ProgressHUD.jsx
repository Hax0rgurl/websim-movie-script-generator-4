import React from "react";
function ProgressHUD({ progress }) {
  if (!progress?.visible) return null;
  return React.createElement(
    "div",
    { className: "progress-hud" },
    React.createElement(
      "div",
      { className: "progress-inner" },
      React.createElement(
        "div",
        { className: "progress-bar" },
        React.createElement("div", { className: "progress-fill", style: { width: `${progress.percent || 0}%` } })
      ),
      React.createElement("div", { className: "progress-text" }, progress.message || "Working...")
    )
  );
}
export {
  ProgressHUD as default
};
