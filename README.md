# Can I spoof you?

Type a domain and see the email a scammer could send in its name.

**[spoof.melcom.dev](https://spoof.melcom.dev/)**

It answers four questions:

1. **Can a stranger send email as you?** One clear answer, with a drawing of the email and the folder it would land in.
2. **Who's allowed to be you?** Everyone your records let send, followed to the end, with a count of their addresses.
3. **Who looks like you?** Registered domains that are easy to mistake for yours, such as `exarnple.com`.
4. **How do you fix it?** What to change, in order, with records ready to copy.

There's also a **real test**: send an email to a test address, and see within seconds whether SPF, DKIM and DMARC passed.

It never sends an email, and it doesn't store the domains people check.

## How it decides

The address people see in an email is easy to fake. Two records work together to stop that:

- **SPF** lists who may send. By itself it isn't enough, because it only checks a hidden address, which a forger can set to a domain of their own.
- **DMARC** ties that list to the address people see, and says what to do with email that fails: nothing, spam, or turn it away.

| What the domain says                                  | Answer           |
| ----------------------------------------------------- | ---------------- |
| Turn all forgeries away                               | **No**           |
| Send forgeries to spam                                | **Probably not** |
| Only watch, or cover only some forgeries              | **Probably**     |
| Lists its senders, but has no DMARC                   | **Probably**     |
| Nothing                                               | **Yes**          |
| Lets anyone send, or trusts a domain that nobody owns | **Yes**          |

"Probably" is there because without clear instructions, each email provider makes up its own mind.

## Following the senders

An SPF record can include other companies' records, which can include more. The Worker follows them all, and counts each IPv4 address once, however many lists it's on.

Email providers give up after 10 lookups and ignore the list. This carries on, so that you can see what's making it too long. It also looks for entries that lead nowhere. If nobody owns the domain behind one, anyone could register it and send as you.

## Finding lookalikes

Up to 240 lookalikes are made from the name: letters that look the same, swapped or missing letters, other endings, added words and typing slips. Each one is checked, and the registered ones appear as they're found. A lookalike with the same name servers and mail servers as the real domain probably has the same owner, and is marked that way.

## Testing a real email

Starting a test gives you a code. An email to the test address with that code in its subject reaches the Worker, after Cloudflare has checked its SPF, DKIM and DMARC and written the results into its headers. The Worker reads only the headers, and trusts only the results that Cloudflare added, because a sender can write their own.

Each test has its own Durable Object. The page waits on it for the answer, and it deletes itself after 15 minutes. It holds the results and never the email. Without an open test, email is refused.

## Where things are

| Path                       | What's in it                        |
| -------------------------- | ----------------------------------- |
| `worker/spf.ts`            | Follows the list of senders         |
| `worker/dmarc.ts`          | Reads what to do with forgeries     |
| `worker/verdict.ts`        | Decides the answer                  |
| `worker/fixes.ts`          | Works out what to change            |
| `worker/lookalikes.ts`     | Makes lookalikes                    |
| `worker/twins.ts`          | Finds out which ones are registered |
| `worker/email.ts`          | Receives test emails                |
| `worker/authentication.ts` | Reads how a test email did          |
| `worker/test-session.ts`   | Holds one test until it runs out    |
| `shared/report.ts`         | What the Worker sends to the page   |
| `src/sections`             | One file for each part of the page  |

## Run it

```sh
npm install
npm run build
npx wrangler dev
```

`npm test` runs the tests, which use made-up DNS records and don't need a connection. `npm run deploy` tests it, builds it and puts it on Cloudflare.

## Credits

The typeface is [Young Serif](https://github.com/noirblancrouge/YoungSerif), under the SIL Open Font License in `public/fonts/OFL.txt`.
