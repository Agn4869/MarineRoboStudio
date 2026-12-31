<h1 align="center">MarineRoboStudio</h1>

<p align="center">在海图上规划航线，在三维视图中观察船舶运动。</p>

<p align="center"><a href="https://fmu.agncode.top/">在线仿真</a>　 · 　<a href="https://fmu.agncode.top/#nav">航海图</a>　 · 　<a href="LOCAL.md">本机运行</a></p>

<p align="center">
  <a href="https://fmu.agncode.top/#nav"><img width="49%" src="docs/navigation.png" alt="在航海图上设置航点"></a>
  <a href="https://fmu.agncode.top/"><img width="49%" src="docs/console.png" alt="控制台中的三维跟随视图"></a>
</p>

## 跟随一条航线

[港池场景、生成与评分](examples/asv/harbor_navigation/) · [水下双臂模型预览](examples/uvms/harbor_preview/)

1. 打开[在线仿真](https://fmu.agncode.top/)，选择无人艇，点击「自动航线」。
2. 点击「试跑示例航线」，或在海图上标出航点，选择「ROS 2 规划并执行」。
3. 在三维视图中观察转向。切回手动模式即可停止跟踪。

在线版使用浏览器运动学和模拟回波。ROS 2 规划时只考虑提交路线时的静态障碍物，不处理动态避碰。场景保存在当前浏览器中。

## 选择运行方式

| 版本 | 适用场景 | 入口 |
| --- | --- | --- |
| 在线版 | 体验航线规划和场景编辑，无需安装 | [打开编辑器](https://fmu.agncode.top/#edit) |
| 本机网页版 | 通过 WSL 接入 Gazebo、ROS 2、MQTT 和实时点云 | [配置环境并启动](LOCAL.md#本机网页控制台) |
| Windows Lite 0.1 | 离线使用旧版桌面仿真 | [安装与构建](LOCAL.md#windows-单机版) |

旧版脚本和安装包沿用 AgnSim 名称。在线版未接入 USV7 FMU。

## 部署与接入

[部署说明](packaging/cloud/) · [管理后台](https://fmu.agncode.top/admin/) · [MQTT 协议](packaging/cloud/PROTOCOL.md) · [跨项目接口约定](https://github.com/Agn4869/MarineRoboLab/blob/main/docs/integration.md)

---

[算法与控制](https://github.com/Agn4869/MarineRoboLab) · [船舶动力学](https://github.com/Agn4869/MarineRoboSim) · [三维模型](https://github.com/Agn4869/MarineRoboAssets)
