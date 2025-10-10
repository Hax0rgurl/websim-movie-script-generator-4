import React from "react";
function SplashPage({ onStart }) {
  return React.createElement(
    "div",
    { className: "splash-container" },
    React.createElement("h1", { className: "title" }, "Movie Script Generator"),
    React.createElement("p", { className: "subtitle" }, "Bring your cinematic vision to life. From idea to pitch deck, instantly."),
    React.createElement("button", { onClick: onStart, className: "splash-button" }, "Start Generating")
  );
}
export {
  SplashPage as default
};
