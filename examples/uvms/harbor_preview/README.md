# 水下双臂模型预览

这个示例把 MarineRoboAssets 的 UVDMS 在零关节角下装配到 Studio 港池场景，供查看尺度、装配方向和网格引用。它使用现有双臂模型。旧漂移操控项目里的五自由度机械臂、阀门接触和 Isaac Sim 场景仍是研究归档中的设计工作。

```bash
python -m pip install numpy
python examples/uvms/harbor_preview/generate_preview.py
```

产物在 `dist/uvdms_harbor_preview/`，含 SDF 和分部件 STL。用 Gazebo Harmonic 打开该 SDF。模型许可和来源见 [MarineRoboAssets 的 UVDMS](https://github.com/Agn4869/MarineRoboAssets/tree/main/assets/uvdms) 和 [Studio 衍生模型的署名](../../../gazebo/asv/web/uvdms/NOTICE.md)。
