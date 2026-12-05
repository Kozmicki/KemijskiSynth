import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.js";
import "./styles/theme.css";
import "./styles/global.css";

createRoot(document.getElementById("root")).render(<App />);
