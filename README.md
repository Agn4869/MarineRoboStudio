# ![MarineRoboStudio](cover.svg)

[MarineRoboLab](https://agn4869.github.io/MarineRoboLab/) · [MarineRoboSim](https://agn4869.github.io/MarineRoboLab/simulation.html) · **MarineRoboStudio** · [MarineRoboAssets](https://agn4869.github.io/MarineRoboLab/simulation.html#assets)

[**浏览显示平台**](https://agn4869.github.io/MarineRoboLab/simulation.html#display) · [三维模型库](https://agn4869.github.io/MarineRoboAssets/)

近海试验区提供三维场景、航海图、交互和仿真状态展示。平台原名 AgnSim，Gazebo 是本机版的仿真后端。旧版安装包与脚本保留原文件名。

| 项目 | 分工 |
| --- | --- |
| [MarineRoboSim](https://github.com/Agn4869/MarineRoboSim) | 船舶动力学模型接入与 FMU 独立验证 |
| [MarineRoboLab](https://github.com/Agn4869/MarineRoboLab) | 算法实现、数值验证与二维调试 |
| [MarineRoboAssets](https://github.com/Agn4869/MarineRoboAssets) | 机器人模型与物理资产 |
| MarineRoboStudio | 场景、仿真集成和三维显示 |

上表描述项目分工。各版本当前使用的模型和后端见下表。

[跨仓库协作指南](https://github.com/Agn4869/MarineRoboLab/blob/main/docs/integration.md) 说明了模型、算法与三维展示如何分工，并列出坐标转换示例和联调检查步骤。后续更新见[算法库首页](https://github.com/Agn4869/MarineRoboLab)。

[在线仿真](https://fmu.agncode.top/) · [管理后台](https://fmu.agncode.top/admin/) · [MQTT 协议](packaging/cloud/PROTOCOL.md) · [航海图](https://fmu.agncode.top/#nav) · [场景编辑](https://fmu.agncode.top/#edit) · [部署说明](packaging/cloud/README.md)

| 版本 | 入口 | 仿真与导航 |
| --- | --- | --- |
| MarineRoboStudio 在线版 | 浏览器 | Three.js 渲染，浏览器运动学，ROS 2 Jazzy 为无人艇规划静态绕障路线 |
| 本机网页控制台 | Start_Web.cmd | WSL、Gazebo Harmonic、ROS 2、MQTT 和实时点云 |
| Windows Lite 0.1 | GitHub Releases 的旧版安装包 | 离线桌面仿真，功能与在线版有差异 |

在线版选择无人艇，点击「自动航线」，在海图标点后选择「ROS 2 规划并执行」。没有航点时可点击「试跑示例航线」。切回手动可停止自动跟踪。场景保存在当前浏览器，其他设备不会自动同步。

在线版使用模拟回波。规划只考虑提交时的简化静态障碍物，不处理动态船舶，也没有接入 USV7 FMU。用于仿真实验。

## 本机网页控制台

双击 Start_Web.cmd 启动，访问 http://127.0.0.1:18765/ 。Stop_Web.cmd 请求结束本次后台仿真。依赖 Windows Python、NumPy 和原 Gazebo 版环境，WSL 另需 mosquitto、mosquitto_passwd、openssl 和 python3-paho-mqtt。首次使用生成本地场景。端口 18765、21883、29001 只监听回环地址。每次启动生成临时认证信息。不建议同时打开多个控制页面。

### 场景编辑与航海图

打开 http://127.0.0.1:18765/#free 可独立观察海面及水下。左拖转向、右拖平移、滚轮推拉，WASD 平移、Q 下潜、E 上升、Shift 加速、Esc 返回跟随。自由视角不改变控制对象或已执行的航线。

打开 http://127.0.0.1:18765/#edit 进入全图编辑。进入编辑会停止本页控制的船只。拖动物体可改变位置，拖空白处平移，滚轮缩放，右侧对象列表可定位小浮标。三座岛的植被、海滩和水下基座随岛移动。选择海岛、航标或船型并点击「放置」，再点击海面完成添加。Esc 取消放置。可撤销最近操作。

拖动可控船会使其停车并设置下一次启动的平面起点。主无人艇为雷达和仿真运行提供数据，必须保留。每种可控船各有一个控制槽位。删除帆船、UUV、UVDMS 后，再放置同类会恢复该艇。其他同类副本与游艇均为静态布景。正常驾驶不改变起点。

Gazebo 确认后自动保存，也可按「保存场景」。WSL 用户目录 ~/.local/share/marinesim/objects.json 存储场景及起点，下一次 Start_Web.cmd 启动时读回。旧格式迁移前保留 objects.v1.json。不改变独立评分场景。实时点云会更新，历史占据栅格不会随物体移动被自动擦除。

打开 http://127.0.0.1:18765/#nav 可查看大幅航海图。拖动平移、滚轮缩放，点击添加航点，再点编号可修正或删除。草稿需点击执行航线才下发。导航绘图部分改编自 WangHR 的 MarineRoboLab/src/operator_ui/web/js/operator.js（MIT），本地 ENU 米制坐标，未使用真实地理定位。四艇分别维护航点与控制指令，切换后已提交的航线继续执行。

无人艇模式由 Gazebo Harmonic 和 ROS 2 Jazzy 驱动，Three.js 根据仿真位置渲染。MQTT 主题 marine/asv/cmd、state、points 位于相同的 marine/asv/ 前缀下。激光点云来自 /asv/points，海图最多显示每帧 600 个平面点。控制心跳超时 2 秒请求停车，艇仍有惯性。仅用于本地模拟。

顶部选择无人艇、帆船、UUV 或 UVDMS。三维画面滚轮缩放、拖动旋转。后面三艇由简化运动学更新 Gazebo 位姿，未模拟风帆受力、水动力、碰撞或自动避障。两潜艇可独立定深、悬停和上浮。UVDMS 初始 6 米，右上角切换航行和双臂。关节预览仅在浏览器计算，Gazebo 中机械臂保持零位。该功能尚未包含在已发布的 Lite 0.1 安装包。

UVDMS © 2026 [Agn4869 / Robotics-Digital-Assets](https://github.com/Agn4869/MarineRoboAssets/tree/11f677c6377fa16564eb9e5f8dcb5cd5db52510d/assets/uvdms)，[CC BY-NC 4.0](ASV_project/gazebo/web/uvdms/LICENSE)。修改包括主体顶点聚类、索引化、配色及网页关节装配。详见 [署名及免责声明](ASV_project/gazebo/web/uvdms/NOTICE.md)。重建时将原仓库检出到 dist/source，安装 Python mujoco 和 numpy 后运行 packaging/export_uvdms.py。

![UVDMS](docs/uvdms.png)

## MarineRoboStudio · 桌面控制台

## Windows 单机版

从 [Releases](https://github.com/Agn4869/MarineSim-Gazebo-Station/releases) 下载 MarineSIM-Lite-Setup-win64.exe。运行安装程序后，双击桌面的 MarineSIM Lite。三维场景和程序依赖随包提供，无需联网、安装 Python 或配置 WSL。显卡驱动需支持 WebGL。

选择无人艇、潜航器或帆船。手动模式下调整油门和舵角，点击「下达指令」。自动模式下可清空预设航点，在地图上依次点击目标并执行航线。潜航器可以单独设置深度，跟随视角会进入水下。运行轨迹保存在用户目录的 AppData/Local/MarineSIM/Runs。

轻量版采用 Three.js 和简化运动学，无碰撞、风浪受力、自动避障、ROS 传感器或评分。航点连线可能经过陆地。海面波动只影响画面。运动接口见 ASV_project/gazebo/native_motion.py。

![单机版](docs/lite.png)

### 从源码构建单机版

在 Windows x64 上用 Python 3.13、NumPy、PyQt5、PyQtWebEngine、PyInstaller 和 Inno Setup 7 构建。运行以下 PowerShell 命令，按本机位置指定编译器。

```powershell
./packaging/package.ps1 -Compiler "C:\Program Files\Inno Setup 7\ISCC.exe"
```

生成的安装包位于 dist。运行已安装的 MarineSIM-Lite.exe 并附加 --verify 可自动测试四个视角，在当次运行记录中保存截图。Three.js 的 MIT 许可随安装包分发。项目素材仅供内部验证，对外分发前需核实各素材及依赖的授权。

## Gazebo 仿真版

基于 Windows PyQt5 和 WSL 2 的近海仿真控制台。水面艇使用三自由度动力学、激光雷达和 ROS 2 导航。潜航器用于观察下潜、悬停与上浮，采用运动学位姿控制。

![海港与航道](docs/harbor.png)

## 在本机启动

1. Windows 终端执行 `python -c "import PyQt5"` 验证桌面 Python。使用已有 WSL 默认发行版 Ubuntu 24.04、ROS 2 Jazzy 和 Gazebo Harmonic。需要 gz-sim8、gz-transport13、gz-msgs10 开发库、pkg-config、CMake、G++、NumPy 和 ROS 消息包。默认读取 /opt/ros/jazzy。
2. 双击 **Start_Station.cmd**。首次启动会编译插件，加载场景需要一些时间。保留命令行直到控制台关闭。Windows 通过标准管道接收 Gazebo 相机帧，无需 WSLg 原生窗口。
3. 选择「定点侧视」观察潜航器的垂向位移。设置 1–15 米目标深度，点击「下潜 / 定深」。上浮回到中心深度 0.55 米。跟随机位随潜航器移动，可拖动旋转、右键平移、滚轮缩放。
4. 选择「无人艇」，输入油门百分比与舵角（左负右正，±30°），点击「下达指令」。可切换自动导航或停车。观察实测航向、航速、回执序号及航迹。关闭窗口会结束本次仿真并保存记录。

![水下侧视](docs/dive.png)

## 目录与验证

- ASV_project/gazebo 包含控制台 station.py、仿真启动 station.sh、相机和位姿接口 station_stream.cc、桥接 bridge.py、动力学 plant_system.cc、场景生成 make_world.py。
- golden_ui 和 golden_protocol 分别保存从黄金版上位机适配的控件与 MAVLink 代码。手动控制每约 0.4 秒更新本次会话中的 HIL_ACTUATOR_CONTROLS 帧，前两通道为油门、舵量。桥接超过 2 秒无新指令时制动。未接实艇串口、MQTT 或外部网络。
- ASV_project/tools 保存导航与建图。ASV_project/Resource、harbor_mesh_assets、gazebo/fleet/assets、scans 和 vrx_water 提供本地资源。
- 每次交互会话保存在 ASV_project/results/station-*，含 station.log、telemetry.json、depth.txt、run/trajectory.jsonl、地图和日志。手动会话不评分。
- WSL 中进入 ASV_project/gazebo，执行 `bash run.sh --check` 编译检查，`python3 test_score_run.py` 测试评分，`bash run.sh` 无界面跑自动航次。Start_Gazebo.cmd 和 Start_Gazebo_Scanned.cmd 为自动航次的 WSLg 入口。Preview_Shore.cmd 仅预览海岸。
- 交互模式临时通过 Gazebo set_pose 控制潜航器的深度与俯仰，水平位置固定。深度读取自 Gazebo pose/info。海床和岛坡为视觉网格，未参与碰撞和激光雷达。水下色调由实时相机附加，未建模真实水下光学、浮力、压载和六自由度动力学。
- 地图使用本地 Unix 数据报传递同步点云。WSL 中跨进程 DDS 发现仍受环境影响。相机帧率取决于 GPU 与 WSL 渲染路径。

## 资源来源

VRX 水面保留 vrx_water/LICENSE 与 NOTICE，修改了远场波幅衰减和横向位移。扫描岩石、倒木、地表和烘焙树冠来自 Poly Haven，链接见 scans/SOURCES.txt。船体与潜航器网格由用户提供的 MarineSIM 资产转换，码头和赛道来自本地原工程。黄金版 UI 和协议来自用户提供的工程，保留原文件声明。未确认全部资产的公开再分发权，仓库按私有项目维护。

## 原始船体和历史试验

原始 DXF 位于 `02_Sysplorer模型与MRDF/ASV_3DOF_Plant/Resources`，供 make_world.py 的 original_visual 读取。当前主场景使用 OBJ 模型。

[历史评分摘要](docs/legacy-scores.json) 收录旧桌面工程的 10 次完整评分，包含 7 次通过、3 次失败。不同试验的配置可能不同，不能作为当前版本的通过率。

Preview_MarineSIM.cmd 和 Preview_MarineSIM_WSLg.cmd 重新生成独立船模预览到 dist/gallery，沿用旧展示比例。Preview_Shore_Windows.cmd 使用 WSL 的 Gazebo 向 Windows 传送岸线画面。旧预览工具使用 ROS 2 Jazzy，Windows 窗口另需 Python、Tk 和 Pillow。
