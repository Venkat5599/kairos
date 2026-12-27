import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";

// Loaded on demand so a missing env var shows its message instead of a blank page.
const root = createRoot(document.getElementById("root")!);
import("./App").then(
  ({ App }) => root.render(<StrictMode><App /></StrictMode>),
  (e: Error) => root.render(<p role="alert" style={{ padding: 32 }}>{e.message}</p>),
);
