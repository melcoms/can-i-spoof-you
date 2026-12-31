// What the Worker finds out about a domain, and the page shows.

/** Can a stranger send email that seems to come from this domain? */
export type Answer = "yes" | "probably" | "probably-not" | "no";
/** Where a forged email would most likely end up. */
export type Landing = "inbox" | "spam" | "rejected";

export interface Verdict {
  answer: Answer;
  landing: Landing;
  /** Why, in a sentence or two. */
  reason: string;
}

/** Someone allowed to send email as the domain, and everyone they pass that on to. */
export interface Sender {
  domain: string;
  /** Who is behind it: a well-known company, or otherwise the domain it belongs to. */
  owner: string;
  /** How many IPv4 addresses it adds itself, without those of `senders`. */
  addresses: number;
  hasIpv6: boolean;
  senders: Sender[];
  problem?: SenderProblem;
}
export type SenderProblem =
  /** Nobody owns the domain it points to. Whoever registers it can send as you. */
  | "unowned"
  /** The name it points to doesn't exist, though someone owns the domain. */
  | "missing"
  /** It exists, but doesn't list any senders. */
  | "empty"
  /** Who it allows depends on each email, so it can't be listed. */
  | "varies"
  /** It leads back to itself. */
  | "loop";

export interface Spf {
  record?: string;
  /** Everyone allowed to send, starting with the domain itself. */
  root?: Sender;
  /** Different IPv4 addresses allowed in all. */
  addresses: number;
  /** Lets the whole internet send. */
  allowsAnyone: boolean;
  /** The entry that does so, unless it takes several together. */
  openEntry?: string;
  /** DNS lookups a receiving server needs. Over 10, it gives up. */
  lookups: number;
  /** Domains on the list that nobody owns. */
  unowned: string[];
  problem?: "several" | "too-many-lookups";
}

export type Policy = "none" | "quarantine" | "reject";
export interface Dmarc {
  record?: string;
  /** Where the record was found: the domain itself, or one above it. */
  foundAt?: string;
  policy?: Policy;
  /** What applies to subdomains, such as billing.example.com. */
  subdomainPolicy?: Policy;
  /** Share of email the policy applies to, 0 to 100. */
  percent: number;
  /** Someone gets reports about forged email. */
  hasReports: boolean;
}

/** One thing to change, with the exact DNS record if there is one. */
export interface Fix {
  title: string;
  why: string;
  record?: { host: string; type: "TXT"; value: string };
}

export interface Report {
  domain: string;
  receivesEmail: boolean;
  verdict: Verdict;
  spf: Spf;
  dmarc: Dmarc;
  fixes: Fix[];
}

/** A registered domain that is easy to mistake for the real one. */
export interface Twin {
  domain: string;
  /** What makes it look alike. */
  trick: string;
  /** It's set up to receive replies. */
  receivesEmail: boolean;
  /** It uses the same servers as the real one, so it probably has the same owner. */
  sameOwner: boolean;
}

/** Lines of the twin search, sent one by one as they're found. */
export type TwinMessage =
  | { type: "start"; total: number }
  | { type: "twin"; twin: Twin }
  | { type: "progress"; checked: number };
