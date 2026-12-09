/**
 * 记住聊天类型：这个值不是外观问题。审批权限按它判（p2p 看发送者白名单、群聊看
 * 房间），所以一个悄悄忘掉、或被两个写者互相覆盖的 store，会改变谁能批什么。
 */

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { chatTypesFile, createChatTypeStore } from '../src/chat-types.ts'

describe('chat type store', () => {
  let home: string

  beforeEach(() => {
    home = mkdtempSync(path.join(tmpdir(), 'chat-types-'))
  })

  afterEach(() => {
    rmSync(home, { recursive: true, force: true })
  })

  /** 直接读盘上内容，绕开缓存。 */
  function onDisk(): Record<string, string> {
    try {
      return JSON.parse(readFileSync(chatTypesFile(home), 'utf8')) as Record<string, string>
    } catch {
      return {}
    }
  }

  /** 等那条 fire-and-forget 的写入落盘，不猜固定延时。 */
  async function settle(expect_: Record<string, string> = {}): Promise<void> {
    for (let i = 0; i < 200; i++) {
      const now = onDisk()
      if (Object.entries(expect_).every(([k, v]) => now[k] === v) && Object.keys(now).length >= Object.keys(expect_).length) return
      await new Promise(resolve => setTimeout(resolve, 10))
    }
  }

  it('学到的类型能穿过一次重启', async () => {
    const before = createChatTypeStore(() => {}, home)
    before.remember('oc_1', 'group')
    await settle({ oc_1: 'group' })
    expect(onDisk()).toEqual({ oc_1: 'group' })

    // 新进程：内存里什么都没有，全靠文件。
    const after = createChatTypeStore(() => {}, home)
    await expect(after.lookup('oc_1')).resolves.toBe('group')
  })

  it('没见过的聊天返回 undefined', async () => {
    const store = createChatTypeStore(() => {}, home)
    await expect(store.lookup('oc_unknown')).resolves.toBeUndefined()
  })

  it('类型没变时不重写文件', async () => {
    const store = createChatTypeStore(() => {}, home)
    store.remember('oc_1', 'p2p')
    await settle({ oc_1: 'p2p' })
    const first = readFileSync(chatTypesFile(home), 'utf8')
    store.remember('oc_1', 'p2p')
    await settle({ oc_1: 'p2p' })
    expect(readFileSync(chatTypesFile(home), 'utf8')).toBe(first)
  })

  it('保留另一个写者加的条目', async () => {
    // 两个进程各记一个聊天：写入是 read-merge，谁的条目都不会丢。
    const a = createChatTypeStore(() => {}, home)
    const b = createChatTypeStore(() => {}, home)
    a.remember('oc_a', 'p2p')
    await settle({ oc_a: 'p2p' })
    b.remember('oc_b', 'group')
    await settle({ oc_a: 'p2p', oc_b: 'group' })
    expect(onDisk()).toEqual({ oc_a: 'p2p', oc_b: 'group' })
  })

  it('写失败只上报，不抛进入站路径', async () => {
    const lines: string[] = []
    // 在目录该在的位置放一个普通文件：mkdir 永远成功不了，写入会失败。
    const file = path.join(home, 'not-a-dir')
    writeFileSync(file, 'x')
    const store = createChatTypeStore(line => { lines.push(line) }, file)
    expect(() => store.remember('oc_1', 'group')).not.toThrow()
    for (let i = 0; i < 20 && lines.length === 0; i++) await new Promise(resolve => setTimeout(resolve, 25))
    expect(lines.join('\n')).toContain('could not remember chat types')
  })
})
