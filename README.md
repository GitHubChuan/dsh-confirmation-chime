# 确认提示音 · dsh-confirmation-chime

当 DSH 出现**审批**、**提问**或**方案确认**卡片并等待你作答时，或者助手回复结束、轮到你时，播放一段短促的两音提示音。

> English: plays a short two-note chime whenever a new approval, question, or plan-review card waits for your answer, or when a reply ends and it is your turn. Adds a **Play sample** button under **Settings → General → Notifications → Confirmation chime**. Disable the plugin in **Plugins** to silence it. Tested on DSH `0.3.0-rc.4`.

## 安装

```sh
dsh plugin --profile <你的 profile 名> add dsh-confirmation-chime
```

刚发布 24 小时内，pnpm 可能解析不到最新版本，可以写明确版本号：

```sh
dsh plugin --profile <你的 profile 名> add dsh-confirmation-chime@1.1.0
```

包页面：<https://www.npmjs.com/package/dsh-confirmation-chime>

也可以从 GitHub 安装，或在 DSH 的 **插件 → 发现 → 添加索引源** 中粘贴下面的索引 URL：

```
https://raw.githubusercontent.com/GitHubChuan/dsh-confirmation-chime/main/index.json
```

## 使用

- 安装并启用后自动生效：新的待确认卡片出现时响一次（同一批多个请求只响一次）；助手回复结束、轮到你时也会响一次。
- 在 **设置 → 通用设置 → 通知** 中找到 **确认提示音**，点 **试听** 可以立即听一次；提示音播放成功或失败时，按钮旁的无障碍状态文本会读报「已播放提示音」或「无法播放提示音」。
- 不想听时，到 **插件** 页停用“确认提示音”即可。
- 它只读取“是否有待确认请求”和会话是否正在运行的状态，不读取会话正文，不代你作答，也不联网。

## 行为与限制

- 声音由 Web Audio 现场合成（880 Hz 与 1174.66 Hz 两个正弦音），没有音频文件。
- 插件激活时已经存在的待确认卡片不会补响；只提示激活后新出现的卡片。
- 每条会话的“运行中 → 空闲”切换会补一次回复结束提示音；同一时刻多条会话结束时只响一次。页面刚加载或插件刚启用时已有的状态不会补响。
- 如果页面的自动播放策略仍阻止发声，在页面里点一下或按一次键即可解锁；页面上的“试听”按钮本身也是一次用户手势。
- 兼容版本：DSH 0.3.0-rc.4。

## 文件

- `client.js`：监听 `ctx.uiSession.pendingInteractions` 和 `ctx.uiSession.sessionStatus`，播放提示音，并注册通知设置里的试听行。
- `index.js`：Host 半侧空入口（本插件只有浏览器端逻辑）。
- `cordis.patch.yml`：插入 `approval-chime` 插件行。
- `locale/*.json`、`icon.svg`：插件页的标题、描述与图标。
- `LICENSE`：MIT 许可证。

源码仓库：<https://github.com/GitHubChuan/dsh-confirmation-chime>
