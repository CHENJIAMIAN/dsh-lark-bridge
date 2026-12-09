# 这个 fork 该怎么管

> 写于 2026-11-02。这份文件回答一个反复出现的问题：**还要不要给上游提 PR？**
> 结论会变，所以把判断依据一起写下来，下次照着判，而不是重新纠结一遍。

## 一、现状（数据，不是感觉）

```
上游领先本仓：0 个提交      本仓领先上游：33 个提交
源码改动：src 1968 行 / tests 1662 行
构建产物：lib 3738 行
分支：main 是主线（含全部提交），feat/* 是历史过程
```

## 二、一个被我自己搞错过的判断

**错的说**：lib/ 构建产物混进每个提交，所以 PR 不可行。

**事实**：上游自己也这么提交。举 `3821f75`（上游修 session 死锁）：

```
lib/{types-Bu9SB6E3.js => types-BcolOw5x.js} | 271
src/session.ts                              | 238
tests/session.spec.ts                       | 205
```

源码、测试、产物一起提——**这是仓库惯例，不是分叉理由**。以后别再拿它当借口。

## 三、真正该看的判断标准

一个改动值不值得提 PR，只看一件事：

> **上游合并它，会不会改变别人的默认行为？**

- **不会** → 该提。这是纯增益，上游没理由拒绝。
- **会** → 别提，自己留着。这不是"上游不识货"，是你把个人工作流当成了通用需求。

### 按这个标准过一遍本 fork 的 33 个提交

**值得提（通用、不改默认行为）**

| 提交 | 为什么通用 |
|---|---|
| `f3b1d44` 时间只说一遍 / `53fae5e` 时间两头可见 | 纯增量显示，别人也能关 |
| `5b9e82b` `/session` 新命令 | 新命令不改任何现有行为 |
| `cef0cc2`/`b98871f` 消息时间戳 | 显式开关，默认关 |
| `17a07e3` 引用正文进模型 | 修的是真 bug，任何人都会中 |
| `572f09e` 每段思考独立 messageId | 修渲染 bug，普适 |
| `0d83240` Windows 重启用 PowerShell | 修的是"写死 /bin/sh"的 bug |
| `c530767` 媒体先于 caption 发送 | 修的是发送顺序 bug |
| `c1b1058` 截断预算可配 | 只是把常量变成设置项 |

**自己留着（带本部署假设）**

| 提交 | 为什么不提 |
|---|---|
| `f47ac5c` `/ws use` 绑定目录 | 改动 `/new` 的落点语义，别人的部署会变 |
| `404d400` `bind_workspace` 工具 | 同上，且新增模型可见工具 |
| `91cdcbc` 中途插话显示在思考区 | 依赖本部署的 busyPolicy 用法 |
| `ed17322`/`2f2788b` 定时提醒回填 | 只在"重启后提醒消失"这个具体场景 |
| `67c563d` `/think` | 会话级推理强度，上游可能有自己的规划 |

> 这份分类是**起点不是定论**。真要提的时候一个提交一个小 PR，让上游自己判断。

## 四、日常怎么运作

```sh
# 上游当 bug 来源，不当汇报对象
git fetch upstream
git log --oneline HEAD..upstream/main        # 上游有什么新的
git cherry-pick <修 bug 的提交>               # 挑着拿回来

# 自己的主线
git checkout main                            # 所有功能都落在 main
git checkout -b feat/xxx                     # 一次一个功能
git checkout main && git merge feat/xxx
```

**三条纪律**：

1. **一个分支一个功能**，做完合回 main 就删。别再让 `feat/xxx` 上堆 32 个提交。
2. **改完就 `pnpm build` 再提交**——插件运行加载的是 `lib/`，产物和源码必须同步进仓（上游惯例）。
3. **README 中英必须同步**，`node scripts/check-readme-parity.mjs` 会拦；测试计数也会被 `tests/docs-consistency.spec.ts` 拦。

## 五、别再为这件事内耗

「fork 当主线、上游当 bug 来源、好的顺手提、改默认的留」——这四句就是完整答案。
不追求和上游一致，也不追求 PR 全通过。**跟着上游走，不等于要把每个改动都交上去。**

## 六、2026-12-09：上游把 issue #7 做完了

### 事实

- 上游 0.9.7（`5d75ae0`）补 `sessionController`；0.9.9（`8b6e429`）重启后的提醒进群；
  0.9.10（`99e6d74`）持久化 chatType；0.9.11–0.9.14 另有工作区数字选择、命令进度上卡片等。
- issue #7 与 PR #10 均被上游关闭。PR #10 的判据是「被取代」（mergeable=CONFLICTING），
  不是被否——上游明确写了「不会白费你 11-19 的那份工作」。
- 本地 fork 仍停在 0.9.6，落后上游 30 个提交。`git merge-tree --write-tree HEAD upstream/main`
  显示 README、`lib/` 产物与 `src/` 上百处冲突 ⇒ **整体 merge 不可行**，第一节的
  「cherry-pick 挑着拿」依然成立。

### 本次取回的两个修复，以及为什么是移植不是 cherry-pick

上游 `8b6e429` + `99e6d74` 修的正是本地也存在的洞：本地投递桩（`profiles/lark/schedule-bridge-host.mjs`）
在冷会话时能经 `larkSessionActivation` 恢复出完整 agent，但**那一轮没有任何 chat binding**，
回复静默跑完，群里看不到——这就是 issue #7 的第二半。

不能直接 pick：上游重建时手搓 `ChatBinding`、用的是 `renderFor(chatId, presentCall)`；本地
`renderFor` 多一个 `session` 参数，而且建绑定的唯一入口是 `bindingFor`（renderer 要带 session、
目标续跑要在那里登记）。直接 pick 会静默丢掉后两者。

所以按本地架构移植：新增 `src/session-reverse.ts`（id 反解 chat）与 `src/chat-types.ts`
（类型落盘），`host.ts` 加 `isScheduleDrivenMessage`，`bridge.ts` 在未绑定分支调 `bindingFor` 重建。

### 下次同步的判断顺序（照着走，别重新纠结）

1. **上游是不是已经就同一问题给过实现**——给了就按本地架构移植，不整体 merge；
2. **有没有本地不存在的纯 bug 修复**（契约漂移、平台差异、解析边界）——那些可以 cherry-pick；
3. **纯文档 / CI / 发版提交不必跟**：`docs(ledger)`、`ci(release)`、`release:` 一律跳过。
