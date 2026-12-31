# Spyrm · 快速上手

[英文指南](../../README.md) · [安全说明](../../SECURITY.md)

用新版浏览器打开 **spyrm-offline.html**。修改各组示例，训练分类器，再用没有出现过的句子测试。你可以把权重保存为 JSON 文件，也可以导出能离线使用的 HTML 工具。

如需保留实验历史，请使用[桌面预览版](../desktop.md)。语言模型及其训练环境需要单独安装。

打开 [Echo Library](../library.md)，就 PDF 内容提问并查看引用的原文。你还可以[选择 GPU](../accelerators.md)，邀请其他人试用模型。

## 从源码运行

使用 Node.js 22 或更高版本。在项目根目录运行以下命令，并指定一个新的输出目录。

```sh
node cli.mjs train tools --out runs/first
node cli.mjs predict runs/first "Show me the release notes"
```

这个例子的预期分类是 `releases`。再试试与任务无关的问题。分类器可能出错，也不会自动调用工具。

运行 `npm start` 后打开[本地实验室](http://127.0.0.1:4937/)。按 Ctrl+C 停止服务。导出文件可能包含训练示例中的词语，请保护个人信息。
