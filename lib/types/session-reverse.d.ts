/**
 * 会话 id 反解出它属于哪个聊天。
 *
 * 会话 id 不是不透明的：`sessionIdFor` 给对话 key 加了前缀，而 `conversationKey`
 * 把 chatId 放在最前面。所以反解是算术，不是查表：
 *
 *   scope `chat`          → feishu-<chatId>
 *   scope `chat-thread`   → feishu-<chatId>:<threadId>
 *   scope `chat-sender`   → feishu-<chatId>:<senderId>
 *
 * `/new` 会再追加 `:r<stamp><tail>`，`baseSessionIdOf` 已经把它剥掉了。三种 scope 里
 * 承载 chat 的那一段永远在第一个，所以一次解析就够。
 *
 * 这件事在重启之后才有意义：桥只从入站消息学到会话属于哪个聊天，于是 schedule
 * 驱动的一轮没有任何 binding 可渲染。从 id 重建 binding，是「提醒跑了」与「提醒送到
 * 了」之间的差别。
 * @module dsh-lark-bridge/session-reverse
 */
import type { SessionScope } from './session.ts';
/**
 * 会话 id 当初是为哪个聊天开的。
 *
 * 不是本通道铸造的 id 返回 `undefined`，而不是猜一个：别的界面的会话绝不能渲染进
 * 飞书聊天，绑错一个聊天比丢掉一条通知更糟。
 *
 * @param sessionId - 任意会话 id，带不带轮换后缀都行。
 * @param scope - 本部署把会话绑到哪一级。
 * @returns chatId；不是本通道的 id 时返回 `undefined`。
 */
export declare function chatOfSessionId(sessionId: string, scope: SessionScope): string | undefined;
//# sourceMappingURL=session-reverse.d.ts.map