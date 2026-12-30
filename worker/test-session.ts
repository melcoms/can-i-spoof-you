// Holds one test: open while it waits for its email, and gone 15 minutes later.
import { DurableObject } from "cloudflare:workers";
import type { EmailTest, TestStatus } from "../shared/email-test.ts";

export const LIFETIME_MINUTES = 15;
/** How long a page can wait for an answer before it has to ask again. */
const PATIENCE_MS = 25_000;

export class TestSession extends DurableObject {
  /** Pages that are waiting for the email right now. */
  private waiting: ((test: EmailTest) => void)[] = [];

  async open(): Promise<void> {
    await this.ctx.storage.put("open", true);
    await this.ctx.storage.setAlarm(Date.now() + LIFETIME_MINUTES * 60_000);
  }

  async isOpen(): Promise<boolean> {
    return (await this.ctx.storage.get<boolean>("open")) ?? false;
  }

  /** Keeps the results. The email itself never gets here. */
  async deliver(test: EmailTest): Promise<void> {
    await this.ctx.storage.put("test", test);
    for (const tell of this.waiting) tell(test);
    this.waiting = [];
  }

  /** Answers as soon as the email arrives, or after a while without one. */
  async wait(): Promise<TestStatus> {
    const arrived = await this.ctx.storage.get<EmailTest>("test");
    if (arrived) return { status: "done", test: arrived };
    return new Promise((resolve) => {
      const giveUp = setTimeout(() => resolve({ status: "waiting" }), PATIENCE_MS);
      this.waiting.push((test) => {
        clearTimeout(giveUp);
        resolve({ status: "done", test });
      });
    });
  }

  /** Runs when time is up. */
  async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }
}
