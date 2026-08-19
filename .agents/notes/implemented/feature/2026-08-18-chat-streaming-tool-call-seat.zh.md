# Agent Note: 消息流中的流式工具调用席位

Status: implemented

[English](2026-08-18-chat-streaming-tool-call-seat.md) | 中文

## Problem

工具调用只以 `tool-call` Conversation Node 的形式进入消息流，而该 Node 由 `tool/call` 事件物化——那已经是 Assistant 消息落定之后。在此之前模型吐出的一切（工具名，以及整段参数 JSON；对 `write` / `edit` 而言就是整个文件正文）只累积在 partial Assistant 投影里，而其中的 `hasVisibleContent` 刻意忽略 `tool-call` 块。于是在一轮里最长的那段时间，读者眼前的消息流是静止的，只剩 `Deep diving...` 轮次状态行。

展示类插件同样没有可用的席位。运行中轮次唯一的增量席位是 `conversation.input.dock`——编辑器上方一条，视觉上位于轮次状态行之下，也与正式卡片将要落地的位置脱节。要从那里拿到在途调用，就得在输入区条目里自行订阅 `snapshot.partial`，每个这么做的插件都要重写一遍，而且预览仍然落不到卡片将要出现的位置。

## Decision

聊天视图声明并渲染 `conversation.chat.streamingCall`：一个 session 作用域、按 wire 工具名分发的 keyed slot——键域与 `tool.call.toolview` 同样开放，因此谁拥有某个工具的落定卡片，谁就可以拥有它的流式行。渲染点在消息流尾部：排在已排序的 `ChatNodeSeat` 列表之后、轮次状态行之前，正是物化后卡片所在的位置，因此这次交接不产生任何布局移动。

订阅由 `StreamingCallSeat`（`chat/StreamingCallSeat.tsx`）持有。它只选取 `snapshot.partial`，因此参数增量只重渲染这一行，绝不触及已排序列表——ChatView 保持其文件头描述的渲染经济性。partial 中的每个 `tool-call` 块各分发一次，key 取 `callId`，在流还没给出 id 之前退回块位置，因此并行调用各自成行。

owner currency 是 `StreamingCallOwnerProps`：`callId`、`toolName`、`argsRaw`、`turn`、`step`、`cwd`、`openFile`。`argsRaw` 明确记为 JSON **前缀**——流式过程中它并不能解析，注册方必须把它当文本读。

`StreamingCallRow` 是未被认领的 key 的随包 fallback：运行态 `StateDot`、工具名（在流给出名字之前显示本地化的 `chat.streamingCall.pending`），以及压平后滚动到最新字符的参数尾部，采用与折叠工具行一致的行节奏。

有两条性质让这一行在整个流式期间既便宜又稳定。它的身份是该调用在 partial 的工具调用中的位置，而不是 provider 的 call id：确实存在把 id 拖到后续增量才给出的适配器，用它做 key 会在流式中途重挂载这一行；先筛出工具调用，则让这个位置免疫于「迟到的 text/reasoning `block-start` 导致块整体重新编号」。另一条是随包行每个增量只压平 `argsRaw` 的一个定长尾窗——`write` 的参数会长到被写文件那么大，每个增量重压全量就是流长度的平方。

该席位不需要与已物化调用做去重。`partial` 由运行中的 assistant-step Node 派生，Assistant 消息落定时即为 null，而这严格早于物化 Tool Node 的 `tool/call` 事件。

## Alternatives considered

**用单占位席位而不是 keyed 席位。** 遮蔽起来更简单（一个更低 priority 的注册即可整体替换），但它逼出全有或全无的接管：只拥有某一个工具卡片的包，也得连带渲染其他所有工具的流式行。keyed 键域与 `tool.call.toolview` 对齐，注册方只认领自己本来就在画的工具，其余仍走随包行。

**继续让插件用 `conversation.input.dock`。** 这正是本 Note 要解决的现状：dock 渲染在轮次状态行之下、消息流之外，预览无法占据其落定卡片将要占据的位置，而且每个插件都要自己重写一遍 partial 订阅。

**把流式调用做成真正的 Conversation Node。** 合成 Node 可以白拿有序列表里的位置，但那会把一个非持久、不可重放的行塞进 Node 流，而且它的身份会在持久 `tool-call` Node 到达时改变——Node key 是引擎所有、由日志派生的，一个短命的孪生体会招来重复渲染与分页锚点缺陷。视图层席位把这份瞬态状态挡在 Node 模型之外。

**直接在 ChatView 里订阅 `partial`。** 少一个组件，但 ChatView 会在每个 token 上重渲染整个有序列表，而这正是 keyed `ChatNodeSeat` 设计要避免的开销。

## Consequences

现在，在没有组合任何插件的情况下，消息流也会边写边显示模型正在写的内容；注册到该席位的行落在卡片将要出现的位置，而不是编辑器上方。已经拥有某个工具落定卡片的包，可以用同一个 key 拥有它的流式行；为同一目的而绕道输入区的做法不再必要。

代价是聊天视图子树里多了一个实时订阅、聊天条目上多了一个声明的 slot。注册方继承的是一份每个增量都在变的 currency：这里没有任何东西稳定到可以 memoize，逐增量做重活的行会立刻付出代价。

## Testing

`packages/client/ui-conversation/tests/chat-view.client.spec.tsx` 从视图侧覆盖该席位：行出现在消息流尾部、位于轮次状态行之前；按 wire 工具名带 owner currency 分发；partial 被取代后消失；参数增量期间已排序行保持零重渲染。`packages/client/ui-conversation/tests/streaming-call-row.client.spec.tsx` 覆盖随包行：流给出工具名之前的待命标签、转义换行的压平、保留的尾部，以及它的跟随滚动。
