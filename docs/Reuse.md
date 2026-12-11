# 旧工程中的海洋仿真资源

以下路径相对原始 `Desktop.7z`。仓库只保留当前仿真需要的部分。已核对压缩包目录和“黄金”版 Python 源码，未运行旧版 ROS 1、Simulink、Unreal 或 Isaac Sim。

## 可复用内容

| 来源 | 用途与边界 |
| --- | --- |
| `黄金/PyQt5上位机/rosgui3.ui`、`Ui_rosgui3.py`、`marinesim_ros_bridge.py` | 已提取显示页和信息池控件。原版“下达指令”用于动态障碍设置，本站改接水面艇控制。参考旧桥的 MAVLink 通道顺序，前两路为油门和舵量。 |
| `黄金/PyQt5上位机/sonar_data.py` | 可参考旧声呐报文的波束角和距离解析。代码将距离乘以 0.01。角度单位、坐标系和时戳仍需用录包核对。当前场景没有成像声呐模拟。 |
| `黄金/oceansim_rl_adapter/oceansim_rl/backends/base.py` | 提供 `MarineBackend` 与 `BackendState`。可复用训练环境与仿真后端分离的接口。现有 mock 只用于测试，Isaac 后端依赖其专用运行环境。 |
| `MarineSIM_M5.1-Release/MarineSIM_M5/Content/Props/Submarine/` | 已从 `submarine_body.uasset`、`submarine_blade.uasset` 恢复外观网格。材质和安装位置经过调整，不能从外观推定质量、浮力或推进性能。 |
| `MarineSIM_M5.1-Release/FMT-Model/model/` | 有 `Controller/Submarine-Controller/Controller.slx` 和 `FMS/Submarine-FMS/FMS.slx`。可对照控制器与任务状态机。对应 C 源码位于 `FMT-Firmware/src/model/` 下的 `control/submarine_controller/` 和 `fms/submarine_fms/`。移植前需核对许可证、采样周期与输入输出定义。 |

## 动力学与后续接口

归档的 `FMT-Model/model/Plant/` 仅列出 `Boat-Plant`、`FW-Plant`、`MC-Plant` 三种子目录。没有找到独立的 `Submarine-Plant`，也没有发现以 `.fmu` 结尾的归档条目。旧版 `shipmodel.py` 读取外部航点表并计算水面艇舵角与推力，不能直接提供水下六自由度运动。

当前潜航器以 Gazebo 位姿指令演示下潜、定深和上浮。后续建议保留上位机的目标深度接口，由仿真后端处理 `reset → apply_action → step → close`。统一使用 ENU 米制坐标、仿真时间和向下为正的深度，分别记录目标深度与实测深度。接入浮力、阻尼和推进模型后，先检验静水配平、定深响应及停止推进后的漂移，再用于控制算法对比。
