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
