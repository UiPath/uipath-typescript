# Resolve conversations

Register a non-confidential External App with the delegated user scope `CX.Conversations`. In Resolve, the tenant administrator grants the client access to specific published agents. Give the user `Conversations.Chat` and, for erasure, `Conversations.DeleteOwn`. The app uses the initialized UiPath client, including its PKCE session and renewal.

```ts
import { Resolve } from '@uipath/uipath-typescript/resolve';

const resolve = new Resolve(sdk);
const chat = await resolve.create({ agentId });
await saveConversationId(chat.id);
const input = { text, idempotencyKey: crypto.randomUUID() };
const { seq } = await chat.send(input);
const replies = await chat.waitForReplies(seq, { signal, timeoutMs: 60000 });
```

A send accepts 1 to 32,000 characters and returns a durable receipt. Retain the exact input and UUID until acknowledged. Only keyed sends and reads retry transient failures, at most twice. Each attempt on those requests has a five-second timeout. The entire request, including retries and backoff, is capped at 15 seconds. If a send fails after committing, retry the same input. A changed input under the same key returns HTTP 409. Never automatically repeat a create or a delete.

`resolve.open(id)` binds an ID without making a request. Call `history()` for visible, ordered messages with public citations. `turn(seq)` checks progress. `resume({ signal })` finds the last input and waits for just its replies. A settled turn can have no replies. A `ResolveRecoveryError` exposes the original sequence and a reason of `stalled` or `timeout`. The latter follows a final status check. Recheck that turn before deciding whether to submit new input.

Aborting a signal stops local work only. Call `await chat.delete()` to erase the conversation, then clear the stored link. Never use a privileged route as a fallback for an access denial.
