/**
 * 重启后哪些 user 消息可以重建会话与聊天的绑定。
 *
 * 只有 schedule 自己的提醒算。别的都是「开机以来桥没收到过消息的会话」，猜它的聊天
 * 等于把一段对话的输出推到另一块屏幕上。
 */

import { describe, expect, it } from 'vitest'
import { isScheduleDrivenMessage } from '../src/host.ts'
import type { HostSessionEvent } from '../src/host.ts'

/** 把 payload 包成宿主发布的那种会话事件。 */
function event(data: unknown, type = 'user/message'): HostSessionEvent {
  return { type, data } as HostSessionEvent
}

describe('isScheduleDrivenMessage', () => {
  it('认得出 schedule 写的提醒', () => {
    expect(isScheduleDrivenMessage(event({
      id: 'm-1',
      role: 'user',
      content: [{ type: 'text', text: '该喝水了' }],
      source: { kind: 'schedule' },
    }))).toBe(true)
  })

  it('嵌套形态也认得出', () => {
    expect(isScheduleDrivenMessage(event({
      message: {
        id: 'm-2',
        content: [{ type: 'text', text: '该喝水了' }],
        source: { kind: 'schedule' },
      },
    }))).toBe(true)
  })

  it('其它 source 一律拒绝，包括人', () => {
    for (const kind of ['user', 'agent-instructions', 'runtime-context', 'goal', 'agent-message']) {
      expect(isScheduleDrivenMessage(event({
        id: 'm-3',
        content: [{ type: 'text', text: 'x' }],
        source: { kind },
      }))).toBe(false)
    }
  })

  it('不是 user 消息的事件一律拒绝', () => {
    expect(isScheduleDrivenMessage(event({ source: { kind: 'schedule' } }, 'turn/start'))).toBe(false)
    expect(isScheduleDrivenMessage(event(undefined))).toBe(false)
    expect(isScheduleDrivenMessage(event({ id: 'm-4' }))).toBe(false)
  })
})
