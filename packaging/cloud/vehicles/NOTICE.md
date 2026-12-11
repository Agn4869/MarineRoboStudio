# AgnSim 航行器模型

- survey 源自用户本机 AUV_RL_VM_TRANSFER/catkin_docking/src/auv_description/meshes/armsauv2/ARMsAUV2Body.dae。已合并部件、减面、重新计算法线、改为黄色涂装并按 2.5 m 展示。原包许可字段为 TODO，未附独立授权条款。
- bluerov2 来自 [clydemcqueen/bluerov2_gz](https://github.com/clydemcqueen/bluerov2_gz/tree/f8efbbf7116250ad15a8705229ad2ad668d6b1c8/models/bluerov2)，Clyde McQueen，项目 package.xml 标示 MIT。根据 BlueROV2.md 的网格署名，来源为 Blue Robotics 的 [BlueROV2](https://grabcad.com/library/bluerov2-1) 和 [T200](https://grabcad.com/library/bluerobotics-t200-thruster-1)。组合了六个桨叶、减面并转换材质，展示长度约 0.45 m。项目许可证不替代上游网格的许可。
- 两个 OBJ 都以纵向 1 个单位归一化，比例由 vehicle_assets.py 恢复。仅作仿真可视化，不代表原厂动力学。

- X500 机架和旋翼源自 [PX4 Gazebo Models](https://github.com/PX4/PX4-gazebo-models/tree/e5997f455e33ec071c7c677fc59a65781de496a4/models/x500_base)，保留米制尺寸，减面并简化材质。见 [BSD 3-Clause](X500.txt)。
- Newton 夹爪来自 [Blue Robotics BlueSim](https://github.com/bluerobotics/bluesim/tree/00fa87906fcdfd67805367b1ef2d8643e1e75479/imports/newton)，2026-12-11 为 AgnSim 转换坐标、简化网格、更改配色并拆分关节。见 [GPL v2](BlueSim.txt) 和[模型源文件](newton-source.zip)。仅组合展示，未模拟夹持力。
