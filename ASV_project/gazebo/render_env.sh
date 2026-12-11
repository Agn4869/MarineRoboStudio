# Per-process Mesa override only. ASV_RENDER=cpu is the portable fallback.
if [[ ${ASV_RENDER:-auto} == cpu ]]; then
    export GALLIUM_DRIVER=llvmpipe LIBGL_ALWAYS_SOFTWARE=1
elif [[ -e /dev/dxg && -f /usr/lib/x86_64-linux-gnu/dri/d3d12_dri.so && -f /usr/lib/wsl/lib/libd3d12.so ]]; then
    export GALLIUM_DRIVER=d3d12
    export MESA_D3D12_DEFAULT_ADAPTER_NAME="${MESA_D3D12_DEFAULT_ADAPTER_NAME:-NVIDIA}"
fi
