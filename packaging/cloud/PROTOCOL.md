# AgnSim MQTT v1

入口为 [控制中心](https://fmu.agncode.top/admin/)。公开首页使用浏览器本地运动学和本地场景，后台独立运行共享的 lab 会话。登录后打开三维驾驶台控制这一会话。退出管理界面不会关闭服务器进程。使用「全部停车」可让所有船立即停下。

## 扩展航行器

blue 为 BlueROV2，work 为加装 Newton 夹爪的 BlueROV2。work 支持 op=grip 和数值 grip（0 闭合，1 张开），不续期推进命令。drone 为 X500，使用 altitude 替代 depth，正向向上。垂向指令的 op 与字段同名，范围 0.55 至 15 米，target 为目标值。sub 可通过 cmd/admin 的 op=skin 切换 skin 为 survey 或 classic。所有模型使用简化运动学。

## 消息

使用 MQTT 3.1.1 over WSS，地址为 `wss://fmu.agncode.top/mqtt`。独立客户端使用 pilot 账户，禁止保留消息。主题前缀为 `agnsim/v1/lab/{vehicle}/`，vehicle 取 asv、sail、sub、uvdms、blue、work 或 drone。消息为 UTF-8 JSON，最大 MQTT 包 16 KiB。

| 后缀 | 发布者 | 说明 |
| --- | --- | --- |
| state | engine | 约 5 Hz，ENU 米、航向角从北顺时针为正、速度 m/s、深度向下为正、sim 单位秒。pose 的 yaw 和 pitch 为弧度 |
| sensor/lidar | engine | 仅 asv，约 2 Hz，100 米范围的简化二维模拟回波，xy 为 ENU 绝对坐标。未计算完整遮挡 |
| cmd/admin | admin | configure 指定 enabled 和 source，另有 reset、stop。配置存入服务器 fleet.json |
| cmd/web | admin | web 接受 manual，route 接受 auto。两者允许 stop，水下航行器允许 depth |
| cmd/external | pilot | external 接受 manual、stop 以及适用的垂向与夹爪指令。只授权给可信控制器 |
| ack | engine | 带 id 的请求返回 id、result。拒绝时为 rejected。实时控制通过 state.seq 核对接收情况 |

## 外部控制

1. 在控制中心启用目标艇，选择「外部 MQTT」。订阅该艇 state，读取 epoch 和 seq。
2. 按下面的例子向 cmd/external 发布。epoch 替换为当前值，seq 逐次递增，throttle 范围 0 到 1，rudder 范围 -1 到 1，正值右转。水下艇可设置 depth，范围 0.55 到 15 米。
3. 建议每 350 ms 发送一次，QoS 0，retain=false。超过 1.8 秒无有效指令会停车并重新生成 epoch。切源、停车、重置和服务重启时均需重新读取。不要自动恢复旧的油门指令。

```json
{"v":1,"epoch":"从状态中读取","seq":1,"op":"manual","throttle":0,"rudder":0}
```

管理员示例需要携带当前 epoch。自动模式的 route 为 1 到 128 个 ENU 数值对，网页无人艇先请求 ROS 2 静态规划。其他船使用基础航点跟踪。控制源区分角色，不保证同一账号下的多个客户端独占，建议同一艇只连接一个控制器。

```json
{"v":1,"id":"demo-1","op":"configure","epoch":"从状态中读取","source":"route","enabled":true}
```

## 服务部署

先按 README 部署网页与 ROS 2。首次安装控制服务需要 Linux、systemd、Python 3.10+、Docker 和 eclipse-mosquitto:2。将 engine.py、broker 目录及 ASV_project/gazebo 下的 native_motion.py、motion.py 放到 /www/marinesim/control。将 paho-mqtt 2.1.0 安装到同一目录。以 root 执行 bash /www/marinesim/control/broker/setup.sh 一次。已有部署更新时只替换相应源码并重启 agnsim 服务。请勿覆盖已有密钥。

将 broker/location.conf 放入同域 HTTPS server 块，使用 nav-limits.conf 定义的限流区，检查 nginx -t 后重载。只在回环接口映射 19083 和 19084。管理端和外部端使用 keys 下各自的随机密码。密钥目录、控制进程和服务状态必须在网页根目录之外。切勿将密码加入仓库。更换域名时更新 Origin 白名单。

管理台操作记录仅保留当前页最近 100 条管理事件。启用状态和控制源跨重启保留，当前位姿、航线及油门不会保留。此版本只提供基础运动学和固定实验场景，未接入 FMU、实船或真实雷达。
