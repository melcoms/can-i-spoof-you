// A real email, as seen by the server that received it.

export type Outcome = "pass" | "fail" | "none";

export interface Check {
  outcome: Outcome;
  /** The domain that was checked. It can differ from the one people see. */
  domain?: string;
  /** It's the domain people see, or one with the same owner. Only then does it count. */
  matches: boolean;
}

export interface EmailTest {
  /** The domain in the address people see. */
  from: string;
  spf: Check;
  dkim: Check;
  dmarc: Outcome;
}

/** A test that's waiting for its email. */
export interface NewTest {
  code: string;
  address: string;
  minutes: number;
}

export type TestStatus = { status: "waiting" } | { status: "done"; test: EmailTest };
