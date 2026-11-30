# MOOC · DeepSeek 答案窗

1. 把 ZIP 解压到你希望长期保留的目录，例如 `D:\CODEX\mooc\MOOC-DeepSeek`。浏览器会从这个文件夹读取扩展。
2. 在 Edge 打开 `edge://extensions`，或在 Chrome 打开 `chrome://extensions`。开启「开发人员模式」，点「加载解压缩的扩展」，选择包含 `manifest.json` 的文件夹。
3. 打开扩展图标，输入自己的 DeepSeek API Key，点「测试连接」。这会保存填写的设置并验证 Key 和模型是否可用。默认模型为 DeepSeek Flash。
4. 在同一个浏览器里打开中国大学 MOOC 的测验。看到题目后，右下角会出现悬浮窗，参考答案按题号逐条显示。安装前已打开的测验标签页需要刷新。

扩展读取测验页面已渲染的文字和选项，题目内容直接发往 DeepSeek 官方 API。扩展保留手动作答与提交的流程，并以文本显示模型的答案和简短说明。API Key 存在当前浏览器的扩展本地存储中，可在设置里清除。请求可能产生 API 费用。

根据 OCS 公开脚本的题目容器、题干和选项选择器适配中国大学 MOOC（`icourse163.org`）。图片和图形题显示手动判断提示。校内版本、不同题型模板以及出现在独立内嵌页面里的测验可能需要额外适配。

参考资料：[OCS 公开脚本](https://greasyfork.org/en/scripts/457151-ocs-%E7%BD%91%E8%AF%BE%E5%8A%A9%E6%89%8B/code) · [DeepSeek Chat Completions](https://api-docs.deepseek.com/api/create-chat-completion/)
