import React from "react";
function TutorialPage({ onEnter }) {
  return React.createElement(
    "div",
    { className: "tutorial-container" },
    React.createElement("h1", { className: "title" }, "How It Works"),
    React.createElement(
      "div",
      { className: "tutorial-steps" },
      React.createElement(
        "div",
        { className: "tutorial-step" },
        React.createElement("h3", null, "1. Craft Your Idea"),
        React.createElement("p", null, "Start by defining your movie's title, plot, genre, setting, and visual style. The more detail, the better!")
      ),
      React.createElement(
        "div",
        { className: "tutorial-step" },
        React.createElement("h3", null, "2. Generate Characters"),
        React.createElement("p", null, "Our AI will create detailed character profiles with specific physical descriptions to ensure visual consistency.")
      ),
      React.createElement(
        "div",
        { className: "tutorial-step" },
        React.createElement("h3", null, "3. Write the Script"),
        React.createElement("p", null, "Generate a complete, professionally formatted screenplay based on your idea and characters.")
      ),
      React.createElement(
        "div",
        { className: "tutorial-step" },
        React.createElement("h3", null, "4. Build the Storyboard"),
        React.createElement("p", null, "Break down your script minute-by-minute, creating 12 visual shots for each minute to build a complete storyboard.")
      ),
      React.createElement(
        "div",
        { className: "tutorial-step" },
        React.createElement("h3", null, "5. Export Your Pitch Deck"),
        React.createElement("p", null, "Download a complete pitch deck as a ZIP file, including a styled HTML presentation, all storyboard images, and the full screenplay.")
      )
    ),
    React.createElement("button", { onClick: onEnter, className: "tutorial-button" }, "Enter the Generator")
  );
}
export {
  TutorialPage as default
};
