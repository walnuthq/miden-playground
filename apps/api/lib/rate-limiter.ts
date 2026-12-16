import { DurableObject } from "cloudflare:workers";
import { clearEndedWindow, countRequest } from "@/lib/rate-limit-counter";

// One client's counter for one budget (lib/rate-limit.ts), behind the
// RATE_LIMITER binding. The counting is in lib/rate-limit-counter.ts, which the
// unit tests can import: `cloudflare:workers` only exists in the Workers
// runtime.
export class RateLimiter extends DurableObject<Env> {
  // Counts one more request, unless it's over the limit.
  hit(limit: number) {
    return countRequest({
      storage: this.ctx.storage,
      now: Date.now(),
      limit,
    });
  }

  override alarm() {
    return clearEndedWindow({ storage: this.ctx.storage, now: Date.now() });
  }
}
