import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.js";
import "./styles/theme.css";
import "./styles/global.css";

// Ulazna točka montira React korijen i učitava globalnu temu i stilove.
createRoot(document.getElementById("root")).render(<App />);
