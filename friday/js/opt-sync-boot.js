// app.js imports this first: its top-level await holds app.js's own start (the first board load, the Showdown screen, every read of a remembered setting)
// until the browser's Optimizer settings and the app's copy are in step, or the app could not be reached within the restart wait (opt-sync.js bootOptSync).
import { bootOptSync } from "./opt-sync.js?v=d9a1e9e3c6";

await bootOptSync();
