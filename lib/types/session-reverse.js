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
import { SESSION_PREFIX } from "./session.js";
import { baseSessionIdOf } from "./session-rotation.js";
/** `conversationKey` 在 chat 与更细粒度之间用的分隔符。 */
const FACET_SEPARATOR = ':';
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
export function chatOfSessionId(sessionId, scope) {
    // 轮换后的 id 是「基础 id + :r<stamp><tail>」，先剥掉，否则轮换尾巴会被读成 chat 段。
    const base = baseSessionIdOf(sessionId);
    if (base.startsWith(SESSION_PREFIX) === false)
        return undefined;
    const rest = base.slice(SESSION_PREFIX.length);
    if (rest === '')
        return undefined;
    const parts = rest.split(FACET_SEPARATOR);
    // scope 决定合法 id 有几段：chat 只有 chat 本身，另外两种各多一个 facet。段数对不上
    // 说明这个 id 是在别的 scope 下铸的——它的第一段看着像 chatId，但在这里猜就是把它
    // 绑到一个从未属于它的聊天上。
    const expected = scope === 'chat' ? 1 : 2;
    if (parts.length !== expected)
        return undefined;
    // 每种 scope 都把 chat 放在最前，一次解析服务三种。
    const chatId = parts[0] ?? '';
    return chatId === '' ? undefined : chatId;
}
//# sourceMappingURL=session-reverse.js.map