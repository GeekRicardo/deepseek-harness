// StreamingCallSeat: the flow-tail hole for Tool calls whose arguments are
// still streaming. A `tool-call` node materializes only once the Assistant
// message finalizes, so between the first argument delta and that message the
// flow would otherwise show nothing but the turn status. This seat subscribes
// to the partial Assistant projection alone — ChatView never observes it, so
// argument deltas re-render one row instead of the whole ordered list — and
// dispatches each in-flight call through the keyed streaming slot.

import { memo } from 'react'
import type { AssistantBlock } from '@deepseek-ai/dsh-client-runtime/client'
import type { ChatViewSlotProps, StreamingCallOwnerProps } from '../contract/slots.ts'
import { StreamingCallRow } from './StreamingCallRow.tsx'
import css from './ChatView.module.css'

type StreamingCallBlock = Extract<AssistantBlock, { kind: 'tool-call' }>

interface StreamingCallSeatProps {
  readonly useSession: ChatViewSlotProps['useSession']
  readonly renderSlot: ChatViewSlotProps['renderSlot']
  readonly cwd: string | undefined
  readonly openFile: ChatViewSlotProps['openFile']
  readonly t: ChatViewSlotProps['t']
}

/** One dispatched streaming row; the owner share moves with every delta. */
function StreamingCall({ owner, renderSlot, t }: {
  owner: StreamingCallOwnerProps
  renderSlot: ChatViewSlotProps['renderSlot']
  t: ChatViewSlotProps['t']
}) {
  return (
    <div className={css.flowItem} data-chat-flow-kind="streaming-call">
      {renderSlot('conversation.chat.streamingCall', owner, {
        entryKey: owner.toolName,
        fallback: <StreamingCallRow {...owner} t={t} />,
      })}
    </div>
  )
}

/** Subscribe to the partial Assistant and seat every Tool call still streaming. */
export const StreamingCallSeat = memo(function StreamingCallSeat({
  useSession, renderSlot, cwd, openFile, t,
}: StreamingCallSeatProps) {
  const partial = useSession(snapshot => snapshot.partial)
  if (partial === null) return null
  const calls = partial.blocks.filter((block): block is StreamingCallBlock => block.kind === 'tool-call')
  return (
    <>
      {calls.map((call, index) => (
        <StreamingCall
          // Identity is the position among the Tool calls, never the provider
          // call id: adapters exist that withhold that id until a later delta,
          // and keying on it would remount the row the moment it arrives —
          // mid-stream, exactly when the reader is watching. The position
          // holds because filtering runs first: the partial's block array is
          // compacted from a sparse one, so a late text or reasoning
          // `block-start` renumbers the blocks behind it without reordering
          // the Tool calls among themselves.
          key={`call:${index}`}
          owner={{
            callId: call.callId,
            toolName: call.name,
            argsRaw: call.argsRaw,
            turn: partial.turn,
            step: partial.step,
            cwd,
            openFile,
          }}
          renderSlot={renderSlot}
          t={t}
        />
      ))}
    </>
  )
})
