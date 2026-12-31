// Copyright 2026 WangHR. MIT. Adapted from marine_operator_ui/web/js/operator.js.
// Keep the native Gazebo ENU frame; no fictitious geographic fix.
function operatorMap(canvas,state){
 const context=canvas.getContext('2d'),colorFor=()=> '#56d8ff'
    function worldToScreen(eastM, northM) {
      return {
        x: canvas.clientWidth / 2 + (eastM - state.centerEastM) * state.pixelsPerMeter,
        y: canvas.clientHeight / 2 - (northM - state.centerNorthM) * state.pixelsPerMeter
      };
    }
    function screenToWorld(x, y) {
      return {
        eastM: state.centerEastM + (x - canvas.clientWidth / 2) / state.pixelsPerMeter,
        northM: state.centerNorthM - (y - canvas.clientHeight / 2) / state.pixelsPerMeter
      };
    }
    function drawGrid(width, height) {
      const gridMeters = niceDistance(95 / state.pixelsPerMeter);
      const halfEast = width / (2 * state.pixelsPerMeter);
      const halfNorth = height / (2 * state.pixelsPerMeter);
      const minEast = state.centerEastM - halfEast;
      const maxEast = state.centerEastM + halfEast;
      const minNorth = state.centerNorthM - halfNorth;
      const maxNorth = state.centerNorthM + halfNorth;
      context.lineWidth = 1;
      context.strokeStyle = 'rgba(131, 180, 191, 0.14)';
      context.fillStyle = 'rgba(165, 197, 203, 0.55)';
      context.font = '11px Consolas, monospace';
      context.textAlign = 'left';
      context.textBaseline = 'top';

      for (let east = Math.floor(minEast / gridMeters) * gridMeters;
        east <= maxEast; east += gridMeters) {
        const screen = worldToScreen(east, 0);
        context.beginPath();
        context.moveTo(screen.x, 0);
        context.lineTo(screen.x, height);
        context.stroke();
        context.fillText(`E ${formatMeters(east)}`, screen.x + 5, 7);
      }
      for (let north = Math.floor(minNorth / gridMeters) * gridMeters;
        north <= maxNorth; north += gridMeters) {
        const screen = worldToScreen(0, north);
        context.beginPath();
        context.moveTo(0, screen.y);
        context.lineTo(width, screen.y);
        context.stroke();
        context.fillText(`N ${formatMeters(north)}`, 8, screen.y + 5);
      }
    }
    function drawTracks() {
      for (const vessel of state.vessels) {
        if (vessel.track.length < 2) continue;
        context.strokeStyle = colorFor(vessel.vessel_id);
        context.globalAlpha = 0.68;
        context.lineWidth = 2;
        context.beginPath();
        vessel.track.forEach((point, index) => {
          const world = {eastM:point[0], northM:point[1]};
          const screen = worldToScreen(world.eastM, world.northM);
          if (index === 0) context.moveTo(screen.x, screen.y);
          else context.lineTo(screen.x, screen.y);
        });
        context.stroke();
        context.globalAlpha = 1;
      }
    }
    function drawWaypointPath() {
      if (state.waypoints.length === 0) return;
      context.strokeStyle = '#ff8f5b';
      context.fillStyle = '#ff8f5b';
      context.lineWidth = 2.5;
      context.setLineDash([8, 7]);
      context.beginPath();
      state.waypoints.forEach((point, index) => {
        const world = {eastM:point[0], northM:point[1]};
        const screen = worldToScreen(world.eastM, world.northM);
        if (index === 0) context.moveTo(screen.x, screen.y);
        else context.lineTo(screen.x, screen.y);
      });
      context.stroke();
      context.setLineDash([]);

      state.waypoints.forEach((point, index) => {
        const world = {eastM:point[0], northM:point[1]};
        const screen = worldToScreen(world.eastM, world.northM);
        if (index === state.selectedWaypointIndex) {
          context.strokeStyle = '#fff2db';
          context.lineWidth = 2;
          context.beginPath();
          context.arc(screen.x, screen.y, 15, 0, Math.PI * 2);
          context.stroke();
        }
        context.fillStyle = '#ff8f5b';
        context.beginPath();
        context.arc(screen.x, screen.y, 11, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = '#122027';
        context.font = '700 11px sans-serif';
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText(String(index + 1), screen.x, screen.y + 0.5);
      });
    }
    function drawVessels() {
      for (const vessel of state.vessels) {
        const world = vessel;
        const screen = worldToScreen(world.eastM, world.northM);
        const angle = vessel.heading_deg * Math.PI / 180;
        const forwardX = Math.sin(angle);
        const forwardY = -Math.cos(angle);
        const rightX = Math.cos(angle);
        const rightY = Math.sin(angle);
        const size = 15;
        if (vessel.vessel_id === state.focusedVesselId) {
          context.strokeStyle = '#ffffff';
          context.lineWidth = 2;
          context.beginPath();
          context.arc(screen.x, screen.y, 22, 0, Math.PI * 2);
          context.stroke();
        }
        context.fillStyle = colorFor(vessel.vessel_id);
        context.strokeStyle = 'rgba(255,255,255,0.9)';
        context.lineWidth = 1.2;
        context.beginPath();
        context.moveTo(screen.x + forwardX * size, screen.y + forwardY * size);
        context.lineTo(
          screen.x - forwardX * size * 0.7 + rightX * size * 0.65,
          screen.y - forwardY * size * 0.7 + rightY * size * 0.65
        );
        context.lineTo(
          screen.x - forwardX * size * 0.25,
          screen.y - forwardY * size * 0.25
        );
        context.lineTo(
          screen.x - forwardX * size * 0.7 - rightX * size * 0.65,
          screen.y - forwardY * size * 0.7 - rightY * size * 0.65
        );
        context.closePath();
        context.fill();
        context.stroke();

      }
    }
    function findWaypointAtScreen(x, y, radius = 15) {
      let nearestIndex = null;
      let nearestDistance = radius;
      state.waypoints.forEach((point, index) => {
        const world = {eastM:point[0], northM:point[1]};
        const screen = worldToScreen(world.eastM, world.northM);
        const distance = Math.hypot(screen.x - x, screen.y - y);
        if (distance <= nearestDistance) {
          nearestIndex = index;
          nearestDistance = distance;
        }
      });
      return nearestIndex;
    }
    function niceDistance(value) {
      const exponent = Math.floor(Math.log10(Math.max(value, 1e-9)));
      const fraction = value / Math.pow(10, exponent);
      const niceFraction = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10;
      return niceFraction * Math.pow(10, exponent);
    }
    function formatMeters(value) {
      if (Math.abs(value) >= 1000) return `${(value / 1000).toFixed(1)} km`;
      return `${Math.round(value)} m`;
    }
    function drawScale(width, height) {
      const meters = niceDistance(120 / state.pixelsPerMeter);
      const pixels = meters * state.pixelsPerMeter;
      const x = width - pixels - 28;
      const y = height - 28;
      context.strokeStyle = '#dcebed';
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(x, y - 5);
      context.lineTo(x, y + 5);
      context.moveTo(x, y);
      context.lineTo(x + pixels, y);
      context.moveTo(x + pixels, y - 5);
      context.lineTo(x + pixels, y + 5);
      context.stroke();
      context.fillStyle = '#dcebed';
      context.font = '11px Consolas, monospace';
      context.textAlign = 'center';
      context.textBaseline = 'bottom';
      context.fillText(formatMeters(meters), x + pixels / 2, y - 5);
    }
    function drawNorthArrow(width) {
      const x = width - 35;
      const y = 120;
      context.fillStyle = '#e8f2f3';
      context.strokeStyle = 'rgba(255,255,255,0.45)';
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(x, y - 29);
      context.lineTo(x + 8, y - 8);
      context.lineTo(x, y - 14);
      context.lineTo(x - 8, y - 8);
      context.closePath();
      context.fill();
      context.fillStyle = '#a9bdc2';
      context.font = '700 12px sans-serif';
      context.textAlign = 'center';
      context.fillText('N', x, y);
    }
 return {worldToScreen,screenToWorld,drawGrid,drawTracks,drawWaypointPath,drawVessels,findWaypointAtScreen,drawScale,drawNorthArrow,formatMeters}
}
