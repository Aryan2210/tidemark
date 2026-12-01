// Vercel serverless entry for the hosted demo (see src/web/server/demo.ts).
// `npm run build` compiles the server into dist/ before this is bundled.
import { createDemoApp } from "../dist/web/server/demo.js";

export default createDemoApp();
