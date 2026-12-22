import { bodyLimit } from "hono/body-limit";
import { contextStorage } from "hono/context-storage";
import { cors } from "hono/cors";
import { createApp } from "@/lib/app";
import { WEB_URL } from "@/lib/constants";
import { MAX_BODY_SIZE } from "@/lib/validation";
import { refuseWhilePaused } from "@/lib/writes-paused";
import root from "@/routes/root";
import scripts from "@/routes/scripts";
import verified from "@/routes/verified";

const allowedOrigins = [
  WEB_URL,
  // The web Worker's own domain; WEB_URL is the one Vercel proxies to it.
  "https://miden-playground.walnut.dev",
  // The web Worker's `qa` preview alias (`cf workers versions create
  // --preview-alias qa`), for QA before a deploy.
  "https://qa-miden-playground-web.walnuthq.workers.dev",
  // The same of the Worker it replaces. Remove it once that one is deleted.
  "https://qa-miden-playground.walnuthq.workers.dev",
  "https://testnet.midenscan.com",
  "https://devnet.midenscan.com",
  "https://explorer.devnet.miden.io",
  "https://explorer.testnet.miden.io",
  "https://explorer.mainnet.miden.io",
];

const app = createApp()
  .use(contextStorage())
  .use(
    cors({
      origin: (origin) => (allowedOrigins.includes(origin) ? origin : null),
      allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowHeaders: ["Content-Type", "Authorization"],
      // Browsers keep a preflight for 5 s by default, so nearly every PATCH or
      // JSON POST cost an extra OPTIONS round trip. 7200 s is Chrome's cap.
      maxAge: 7200,
    }),
  )
  // After CORS, so that the web app can read the refusal. Before the body limit,
  // which reads a body of unknown length, the rate limit and the database.
  .use("/scripts/*", refuseWhilePaused)
  .use(
    bodyLimit({
      maxSize: MAX_BODY_SIZE,
      onError: (c) => c.text("Error: Request body too large.", 413),
    }),
  )
  .route("/", root)
  .route("/scripts", scripts)
  .route("/", verified);

// The RATE_LIMITER binding's class: a Worker exports its Durable Objects from
// its entrypoint.
export { RateLimiter } from "@/lib/rate-limiter-object";

export default app;
