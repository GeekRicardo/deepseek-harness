# Agent Note: Streaming Tool-call seat in the chat flow

Status: implemented

English | [中文](2026-08-18-chat-streaming-tool-call-seat.zh.md)

## Problem

A Tool call reaches the chat flow only as a `tool-call` Conversation Node, and that Node materializes from the `tool/call` event — after the Assistant message finalizes. Everything the model emits before that (the tool name and the whole argument JSON, which for `write` or `edit` is the entire file body) accumulates only in the partial Assistant projection, where `hasVisibleContent` deliberately ignores `tool-call` blocks. For the reader the flow therefore stands still through the longest part of a turn, showing nothing but the `Deep diving...` turn status.

Presentation plugins have no seat to fix this in either. The only additive seat that renders during a running turn is `conversation.input.dock` — a strip above the composer, visually below the turn status and detached from the position the finalized card will take. Reaching the in-flight call from there means subscribing to `snapshot.partial` from an input-region entry, which every such plugin has to repeat, and the preview still cannot sit where its card will land.

## Decision

The chat view declares and renders `conversation.chat.streamingCall`, a session-scoped keyed slot dispatched on the wire Tool name — the same open key domain as `tool.call.toolview`, so whoever owns a tool's settled card can own its streaming row. The render site is the flow tail: after the ordered `ChatNodeSeat` list and before the turn status, which is exactly where the materialized card lands, so the swap moves no layout.

`StreamingCallSeat` (`chat/StreamingCallSeat.tsx`) owns the subscription. It selects `snapshot.partial` alone, so argument deltas re-render one row and never the ordered list — ChatView keeps the render economics its header describes. Every `tool-call` block of the partial gets one dispatch, keyed by `callId` and falling back to the block position while the stream has not named one yet, so parallel calls each get a row.

The owner currency is `StreamingCallOwnerProps`: `callId`, `toolName`, `argsRaw`, `turn`, `step`, `cwd`, `openFile`. `argsRaw` is documented as a JSON *prefix* — mid-stream it does not parse, and registrants must read it as text.

`StreamingCallRow` is the shipped fallback for an unclaimed key: running `StateDot`, the tool name (a localized `chat.streamingCall.pending` label until the stream names one), and the flattened argument tail scrolled to its newest characters, in the collapsed tool-row rhythm.

Two properties keep the row cheap and stable while the stream runs. Its identity is the position among the partial's Tool calls, never the provider call id: adapters exist that withhold that id until a later delta, and keying on it would remount the row mid-stream; filtering to Tool calls first makes the position immune to the block renumbering that a late text or reasoning `block-start` causes. And the shipped row folds only a bounded trailing window of `argsRaw` per delta — a `write` argument reaches the size of the file being written, so re-folding the whole prefix on every delta would be quadratic in the stream.

The seat needs no de-duplication against materialized calls. `partial` is derived from the running assistant-step Node, so it goes null when the Assistant message finalizes, which is strictly before the `tool/call` event that materializes the Tool Node.

## Alternatives considered

**A single-occupant seat instead of a keyed one.** Simpler to shadow (one registration at a lower priority replaces everything), but it forces an all-or-nothing takeover: a package that owns one tool's card would have to render every other tool's streaming row too. The keyed domain matches `tool.call.toolview`, so a registrant claims exactly the tools it already draws and the rest keep the shipped row.

**Leave it to plugins on `conversation.input.dock`.** This is the status quo the note exists to fix: the dock renders below the turn status and outside the flow, so the preview cannot occupy the position its finalized card will take, and each plugin re-implements the partial subscription.

**Make the streaming call a real Conversation Node.** A synthetic Node would place itself in the ordered list for free, but it would put a non-durable, non-replayable row into the Node stream whose identity changes when the durable `tool-call` Node arrives — Node keys are engine-owned and log-derived, and a transient twin invites double-render and paging-anchor bugs. A view-level seat keeps the transient state out of the Node model.

**Subscribe to `partial` in ChatView itself.** One fewer component, but ChatView would re-render its whole ordered list on every token, which is the exact cost the keyed `ChatNodeSeat` design exists to avoid.

## Consequences

The flow now shows what the model is writing while it writes it, with zero plugins composed in, and a row registered on the seat sits where the card will be instead of above the composer. A tool package that already owns a settled card can own its streaming row under the same key, and an input-region workaround for the same purpose becomes unnecessary.

The cost is one more live subscription in the chat view's subtree and one more declared slot on the chat entry. Registrants inherit a currency that changes on every delta: nothing here is stable enough to memoize on, and a row that does expensive per-delta work will show it.

## Testing

`packages/client/ui-conversation/tests/chat-view.client.spec.tsx` covers the seat through the view: the row appears at the flow tail ahead of the turn status, dispatches under the wire tool name with the owner currency, disappears when the partial is superseded, and leaves the ordered rows at zero re-renders across argument deltas. `packages/client/ui-conversation/tests/streaming-call-row.client.spec.tsx` covers the shipped row: the pending label before the stream names a tool, escaped-break folding, the retained tail, and its follow-scroll.
