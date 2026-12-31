# ASV 港池导航

[航点、障碍和评分阈值](../../../gazebo/asv/harbor_course.json) 使用 ENU 局部坐标，单位为米。站位、起航点、障碍净空及终点门均由这份配置描述。

在 Studio 根目录生成带网格和材质的 SDF。

```bash
python gazebo/asv/make_world.py --course gazebo/asv/harbor_course.json --output dist/harbor_navigation --scene-only
```

船壳和碰撞体来自固定提交的 [MarineRoboAssets](https://github.com/Agn4869/MarineRoboAssets/tree/7317b1243831c09dc8b0c3dec6d902654cd0d5ff/assets/vehicles/asv/asv_175)。构建优先读取相邻的 `MarineRoboAssets` 检出目录，也可以把 `MARINE_ROBO_ASSETS` 指向本地仓库根目录。找不到指定快照时，首次构建从该提交下载三个文件，校验后缓存于 `dist/asv_assets/`。生成的 `assets/ASV175-NOTICE.txt` 保留署名与许可。

安装 ROS 2 和 Gazebo Harmonic 后，从 [本地运行手册](../../../LOCAL.md) 进入正式场景。已有运行记录可单独评分。

```bash
python gazebo/asv/score_trajectory.py --course gazebo/asv/harbor_course.json --trace path/to/trajectory.jsonl --report dist/harbor_score.json
```

[Sim 的六航点离线实验](https://github.com/Agn4869/MarineRoboSim/blob/main/docs/asv/path_following.md) 有自己的航线和结束条件。
