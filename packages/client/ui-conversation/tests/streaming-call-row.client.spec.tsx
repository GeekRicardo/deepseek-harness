// @vitest-environment jsdom
// The shipped streaming Tool-call row: what the reader sees while a call's
// arguments are still arriving, and the tail-following it does to keep the
// newest characters on screen.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { zh as commonZh } from '@deepseek-ai/dsh-client-locale/src/locales/zh.ts'
import { StreamingCallRow } from '../src/client/chat/StreamingCallRow.tsx'
import type { StreamingCallRowProps } from '../src/client/chat/StreamingCallRow.tsx'
import { zh } from '../src/client/locales.ts'

let nextAnimationFrameId = 1
let animationFrames = new Map<number, FrameRequestCallback>()

function flushAnimationFrames(count: number): void {
  for (let index = 0; index < count; index += 1) {
    const callbacks = [...animationFrames.values()]
    animationFrames.clear()
    for (const callback of callbacks) callback(index)
  }
}

beforeEach(() => {
  nextAnimationFrameId = 1
  animationFrames = new Map()
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    const id = nextAnimationFrameId
    nextAnimationFrameId += 1
    animationFrames.set(id, callback)
    return id
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    animationFrames.delete(id)
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const t = makeTranslate(zh, commonZh)

function props(over: Partial<StreamingCallRowProps> = {}): StreamingCallRowProps {
  return {
    callId: 'c1', toolName: 'bash', argsRaw: '', turn: 1, step: 1,
    cwd: '/w', openFile: () => {}, t,
    ...over,
  }
}

describe('StreamingCallRow', () => {
  it('names the tool once the stream does, and waits under a neutral label until then', () => {
    const view = render(<StreamingCallRow {...props({ toolName: '' })} />)
    expect(view.container.textContent).toContain(zh['chat.streamingCall.pending'])
    view.rerender(<StreamingCallRow {...props({ toolName: 'write', argsRaw: '{"file_path":"a.ts"' })} />)
    expect(view.container.textContent).toContain('write')
    expect(view.container.textContent).toContain('{"file_path":"a.ts"')
    expect(view.container.textContent).not.toContain(zh['chat.streamingCall.pending'])
  })

  it('reads the running state out loud and folds escaped breaks into one line', () => {
    const view = render(<StreamingCallRow {...props({ argsRaw: '{"command":"ls\\n -la\\ttail' })} />)
    expect(view.container.textContent).toContain(zh['row.running'])
    expect(view.container.textContent).toContain('{"command":"ls -la tail')
  })

  it('keeps the stream tail and scrolls the row to it', () => {
    const argsRaw = `{"content":"${'x'.repeat(600)}newest`
    const view = render(<StreamingCallRow {...props({ argsRaw })} />)
    const summary = view.container.querySelector('span:last-child') as HTMLElement
    expect(summary.textContent?.endsWith('newest')).toBe(true)
    expect(summary.textContent).not.toContain('{"content"')
    Object.defineProperty(summary, 'scrollWidth', { configurable: true, value: 900 })
    Object.defineProperty(summary, 'clientWidth', { configurable: true, value: 300 })
    flushAnimationFrames(3)
    expect(summary.scrollLeft).toBe(600)
  })

  it('reads only the stream tail, so a growing argument costs the same per delta', () => {
    // Prefix-independence is the observable form of the scan bound: a
    // megabyte of already-written file body cannot reach the row, so the work
    // per delta stays flat instead of growing with the value being streamed.
    const tail = '尾部内容，最新的一句。'
    const huge = render(<StreamingCallRow {...props({ argsRaw: `{"content":"${'诗'.repeat(400_000)}${tail}` })} />)
    const hugeText = huge.container.textContent
    cleanup()
    const small = render(<StreamingCallRow {...props({ argsRaw: `{"content":"${'诗'.repeat(1_200)}${tail}` })} />)
    expect(hugeText).toBe(small.container.textContent)
    expect(hugeText?.endsWith(tail)).toBe(true)
  })

  it('leaves the summary out entirely before the first argument delta', () => {
    const view = render(<StreamingCallRow {...props({ argsRaw: '' })} />)
    expect(view.container.querySelectorAll('span')).toHaveLength(2)
  })
})
