// StreamingCallRow: the shipped occupant-of-last-resort for the
// `conversation.chat.streamingCall` seat — one line of running dot, wire Tool
// name, and the arguments as they arrive. It deliberately borrows the settled
// tool row's collapsed rhythm (leading 14px slot, title, separator dot,
// FILL-truncated summary) so the finalized card replaces content in place
// instead of moving the flow. The summary follows the stream tail the way the
// Think row does, because the newest characters are the only ones worth
// reading mid-call.

import { useEffect, useRef } from 'react'
import { StateDot } from '@deepseek-ai/dsh-client-ui-primitives'
import type { ChatViewSlotProps, StreamingCallOwnerProps } from '../contract/slots.ts'
import { useThrottledVisualUpdate } from './use-throttled-visual-update.ts'
import a11yCss from './accessibility.module.css'
import css from './StreamingCallRow.module.css'

/** Trailing window of the argument stream kept in the DOM. */
const SUMMARY_TAIL = 400

/**
 * Raw characters scanned per delta. Folding only shrinks the text (a two-char
 * escape becomes one space, whitespace runs collapse), so a window this much
 * wider than the visible tail always yields at least SUMMARY_TAIL characters.
 * The bound is what keeps the row linear in the stream: `write` arrives as
 * hundreds of deltas over one argument value that reaches the size of the file
 * being written, and re-folding the whole prefix per delta would be quadratic.
 */
const SCAN_WINDOW = SUMMARY_TAIL * 3

/**
 * Flatten the newest part of the argument stream into one readable line.
 * @param argsRaw - JSON prefix accumulated from `tool-call` deltas.
 * @returns the trailing window with escaped and literal breaks folded to spaces.
 */
function argumentTail(argsRaw: string): string {
  // A window boundary can split `\` from its escaped character; dropping a
  // leading lone backslash keeps a stray glyph out of the row.
  const window = argsRaw.length <= SCAN_WINDOW
    ? argsRaw
    : argsRaw.slice(argsRaw.length - SCAN_WINDOW).replace(/^\\(?![\\/bfnrtu"])/, '')
  const flat = window.replaceAll('\\n', ' ').replaceAll('\\t', ' ').replace(/\s+/g, ' ')
  return flat.length <= SUMMARY_TAIL ? flat : flat.slice(flat.length - SUMMARY_TAIL)
}

/** Row props: the streaming owner payload plus the render site's locale seat. */
export interface StreamingCallRowProps extends StreamingCallOwnerProps {
  t: ChatViewSlotProps['t']
}

/**
 * Render one in-flight Tool call.
 * @param props - the streaming seat's owner currency plus the locale seat.
 * @returns the streaming row.
 */
export function StreamingCallRow({ toolName, argsRaw, t }: StreamingCallRowProps) {
  const summaryRef = useRef<HTMLSpanElement>(null)
  const summary = argumentTail(argsRaw)
  const scheduleSummaryScroll = useThrottledVisualUpdate(() => {
    const element = summaryRef.current
    if (element === null) return
    element.scrollLeft = element.scrollWidth - element.clientWidth
  })
  useEffect(() => {
    scheduleSummaryScroll()
  }, [scheduleSummaryScroll, summary])

  return (
    <div className={css.root} data-variant="streaming-call">
      <span className={a11yCss.visuallyHidden}>{t('row.running')}</span>
      <StateDot state="ongoing" className={css.dot} />
      <span className={css.title}>{toolName === '' ? t('chat.streamingCall.pending') : toolName}</span>
      {summary !== '' && (
        <>
          <span className={css.separator} aria-hidden />
          <span ref={summaryRef} className={css.summary}>{summary}</span>
        </>
      )}
    </div>
  )
}
