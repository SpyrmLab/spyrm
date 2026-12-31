# Spyrm · 快速上手

[英文指南](../../README.md) · [安全说明](../../SECURITY.md)

## 在浏览器中给消息分类

1. [在浏览器中打开训练工具](https://spyrmlab.github.io/spyrm/)，或下载 [spyrm-offline.html](https://github.com/SpyrmLab/spyrm/releases/download/v0.30.0/spyrm-offline.html) 后离线打开。在页面顶部的菜单中选择“简体中文”。
2. 保留默认的英文示例，选择 **CPU**，点击“训练模型”。
3. 在“试用模型”中输入 `Can you track my package?`，再把内容换成 `Please refund my jacket`。预期结果依次为 `Delivery`（配送）和 `Returns`（退货）。

再试试 `Where is the moon?`。这个问题不属于以上任何一类，但在 CPU 测试中，模型把它归到了 `Delivery`。用自己的消息替换几条例子，重新训练，再比较结果。

点击“下载 HTML”即可将分类器保存为能离线使用的工具。也可以将模型保存为 JSON 文件。两种文件都可能包含示例中的词语。如果训练时使用了隐私数据，请勿分享导出的文件。

## 保存实验记录并核对来源

[桌面预览版](../desktop.md)可以保存实验记录。在 [Echo Library](../library.md) 中，你可以搜索 PDF 并核对引用的原文。如需生成回答，请单独安装语言模型。也可参阅 [GPU 配置指南](../accelerators.md)。

## 从源码运行

请先安装 Git 和 Node.js 22 或更高版本。在一个尚无 `spyrm` 子目录的目录中打开终端。

```sh
git clone https://github.com/SpyrmLab/spyrm.git
cd spyrm
node cli.mjs train tools --out runs/first
node cli.mjs predict runs/first "Show me the release notes"
```

检查输出中是否包含 `"route": "releases"`。模型只提供分类建议，不会执行命令。再次训练时，请将[训练和预测命令](../cli.md)中的 `runs/first` 都改为同一个新路径。

在 `spyrm` 目录中运行 `npm start`，然后在浏览器中打开 `http://127.0.0.1:4937/`。在终端按 `Ctrl+C` 即可停止服务器。
