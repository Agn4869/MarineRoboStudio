# MarineRoboStudio 在线部署

[版本选择](../../README.md) · [本机部署](../../LOCAL.md) · [通信协议](PROTOCOL.md)

控制中心位于 `/admin/`。管理服务、控制协议及独立账号部署方式见 [MQTT v1](PROTOCOL.md)。仅部署静态文件不会启动受管仿真。

## 构建与验证

从仓库根目录运行，使用 Python 3.11 以上和 NumPy。场景生成需要已提交的船模与海岸资源。

```sh
python packaging/export_scene.py
python packaging/cloud/build.py
python -B -m unittest discover -s packaging/cloud
python -B -m unittest discover -s ASV_project/gazebo
```

将 dist/cloud 的内容部署至独立 HTTPS 站点根目录。保留 scene、uvdms 和第三方许可证。请勿将整个仓库作为网站根目录。单独托管静态文件可以手动驾驶，主无人艇的自动规划依赖下一节服务。

## 本地试航

构建完成后运行 `python packaging/cloud/preview.py`。预览服务只监听本机，航海图直接调用同一份 Python 航线规划器，显示为“本地航线”。受管仿真和 ROS 2 连接需要另行部署。

[三维首页](http://127.0.0.1:8776/)保留单艇海面巡航、海底巡检和场站靠泊。点右上角“设置”选择载具、海况和显示选项，点右下角“仪表”展开遥测、雷达或声呐及前视相机。旧版七种载具现在都可以直接在三维首页选择。海图右下角可返回当前三维场景。原有载具书签会自动转到对应模型，受管仿真继续使用 `/station.html?lab=1`，独立场景编辑器保留在 `/station.html#edit`。

[海上场站](http://127.0.0.1:8776/?scene=harbor)从岛上出发。用 WASD 步行、游泳或驾驶，空格跳跃，靠近船、梯子和钓具时按 F 互动。左上角的航海日志可以折叠。场站的随机海况默认开启，自动有效波高范围为 0.10 到 0.40 米。手动改变海况便会退出自动变化，其他场景保留独立的仿真设置。

在[绿灯钓位](http://127.0.0.1:8776/?scene=harbor&walk=angler)按 F，按住空格蓄力，松开抛竿。鱼咬钩后按空格提竿，交替按下和放松以控制张力。第一次钓获会自动制卡，以后可以选择收卡或放生。按 B 打开背包。航海图上同时最多显示三处金色星光，选择一处按 F 闪现，也可以自己前往。

到[南端潜艇泊位](http://127.0.0.1:8776/?scene=harbor&walk=subdock)按 F 登艇。C 切换第一人称，WASD 控制航行，Q 下潜，E 上浮，R 切换自动巡游。舱内观察 PL-01 管道后，前往[风机梯口](http://127.0.0.1:8776/?scene=harbor&walk=wind)按 F 攀爬，在平台按 T 开始人机对战。双方各 20 生命，每回合抽一张，最多同时有三个随从。对战不消耗收藏。

日志、徽章和卡牌保存在当前站点的浏览器本地存储里，不跨设备同步。用 `node --test tests/*.test.cjs` 检查卡牌规则、海钓和仿真回归用例。

[海底巡检](http://127.0.0.1:8776/?scene=subsea)使用项目自带的 2.8 米 ARMs AUV。切换到[艇体侧视](http://127.0.0.1:8776/?scene=subsea&view=profile)可查看导管推进器和横向通孔。设置中的“近海鱼群”只改变水下画面。

[UVDMS](http://127.0.0.1:8776/?vessel=uvdms) 的两条机械臂各有四个关节和夹爪。[Newton](http://127.0.0.1:8776/?vessel=newton) 可调夹爪开度。两者和 BlueROV2 沿用简化水下运动模型，关节动作供观察，未模拟抓取接触力。[X500](http://127.0.0.1:8776/?vessel=x500) 提供定高环飞预览，关闭自主导航可手动调速转向。飞行采用运动学近似。分发时请保留项目附带的模型许可文件，UVDMS 的许可为 CC BY-NC 4.0。

[夕照自由探索](http://127.0.0.1:8776/?vessel=tender&weather=sunset&view=explore)中，按 F 切换自由镜头，WASD 平移，↑ 和 ↓ 或 E 和 Q 升降，拖动鼠标环顾，按住 Shift 加速，Esc 返回跟随。自由镜头与载具运动独立。

### 水下动力学与避障

ARMs AUV 采用 [Fossen 六自由度相对速度模型](https://www.fossen.biz/html/marineCraftModel.html)，以质心为原点，艇体坐标取前、右、下，导航坐标取北、东、下，显示时转换为东、北、上。质量 52 kg，浮心高于重心 19 mm。惯量和附加质量按对角阵估计，螺旋桨开水曲线、舵面升阻力与失速参数也为估计值，尚无实艇辨识数据。默认沿管巡检，可切换定航向、定深或离底跟随。定高目标为艇体中心至海床的垂直距离，控制器会根据前方管道和地形限制下潜。低速下舵效下降，静水停桨时尾舵无法主动下潜。

单艇模式的雷达和声呐用 180 条水平射线检测最远 48 m 内的简化几何体。隐藏仪表后检测仍运行。自主航行遇险可转向或减速，手动驾驶保留方向控制和近距离防穿透保护。海图规划、编队及多艇会遇分别使用各自的平面控制器。运行 `node --test tests/*.test.cjs` 验证动力学、转向制动与近距离保护。

[多艇协同](http://127.0.0.1:8776/?scene=team)默认使用 5 米母船和两艘 1.75 米无人艇。选择左上角队形可调整母船长度、航速和间距。打开[协同航海图](http://127.0.0.1:8776/?scene=team&view=chart)可查看三艇航迹、切换队形和跟随单艇。虚线为计划路线，实线为航迹。偏差取当前船位与新队形目标点之间的平面距离，变队期间出现较大数值是正常的。

协同演示沿北侧预设环线航行。平面控制采用速度前馈与位置反馈，每艘艇独立采样波浪计算升沉、横摇和纵摇。母船的变长选项按几何相似比例调整波浪采样范围与估计排水量，单艇和靠泊场景仍使用 10.8 米高速艇。该演示未标定实船水动力，也不向外部设备发送控制指令。

运行 `node --test tests/formation.test.cjs` 验证环线、平面净距与变队顺序。将环境变量 `FORMATION_STRESS` 设为 `1` 可同时测试连续中断变队。

## ROS 2 航线规划

Linux 服务器使用 Docker 和 Nginx。从仓库根目录执行以下命令，首次安装在专用目录，已存在同名容器时先核对原部署。

```sh
install -d /www/marinesim/nav/src
install -d -o 10045 -g 10045 /www/marinesim/nav/ipc
install -m 644 packaging/cloud/{planner,ros_nav}.py /www/marinesim/nav/src/
bash packaging/cloud/run-nav.sh
curl --unix-socket /www/marinesim/nav/ipc/nav.sock http://localhost/ -d '{"start":[-80,-70],"route":[[0,-25]],"objects":{"Reef":[-41,-48]}}'
```

容器启动后等 ROS 发现节点，再执行请求。预期返回 engine 为 ROS 2 Jazzy，path 包含绕行点和终点。容器没有公网端口，CPU 上限 0.65 核，内存上限 384 MiB。

将 nav-limits.conf 引入 Nginx 的 http 块，将 nav-location.conf 引入对应 HTTPS server 块。若更换域名，同步修改允许的 Origin。已配置同名区域时不要重复引入。执行 nginx -t，通过后再平滑重载。证书和私钥由主机管理。

浏览器通过同源 POST /api/plan 请求路线。marine_gateway 和 marine_planner 在隔离容器内通过 /marine/plan_request 与 /marine/plan_result 交换消息。最多 32 个目标点，坐标为本地东、北方向的米数。规划失败时保持停车。航迹跟踪和速度积分在浏览器执行，静态模型无法保证真实避碰。

## 更新与回滚

保留上一版静态目录、规划源码、镜像摘要和 Nginx 配置。更新前核对网页与规划服务版本。替换 Python 文件后重启 marine-ros-nav，再验证示例航线、手动停车和场景保存。回滚时恢复同一版本的静态站点和规划源码。用户浏览器中的 marine.lite.v1 不随服务器更新而删除。
