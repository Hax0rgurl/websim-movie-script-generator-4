import React from "react";
import { createRoot } from "react-dom/client";
import MainApp from "./MainApp.jsx";
const root = createRoot(document.getElementById("app"));
root.render(React.createElement(MainApp));
