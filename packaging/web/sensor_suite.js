/* SensorSuite: 360° LiDAR / Underwater Sonar Point Cloud + USBL Acoustic Positioning +
 * Boat-mounted FPV Camera & Polar PPI Radar Display.
 * Designed for visual clarity and ROS 2 /bridge compatibility (/scan, /usbl, /camera).
 */
'use strict';
(function (global) {
  class SensorSuite {
    constructor(scene, THREE, env) {
      this.scene = scene;
      this.T = THREE;
      this.env = env;
      this.enabled = true;

      this.group = new THREE.Group();
      scene.add(this.group);

      // 1. LiDAR / Sonar 3D hit point cloud (up to 180 rays)
      this.numRays = 180;
      this.maxRange = 48;
      this.ranges = new Float32Array(this.numRays);
      this.horizontalRanges = new Float32Array(this.numRays);
      this.ptPos = new Float32Array(this.numRays * 3);
      this.ptCol = new Float32Array(this.numRays * 3);
      this.ptGeo = new THREE.BufferGeometry();
      this.ptGeo.setAttribute('position', new THREE.BufferAttribute(this.ptPos, 3));
      this.ptGeo.setAttribute('color', new THREE.BufferAttribute(this.ptCol, 3));
      this.points = new THREE.Points(
        this.ptGeo,
        new THREE.PointsMaterial({ size: 0.115, vertexColors: true, transparent: true, opacity: 0.92 })
      );
      this.group.add(this.points);

      // Rotating radar sweep wedge on vessel
      const wedgeGeo = new THREE.RingGeometry(0.4, 16, 24, 1, -0.22, 0.44);
      this.sweepWedge = new THREE.Mesh(
        wedgeGeo,
        new THREE.MeshBasicMaterial({
          color: 0x3effb8,
          transparent: true,
          opacity: 0.12,
          side: THREE.DoubleSide,
          depthWrite: false
        })
      );
      this.group.add(this.sweepWedge);

      // 2. USBL Acoustic Positioning visual link + expanding pulse rings
      // USBL surface transceiver sits on buoy #1 (8, -10) or moored surface station
      this.usblBase = new THREE.Vector3(8, -10, -0.4);
      this.usblLineGeo = new THREE.BufferGeometry();
      this.usblLinePos = new Float32Array(6);
      this.usblLineGeo.setAttribute('position', new THREE.BufferAttribute(this.usblLinePos, 3));
      this.usblLine = new THREE.Line(
        this.usblLineGeo,
        new THREE.LineDashedMaterial({
          color: 0x45e8ff,
          dashSize: 0.8,
          gapSize: 0.4,
          transparent: true,
          opacity: 0.85
        })
      );
      this.group.add(this.usblLine);

      this.pingRings = [];
      for (let i = 0; i < 2; i++) {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.85, 1.0, 28),
          new THREE.MeshBasicMaterial({
            color: 0x45e8ff,
            transparent: true,
            opacity: 0.5,
            side: THREE.DoubleSide,
            depthWrite: false
          })
        );
        this.group.add(ring);
        this.pingRings.push({ mesh: ring, phase: i * 0.5 });
      }

      // 3. Onboard FPV Camera (ENU Z-up, looking forward along +X of shipPivot)
      this.fpvCam = new THREE.PerspectiveCamera(62, 16 / 10, 0.15, 600);
      this.fpvCam.up.set(0, 0, 1);

      this.lastUSBL = { range: 0, bearingDeg: 0, elevDeg: 0 };
      this._scanAngle = 0;
    }

    setEnabled(val) {
      this.enabled = val;
      this.group.visible = val;
    }

    /**
     * Analytical 2D/3D raycast against reefs, islands, buoys, and pipeline segments.
     * Fast enough for 60fps without stalling Three.js CPU Raycaster.
     */
    _castRay(ox, oy, oz, dx, dy, isUUV, index) {
      let best = this.maxRange;

      // Test against reefs (cylindrical/conical obstacle approximation)
      for (const r of this.env.reefs) {
        if (!isUUV && r.topZ < -0.3) continue;
        const fx = ox - r.x,
          fy = oy - r.y;
        const b = 2 * (fx * dx + fy * dy);
        const c = fx * fx + fy * fy - r.r * r.r;
        const disc = b * b - 4 * c;
        if (disc >= 0) {
          const t = (-b - Math.sqrt(disc)) * 0.5;
          if (t > 0.3 && t < best) best = t;
        }
      }

      // Resolve each escort as an oriented ellipse in the mother ship's PPI.
      if (!isUUV && this.env.escortMembers) {
        for (const m of this.env.escortMembers) {
          if (!m.i) continue;
          const b=m.boat, s=Math.sin(b.heading),c=Math.cos(b.heading);
          const ex=ox-b.east, ey=oy-b.north;
          const halfL = b.length/2, halfB = b.beam/2;
          const x=(ex*s+ey*c)/halfL, y=(ex*c-ey*s)/halfB;
          const u=(dx*s+dy*c)/halfL, v=(dx*c-dy*s)/halfB;
          const a=u*u+v*v, q=x*u+y*v, d=q*q-a*(x*x+y*y-1);
          if (d<0) continue;
          const t=(-q-Math.sqrt(d))/a;
          if(t>.3 && t<best)best=t;
        }
      }

      // Test against islands
      for (const isl of this.env.islands) {
        const x = (ox-isl.x)/isl.rx, y = (oy-isl.y)/isl.ry;
        const u = dx/isl.rx, v = dy/isl.ry;
        const a = u*u + v*v, b = x*u+y*v, disc=b*b-a*(x*x+y*y-1);
        if (disc>=0) {
          const t=(-b-Math.sqrt(disc))/a;
          if(t>.3 && t<best)best=t;
        }
      }

      // Test surface footprints with axis-aligned slabs. Under the quay the
      // individual supports have gaps, so sonar resolves the piles separately.
      const site = this.env.station;
      if (site) {
        if (!isUUV || oz > -0.3) {
          for (const { x, y, w, d } of site.footprints) {
            let t0 = 0,
              t1 = best;
            if (Math.abs(dx) < 1e-8) {
              if (Math.abs(ox - x) > w) continue;
            } else {
              const mid = (x - ox) / dx,
                half = w / Math.abs(dx);
              t0 = Math.max(t0, mid - half);
              t1 = Math.min(t1, mid + half);
            }
            if (Math.abs(dy) < 1e-8) {
              if (Math.abs(oy - y) > d) continue;
            } else {
              const mid = (y - oy) / dy,
                half = d / Math.abs(dy);
              t0 = Math.max(t0, mid - half);
              t1 = Math.min(t1, mid + half);
            }
            if (t0 > 0.3 && t0 <= t1) best = t0;
          }
        }
        for (const { x, y, r } of site.piles) {
          const fx = x - ox,
            fy = y - oy;
          const along = fx * dx + fy * dy;
          if (along < 0 || along > best + r) continue;
          const cross = fx * dy - fy * dx,
            disc = r * r - cross * cross;
          if (disc < 0) continue;
          const t = along - Math.sqrt(disc);
          if (t > 0.3 && t < best) best = t;
        }
      }
      // Test against buoys (radius 0.8m)
      for (const buoy of this.env.buoys) {
        const fx = ox - buoy.x,
          fy = oy - buoy.y;
        const b = 2 * (fx * dx + fy * dy);
        const c = fx * fx + fy * fy - (isUUV && oz < -.8 ? .08 : .8) ** 2;
        const disc = b * b - 4 * c;
        if (disc >= 0) {
          const t = (-b - Math.sqrt(disc)) * 0.5;
          if (t > 0.3 && t < best) best = t;
        }
      }

      if(index!=null)this.horizontalRanges[index]=best;
      // Intersect only the horizontal slice of the draped pipeline at sonar height.
      if (isUUV) for (const p of this.pipeSlice || []) {
        const x=p.x-ox,y=p.y-oy, along=x*dx+y*dy, cross=x*dy-y*dx;
        const disc=p.r2-cross*cross;
        if (along<=0 || disc<0) continue;
        const t=along-Math.sqrt(disc);
        if (t>.3 && t<best) best=t;
      }

      return best;
    }

    // Navigation uses these returns even if the instrument panel is hidden.
    scan(boat, isUUV) {
      const ox=boat.east, oy=boat.north, oz=isUUV?boat.z:boat.z+.65;
      const yaw=Math.PI/2-boat.heading;
      this.pipeSlice=[];
      if(isUUV) for(const p of this.env.route?.points || []) {
        const dz=oz-p.z;
        if(Math.abs(dz)<.4) this.pipeSlice.push({x:p.x,y:p.y,r2:.4**2-dz*dz+.24**2});
      }
      // Cast 180 rays around the vessel
      let hitCount = 0;
      for (let i = 0; i < this.numRays; i++) {
        const relAng = (i / this.numRays) * Math.PI * 2;
        const worldAng = yaw + relAng;
        const dx = Math.cos(worldAng);
        const dy = Math.sin(worldAng);
        const dist = this._castRay(ox, oy, oz, dx, dy, isUUV, i);
        this.ranges[i] = dist;

        if (dist < this.maxRange - 0.1) {
          const k = hitCount * 3;
          this.ptPos[k] = ox + dx * dist;
          this.ptPos[k + 1] = oy + dy * dist;
          this.ptPos[k + 2] = oz + 0.15;

          // Color gradient: close = bright red/orange, far = emerald green
          const norm = Math.min(1, dist / 24);
          this.ptCol[k] = 1.0 - norm * 0.75;
          this.ptCol[k + 1] = 0.25 + norm * 0.75;
          this.ptCol[k + 2] = 0.2 + norm * 0.45;
          hitCount++;
        }
      }
      this.ptGeo.setDrawRange(0, hitCount);
      this.ptGeo.attributes.position.needsUpdate = true;
      this.ptGeo.attributes.color.needsUpdate = true;

    }

    update(shipPivot, pose, isUUV, t, dt, surveyLength, scanned=false) {
      if (!scanned) this.scan({...pose,heading:Math.PI/2-pose.yaw},isUUV);
      if (!this.enabled) return;

      const ox = pose.east;
      const oy = pose.north;
      const oz = isUUV ? pose.z : pose.z + 0.65;
      const yaw = pose.yaw;

      // Update sweeping radar wedge
      this._scanAngle = (this._scanAngle + dt * 3.2) % (Math.PI * 2);
      this.sweepWedge.position.set(ox, oy, oz);
      this.sweepWedge.rotation.set(pose.roll, pose.pitch, yaw + this._scanAngle, 'ZYX');

      // Update USBL acoustic link & expanding pulse rings
      const uuvPos = new this.T.Vector3(ox, oy, pose.z);
      const base = this.usblBase;
      this.usblLinePos[0] = base.x;
      this.usblLinePos[1] = base.y;
      this.usblLinePos[2] = base.z;
      this.usblLinePos[3] = uuvPos.x;
      this.usblLinePos[4] = uuvPos.y;
      this.usblLinePos[5] = uuvPos.z;
      this.usblLineGeo.attributes.position.needsUpdate = true;
      this.usblLine.computeLineDistances();

      const vec = new this.T.Vector3().subVectors(uuvPos, base);
      const trueRange = vec.length();
      // Add realistic subtle acoustic jitter
      const jitter = 0.08 * Math.sin(t * 7.3) + 0.04 * Math.cos(t * 13.1);
      this.lastUSBL = {
        range: Math.max(0.1, trueRange + jitter),
        bearingDeg: ((Math.atan2(vec.x, vec.y) * 180) / Math.PI + 360) % 360,
        elevDeg: (Math.atan2(vec.z, Math.hypot(vec.x, vec.y)) * 180) / Math.PI
      };

      for (const pr of this.pingRings) {
        const p = (t * 0.45 + pr.phase) % 1.0;
        pr.mesh.position.lerpVectors(base, uuvPos, p);
        const s = 0.35 + p * 1.4;
        pr.mesh.scale.setScalar(s);
        pr.mesh.material.opacity = (1 - p) * 0.55;
        pr.mesh.lookAt(uuvPos);
      }

      // Update onboard FPV camera mounted at bow/cockpit
      const localEye = isUUV ? new this.T.Vector3(0.45, 0, 0.25) : new this.T.Vector3(0.65, 0, 0.95);
      const localLook = isUUV ? new this.T.Vector3(6.0, 0, -2.1) : new this.T.Vector3(12.0, 0, 0.2);
      // The ARMs mount was calibrated on the 2.50 m hull. Scale both points
      // to retain its viewing angle at any display scale. The ROV is separate.
      if (isUUV && surveyLength > 0) {
        localEye.multiplyScalar(surveyLength / 2.5);
        localLook.multiplyScalar(surveyLength / 2.5);
      }
      shipPivot.updateMatrixWorld();
      this.fpvCam.position.copy(localEye.applyMatrix4(shipPivot.matrixWorld));
      const worldLook = localLook.applyMatrix4(shipPivot.matrixWorld);
      this.fpvCam.lookAt(worldLook);
    }

    drawRadarPPI(canvas, pose) {
      if (!this.enabled || !canvas) return;
      const ctx = canvas.getContext('2d');
      const w = 198,
        h = 198;
      ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
      const cx = w * 0.5,
        cy = h * 0.5,
        rMax = w * 0.407;

      ctx.clearRect(0, 0, w, h);

      // Background & range rings
      ctx.fillStyle = 'rgba(5, 22, 28, 0.85)';
      ctx.beginPath();
      ctx.arc(cx, cy, rMax + 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(62, 230, 180, 0.24)';
      ctx.lineWidth = 1;
      for (const frac of [0.33, 0.66, 1.0]) {
        ctx.beginPath();
        ctx.arc(cx, cy, rMax * frac, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.save();
      ctx.translate(cx, cy);
      for (let i = 0; i < 72; i++) {
        ctx.strokeStyle = i % 9 ? '#62b5b988' : '#92efe1';
        ctx.beginPath();
        ctx.moveTo(0, -rMax);
        ctx.lineTo(0, -rMax + (i % 9 ? 3 : 6));
        ctx.stroke();
        ctx.rotate(Math.PI / 36);
      }
      ctx.font = '10px Consolas';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#92bec4';
      ctx.fillText('0°', 0, -rMax - 6);
      ctx.fillText('180°', 0, rMax + 12);
      ctx.fillText('90', rMax + 9, 3);
      ctx.fillText('270', -rMax - 10, 3);
      ctx.restore();
      ctx.strokeStyle = 'rgba(62,230,180,.24)';
      // Crosshairs
      ctx.beginPath();
      ctx.moveTo(cx - rMax, cy);
      ctx.lineTo(cx + rMax, cy);
      ctx.moveTo(cx, cy - rMax);
      ctx.lineTo(cx, cy + rMax);
      ctx.stroke();

      // Rotating sweep gradient
      const sweep = -this._scanAngle;
      const angle = sweep - Math.PI * 0.5;
      const sector = ctx.createConicGradient(angle, cx, cy);
      sector.addColorStop(0, '#43ecb75e');
      sector.addColorStop(0.17, '#43ecb700');
      sector.addColorStop(1, '#43ecb700');
      ctx.fillStyle = sector;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, rMax, angle, angle + 1.12);
      ctx.fill();
      ctx.strokeStyle = 'rgba(80, 255, 195, 0.75)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.sin(sweep) * rMax, cy - Math.cos(sweep) * rMax);
      ctx.stroke();

      // Plot LiDAR/Sonar hits in vessel-relative polar coordinates (up = bow)
      for (let i = 0; i < this.numRays; i++) {
        const d = this.ranges[i];
        if (d >= this.maxRange - 0.1) continue;
        const relAng = (i / this.numRays) * Math.PI * 2;
        const r = (d / this.maxRange) * rMax;
        // relAng = 0 is bow (+up on PPI), +CCW -> -sin for X
        const px = cx - Math.sin(relAng) * r;
        const py = cy - Math.cos(relAng) * r;
        ctx.fillStyle = d < 10 ? '#ff6b4a' : '#45ffb8';
        ctx.fillRect(px - 1.5, py - 1.5, 3, 3);
      }

      const a=this.warning;
      if(a){
        const r=rMax*Math.min(1,this.ranges[a.index]/this.maxRange);
        const color=a.urgent?'#ff7962':'#ffcd70';
        ctx.save();
        ctx.translate(cx,cy);
        ctx.rotate(a.angle);
        ctx.strokeStyle=color;
        ctx.lineWidth=3;
        ctx.beginPath();
        ctx.arc(0,0,rMax+2,-Math.PI/2-.18,-Math.PI/2+.18);
        ctx.stroke();
        ctx.lineWidth=1.5;
        ctx.beginPath();
        ctx.arc(0,-r,5.5,0,2*Math.PI);
        ctx.stroke();
        ctx.restore();
      }
      // Vessel center triangle
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(cx, cy - 5);
      ctx.lineTo(cx - 3.5, cy + 4);
      ctx.lineTo(cx + 3.5, cy + 4);
      ctx.closePath();
      ctx.fill();
    }
  }

  global.SensorSuite = SensorSuite;
})(window);
