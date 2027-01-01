# 离线构建叶脉

在干净的产品工作树使用 PowerShell 7 和 Python 3.10 或更高版本。core.lock 指向已复核的 shared/core 提交。构建不会自动去网络获取依赖。

## 0.5.3 的配套核心

[0.5.3 源码](https://github.com/5942beat-dotcom/LeafVein/tree/v0.5.3)使用 `core.lock` 固定的 `6db64b23`，支持识别带编号的动效测试版诊断记录。请下载[共用核心源码 LeafVein-0.5.3-core-6db64b23.zip](https://github.com/5942beat-dotcom/LeafVein/releases/download/v0.5.3/LeafVein-0.5.3-core-6db64b23.zip)，用同一发行页的 [SHA256SUMS](https://github.com/5942beat-dotcom/LeafVein/releases/download/v0.5.3/SHA256SUMS) 核对文件。请将归档保存在源码目录之外。下面假设它与项目文件夹并列。

```powershell
.\tools\use-core.ps1 -Archive ..\LeafVein-0.5.3-core-6db64b23.zip -ProjectSources
python -B tools/core_sync.py verify --project .
```

可离线导入，无需晨露或其他工作目录。普通用户只需下载 EXE 或 ZIP。复现旧版时，请使用与旧版 `core.lock` 匹配的归档。

## 从维护仓库或归档导入

    ./tools/use-core.ps1 -Repo <本地核心仓库> -ProjectSources
    ./tools/use-core.ps1 -Archive <配套源码包.zip> -ProjectSources

选其中一条命令。源码测试依赖 ProjectSources 为旧有模块路径生成的本地副本。安装包直接从通过校验的 .leaf-core 读取所需模块，不携带测试、构建脚本或个人设置。项目不维护这些副本，修改请提交到核心分支。只有负责集成的开发者在明确切换版本时运行 pin，再与配套的原版 core_sync.py 一并提交锁文件。生成目录异常时保留本地修改、检查原因并重新同步。

    python -B tools/core_sync.py verify --project .
