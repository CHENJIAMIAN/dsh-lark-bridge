/**
 * 会话 id 反解回聊天：重启后让提醒能渲染进聊天，靠的就是它。
 *
 * 危险的方向是误判：把一个会话绑到它从未属于的聊天，等于把一段对话的输出推到
 * 另一个人的屏幕上。所以这里的用例大半在测「什么必须解不出来」。
 */

import { describe, expect, it } from 'vitest'
import { chatOfSessionId } from '../src/session-reverse.ts'

describe('chatOfSessionId', () => {
  it('三种 scope 都能读出聊天', () => {
    expect(chatOfSessionId('feishu-oc_abc123', 'chat')).toBe('oc_abc123')
    expect(chatOfSessionId('feishu-oc_abc123:th_1', 'chat-thread')).toBe('oc_abc123')
    expect(chatOfSessionId('feishu-oc_abc123:on_x', 'chat-sender')).toBe('oc_abc123')
  })

  it('剥掉 /new 追加的轮换后缀', () => {
    // rotatedSessionId 追加 `:r<stamp><tail>`；不先剥掉，轮换尾巴会被当成 facet 段。
    expect(chatOfSessionId('feishu-oc_abc123:r7k2x9f', 'chat')).toBe('oc_abc123')
    expect(chatOfSessionId('feishu-oc_abc123:th_1:r7k2x9f', 'chat-thread')).toBe('oc_abc123')
  })

  it('拒绝不是本通道铸造的 id', () => {
    expect(chatOfSessionId('session-9f2c4a1e', 'chat')).toBeUndefined()
    expect(chatOfSessionId('', 'chat')).toBeUndefined()
    expect(chatOfSessionId('feishu-', 'chat')).toBeUndefined()
  })

  it('段数与 scope 对不上的 id 一律拒绝', () => {
    // scope 为 chat 时 `feishu-oc_abc:th_1` 意味着 chatId 本身带冒号，而
    // conversationKey 从不这么产；当成 oc_abc 就等于把整个房间绑给一个话题。
    expect(chatOfSessionId('feishu-oc_abc:th_1', 'chat')).toBeUndefined()
    expect(chatOfSessionId('feishu-oc_abc', 'chat-thread')).toBeUndefined()
    expect(chatOfSessionId('feishu-oc_abc:a:b', 'chat-sender')).toBeUndefined()
  })
})
