import { retryPendingPhotos } from "./lib/googleDrive";
window.addEventListener("online", () => { void retryPendingPhotos(); });
void retryPendingPhotos();

import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";

createRoot(document.getElementById("root")!).render(<App />);
