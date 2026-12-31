# 离线构建叶脉

在干净的产品工作树使用 PowerShell 7 和 Python 3.10 或更高版本。core.lock 指向已复核的 shared/core 提交。构建不会自动去网络获取依赖。

## 0.5.2 的配套核心

在 [0.5.2 发行页](https://github.com/5942beat-dotcom/LeafVein/releases/tag/v0.5.2) 取 [共用核心源码 LeafVein-0.5.2-core-3858c54e.zip](https://github.com/5942beat-dotcom/LeafVein/releases/download/v0.5.2/LeafVein-0.5.2-core-3858c54e.zip)，另存到产品源码目录之外。该归档仅包含 `core.lock` 对应的共用源码、契约和许可文本。请勿用其他版本的核心替换。用 `SHA256SUMS` 核对下载文件后，在产品源码根目录运行以下命令。示例假设归档与项目文件夹并列。

```powershell
.\tools\use-core.ps1 -Archive ..\LeafVein-0.5.2-core-3858c54e.zip -ProjectSources
python -B tools/core_sync.py verify --project .
```

可在本机断网执行。无需晨露或另一个工作目录。普通用户直接下载 EXE 或 ZIP，无需导入核心。

## 从维护仓库或归档导入

    ./tools/use-core.ps1 -Repo <本地核心仓库> -ProjectSources
    ./tools/use-core.ps1 -Archive <配套源码包.zip> -ProjectSources

选其中一条命令。源码测试依赖 ProjectSources 为旧有模块路径生成的本地副本。安装包直接从通过校验的 .leaf-core 读取所需模块，不携带测试、构建脚本或个人设置。项目不维护这些副本，修改请提交到核心分支。只有负责集成的开发者在明确切换版本时运行 pin，再与配套的原版 core_sync.py 一并提交锁文件。生成目录异常时保留本地修改、检查原因并重新同步。

    python -B tools/core_sync.py verify --project .

## 三语版的本地 Spine 预览

在已有三语版构建命令中追加 `-LocalSpineCanvas <文件路径>`，指向自己有权使用且已审查的 Spine 3.8 Canvas 经典脚本（暴露 `spine.canvas`）。此文件会作为代码进入桌面渲染器，不能使用模型包内来源不明的脚本。请遵守 [Spine Runtimes 许可](https://esotericsoftware.com/spine-runtimes-license)。仓库不提供运行库或模型。输出限于 LocalPreview，不用于发行。

1. 使用内置壁纸，在「外观 → 动态立绘」一次选择同一模型的 .skel 或 .json、.atlas 和全部 PNG。仅使用可信、与运行库版本匹配的文件。最多 8 张纹理，合计文件大小上限 32 MiB。
2. 检查 Idle（缺省时使用第一段动画）、窗口缩放和原布局编辑器。开启点击立绘语音，点击人物应沿用原有语音设置，并尝试轮播 Interact / Special。透明区应保留原有交互。
3. 切到后台应暂停。恢复静态立绘或输入错误模型后应看到原图。重新打开窗口需重新选择文件。未传构建参数时不显示该控件。
