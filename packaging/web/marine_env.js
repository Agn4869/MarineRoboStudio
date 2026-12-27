/* MarineEnvironment: Yujia-Lake / Coastal Reefs, Lighthouse, Buoys, Sandy Seabed,
 * Swaying Kelp, Subsea Pipeline, and Autonomous Obstacle-Avoidance / Pipeline-Following.
 * Coordinate convention: ENU (X = East, Y = North, Z = Up).
 */
'use strict';
(function (global) {
  function seededRandom(seed) {
    let s = seed >>> 0;
    return () => {
      s = (Math.imul(1664525, s) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function wrapAngle(a) {
    return Math.atan2(Math.sin(a), Math.cos(a));
  }

  class MarineEnvironment {
    constructor(scene, THREE) {
      this.scene = scene;
      this.T = THREE;
      this.root = new THREE.Group();
      scene.add(this.root);
      this.coast = new THREE.Group();
      this.root.add(this.coast);

      this.reefs = [
        { x: 19, y: 23, r: 3.4, topZ: 1.3 },
        { x: 37, y: -14, r: 4.0, topZ: 1.8 },
        { x: -16, y: 20, r: 3.8, topZ: 1.5 },
        { x: -1, y: 38, r: 3.2, topZ: 0.9 },
        { x: 46, y: 30, r: 4.4, topZ: 2.1 },
        { x: -33, y: -11, r: 3.5, topZ: 1.1 },
        { x: 16, y: 49, r: 3.0, topZ: 0.7 }
      ];

      this.islands = [
        { x: -44, y: 46, rx: 14, ry: 11, h: 6.5, lighthouse: true },
        { x: 54, y: -38, rx: 16, ry: 12, h: 5.5, lighthouse: false }
      ];

      this.buoyCoords = [
        { x: 8, y: -10 },
        { x: -10, y: 8 },
        { x: 30, y: -5 },
        { x: 11, y: 32 }
      ];
      this.buoys = [];
      this.textures = new Map();
      this.time = { value: 0 };
      this.lamp = { value: new THREE.Vector4(0, 0, 0, 0) };
      this.lampDir = { value: new THREE.Vector3(1, 0, 0) };
      this.benthic = new THREE.Group();
      this.root.add(this.benthic);
      this.beaconLights = [];
      this.lighthouseBeam = null;

      // Horizontal pipeline waypoints in ENU metres
      this.pipelinePoints = [
        [-28, -24],
        [-14, -14],
        [0, -6],
        [14, 2],
        [26, 12],
        [38, 8],
        [48, -6],
        [56, -22]
      ];

      // Surface patrol waypoints weaving through the reef field
      this.patrolLoop = [
        [20, -18],
        [32, 6],
        [26, 28],
        [-4, 26],
        [-26, 6],
        [-10, -20]
      ];
      // Give the two short MMG hulls room to turn around the lighthouse.
      // Keep the berth route and user-planned chart waypoints independent.
      this.lighthousePatrol = [
        [5, 21], [7, 50], [-12, 68], [-57, 71],
        [-75, 34], [-60, 0], [-20, -4], [1, -8]
      ];
      this.patrolIdx = 0;
      this.pipeIdx = 1;
      this.pipeDirection = 1;

      const path = this.pipelinePoints.map((p) => new THREE.Vector3(...p));
      // Keep long straight runs and round off bends close to the existing waypoints.
      const guides = [];
      path.forEach((p, i) => {
        if (i) guides.push(p.clone().lerp(path[i - 1], 0.23));
        guides.push(p);
        if (i + 1 < path.length) guides.push(p.clone().lerp(path[i + 1], 0.23));
      });
      this.route = new THREE.CatmullRomCurve3(guides);
      this.route.arcLengthDivisions = 640;
      this._buildSeabed();
      this._drapePipeline();
      // Local tangent frame shared by the two service cradles and the
      // low-growth maintenance strip alongside PL-01.
      const origin=this.route.getPointAt(.074), tangent=this.route.getTangentAt(.074);
      const angle=Math.atan2(tangent.y,tangent.x), c=Math.cos(angle), s=Math.sin(angle);
      this.serviceBay={origin,angle,offset:-1.75,clearance(x,y){
        const along=(x-origin.x)*c+(y-origin.y)*s;
        const across=(y-origin.y)*c-(x-origin.x)*s-this.offset;
        return Math.hypot(along-Math.max(0,Math.min(4.7,along)),across-Math.max(-3,Math.min(0,across)));
      }};
      this.shoreTasks = [];
      // The two shore buildings share one Blender export. Either building can
      // keep its procedural shell if optional near-field detail is unavailable.
      this.stationTrim = new window.CoastalGLTFLoader().loadAsync('coast/station-trim.glb?v=5')
        .then(gltf=>gltf.scene).catch(error=>{
          console.warn('Using original station cladding',error);
          return null;
        });
      this._buildIslandsAndLighthouse();
      this.shoreScans = new THREE.Group();
      this.coast.add(this.shoreScans);
      this.seaState = { value: 0.55 };
      this.shoreTasks.push(this._buildReefs());
      this.shoreReady = Promise.allSettled(this.shoreTasks);
      this._buildBuoys();
      this._buildKelp();
      this.ao.value.needsUpdate = true;
      this.viewBatches = new WeakMap();
    }

    _buildPlankton() {
      const THREE=this.T;
      const rnd = seededRandom(99),
        dust = [];
      for (let i = 0; i < 4500; i++) dust.push(30 * rnd() - 15, 30 * rnd() - 15, -rnd() * 7.5);
      const motes = new THREE.BufferGeometry();
      motes.setAttribute('position', new THREE.Float32BufferAttribute(dust, 3));
      this.plankton = new THREE.Points(
        motes,
        new THREE.PointsMaterial({
          size: 0.012,
          transparent: true,
          opacity: 0.27,
          color: 0xc4ffef,
          depthWrite: false,
          blending: THREE.AdditiveBlending
        })
      );
      this.plankton.material.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <output_fragment>',
          'diffuseColor.a*=1.-smoothstep(.12,.5,length(gl_PointCoord-.5));\n#include <output_fragment>'
        );
      };
      this.benthic.add(this.plankton);
    }

    // First fit the plan in XY, then drape it over the triangulated bottom.
    // A short symmetric filter keeps individual sand ripples out of the pipe bends.
    _drapePipeline() {
      const path = this.route.getSpacedPoints(Math.ceil(this.route.getLength() / 0.48));
      const heights = path.map((p) => this.seabedZ(p.x, p.y));
      const bed = (i) => heights[Math.max(0, Math.min(heights.length - 1, i))];
      path.forEach((p, i) => {
        p.z = 0.51 + (bed(i - 2) + 4 * bed(i - 1) + 6 * bed(i) + 4 * bed(i + 1) + bed(i + 2)) / 16;
      });
      this.route = new this.T.CatmullRomCurve3(path);
      this.route.arcLengthDivisions = 1280;
      this.route.updateArcLengths();
      for (const p of this.pipelinePoints) p[2] = this.seabedZ(p[0], p[1]) + 0.51;
    }

    // Sample in the actual direction of travel, including sway and reverse.
    // Preview the depth loop's response time (damping / stiffness), then pass a
    // setpoint to the dynamics solver. No teleporting to the sampled surface.
    terrainDepth(vehicle, clearance) {
      const { east, north, heading, u, v, mass } = vehicle;
      const sh = Math.sin(heading),
        ch = Math.cos(heading);
      const lead = (2 * 0.72 * 2.6 + 22 / (mass * 1.5)) / (2.6 * 2.6);
      const dx = (u * sh + v * ch) * lead,
        dy = (u * ch - v * sh) * lead;
      const z = this.seabedZ(east + dx, north + dy);
      return Math.max(0.5, -z - clearance);
    }

    _baseSeabed(x, y) {
      return (
        -7.5 +
        0.55 * Math.sin(x * 0.08) * Math.cos(y * 0.07) +
        0.25 * Math.sin((x + y) * 0.16) +
        0.06 * Math.sin(x * 1.45 + 0.5 * Math.sin(y * 0.4))
      );
    }

    // The physical mesh and the water shader share the same elevation samples.
    // Interpolate the two triangles in each PlaneGeometry cell for seabed props.
    seabedZ(x, y) {
      if (this.sandBed) {
        const area = this.sandBounds.value;
        if (x > area.x && x < area.z && y > area.y && y < area.w) return this.sandBed.sample(x,y);
      }
      const field = this.bedField;
      if (!field || Math.max(Math.abs(x), Math.abs(y)) >= field.half) return this._baseSeabed(x, y);
      const { half, count, z } = field,
        step = (count - 1) / (2 * half);
      const u = (x + half) * step,
        v = (half - y) * step;
      const i = Math.min(count - 2, Math.floor(u)),
        j = Math.min(count - 2, Math.floor(v)),
        a = j * count + i;
      const f = u - i,
        g = v - j;
      return f + g <= 1
        ? z[a] * (1 - f - g) + z[a + 1] * f + z[a + count] * g
        : z[a + count + 1] * (f + g - 1) + z[a + count] * (1 - f) + z[a + 1] * (1 - g);
    }

    // All coordinates are metres, positive upward. Keep the dredged port separate from the undulating survey corridor.
    _relief(x, y, base, pipeDistance) {
      const smooth = this.T.MathUtils.smoothstep,
        { sin, cos, abs, max, min, sqrt } = Math;
      const flow = sin(0.23 * x + 0.4 * sin(0.21 * y)) + cos(0.32 * y + 0.74 * sin(0.33 * x)) * 0.64;
      const grain =
        0.41 * sin(0.71 * x + 0.31 * y + cos(0.81 * y)) +
        0.27 * sin(0.44 * x - 0.91 * y) +
        0.14 * sin(1.83 * y + sin(1.76 * x));
      const ribs = sin(0.56 * x - 0.37 * y + 0.74 * flow);
      const u = x - this.islands[0].x,
        v = y - this.islands[0].y;
      const headland = sqrt(0.61 * u * u + v * v) - 11 + 0.85 * flow + 0.68 * grain;
      const cape = sqrt(0.55 * (x - 54) ** 2 + (y + 38) ** 2) - 12 + 0.83 * flow + 0.79 * grain;
      let edge = min(headland, cape);
      // Shelves trail obliquely from individual reefs instead of concentric rings.
      for (const r of this.reefs) {
        const dx = x - r.x,
          dy = y - r.y;
        if (abs(dx) > 24 || abs(dy) > 24) continue;
        const a = 0.84 * dx + 0.54 * dy,
          b = 0.84 * dy - 0.54 * dx;
        const distance = sqrt(0.64 * a * a + 1.31 * b * b) - r.r + 0.71 * flow + 0.52 * grain + 0.28 * ribs;
        edge = min(edge, distance * 1.14 + 0.74);
      }
      const shelf = 1 - smooth(edge, -1, 13 + 2.3 * flow);
      const inshore = -1.05 - 0.23 * max(0, edge) + 0.22 * ribs + 0.22 * grain;
      let surface = base + (inshore - base) * shelf;
      // A crescent below the lighthouse path and a submerged spur on its lee side.
      const beach = v + 12.6 - 0.022 * (u - 1.9) ** 2 + 0.32 * flow + 0.2 * grain;
      // Run-up scallops between the rock toes. Do not move the stair landing.
      const wash = abs(u)<11 && beach < -.55 && beach > -5
        ? smooth(-beach,.55,1.85) * (1-smooth(-beach,3.2,5)) *
          (.51*sin(.95*u+.45*flow)+.14*sin(2.64*u+.55*v)+.18*grain)
        : 0;
      const spit =
        0.58 -
        0.092 * (beach + wash) ** 2 -
        0.0035 * (u - 1.8) ** 2 -
        0.000064 * (u - 1.8) ** 4 +
        0.065 * grain +
        0.032 * ribs;
      const west = u + 16 + 0.024 * (v - 2) ** 2 + 0.39 * flow;
      const bank = -0.85 - 0.104 * west * west - 0.008 * (v - 1.5) ** 2 - 0.000021 * (v - 1.5) ** 4 + 0.13 * grain;
      surface = max(surface, spit, bank);
      // South cove. The exposed beach and its underwater continuation share
      // one grade. The offshore curvature starts below wading depth.
      if (abs(u-2)<19 && v > -37 && v < -12) {
        const across = u-2;
        const toe = v+19.85-.020*across*across+.42*grain+.31*ribs+.21*sin(1.28*across+.42*flow);
        const deep = min(0,toe+2.25);
        const fan = .087*toe - .052*deep*deep - .018*max(0,abs(across)-6.4)**2;
        const join = smooth(v,-37,-33)*(1-smooth(v,-14.25,-12))*(1-smooth(abs(across),14,19));
        surface += join*max(0,fan-surface);
      }
      // Continue the sand inland under the stair supports, behind the tide line.
      if (v > -12 && v < -5 && abs(u-2) < 5) {
        const berm = smooth(v,-12,-10.1)*(1-smooth(v,-7,-5))*(1-smooth(abs(u-2),2.8,5));
        surface += berm * max(0, .48+.07*grain-surface);
      }
      const delta = x - 50;
      const bar = y + 24 + 0.019 * delta * delta + 0.4 * flow;
      surface = max(surface, 0.36 - 0.12 * bar * bar - 0.006 * delta * delta - 0.00007 * delta ** 4 + 0.08 * grain);
      // Submerged sand waves and meandering cuts in the reef field.
      const ribbon = y - 23 - 0.36 * x - 3.3 * sin(x * 0.14) + 0.53 * flow;
      const barEast = -1.79 - 0.087 * ribbon * ribbon - 0.005 * (x - 6) ** 2 + 0.17 * grain;
      const barWest =
        -2.38 -
        0.085 * (x + 35 + 0.21 * y + 2.6 * sin(y * 0.17) + 0.47 * flow) ** 2 -
        0.005 * (y + 4) ** 2 +
        0.24 * grain;
      surface = max(surface, barEast, barWest);
      const cut = x + 10 + 0.35 * y + 2.45 * sin(0.24 * y) + 0.46 * flow;
      const channel = (1 - smooth(abs(cut), 0.45, 4.6)) * smooth(y, 3, 16) * (1 - smooth(y, 34, 48));
      surface -= channel * min(3.9, max(0, surface + 9.2)) * smooth(headland, 1.85, 6.8);
      // Preserve access to the finger piers, anchor blocks and wind foundation.
      const port = max(abs(x - 13) - 17, abs(y + 38) - 17);
      const power = min(max(abs(x + 44) - 13, abs(y + 56) - 10), sqrt((x - 11) ** 2 + (y + 78) ** 2) - 4);
      const protection = smooth(min(port, power), 0, 7);
      // Broad crests crossed obliquely by the inspection line. Fade into adjacent shoals.
      const ridge =
        1.94 * sin(0.151 * (x + 26) + 0.021 * (y + 21)) +
        0.49 * sin(0.241 * (x + 25) - 0.055 * (y + 22)) +
        0.3 * cos(0.36 * y + 0.17 * x);
      const corridor = 1 - smooth(pipeDistance, 3.5, 10.5);
      const rim = 1 - smooth(max(abs(x), abs(y)), 84, 96);
      const relief = base + ((surface - base) * (1 - corridor) + ridge * corridor) * protection * rim;
      const sand =
        1 -
        smooth(
          min(abs(beach) + 0.036 * u * u, abs(bar) + 0.035 * delta * delta, abs(ribbon) + 0.012 * (x - 6) ** 2),
          2.4,
          7.5
        );
      const reef =
        smooth(0.39 * flow + 0.47 * ribs + grain, 0.05, 1.14) * (1 - 0.92 * sand) * smooth(relief, -7, -2.8);
      return { relief, reef, sand };
    }

    _texture(file, repeat = 1, srgb = true) {
      const T = this.T,
        key = file + ':' + repeat;
      if (!this.textures.has(key)) {
        const url = file.startsWith('coast/') ? file : '../../ASV_project/gazebo/scans/' + file;
        // Materials already hold this texture by the time a slow request
        // fails. Repair it in place, sharing the recovery across all meshes.
        const tex = new T.Texture();
        const load = (attempt) => {
          const source = attempt ? url + '?retry=' + attempt : url;
          new T.ImageLoader().load(source, (image) => {
            tex.image = image;
            tex.needsUpdate = true;
          }, undefined, () => {
            if (attempt < 2) {
              setTimeout(() => load(attempt + 1), 650 * 3 ** attempt + Math.random() * 350);
            } else {
              console.warn('Unable to load coastal texture', file);
            }
          });
        };
        load(0);
        tex.encoding = srgb ? T.sRGBEncoding : T.LinearEncoding;
        tex.wrapS = tex.wrapT = T.RepeatWrapping;
        tex.repeat.set(repeat, repeat);
        tex.anisotropy = 4;
        this.textures.set(key, tex);
      }
      return this.textures.get(key);
    }

    // One shared set of world-space light ripples for the bottom, pipe, plants and vehicles.
    submerged(mat, sway = false, tidal = false) {
      mat.customProgramCacheKey = () => 'waterColumn' + sway + tidal;
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.seaTime = this.time;
        shader.uniforms.lamp = this.lamp;
        shader.uniforms.lampDir = this.lampDir;
        shader.uniforms.bedOcclusion = this.ao;
        shader.uniforms.bedMap = this.bathymetry;
        shader.uniforms.bedScale = this.bedUV;
        if (tidal) Object.assign(shader.uniforms, this.waveUniforms);
        shader.vertexShader =
          (tidal ? 'uniform vec4 uWaveData1[6],uWaveData2[6]; varying float aboveTide;\n' : '') +
          'varying vec3 waterPos; uniform float seaTime;\n' +
          shader.vertexShader.replace(
            '#include <project_vertex>',
            `
            vec4 wp = vec4(transformed,1.);
            #ifdef USE_INSTANCING
              wp = instanceMatrix * wp;
            #endif
            waterPos = (modelMatrix * wp).xyz;
            ${
              tidal
                ? `
              aboveTide=waterPos.z;
              for(int i=0;i<6;i++){
                vec4 d1=uWaveData1[i], d2=uWaveData2[i];
                aboveTide-=d1.z*sin(d1.w*dot(d1.xy,waterPos.xy)-d2.x*seaTime+d2.z);
              }`
                : ''
            }
            ${
              sway
                ? `transformed.xy += uv.y*uv.y*vec2(
              .32*sin(1.4*seaTime + waterPos.y*.8 + waterPos.z*1.9),
              .14*cos(seaTime + waterPos.x + waterPos.z*1.4));`
                : ''
            }
            #include <project_vertex>
          `
          );
        shader.fragmentShader =
          (tidal ? 'varying float aboveTide;\n' : '') +
          `
          varying vec3 waterPos;
          uniform float seaTime;
          uniform vec4 lamp;
          uniform vec3 lampDir;
          uniform sampler2D bedOcclusion, bedMap;
          uniform float bedScale;
        ` +
          shader.fragmentShader.replace(
            '#include <output_fragment>',
            `
          ${
            tidal === true // Rock weathering. 'waterline' only needs the wave height.
              ? `
            float grain = dot(diffuseColor.rgb,vec3(.21,.72,.07));
            float moisture = 1.-smoothstep(.04,.38,aboveTide+.29*(grain-.16));
            float algae = (1.-smoothstep(.09,.43,abs(waterPos.z-.14)))*smoothstep(.05,.28,grain);
            outgoingLight *= mix(vec3(1.),vec3(.49,.57,.61),moisture);
            outgoingLight *= mix(vec3(1.),vec3(.57,.77,.42),algae*.84);
            outgoingLight += reflectedLight.directSpecular*moisture*.56;
            // The upper splash zone is dotted with ochre and pale lichens.
            vec3 qlichen=waterPos*vec3(5.1,5.4,10.2);
            float spores=sin(qlichen.x+qlichen.z)+sin(qlichen.y*1.9)+.48*cos(dot(qlichen,vec3(3.1,-2.3,1.7)));
            float lichenMask=smoothstep(1.55,2.32,spores+.43*sin(26.*grain)+.16*cos(89.*grain));
            outgoingLight*=mix(vec3(1.),vec3(1.55,1.23,.76),lichenMask*smoothstep(.38,1.21,waterPos.z));
          `
              : ''
          }
          if(waterPos.z < 0.) {
            vec3 dryLight = outgoingLight;
            vec2 q = waterPos.xy + waterPos.z * vec2(.36,-.27);
            float t = seaTime*.68;
            vec3 c = vec3(q*1.63,t*.74);
            mat3 warp = mat3(-2.,-1.,2., 3.,-2.,1., 1.,2.,2.);
            vec3 a = c*warp*.56;
            vec3 b = a*warp*.41;
            vec3 d = b*warp*.37;
            a=.5-fract(a); b=.5-fract(b); d=.5-fract(d);
            float net2 = min(dot(a,a),min(dot(b,b),dot(d,d)));
            float spark2 = min(1.,net2*2.6896);
            float glints = spark2*spark2*sqrt(spark2);
            float shade = texture2D(bedOcclusion,waterPos.xy/192.+.5).r;
            float ground=texture2D(bedMap,.5+waterPos.xy*vec2(1.,-1.)*bedScale).r*14.-12.;
            outgoingLight *= mix(shade,1.,smoothstep(.04,.48,waterPos.z-ground));
            float depth = smoothstep(0.,3.,-waterPos.z);
            vec3 offset = waterPos - lamp.xyz;
            float spot = smoothstep(.68,.97,dot(normalize(offset),lampDir));
            float light = lamp.w * spot / (1.+dot(offset,offset)*.15);
            vec3 filterColor = mix(vec3(.26,.67,.79),vec3(2.35,2.15,1.85),light);
            outgoingLight *= mix(vec3(.58,.82,.91),filterColor,depth)*( .88+glints*1.15 );
            outgoingLight += vec3(.001,.013,.019)*depth;
            vec2 shaft=waterPos.xy+vec2(-.6,.25)*waterPos.z;
            float ray=sin(shaft.x*.9+sin(shaft.y*.44+t*.35))+sin(shaft.x*1.62+shaft.y*.27+t*.26);
            ray = max(0.,.5*ray);
            outgoingLight += vec3(.009,.043,.036)*ray*ray*ray*depth;
            outgoingLight = mix(dryLight, outgoingLight, smoothstep(.0,.27,-waterPos.z));

          }
          #include <output_fragment>
        `
          );
      };
      return mat;
    }

    _shadow(x, y, rx, ry, strength, angle = 0) {
      const ctx = this.shadowCanvas;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.scale(rx, ry);
      ctx.fillStyle = this.shadowGradient;
      ctx.globalAlpha = strength;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    }

    _buildSeabed() {
      const T = this.T;
      const c = document.createElement('canvas');
      c.width = c.height = 2048;
      const ctx = (this.shadowCanvas = c.getContext('2d'));
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.setTransform(c.width / 192, 0, 0, -c.height / 192, c.width / 2, c.height / 2);
      this.shadowGradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      this.shadowGradient.addColorStop(0, '#000');
      this.shadowGradient.addColorStop(1, 'rgba(0,0,0,0)');
      this.ao = { value: new T.CanvasTexture(c) };

      const half = 96,
        count = 481;
      const geo = new T.PlaneGeometry(2 * half, 2 * half, count - 1, count - 1);
      const pos = geo.attributes.position,
        z = new Float32Array(pos.count);
      const pixels = new Uint8Array(pos.count * 4),
        sedimentColors = [];
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i),
          y = pos.getY(i),
          d = this._clearance(x, y);
        const { relief, reef, sand } = this._relief(x, y, this._baseSeabed(x, y), d);
        const sediment = (0.07 + 0.27 * Math.max(0, Math.sin(x * 0.37 + y * 0.24 + 0.5))) * Math.exp(-d * d * 0.75);
        const h = (z[i] = relief + sediment);
        pos.setZ(i, h);
        // Top row is north. Store depth in R (-12..+2 m elevation), reef/sand mix in GB.
        const exact = T.MathUtils.clamp((h + 12) / 14, 0, 1) * 255;
        pixels[4 * i] = Math.round(exact);
        pixels[4 * i + 1] = Math.round(reef * 255);
        pixels[4 * i + 2] = Math.round(sand * 255);
        // Keep R exactly as sampled by existing materials. A stores the
        // rounding remainder for millimetre-smooth waterline gradients.
        pixels[4 * i + 3] = Math.round((exact - pixels[4 * i] + 0.5) * 255);
        const shoal = T.MathUtils.smoothstep(h, -5, 0);
        const lum = (1 + shoal * (0.36 + 0.43 * sand)) * (1 - 0.65 * reef);
        sedimentColors.push(lum, lum * (1 - 0.044 * shoal + 0.13 * reef), lum * (1 - 0.18 * shoal));
      }
      this.bedField = { half, count, z };
      const atlas = new T.DataTexture(pixels, count, count, T.RGBAFormat);
      atlas.magFilter = atlas.minFilter = T.LinearFilter;
      atlas.needsUpdate = true;
      this.bathymetry = { value: atlas };
      this.bedUV = { value: (count - 1) / (2 * half * count) };
      geo.setAttribute('color', new T.Float32BufferAttribute(sedimentColors, 3));
      geo.computeVertexNormals();

      const bottom = this.submerged(
        new T.MeshPhongMaterial({
          vertexColors: true,
          map: this._texture('coast_sand_01_Diffuse.jpg', 29),
          normalMap: this._texture('coast_sand_01_nor_gl.jpg', 29, false),
          normalScale: new T.Vector2(1.35, 1.35),
          shininess: 5,
          specular: 0x101412
        })
      );
      // Wet sand between successive run-ups stays darker than the dry ridge.
      this.sandBounds = { value:new T.Vector4(0,0,0,0) };
      const shadeBed = bottom.onBeforeCompile;
      bottom.customProgramCacheKey = () => 'sandyBeach';
      bottom.onBeforeCompile = (shader) => {
        shadeBed(shader);
        global.CoastalReefs?.illuminate(shader,this,true);
        shader.uniforms.sandBounds=this.sandBounds;
        shader.fragmentShader='uniform vec4 sandBounds;\n'+shader.fragmentShader;
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <output_fragment>',
          `
          if(all(greaterThan(waterPos.xy,sandBounds.xy)) && all(lessThan(waterPos.xy,sandBounds.zw))) discard;
          float beach=smoothstep(-.43,.12,waterPos.z);
          float wetSand=1.-smoothstep(-.12,.32,waterPos.z+.047*sin(waterPos.x*4.+sin(waterPos.y*7.)));
          vec2 beachXY = waterPos.xy-vec2(-42.,33.);
          if (beach > 0. && dot(beachXY,beachXY)<121.) {
            float contact = texture2D(bedOcclusion, waterPos.xy/192.+.5).r;
            outgoingLight *= mix(1.,contact,smoothstep(-.28,.0,waterPos.z));
          }
          outgoingLight=mix(outgoingLight,outgoingLight*vec3(1.11,1.06,.975)*(1.-.38*wetSand),beach);
          #include <output_fragment>
        `
        );
      };
      // The surface pass only needs the broad seabed contours. Reuse vertex
      // colours and heights, reducing the index grid with no extra texture.
      const surface = new T.BufferGeometry();
      for (const [name, attribute] of Object.entries(geo.attributes)) surface.setAttribute(name, attribute);
      const coarse = [];
      for (let j = 0; j < count - 1; j += 4)
        for (let i = 0; i < count - 1; i += 4) {
          const a = j * count + i,
            b = a + 4 * count;
          coarse.push(a, b, a + 4, b, b + 4, a + 4);
        }
      surface.setIndex(coarse);
      this.bottomMesh = new T.Mesh(geo, bottom);
      // Shade the normal-mapped sand after the hull, pipe and blades have
      // populated the opaque depth buffer. The transparent ocean still follows.
      this.bottomMesh.renderOrder = 5;
      this.bottomMaterial = bottom;
      const sand = new T.MeshLambertMaterial({ vertexColors: true, map: bottom.map, color: 0xb6d7d8 });
      sand.onBeforeCompile = (shader) => {
        shader.uniforms.occlusion = this.ao;
        shader.vertexShader =
          'varying vec3 groundPos;\n' +
          shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n groundPos=position;');
        shader.fragmentShader =
          'varying vec3 groundPos; uniform sampler2D occlusion;\n' +
          shader.fragmentShader.replace(
            '#include <output_fragment>',
            `
            float h=smoothstep(.0,4.,-groundPos.z);
            outgoingLight*=mix(vec3(1.32,1.06,.98),vec3(.32,.72,.82),h)*texture2D(occlusion,groundPos.xy/192.+.5).r;
            #include <output_fragment>
        `
          );
      };
      this.sandPreview = sand;
      this.bottomFull = geo;
      this.bottomLow = surface;
      this.benthic.add(this.bottomMesh);

      const rnd = seededRandom(431);
      const gravel = this.submerged(
        new T.MeshPhongMaterial({
          map: this._texture('coast_sand_rocks_02_Diffuse.jpg'),
          normalMap: this._texture('coast_sand_rocks_02_nor_gl.jpg', 1, false),
          shininess: 6,
          flatShading: false
        })
      );
      const stones = new T.InstancedMesh(new T.IcosahedronGeometry(1, 1), gravel, 2850);
      const o = new T.Object3D();
      let n = 0;
      for (let k = 0; k < 190; k++) {
        const [cx, cy] = this._patch(k, rnd);
        const size = 0.1 + rnd() * 0.94;
        for (let j = 0; j < 15; j++) {
          const x = cx + (rnd() - 0.5) * 4,
            y = cy + (rnd() - 0.5) * 4;
          let s = j === 0 ? size : 0.045 + size * rnd() ** 4 * 0.49;
          if (this._clearance(x, y) < s * 1.5 + 0.54) s *= 0.085;
          const floor = this.seabedZ(x, y);
          if (floor > -1.55) s *= 0.24;
          o.position.set(x, y, floor - s * 0.06);
          o.scale.set(s * 1.28, s * 0.91, s * (0.32 + rnd() * 0.48));
          o.rotation.set(rnd() * 0.35, rnd() * 0.2, rnd() * 6.28);
          o.updateMatrix();
          stones.setMatrixAt(n, o.matrix);
          stones.setColorAt(n++, new T.Color().setHSL(0.11 + rnd() * 0.09, 0.12, 0.25 + rnd() * 0.55));
          this._shadow(x, y, s * 2.4, s * 1.65, 0.93, o.rotation.z);
        }
      }
      this.gravel = stones;
      this.stoneFull = stones.geometry;
      this.stoneLow = new T.IcosahedronGeometry(1, 0);
      this.benthic.add(stones);

      // The ARMs camera sees a small fraction of the 192 m bathymetry.
      // Reuse the exact full-resolution vertices for both sensors and the
      // main viewport. Only the underwater index list changes, in 12 m tiles.
      const localFloor = new T.BufferGeometry();
      for (const [name, attr] of Object.entries(geo.attributes)) localFloor.setAttribute(name, attr);
      const subset = new T.BufferAttribute(new Uint32Array(geo.index.count), 1).setUsage(T.DynamicDrawUsage);
      localFloor.setIndex(subset);
      localFloor.boundingSphere = new T.Sphere(new T.Vector3(0, 0, -7), 150);
      const eye = new T.Vector3(Infinity, 0, 0), forward = new T.Vector3(), dir = new T.Vector3();
      const frustum = new T.Frustum(), vp = new T.Matrix4(), tile = new T.Sphere(new T.Vector3(), 17);
      // Buffer the gravel frustum for the 1.5 m travel and angular
      // threshold between updates. All stones visible to the eye are retained.
      const stoneBound = new T.Sphere();
      const shortGravel = new T.InstancedMesh(stones.geometry, gravel, stones.count);
      shortGravel.instanceMatrix.setUsage(T.DynamicDrawUsage);
      shortGravel.instanceColor = stones.instanceColor.clone().setUsage(T.DynamicDrawUsage);
      shortGravel.frustumCulled = false;
      this.benthic.add(shortGravel);
      this.shortGravel = shortGravel;
      this.localFloor = localFloor;
      let lastProjection = 0, lastFov = 0, lastZoom = 0, lastShift = 0;
      const liveTiles = new Uint8Array(256);
      this._selectFloorPatch = (camera) => {
        const p = camera.position;
        camera.getWorldDirection(dir);
        // Refresh immediately when crossing the surface or changing projection.
        if (p.distanceToSquared(eye) < 2.25 && dir.dot(forward) > .999 &&
            (p.z < 0) === (eye.z < 0) && camera.aspect === lastProjection && camera.fov === lastFov &&
            camera.zoom === lastZoom && camera.projectionMatrix.elements[8] === lastShift) return;
        lastZoom = camera.zoom;
        lastShift = camera.projectionMatrix.elements[8];
        lastProjection = camera.aspect;
        lastFov = camera.fov;
        eye.copy(p);
        forward.copy(dir);
        frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
        const under = p.z < 0;
        // Omit tiles behind the camera in both passes. At the surface, keep
        // a wider margin for fast panning and only discard beyond the last
        // transparent water fragment. Reuse the GPU index buffer until the
        // set of visible tiles changes. Physics always samples the full DEM.
        tile.radius=under ? 17 : 21;
        let changed=false;
        for(let row=0;row<16;row++){
          for(let col=0;col<16;col++){
            tile.center.set(12*col-90,90-12*row,-7);
            const visible=Number(tile.center.distanceToSquared(p)<=(under ? 62*62 : 108*108) &&
              frustum.intersectsSphere(tile));
            const i=row*16+col;
            if(liveTiles[i]!==visible){liveTiles[i]=visible;changed=true;}
          }
        }
        if(changed || localFloor.drawRange.count===Infinity){
          const source=geo.index.array, stride=6*(count-1);
          let size=0;
          for(let row=0;row<16;row++){
            for(let col=0;col<16;){
              if(!liveTiles[row*16+col]){col++;continue;}
              const start=col;
              while(col<16 && liveTiles[row*16+col])col++;
              const width=(col-start)*180;
              for(let j=0;j<30;j++){
                const first=(row*30+j)*stride+start*180;
                subset.array.set(source.subarray(first,first+width),size);
                size+=width;
              }
            }
          }
          localFloor.setDrawRange(0,size);
          if(size){subset.updateRange.count=size;subset.needsUpdate=true;}
        }
        // Surface transmission falls to zero at a grazing view or at 83 m.
        // Pad the cutoff for camera movement, waves and the height of the stones.
        const reach = under ? 43 : Math.min(88, 7 * p.z + 32);
        // 1.4 m boulder + 1.5 m translation + angular sweep at the cutoff.
        stoneBound.radius = under ? 5.2 : 7.5;
        let live = 0;
        const matrices = stones.instanceMatrix.array, colours = stones.instanceColor.array;
        for (let i = 0; i < stones.count; i++) {
          const off = i * 16;
          const dx = matrices[off+12]-p.x, dy = matrices[off+13]-p.y;
          if (dx*dx + dy*dy > reach*reach) continue;
          stoneBound.center.fromArray(matrices, off + 12);
          if (!frustum.intersectsSphere(stoneBound)) continue;
          shortGravel.instanceMatrix.array.set(matrices.subarray(off,off+16),live*16);
          shortGravel.instanceColor.array.set(colours.subarray(i*3,i*3+3),live*3);
          live++;
        }
        shortGravel.count = live;
        if (live) {
          shortGravel.instanceMatrix.updateRange.count = live * 16;
          shortGravel.instanceColor.updateRange.count = live * 3;
          shortGravel.instanceMatrix.needsUpdate = shortGravel.instanceColor.needsUpdate = true;
        }
      };
    }

    _patch(k, rnd) {
      if (k % 3 === 0) return [(rnd() - 0.5) * 105, (rnd() - 0.5) * 86];
      const p = this.route.getPointAt(rnd());
      return [p.x + (rnd() - 0.5) * 19, p.y + (rnd() - 0.5) * 19];
    }

    _clearance(x, y) {
      let best = 1e6;
      for (let i = 1; i < this.pipelinePoints.length; i++) {
        const [ax, ay] = this.pipelinePoints[i - 1],
          [bx, by] = this.pipelinePoints[i];
        const dx = bx - ax,
          dy = by - ay;
        const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
        best = Math.min(best, (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2);
      }
      return Math.sqrt(best);
    }

    // Polar LOD, inspired by IanCadle/Ultra-Water's OceanSurface. Rings
    // share vertices, doubling angular resolution only as the radius grows.
    // The narrow centre and the horizon skirt are part of one indexed draw.
    waterGrid(sectors) {
      const T = this.T, xy = [0, 0, 0], footprint = [0];
      const slices = Array.from({ length: sectors / 8 }, () => []);
      let start = 0, n = 1, radius = 0;
      const angle = 2 * Math.PI / sectors;
      const pitch = 0.21 * (160 / sectors);
      while (radius < 2650) {
        const step = Math.max(pitch, radius * angle) *
          (1 + 1.6 * T.MathUtils.smoothstep(radius, 52, 135) + 5.4 * T.MathUtils.smoothstep(radius, 150, 320));
        radius = Math.min(2650, radius + step);
        const base = xy.length / 3;
        let count = sectors / 8;
        while (count < sectors && radius * 2 * Math.PI > pitch * count) count *= 2;
        for (let a = 0; a < count; a++) {
          const phi = a * 2 * Math.PI / count;
          xy.push(radius * Math.cos(phi), radius * Math.sin(phi), 0);
          footprint.push(Math.max(step, radius * angle));
        }
        if (!start) {
          for (let a = 0; a < count; a++) slices[a].push(0, base + a, base + (a + 1) % count);
        } else {
          for (let a = 0; a < n; a++) {
            const idx = slices[Math.floor(a * slices.length / n)];
            const i = start + a, j = start + (a + 1) % n;
            const u = base + a * (count / n), v = base + ((a + 1) * (count / n)) % count;
            if (count === n) idx.push(i, u, v, i, v, j);
            else idx.push(i, u, u + 1, i, u + 1, j, j, u + 1, v);
          }
        }
        start = base;
        n = count;
      }
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(xy, 3));
      geo.setAttribute('footprint', new T.Float32BufferAttribute(footprint, 1));
      // Transparent crests composite from the horizon inwards. Writing
      // depth here would clip the independently animated wake ribbons.
      const indices = new Uint16Array(slices.length * slices[0].length);
      let k = 0;
      for (const slice of slices) {
        for (let i = slice.length - 3; i >= 0; i -= 3) {
          indices[k++] = slice[i];
          indices[k++] = slice[i + 1];
          indices[k++] = slice[i + 2];
        }
      }
      geo.setIndex(new T.BufferAttribute(indices, 1));
      geo.userData.slices = slices.length;
      geo.computeBoundingSphere();
      return geo;
    }

    // Enclose the complete frustum (including an off-centre HUD or CAM-01)
    // in a cone. Its XY projection bounds all possible water bearings.
    // Integer-sector rotations put the same vertices at the same locations.
    frameWater(mesh, camera, grid) {
      const p = camera.projectionMatrix.elements, m = camera.matrixWorld.elements;
      const x = (1 + Math.abs(p[8])) / p[0], y = (1 + Math.abs(p[9])) / p[5];
      const sin2 = (x * x + y * y) / (1 + x * x + y * y);
      const horizontal2 = m[8] * m[8] + m[9] * m[9];
      const n = grid.userData.slices, step = 2 * Math.PI / n;
      let first = 0, count = n;
      if (horizontal2 > sin2) {
        const bearing = Math.atan2(-m[9], -m[8]);
        const half = Math.asin(Math.sqrt(sin2 / horizontal2)) + 0.001;
        first = Math.floor((bearing - half) / step);
        count = Math.ceil((bearing + half) / step) - first;
      }
      grid.setDrawRange(0, count * (grid.index.count / n));
      mesh.geometry = grid;
      mesh.rotation.z = first * step;
      mesh.position.set(camera.position.x, camera.position.y, 0);
    }

    // Keep all six near-field elevations in phase with WaveField.sample3D.
    // Fade sub-grid wavelengths before the mobile grid can alias them.
    static get seaVertex() {
      return `
      uniform float seconds,seaState;
      uniform vec4 uWaveData1[6],uWaveData2[6];
      attribute float footprint;
      varying vec3 location;
      varying vec2 waveSlope;
      varying float ridge;
      void main(){
        vec2 p=(modelMatrix*vec4(position,1.)).xy;
        float r=length(position.xy);
        float strength=1.-smoothstep(145.,290.,r);
        float z=0.,curve=0.;
        vec2 slope=vec2(0.);
        if(strength>0. && seaState>0.){
          for(int i=0;i<6;i++){
            vec4 w=uWaveData1[i],f=uWaveData2[i];
            float band=1.-smoothstep(.86,2.8,footprint*w.w);
            float amp=w.z*strength*mix(1.,band,smoothstep(13.,35.,r));
            float theta=w.w*dot(w.xy,p)-f.x*seconds+f.z;
            float height=amp*sin(theta);
            z+=height;
            curve+=height*w.w*w.w;
            slope+=(amp*w.w*cos(theta))*w.xy;
          }
        }
        waveSlope=slope;
        ridge=smoothstep(.018,.39,z/max(.14,seaState))*smoothstep(.018,.38,seaState)
          *(.32+.68*smoothstep(.002,.046,curve));
        location=vec3(p,z);
        gl_Position=projectionMatrix*viewMatrix*vec4(location,1.);
      }`;
    }

    // Optical waves never feed back into the motion integrator. Refraction and
    // swash share the same quantized bed as the bottom, with a sub-texel residual.
    static get seaOptics() {
      return `
      uniform sampler2D bathymetry;
      uniform float bedUV;
      uniform float waterExtinction;
      float bedHeight(vec4 b) {return b.r*14.-12.+(b.a-.5)*(14./255.);}
      vec3 capillaryNormal(vec2 swell, vec2 a, vec2 b, vec2 c, float rough, float d){
        float nearBand=1.-smoothstep(5.,33.,d);
        float middleBand=1.-smoothstep(18.,72.,d);
        float farBand=1.-smoothstep(31.,148.,d);
        vec2 fine=.183*b*middleBand+.164*c*nearBand;
        vec2 ripples=.255*a*farBand+fine*(1.16-.20*dot(fine,fine));
        return normalize(vec3(-swell*(1.-.86*smoothstep(62.,186.,d))-ripples*rough,1.));
      }
      vec3 scatterCrest(vec3 viewDir,vec3 n,vec2 slope,float ridge,float rangeM){
        float sunThrough=clamp(dot(viewDir,-sunlight),0.,1.);
        float wrap=clamp(.47+3.8*dot(sunlight.xy,slope),0.,1.);
        float rim=1.-clamp(dot(viewDir,n),0.,1.);
        float transmission=(.14+wrap*wrap*(.47+.57*rim)+sunThrough*sunThrough*(1.+2.1*rim));
        vec3 tint=mix(vec3(.009,.182,.136),vec3(.017,.136,.145),air.x);
        return tint*ridge*transmission*(1.-smoothstep(32.,103.,rangeM))*(1.-.57*dusk);
      }
      // A depth integral of 1/sqrt(g*h) along a beach slope gives the
      // shorter intervals between fronts in the last 1.8 m of water.
      vec3 beachFront(vec2 at, float bed, float depth, float t, vec2 noise, float d){
        vec2 dp=vec2(.56*bedUV,0.);
        vec2 grad=vec2(bedHeight(texture2D(bathymetry,at+dp))-bed,
                       bedHeight(texture2D(bathymetry,at-dp.yx))-bed);
        vec2 inward=grad*inversesqrt(max(.0005,dot(grad,grad)));
        float travel=1.65*sqrt(max(.012,-bed));
        float band=(1.-smoothstep(.33,1.8,depth))*(1.-smoothstep(32.,73.,d));
        float phase=(travel+t)*4.05+noise.x*.83;
        float second=(travel+t*.92)*6.43+noise.y*1.1;
        float roll=.74*cos(phase)+.26*cos(second);
        float lip=smoothstep(.03,.91,.72*sin(phase)+.28*sin(second)+noise.y*.7);
        return vec3(inward*roll*band,lip*band);
      }
      // Look from water (n=1.333) into air. The critical cone is softened
      // by variation of the actual normals over one pixel. Outside it the
      // reflected direction samples the deep water rather than the sky.
      vec3 waterCeiling(vec3 eye,vec3 n,float d,float chop){
        vec3 normal=faceforward(n,-eye,n);
        float c=clamp(dot(normal,eye),0.,1.);
        float discriminant=1.-1.777*(1.-c*c);
        float spread=clamp(.019+.067*chop+fwidth(discriminant)*.44,.02,.29);
        float windowMask=smoothstep(-spread,spread,discriminant);
        vec3 bounced=reflect(-eye,normal);
        vec3 internal=mix(waterFog*vec3(.52,.76,.83),vec3(.023,.27,.31),.5+.5*bounced.z);
        vec3 ceiling=internal;
        if(windowMask>0.){
          vec3 through=normalize(1.333*(-eye+c*normal)-normal*sqrt(max(.00001,discriminant)));
          float mu=clamp(dot(through,sunlight),0.,1.);
          vec3 light=skyColor(through)*vec3(.48,.91,.96)+vec3(.0,.092,.102);
          light+=vec3(.73,.89,.79)*(pow(mu,56.)*.48+pow(mu,386.)*.89)*(1.-air.x*.87);
          ceiling=mix(internal,light,windowMask*(.66+.32*sqrt(max(0.,discriminant))));
        }
        float path=waterExtinction*d;
        return mix(ceiling,waterFog,1.-exp(-path*path));
      }`;
    }


    _buildKelp() {
      const T = this.T,
        rnd = seededRandom(227);
      // Curled, ridged blades modelled as ribbons. Share one draw call per patch of seabed.
      const mat = this.submerged(
        new T.MeshPhongMaterial({
          vertexColors: true,
          side: T.DoubleSide,
          shininess: 17,
          specular: 0x334229
        }),
        true
      );
      const patches = new Map();
      for (let k = 0; k < 218; k++) {
        const [cx, cy] = this._patch(k, rnd);
        const tall = k % 4 === 0;
        const h = tall ? 1.45 + 3.65 * rnd() : 0.2 + 1.15 * rnd();
        for (let j = 0; j < 4; j++) {
          const x = cx + (rnd() - 0.5) * 2.6,
            y = cy + (rnd() - 0.5) * 2.6;
          if (this._clearance(x, y) < 1.3) continue;
          const z = this.seabedZ(x, y) - 0.1;
          if (z > -0.96) continue;
          const id = Math.floor(x / 16) + ',' + Math.floor(y / 16);
          if (!patches.has(id)) patches.set(id, { pos: [], uv: [], col: [], idx: [] });
          const { pos, uv, col, idx } = patches.get(id);
          // Preserve the original random stream and trim kelp only on the outcrops.
          const growth = (0.065 + 0.935 * T.MathUtils.smoothstep(this.serviceBay.clearance(x,y),1.05,2)) *
            (global.CoastalReefs?.growth(x,y) ?? 1);
          const tone = 0.14 + rnd() * 0.12;
          this._shadow(x, y, 0.5 + growth*h * 0.18, 0.48 + growth*h * 0.16, 0.76*growth);
          for (let f = 0; f < 6; f++) {
            const ang = rnd() * 6.28,
              len = growth * Math.min(-z - 0.54, h * (0.45 + rnd() * 0.65));
            const w = 0.035 + Math.min(growth*h, 2) * 0.065 * rnd();
            const lean = (0.13 + rnd() * 0.43) * Math.min(len, 1.6);
            const steps = tall ? 12 : 6;
            const tip = new T.Color().setHSL(tone, 0.54, 0.19 + rnd() * 0.29);
            for (let i = 0; i <= steps; i++) {
              const t = i / steps,
                a = ang + t * 2.2,
                arc = lean * (t + t * t * 0.55);
              const width =
                w * (0.09 + 0.91 * Math.sin(Math.PI * Math.pow(t, 0.76))) * (0.84 + 0.16 * Math.cos(29 * t));
              const X = x + arc * Math.cos(ang) + 0.17 * t * len,
                Y = y + arc * Math.sin(ang);
              for (let u = -1; u <= 1; u++) {
                const v = pos.length / 3;
                pos.push(
                  X + Math.cos(a) * u * width,
                  Y + Math.sin(a) * u * width + Math.sin(t * 11 + ang) * width,
                  z + len * t + Math.abs(u) * width * 0.38 * Math.sin(ang + 19 * t)
                );
                uv.push((u + 1) * 0.5, t * Math.min(1, len * 0.5));
                const light = (0.16 + 0.84 * t) * (u === 0 ? 1.25 : 0.88);
                col.push(tip.r * light, tip.g * light, tip.b * light);
                if (i && u > -1) idx.push(v - 4, v - 3, v, v - 4, v, v - 1);
              }
            }
          }
        }
      }
      this.canopyPatches = [];
      global.MarineWildlife?.appendCanopy(this, patches);
      for (const { pos, uv, col, idx, baseCount } of patches.values()) {
        const geo = new T.BufferGeometry();
        geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
        geo.setAttribute('color', new T.Float32BufferAttribute(col, 3));
        geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
        geo.setIndex(idx);
        geo.computeVertexNormals();
        if (baseCount < idx.length) this.canopyPatches.push({ geometry: geo, baseCount });
        this.benthic.add(new T.Mesh(geo, mat));
      }
    }

    // The scan is an open, seaward-facing skin. Continue its surface around
    // the crest and into the bank. The copied face reuses the photographed UVs.
    _closeCliff(stream, faces) {
      const count = stream.length / 8;
      const ids = new Uint16Array(count), positions = new Map(), boundary = new Set();
      // Weld by position only while finding the contour. A UV chart seam
      // is not a physical edge and must not make grooves in the back.
      for (let i = 0; i < count; i++) {
        const k = i*8, key = stream[k] + ',' + stream[k+1] + ',' + stream[k+2];
        if (!positions.has(key)) positions.set(key, i);
        ids[i] = positions.get(key);
      }
      for (let k = 0; k < faces.length; k+=3) {
        for (let j = 0; j < 3; j++) {
          const a = ids[faces[k+j]], b = ids[faces[k+(j+1)%3]];
          const edge = Math.min(a,b)*count + Math.max(a,b);
          if (!boundary.delete(edge)) boundary.add(edge);
        }
      }
      const rim = Array.from(boundary, e => (e%count)*8);
      for (const e of boundary) rim.push(Math.floor(e/count)*8);
      const outline = [...new Set(rim)];
      const both = new Float32Array(stream.length*2);
      both.set(stream);
      both.set(stream,stream.length);
      const triangles = new Uint16Array(faces.length*2);
      triangles.set(faces);
      for (let k = 0; k < faces.length; k+=3) {
        triangles[faces.length+k] = faces[k]+count;
        triangles[faces.length+k+1] = faces[k+2]+count;
        triangles[faces.length+k+2] = faces[k+1]+count;
      }
      for (let i=0; i<stream.length; i+=8) {
        const x=stream[i], y=stream[i+1], z=stream[i+2];
        let d2 = 4;
        for (const j of outline) {
          const dx=x-stream[j], dy=y-stream[j+1], dz=z-stream[j+2];
          d2 = Math.min(d2, dx*dx+dy*dy+dz*dz);
        }
        // A rounded shoulder, pinned to the exact scanned edge. Local +Y
        // points inland. Tuck the foot below the floor and the top under turf.
        const u = Math.sqrt(d2)*.5;
        const arch = u*(1.52-.52*u);
        const depth = Math.max(1.15,4.7+.24*(z-2)-1.21*y);
        const k = i+stream.length;
        both[k] += arch*.16*Math.sin(2*z+x);
        both[k+1] += arch*depth;
        both[k+2] += arch*.24*Math.sin(3*x+2*y)-u*u*(.51+.13*z);
        // Project the new slope into a continuous stone patch in the original
        // diffuse / normal / AO atlas, not the UVs of the stretched front edge.
        both[k+6] = .188 + .021*both[k];
        both[k+7] = .545 + .013*(both[k+1]-.86*both[k+2]-1.6);
      }
      return [both, triangles];
    }

    // Offline-decimated CC0 scans, stored Z-up in metres. A uint32 vertex count is
    // followed by interleaved float32 XYZ, normals, UV, then uint16 triangle indices.
    async _readScan(name, suffix) {
      const T = this.T;
      const r = await fetch('coast/' + name + suffix);
      if (!r.ok) throw new Error(name + ' HTTP ' + r.status);
      const data = await r.arrayBuffer(),
        n = new DataView(data).getUint32(0, true);
      const source = new Float32Array(data, 4, n * 8);
      const faces = new Uint16Array(data, 4 + n * 32);
      const cliff = name === 'namaqualand_cliff_01';
      const [vertices, triangles] = cliff ? this._closeCliff(source, faces) : [source, faces];
      const stream = new T.InterleavedBuffer(vertices, 8);
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.InterleavedBufferAttribute(stream, 3, 0));
      geo.setAttribute('normal', new T.InterleavedBufferAttribute(stream, 3, 3));
      geo.setAttribute('uv', new T.InterleavedBufferAttribute(stream, 2, 6));
      geo.setAttribute('uv2', geo.attributes.uv);
      geo.setIndex(new T.BufferAttribute(triangles, 1));
      if (cliff) {
        geo.computeVertexNormals();
        vertices.set(source);
        geo.userData.sprayVertices = n;
      }
      // Sink the open, flat perimeter of each scanned ground patch into the
      // submerged formation. The exposed rock in the middle keeps its scan profile.
      if (name.startsWith('coast_')) {
        geo.computeBoundingBox();
        const center = geo.boundingBox.getCenter(new T.Vector3());
        const size = geo.boundingBox.getSize(new T.Vector3());
        const pos = geo.attributes.position;
        for (let i = 0; i < n; i++) {
          const radius = Math.hypot((pos.getX(i) - center.x) / size.x, (pos.getY(i) - center.y) / size.y) * 2;
          const drop = T.MathUtils.smoothstep(radius, 0.49, 1.02);
          pos.setZ(i, pos.getZ(i) - drop * drop * 1.38);
        }
        geo.computeBoundingBox();
      }
      return geo;
    }

    async _shoreScan(name, tint) {
      const T = this.T,
        url = 'coast/' + name;
      const [geo, lod] = await Promise.all([this._readScan(name, '.mesh'), this._readScan(name, '.lod.mesh')]);
      const material = this.submerged(
        new T.MeshPhongMaterial({
          color: tint,
          map: this._texture(url + '_diff_1k.jpg'),
          normalMap: this._texture(url + '_nor_gl_1k.jpg', 1, false),
          aoMap: this._texture(url + '_arm_1k.jpg', 1, false),
          aoMapIntensity: 0.95,
          normalScale: new T.Vector2(0.85, 0.85),
          shininess: 32,
          specular: 0x0a0c0d,
          side: name === 'namaqualand_cliff_01' ? T.FrontSide : T.DoubleSide
        }),
        false,
        true
      );
      const mesh = new T.Mesh(geo, material);
      mesh.lowGeometry = lod;
      return mesh;
    }

    // Only the render copy is compacted. Walking, sand contacts and deferred
    // reef loads always use the source transforms in their original order.
    _cullBatch(source, shadow, padding=0) {
      if (!global.MarineViewBatch) return;
      let batch=this.viewBatches.get(source);
      if (!batch) {
        if(!source.geometry.boundingSphere)source.geometry.computeBoundingSphere();
        const bound=source.geometry.boundingSphere.clone();
        bound.radius+=padding;
        source.updateWorldMatrix(true,false);
        batch=new global.MarineViewBatch(this.T,source,bound);
        source.parent.add(batch.subset);
        this.viewBatches.set(source,batch);
      }
      source.visible=shadow;
      batch.subset.visible=false;
      if(shadow)return;
      batch.subset.receiveShadow=source.receiveShadow;
      batch.select(this.islandFrustum);
      batch.subset.visible=batch.subset.count>0;
    }

    selectDetail(camera, mini = false, sheltered = false, shadow = false) {
      const p = camera.position,
        under = p.z < 0;
      // Keep the real bottom in both passes. Reduce small objects when looking
      // through a long column of water or through the thumbnail's few pixels.
      camera.updateMatrixWorld();
      this.islandFrustum.setFromProjectionMatrix(
        this.islandVP.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
      );
      if(under){
        if(!this.plankton)this._buildPlankton();
        const time=this.time.value;
        this.plankton.position.set(p.x+.15*Math.sin(time),p.y+.10*Math.cos(time),.09*Math.sin(.72*time));
      }
      if(this.plankton)this.plankton.visible=under;
      const grazing = camera.matrixWorld.elements[10] + Math.sin((camera.fov * Math.PI) / 360) < 0.61;
      const landing=!mini && Math.hypot(p.x+42,p.y-33)<25 && p.z<17;
      const near = under || (!sheltered && (landing || (!mini && !grazing && p.z < 15 && this._clearance(p.x, p.y) < 19)));
      const local = near && !mini;
      const visibleDepth = under || (!mini && !sheltered && !grazing && p.z < 32);
      const compact = visibleDepth && !mini;
      if (compact || local) this._selectFloorPatch(camera);
      this.bottomMesh.geometry = local ? this.localFloor : near ? this.bottomFull : this.bottomLow;
      this.bottomMesh.material = near ? this.bottomMaterial : this.sandPreview;
      const survey = under || (visibleDepth && this._clearance(p.x, p.y) < 22);
      // The survey path is always available to guidance. Defer its mesh,
      // collars and concrete textures until a camera can see the corridor.
      if(survey&&!this.pipeMesh)this._buildPipeline();
      for (const m of this.benthic.children) {
        if (m === this.bottomMesh || m === this.plankton) continue;
        if (m === this.shortGravel) {
          m.visible = compact && m.count > 0;
          m.geometry = under ? this.stoneFull : this.stoneLow;
        } else if (m === this.gravel) {
          m.visible = visibleDepth && !compact;
          m.geometry = under ? this.stoneFull : this.stoneLow;
        } else if (m === this.pipeMesh || m.isGroup || m === this.encrustations) {
          m.visible =
            survey && (m === this.pipeMesh || m === this.encrustations ||
              (p.distanceToSquared(m.position)<625 && this.islandFrustum.intersectsSphere(m.userData.pipeBound)));
        } else if (m.isInstancedMesh) {
          m.visible = under || (visibleDepth && p.distanceToSquared(m.position) < 484);
        } else {
          m.visible = visibleDepth;
          if (m.visible && m.geometry.boundingSphere) {
            const sphere = m.geometry.boundingSphere;
            m.visible = p.distanceToSquared(sphere.center) < (sphere.radius + (under ? 27 : 18)) ** 2;
          }
        }
      }
      this.station.selectDetail(camera, mini);
      const close =
        !mini &&
        p.z < 15 &&
        (this.reefs.some((r) => Math.hypot(p.x - r.x, p.y - r.y) < r.r + 11) ||
          this.islands.some((i) => Math.hypot(p.x - i.x, p.y - i.y) < Math.max(i.rx, i.ry) + 12));
      this.rockFootings.geometry = close && !sheltered ? this.footingFull : this.footingLow;
      this._cullBatch(this.rockFootings,shadow);
      if (!under) this.selectShoreLOD(camera, mini, shadow);
    }

    selectShoreLOD(camera, smallView = false, shadow = false) {
      for (const { g, plants, area, meadow, twigs, crowns, sources } of this.groves) {
        plants.visible = shadow || this.islandFrustum.intersectsSphere(area);
        if (!plants.visible) continue;
        const d = g.position.distanceTo(camera.position) * (smallView ? 4 : 1);
        for (const { mesh, full, low } of crowns) {
          const density = this.T.MathUtils.clamp(23 ** 2 / d ** 2, 0.086, 1);
          mesh.geometry = density >= 1 ? full : low;
          low.setDrawRange(0, 6 * Math.floor((full.index.count * density) / 6));
          mesh.material.userData.spread.value = Math.min(1.92, Math.pow(density, -0.31));
        }
        meadow.visible = d < 57;
        twigs.visible = d < 48;
        for(const {source,padding} of sources){
          if(!source.parent.visible)continue;
          if(source.parent===meadow)
            source.count=Math.floor(source.instanceMatrix.count*this.T.MathUtils.clamp(29/d,.2,1));
          this._cullBatch(source,shadow,padding);
        }
      }
      this.shingle.visible=!smallView && camera.position.distanceToSquared(this.towerTarget)<46**2;
      if (this.shingle.visible) {
        const { x, y, z } = camera.position;
        const d2 = (x+42)**2 + (y-33)**2 + z*z;
        this.shingle.geometry = d2 < 20**2 ? this.footingFull : this.footingLow;
      }
      if(this.keeperTimber)this.keeperTimber.visible=!smallView&&camera.position.distanceToSquared(this.towerTarget)<56**2;
      for (const m of this.shoreScans.children) {
        const distance = m.position.distanceTo(camera.position);
        const threshold = smallView ? 6 : m.name.startsWith('Shelf') ? 49 : 28;
        if (distance > threshold + 2) m.geometry = m.lowGeometry;
        else if (distance < threshold) m.geometry = m.fullGeometry;
      }
    }

    // Pick emission sites on steep, intertidal scan faces. Sample the same wave
    // phases as the surface at launch, then let droplets follow a short ballistic arc.
    _buildSpray() {
      const T = this.T,
        random = seededRandom(681),
        positions = [],
        directions = [],
        seeds = [];
      const p = new T.Vector3(),
        n = new T.Vector3();
      for (const mesh of this.shoreScans.children) {
        mesh.updateMatrixWorld();
        const a = mesh.geometry.attributes;
        const normalMatrix = new T.Matrix3().getNormalMatrix(mesh.matrixWorld);
        const exposed = mesh.geometry.userData.sprayVertices || a.position.count;
        for (let i = 0; i < exposed; i += 2) {
          p.fromBufferAttribute(a.position, i).applyMatrix4(mesh.matrixWorld);
          if (p.z < -0.16 || p.z > 0.38) continue;
          n.fromBufferAttribute(a.normal, i).applyNormalMatrix(normalMatrix);
          if (Math.abs(n.z) > 0.73 || random() > 0.095) continue;
          positions.push(p.x, p.y, p.z);
          directions.push(n.x, n.y);
          seeds.push(random(), random(), random());
        }
      }
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
      geo.setAttribute('outward', new T.Float32BufferAttribute(directions, 2));
      geo.setAttribute('seed', new T.Float32BufferAttribute(seeds, 3));
      const drops = new T.Points(
        geo,
        new T.ShaderMaterial({
          uniforms: { ...this.waveUniforms, seconds: this.time, seaState: this.seaState },
          transparent: true,
          depthWrite: false,
          vertexShader: `
          attribute vec2 outward;
          attribute vec3 seed;
          uniform float seconds,seaState;
          uniform vec4 uWaveData1[6],uWaveData2[6];
          varying float strength;
          void main(){
            float life=fract(seconds*1.24+seed.x)*.80645;
            float z=0.,rise=0.;
            for(int i=0;i<6;i++){
              vec4 a=uWaveData1[i],b=uWaveData2[i];
              float phase=a.w*dot(a.xy,position.xy)-b.x*(seconds-life)+b.z;
              z+=a.z*sin(phase);
              rise-=a.z*b.x*cos(phase);
            }
            float impact=smoothstep(.02,.57,rise)*smoothstep(-.08,.18,z-position.z);
            float velocity=(.64+seed.y*2.28)*impact*min(1.52,seaState*1.87);
            float arc=life*(velocity-4.905*life);
            vec3 pos=vec3(position.xy+outward*(.045+life*(.65+seed.z)),z+arc);
            vec4 mv=modelViewMatrix*vec4(pos,1.);
            strength=impact*smoothstep(.0,.07,arc);
            gl_Position=projectionMatrix*mv;
            gl_PointSize=clamp((7.+seed.z*12.)/max(1.,-mv.z),1.,4.);
            if(strength<.01)gl_Position=vec4(2.,2.,2.,1.);
          }`,
          fragmentShader: `
          varying float strength;
          void main(){
            float fade=1.-smoothstep(.15,.5,length(gl_PointCoord-.5));
            gl_FragColor=vec4(.87,.98,1.,.76*strength*fade);
          }`
        })
      );
      drops.renderOrder = 20;
      this.coast.add(drops);
    }

    async _buildReefs() {
      try {
        const [ledge, bed, cliff, block, shelves] = await Promise.all([
          this._shoreScan('coast_rocks_05', 0xe7e9de),
          this._shoreScan('coast_land_rocks_02', 0xe4e9f0),
          this._shoreScan('namaqualand_cliff_01', 0xabc3d0),
          this._shoreScan('namaqualand_boulder_03', 0xb0c7ce),
          new window.CoastalGLTFLoader().loadAsync('coast/shore-ledges.glb?v=6').catch(error=>{
            console.warn('Using scanned cliffs only',error);
            return null;
          })
        ]);
        const T = this.T,
          rnd = seededRandom(5492);
        // Same tangent and placement as the photogrammetry assets, including
        // walkable surfaces, spray emission and camera-dependent detail.
        const outcrops=[];
        if(shelves){
          // Each reduced scan retains its own UV islands and tangent-space normal atlas.
          const stone = ['namaqualand_cliff_02', 'namaqualand_boulder_02'].map(id =>
            this.submerged(new T.MeshPhongMaterial({
              vertexColors: true, map: this._texture('coast/' + id + '_diff.webp'),
              normalMap: this._texture('coast/' + id + '_nor_gl.webp', 1, false),
              normalScale: new T.Vector2(.76,.76), specular: 0x101313, shininess: 18
            }), false, true)
          );
          for(let i=0;i<3;i++){
            const material = stone[i % 2];
            const name='Headland'+i+'Near';
            const geo=shelves.scene.getObjectByName(name)?.geometry;
            const low=shelves.scene.getObjectByName(name+'Far')?.geometry;
            if(!geo || !low)continue;
            const outcrop=new T.Mesh(geo.rotateX(Math.PI/2),material);
            outcrop.name='Shelf '+i;
            outcrop.lowGeometry=low.rotateX(Math.PI/2);
            outcrop.castShadow=outcrop.receiveShadow=true;
            outcrops[i] = outcrop;
          }
        }
        const place = (scan, x, y, z, theta, w, d, h, tilt = 0) => {
          const obj = scan.clone();
          obj.fullGeometry = scan.geometry;
          obj.lowGeometry = scan.lowGeometry;
          obj.position.set(x, y, z);
          obj.rotation.set(tilt, 0, theta, 'ZYX');
          obj.scale.set(w, d, h);
          this.shoreScans.add(obj);
          if (scan === cliff) {
            // Fractured blocks sit across the two highest ridges where the
            // backs of the outcrops meet the turf. Reuse the footing batch.
            obj.updateMatrix();
            const stone = new T.Object3D();
            for (const [u,v,z,rx,ry,rz] of [
              [-2.58,2.11,3.76,1.09,1.31,1.14],
              [-1.03,2.03,3.67,1.26,1.42,1.28],
              [.81,3.10,3.08,1.31,1.25,1.22]
            ]) {
              stone.position.set(u,v,z);
              stone.rotation.set(.17*Math.sin(theta+v),.24*Math.cos(theta+u),.36*Math.sin(theta-u));
              stone.scale.set(rx,ry,rz);
              stone.updateMatrix();
              const k = this.rockFootings.count++;
              this.rockFootings.setMatrixAt(k,stone.matrix.premultiply(obj.matrix));
              this.rockFootings.setColorAt(k,new T.Color(.45,.47,.46));
            }
          }
        };
        // Shallow shelves aligned with the outcrops, with tilted cap rocks and satellite blocks.
        this.reefs.forEach(({ x, y, r, topZ: h }, i) => {
          const angle = 0.43 + 0.23 * Math.sin(i * 4);
          const extent = r * 0.194;
          place(bed, x, y, -0.26, angle - Math.PI * 0.5, extent * 1.5, extent, 0.34 + h * 0.26);
          if (i % 3 !== 1) {
            const s = r * 0.416;
            place(ledge, x, y, -0.24, angle + i * 2.68, s, s * 0.89, (h + 0.19) * 0.93, 0.055);
          } else {
            place(ledge, x - 0.65, y + 0.34, -0.43, angle + 0.98, r * 0.41, r * 0.39, (h + 0.35) * 0.88, -0.25);
            place(ledge, x + 1.05, y - 0.43, -0.39, angle - 0.48, r * 0.34, r * 0.37, (h + 0.3) * 0.67, 0.21);
          }
          for (const side of [-1, 1]) {
            const w = 0.43 + rnd() * 0.32;
            place(
              block,
              x + side * Math.cos(angle) * r * 0.56,
              y + side * Math.sin(angle) * r * 0.56,
              -0.54,
              angle + side * 1.45,
              w * 1.12,
              w * 0.96,
              w * 0.92,
              side * 0.52
            );
          }
        });

        for (const isl of this.islands) {
          // Weathered outcrops break up the grassy brow, well above the intertidal rocks.
          if (isl.lighthouse) {
            for (const [x, y, z, a, w, h, tilt] of [
              [-5.18, -5.91, 2.31, -0.3, 1.08, 1.01, 0.22],
              [-2.03, -7.35, 2.02, 0.21, .77, .69, 0.21],
              [4.84, -7.14, 2.54, 0.55, 0.79, .95, 0.24],
              [7.56, -4.42, 3.04, 0.86, .87, .88, .24],
              [8.5, -2.3, 2.67, 1.15, 1.29, .92, .23],
              [-9, -0.4, 3.03, -1.32, 1.5, 1.25, 0.25]
            ])
              place(ledge, isl.x + x, isl.y + y, z, a, w, w * 0.88, h, tilt);
          } else if (outcrops.length===3) {
            // Short dipping strata emerge above the older intertidal apron.
            // The crossing is kept open. Register with the normal shoreline
            // batch so walking, spray and the foam pass see the same stones.
            for(const [x,y,z,k,a,w,d,h] of [
              [44.65,-31.14,-.51,2,-2.48,.67,.61,.64],
              [48.46,-30.59,.52,0,-2.78,.82,.71,.88],
              [54.77,-29.54,.29,2,-3.05,.86,.65,.79],
              [59.64,-30.61,.16,0,2.58,.97,.76,.86],
              [65.92,-35.27,.61,2,1.85,.82,.61,.83],
              [65.13,-43.24,.13,0,1.13,.88,.64,.74],
              [60.41,-46.28,.51,2,.61,.95,.71,.95],
              [51.74,-46.65,.33,0,-.08,.78,.63,.82],
              [47.36,-45.03,-.42,2,-.36,.84,.54,.76]
            ])if(outcrops[k])place(outcrops[k],x,y,z,a,w,d,h,.04);
            // Low sea stacks on the two exposed sides, below the walkway.
            for(const [x,y,a,s] of [[40,-34.4,-1.2,1.37],[44,-28.9,-2.2,1.16],
              [53.1,-50,.24,1.23],[39.2,-42.3,-1.03,1.43],[44.9,-46.84,-.41,1.07]])
              place(ledge,x,y,-.54,a,s,s*.87,1.39*s,.14);
          }
          if (!isl.lighthouse) {
            // Low, overlapping boulder toes on both banks of the timber bridge.
            // Keep the sides of each scan embedded in turf or below low tide.
            // A full cliff panel here used to cut through the deck and rails.
            for(const [x,y,z,angle,w,d,h,tilt] of [
              [40.18,-34.97,-.69, .82,1.12,.93,1.46,-.13],
              [41.32,-34.14,-.38,2.13,1.18,1.05,1.81,.17],
              [42.83,-34.26, .32,-.82,1.25,1.18,1.62,.09],
              [41.98,-32.17,-.42,-.23,1.31,1.28,1.31,.16],
              [38.51,-35.45,-.61,2.12,.89,.79,.97,-.34],
              [39.48,-41.12,-.61,-.44,1.13,1.08,1.24,.07],
              [41.01,-41.77,-.48,1.63,1.41,.89,1.87,.13],
              [42.34,-41.53,.06,2.8,1.29,.97,1.83,-.19],
              [43.54,-43.19,-.55,2.17,1.52,1.21,1.79,.21],
              [41.69,-43.85,-.68,.11,.76,.89,1.06,-.06]
            ]) place(block,x,y,z,angle,w,d,h,tilt);
          }
          // Local -Y faces the waves and the rounded +Y flank seats into the bank.
          const profiles = isl.lighthouse
            ? [1,-1,0,1,2,-1,1,0,1,0,2]
            : [-1,2,0,-1,2,-1,1,-1,2,0,-1];
          const segments = profiles.length;
          for (let j = 0; j < segments; j++) {
            const angle = ((j + 0.15) * Math.PI * 2) / segments;
            const axis = angle + Math.PI / 2,
              ca = Math.cos(angle),
              sa = Math.sin(angle);
            const r = 0.971 + 0.047 * Math.sin(angle * 5);
            const x = isl.x + isl.rx * r * ca,
              y = isl.y + isl.ry * r * sa;
            const height = 0.68 + 0.41 * rnd() + 0.29 * Math.max(0, Math.cos(3 * angle - 0.47));
            // Retain the beach at the foot of the lighthouse stairs and
            // the pier abutment. Keep the stair corridor open between the two faces.
            const scan = outcrops[profiles[j]];
            const westStep = isl.lighthouse && j === 8;
            const eastStep = isl.lighthouse && j === 9;
            const width = 1.08 + rnd() * .15;
            const yawBank = axis + .06 * Math.sin(j);
            const abutment = !isl.lighthouse && (j === 5 || j === 6);
            if (abutment) {
              // Only the submerged foot and the bank stones belong here.
            } else if (westStep && scan) {
              place(outcrops[2] || scan, x-3.24, y+.26, -.45, axis-.23, width*.97, .85, .81, -.035);
            } else if (eastStep && scan) {
              place(scan, x+.83, y-.56, -.57, yawBank-.08, width*.96, .96, .82, -.045);
            } else {
              place(scan || cliff, x, y, -.78, yawBank, width, 1.13, j === 0 ? height*.65 : height, -.09);
            }
            const X = isl.x + isl.rx * ca,
              Y = isl.y + isl.ry * sa;
            if (j % 2 === 0 && !westStep) place(bed, X, Y, -0.38, angle, 1, 0.97, 0.94);
            const w = 0.48 + rnd() * 0.56;
            const yaw = axis + rnd();
            if ((eastStep || westStep) && outcrops[0] && outcrops[1]) {
              // Talus at the foot of the wall, sunk into the sand.
              if (eastStep) {
                place(outcrops[1], -38.87, 35.05, -.13, .45, .48, .48, .42, -.14);
                place(outcrops[1], -36.44, 33.74, -.23, 2.71, .43, .42, .27);
              } else {
                // The original upright slab exposed the flat cut face of a
                // scan. Use a lower dipping toe seated under the bank.
                place(outcrops[1], -45.74, 35.05, -.23, .38, .48, .52, .43, -.12);
                place(block, -44.22, 34.76, .30, .78, .42, .55, .58, -.16);
                place(outcrops[1], -46.54, 33.56, -.23, 2.47, .41, .35, .32);
                place(block, -49.6, 34.16, -.49, 1.54, .92, 1.07, .97, .26);
                place(outcrops[1], -50.67, 35.55, -.56, -.99, .42, .45, .66);
              }
            } else {
              place(ledge, X + sa * 2 + ca, Y - ca * 2 + sa, -.39, yaw, w * 1.2, w, w * 1.35, .15);
              if (isl.lighthouse && j === 10 && outcrops[1]) {
                place(outcrops[1], -32.78, 37.81, -.48, .73, .72, .64, .53, .14);
                place(block, -32.02, 39.41, -.61, .6, .92, .84, 1.08, -.27);
              }
            }
          }
        }
        // Soft contact at the two talus fans, with a clear strip at the stairs.
        for (const [x,y,w,d,a] of [
          [-38.87,35.05,2.9,1.84,.45],[-36.44,33.74,2.54,1.43,-.32],
          [-45.57,35.37,3.1,2.26,-.13],[-46.54,33.56,2.53,1.46,-.63]
        ]) this._shadow(x,y,w,d,.67,a);
        this.ao.value.needsUpdate = true;
        // Retain the submerged foundation. Lower the temporary caps under the scanned skin.
        for (const index of this.capIndices) {
          const m = new T.Matrix4();
          this.rockFootings.getMatrixAt(index, m);
          const nearSteps = Math.abs(m.elements[12]+42)<14 && Math.abs(m.elements[13]-35)<9;
          // Keep the low-poly emergency foundation below the sand once
          // the scanned aprons arrive. Tall cap rocks used to protrude here.
          const onBeach=Math.abs(m.elements[12]+42)<7.3 && Math.abs(m.elements[13]-36)<3.5;
          m.elements[14] -= shelves && nearSteps ? (onBeach ? 3.72 : 2.14) : 1.44;
          this.rockFootings.setMatrixAt(index, m);
        }
        this.rockFootings.instanceMatrix.needsUpdate = true;
        this.rockFootings.instanceColor.needsUpdate = true;
        this._buildSpray();
        this.bakeShore = true;
      } catch (err) {
        console.warn('Using procedural reef fallback', err);
      }
    }

    _buildIslandsAndLighthouse() {
      const T = this.T,
        rnd = seededRandom(416);
      const rock = this.submerged(
        new T.MeshPhongMaterial({
          map: this._texture('coast/rock_Diffuse.jpg'),
          normalMap: this._texture('coast/rock_nor_gl.jpg', 1, false),
          normalScale: new T.Vector2(0.85, 0.85),
          specular: 0x121416,
          shininess: 8,
          vertexColors: true
        })
      );
      const grass = this.submerged(
        new T.MeshPhongMaterial({
          vertexColors: true,
          map: this._texture('sparse_grass_Diffuse.jpg', 5),
          color: 0xccdc90,
          normalMap: this._texture('sparse_grass_nor_gl.jpg', 5, false),
          shininess: 4
        })
      );

      this.groves = [];
      this.islandVP = new T.Matrix4();
      this.islandFrustum = new T.Frustum();
      const sites = [];
      const shadeGrass = grass.onBeforeCompile;
      grass.customProgramCacheKey = () => 'headland';
      // A different physical scale for each layer suppresses the repeating
      // grass grid. The gravel track and patches of rock use metre coordinates,
      // including on the vertical parts of the foreshore.
      const heath = this._texture('coast/rocky_terrain_02_diff_1k.jpg');
      const loam = this._texture('coast/forrest_ground_01_diff_1k.jpg');
      const bedrock = this._texture('coast/rock_Diffuse.jpg');
      const station = this.islands.find((i) => i.lighthouse);
      grass.onBeforeCompile = (shader) => {
        shadeGrass(shader);
        shader.uniforms.keeperSite = { value: new T.Vector2(station.x, station.y) };
        shader.uniforms.heath = { value: heath };
        shader.uniforms.loam = { value: loam };
        shader.uniforms.bedrock = { value: bedrock };
        shader.fragmentShader =
          'uniform vec2 keeperSite;uniform sampler2D heath,loam,bedrock;\n' +
          shader.fragmentShader.replace(
            '#include <color_fragment>',
            `
          #include <color_fragment>
          vec2 p=waterPos.xy-keeperSite;
          float d=-p.y-3.5;
          float track=1.83+.48*d+1.6*(1.-cos(d*.94));
          float roughness=sin(21.*p.x+12.*p.y)*sin(23.*p.y+sin(31.*p.x));
          float wear=abs(p.x-track)+.12*roughness+.04*sin(p.y*10.);
          float trail=(1.-smoothstep(.19,.69,wear))*smoothstep(-.6,.02,d)*(1.-smoothstep(2.9,4.6,d));
          vec2 q=waterPos.xy-vec2(54.,-38.);
          vec2 t=mat2(.871,.491,-.491,.871)*waterPos.xy;
          vec3 n=abs(normalize(cross(dFdx(waterPos),dFdy(waterPos))));
          vec2 bank=t*.104+waterPos.z*vec2(.047,.075);
          vec3 grassland=texture2D(heath,bank).rgb;
          vec3 earth=texture2D(loam,waterPos.xy*.377+waterPos.z*.135).rgb;
          float soil=dot(earth,vec3(.31,.56,.13));
          float walk=abs(q.y-.127*sin(q.x*1.15)-.21*smoothstep(-7.,-1.,q.x))+.41*(soil-.13)+.034*roughness;
          float approach=smoothstep(-12.,-8.88,q.x)*(1.-smoothstep(-.8,1.38,q.x));
          float middle=1.-smoothstep(.06,.43,walk);
          float ruts=1.-smoothstep(.09,.263,abs(walk-.49));
          trail=max(trail,(1.-smoothstep(.58,.94,walk))*(.79+.21*ruts-.13*middle)*approach);
          vec2 stair=waterPos.xy-vec2(-42.,40.16);
          float ledge=1.-smoothstep(.2,.79,abs(stair.x)+.08*roughness);
          trail=max(trail,ledge*smoothstep(-1.,-.1,stair.y)*(1.-smoothstep(2.25,3.1,stair.y)));
          vec3 col=diffuseColor.rgb;
          float roughMix=smoothstep(.003,.19,grassland.g+.35*earth.r);
          float cover=(.55+.21*sin(t.x*1.15+.36*t.y)+.16*sin(t.y*2.09+1.34*t.x));
          vec3 roughGrass=grassland*vec3(1.51,1.95,2.48)+earth*vec3(.14,.21,.14);
          col=mix(col*vec3(.92,.89,1.14),roughGrass,clamp(.43+.27*cover+.2*roughMix,.3,.87));
          float scree=max(1.-smoothstep(.45,.89,n.z+.52*soil),1.-smoothstep(.74,3.15,waterPos.z+2.23*grassland.g));
          vec2 cliffUV=vec2(t.x+.57*t.y,waterPos.z-.26*t.x+.31*t.y)*.244;
          vec3 cliff=texture2D(bedrock,cliffUV).rgb;
          float vein=.5+.5*sin(19.*cliffUV.y+.8*sin(3.71*cliffUV.x)+3.1*soil);
          cliff*=mix(vec3(.74,.8,.84),vec3(1.14,1.04,.94),vein);
          col=mix(col,cliff,scree);
          vec3 gravel=texture2D(bedrock,waterPos.xy*.53).rgb;
          vec3 tread=mix(earth*vec3(1.49,1.38,1.04),gravel*vec3(1.46,1.21,.91),.43+.23*ruts);
          float shade=(1.-smoothstep(.41,1.39,abs(stair.x)))*smoothstep(-6.5,-4.75,stair.y)*(1.-smoothstep(-.14,.33,stair.y));
          diffuseColor.rgb=mix(col,tread,trail)*(1.-.52*shade);
        `
          );
      };
      const stone = new T.SphereGeometry(1, 13, 9);
      const attr = stone.attributes.position;
      const rockColors = [];
      for (let i = 0; i < attr.count; i++) {
        const x = attr.getX(i),
          y = attr.getY(i),
          z = attr.getZ(i);
        const f =
          1 +
          0.121 * Math.sin(3 * x + 4 * y + 2 * z) +
          0.073 * Math.cos(x * 3 - y * 4 + z * 4) +
          0.023 * Math.cos(7 * x + 5 * y - 8 * z);
        const edge = (u) => Math.sign(u) * Math.pow(Math.abs(u), 0.82);
        attr.setXYZ(i, edge(x) * f + z * 0.14, edge(y) * f, edge(z) * f * 0.91);
        const shade = 0.68 + 0.29 * z;
        rockColors.push(shade, shade * 1.03, shade * 1.07);
      }
      stone.setAttribute('color', new T.Float32BufferAttribute(rockColors, 3));
      stone.computeVertexNormals();
      const boulders = new T.InstancedMesh(stone, rock, 690),
        obj = new T.Object3D();
      this.rockFootings = boulders;
      this.footingFull = stone;
      // Reuse normals, colours and irregular positions from the rounded stones.
      const proxy = new T.BufferGeometry(),
        idx = [];
      for (const [key, a] of Object.entries(stone.attributes)) proxy.setAttribute(key, a);
      for (let row = 0; row < 9; row += 2) {
        for (let col = 0; col < 13; col += 2) {
          const a = row * 14 + col,
            b = Math.min(row + 2, 9) * 14 + col,
            w = Math.min(2, 13 - col);
          if (row > 0) idx.push(a + w, a, b + w);
          if (row + 2 < 9) idx.push(a, b, b + w);
        }
      }
      proxy.setIndex(idx);
      this.footingLow = proxy;
      this.capIndices = [];
      let count = 0;
      const crag = (x, y, z, w, d, h, a, lum) => {
        obj.position.set(x, y, z);
        obj.rotation.set(rnd() * 0.32, rnd() * 0.35, a);
        obj.scale.set(w, d, h);
        obj.updateMatrix();
        boulders.setMatrixAt(count, obj.matrix);
        boulders.setColorAt(count++, new T.Color(lum * 1.3, lum * 1.34, lum * 1.4));
      };
      for (const r of this.reefs) {
        // Leave a channel beneath the overhanging reef by the first pipe spool.
        const offset = this._clearance(r.x, r.y) < r.r + 1;
        const dx = offset ? -0.58 : 0,
          dy = offset ? 0.81 : 0;
        for (let j = 0; j < 4; j++) {
          const a = j * 2.4;
          const away = offset ? 4.25 + 0.84 * j : 0;
          const x = r.x + dx * away + Math.sin(a) * 0.72,
            y = r.y + dy * away + Math.cos(a) * 0.72;
          crag(x, y, -1.65 - j * 1.78, 2.12 + j * 0.36, 1.85 + j * 0.27, 2.28, a, 0.33);
          if (j === 3) this._shadow(x, y, 5, 4, 0.98);
        }
        if (offset) crag(r.x + dx * 1.6, r.y + dy * 1.6, -1.02, 3.2, 2.2, 1.12, 2.16, 0.53);
        const axis = Math.atan2(r.x, r.y);
        for (let j = 0; j < 10; j++) this.capIndices.push(count + j);
        crag(r.x, r.y, -0.41, r.r * 0.67, r.r * 0.48, r.topZ + 0.4, axis, 0.46);
        for (let i = 0; i < 9; i++) {
          const a = i * 2.4,
            s = 0.55 + rnd() * 0.72;
          crag(
            r.x + Math.cos(a) * r.r * 0.53,
            r.y + Math.sin(a) * r.r * 0.53,
            -0.48,
            s * 1.48,
            s * 1.03,
            0.55 + rnd() * r.topZ * 0.77,
            a,
            0.32 + rnd() * 0.4
          );
        }
      }
      for (const isl of this.islands) {
        const g = new T.Group();
        g.position.set(isl.x, isl.y, 0);
        const naturalHeight = (r, a) =>
          isl.h * (0.96 - 0.32 * r - 0.54 * r ** 4) +
          r * (Math.sin(3 * a + r) * 0.76 + 0.43 * Math.cos(a * 7 - r) + 0.19 * Math.cos(17 * a + r * 4));
        // Seat the lighthouse stair in the actual turf triangles used for
        // walking. Extend the same grade through the buried rings so the
        // transition to sand is solid even with the coarse shoreline LOD.
        const bank = (r,a,h) => {
          const d=radius(a,r)*r;
          const y=isl.y+Math.sin(a)*d*isl.ry;
          if(y<32 || y>41.68)return h;
          const x=isl.x+Math.cos(a)*d*isl.rx+42;
          const side=Math.abs(x), smooth=T.MathUtils.smoothstep;
          const mix=(1-smooth(side,1.88,5.28))*(1-smooth(y,40.42,41.68));
          if(mix===0)return h;
          const rise=.585+(y-32.38)*(.184/.274);
          const relief=(.154*Math.sin(2.25*x+.92*y)+.11*Math.sin(2.13*y-1.91*x))*smooth(side,.62,1.96);
          const crest=Math.min(5.319,rise-.63+.095*Math.sin(1.73*y-2.4*x)+relief-.106*side);
          const seat=T.MathUtils.lerp(crest,5.314,smooth(y,38.99,40.091)*(1-smooth(side,.84,2.5)));
          const slope=T.MathUtils.lerp(seat,Math.min(.016,seat),smooth(r,1.037,1.265));
          const base=r>1?Math.max(h,-.18):h;
          return T.MathUtils.lerp(h,T.MathUtils.lerp(base,slope,mix),smooth(mix,0,.21));
        };
        const terrain = (r, a) => {
          const h=naturalHeight(r,a), smooth=T.MathUtils.smoothstep;
          if(isl.lighthouse)return bank(r,a,T.MathUtils.lerp(5.32+.085*Math.sin(6*a)*r,h,smooth(r,.47,.83)));
          // Grade the top of the bank to the existing 15 m timber gangway.
          // Both grass placement and foot sampling use this same surface.
          const d=radius(a,r)*r, x=isl.x+Math.cos(a)*d*isl.rx, y=Math.sin(a)*d*isl.ry;
          const blend=smooth(x,41.63,44.59)*(1-smooth(x,46.1,49.65))*(1-smooth(Math.abs(y),1.46,2.84));
          const lip=1.82+15*Math.tan(.177)-.022;
          return T.MathUtils.lerp(h,lip+Math.min(0,x-45)*.32,blend);
        };
        const radius = (a, r = 0) =>
          1 +
          0.042 * Math.sin(5 * a) +
          0.035 * Math.cos(9 * a) +
          0.023 * Math.cos(16 * a) -
          0.14 * T.MathUtils.smoothstep(r, 0.66, 1);
        const pos = [],
          uv = [],
          idx = [],
          colors = [];
        for (let j = 0; j <= 32; j++) {
          const r = j <= 21 ? j / 21 : 1 + (j - 21) * 0.025;
          for (let i = 0; i <= 112; i++) {
            const a = (i * Math.PI) / 56,
              x = Math.cos(a) * radius(a, r) * r,
              y = Math.sin(a) * radius(a, r) * r;
            const k = pos.length / 3;
            let z=j<=21 ? terrain(r,a) : terrain(1,a)-(j-21)*1.05;
            if(isl.lighthouse && j>21)z=bank(r,a,z);
            pos.push(x * isl.rx, y * isl.ry, z);
            uv.push(x * 0.5 + 0.5, y * 0.5 + 0.5);
            const px = x * isl.rx,
              py = y * isl.ry;
            const occlusion = isl.lighthouse
              ? 1 -
                0.53 * Math.exp(-((px - 2.2) ** 2 + (py + 1.5) ** 2) / 9) -
                0.45 * Math.exp(-((px + 2) ** 2 + (py + 3.5) ** 2) / 7)
              : 1;
            const tuft = 0.5 + 0.5 * Math.sin(px * 2.3 + Math.sin(py * 1.2)) * Math.cos(py * 2.2);
            const grassCover = 1 - T.MathUtils.smoothstep(r, 0.81, 1);
            colors.push(
              (0.5 + grassCover * (0.12 + 0.33 * tuft)) * occlusion,
              (0.56 + grassCover * (0.8 + 0.5 * tuft)) * occlusion,
              0.74 * occlusion
            );
            if (!isl.lighthouse && px < 2 && px > -12) {
              const worn = (1 - T.MathUtils.smoothstep(Math.abs(py), .53, 1.23)) *
                (1 - T.MathUtils.smoothstep(px,-2,2)) * T.MathUtils.smoothstep(px,-12,-9);
              colors[3*k] *= 1 + worn * 1.28;
              colors[3*k+1] *= 1 - worn * .18;
              colors[3*k+2] *= 1 + worn * .36;
            }
            if (j && i) idx.push(k - 114, k - 1, k, k - 114, k, k - 113);
          }
        }
        const geo = new T.BufferGeometry();
        geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
        geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
        geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
        geo.setIndex(idx);
        geo.computeVertexNormals();
        const turf = new T.Mesh(geo, grass);
        g.add(turf);
        for (let j = 0; j < 145; j++) {
          const a = j * 2.39996,
            r = (0.74 + rnd() * 0.33) * radius(a),
            s = 0.46 + 1.68 * rnd();
          const h = Math.max(0.35, terrain(r, a) - 0.35);
          this.capIndices.push(count);
          crag(
            isl.x + Math.cos(a) * isl.rx * r,
            isl.y + Math.sin(a) * isl.ry * r,
            h * 0.41 - 0.51,
            s * 1.45,
            s * 0.89,
            h * 0.49 + s * 0.68,
            a + 0.94,
            0.28 + rnd() * 0.46
          );
          if (j < 100) {
            const theta = a + 0.061;
            const shelf = radius(theta) * (0.93 + 0.19 * Math.cos(a * 12) ** 2);
            this.capIndices.push(count);
            const width = 0.24 + 0.58 * Math.abs(Math.sin(a * 13));
            crag(
              isl.x + Math.cos(theta) * isl.rx * shelf,
              isl.y + Math.sin(theta) * isl.ry * shelf,
              0.02,
              width * 1.47,
              width * 0.86,
              width * 0.84,
              theta + 1.3,
              0.37 + 0.25 * Math.sin(a * 21)
            );
          }
        }
        sites.push({ g, isl, radius, terrain, turf, trunks: [] });
        if (isl.lighthouse) this.shoreTasks.push(this._tower(g));
        this.coast.add(g);
      }
      // Foot sampling must be available even if the foliage assets load late.
      this.islandSurfaces=sites;
      // A single batched wrack line. Keep the beach landing and the stair
      // approach free, sample the same sand elevation as the walk controller.
      const shingle=new T.InstancedMesh(stone,rock,378);
      const scatter=seededRandom(1187);
      shingle.count=0;
      for(let i=0;i<54;i++){
        const u=-5.68+scatter()*14, cx=station.x+u;
        if(Math.abs(cx+42)<1.31)continue;
        const cy=station.y-14.1+.031*(u-1.9)**2+scatter()*2.21;
        for(let k=0;k<7;k++){
          const x=cx+scatter()*.95-.48, y=cy+scatter()*.68-.34;
          const z=this.seabedZ(x,y), w=.028+.127*scatter()**3;
          if(z<.035)continue;
          obj.position.set(x,y,z-.064*w);
          obj.scale.set((.94+.31*Math.cos(i+k))*w,.79*w,.44*w);
          obj.rotation.set(scatter()*.31,scatter()*.39,scatter()*3.14);
          obj.updateMatrix();
          this._shadow(x,y,1.86*w,1.4*w,.74,obj.rotation.z);
          shingle.setMatrixAt(shingle.count,obj.matrix);
          const grey=.24+scatter()*.65;
          shingle.setColorAt(shingle.count++,new T.Color(grey,grey*.98,grey*.91));
        }
      }
      shingle.name='South beach • shingle';
      shingle.receiveShadow=true;
      this.coast.add(shingle);
      this.shingle=shingle;
      this.shoreTasks.push(this._plantIslands(sites).catch((e) => console.warn('Island planting failed', e)));
      boulders.count = count;
      this.root.add(boulders);

      // Layered, low-contrast headlands beyond the navigable reef field.
      this.horizon = new T.Group();
      this.coast.add(this.horizon);
      for (let band = 0; band < 2; band++) {
        const geo = new T.CylinderGeometry(385 + band * 53, 385 + band * 53, 1, 960, 5, true).rotateX(Math.PI / 2);
        const p = geo.attributes.position;
        const colors = [];
        for (let i = 0; i < p.count; i++) {
          const a = Math.atan2(p.getY(i), p.getX(i));
          const h =
            5 +
            band * 6 +
            6 * Math.sin(a * 5 + band * 7) +
            3 * Math.sin(a * 13) +
            2 * Math.sin(32 * a + band) +
            0.62 * Math.cos(81 * a) +
            0.36 * Math.sin(137 * a);
          const level = p.getZ(i) + 0.5;
          const ridge = 8 + h * 0.75 + 0.27 * Math.sin(225 * a) + 0.18 * Math.sin(339 * a);
          const slant = a + 0.07 * level;
          const fold =
            0.5 + 0.27 * Math.sin(slant * 27) + 0.15 * Math.sin(65 * slant) + 0.08 * Math.cos(146 * slant);
          const inlet = T.MathUtils.smoothstep(Math.sin(3 * a + band * 3.8) + 0.44 * Math.cos(a * 8), -0.51, 0.6);
          const high = 1.48 * ridge * (0.11 + 0.89 * inlet);
          const contrast =
            (band ? 0.18 : 0.39) * (0.64 + 0.52 * fold) * Math.pow(level, 1.25) * Math.min(1, high / 12);
          colors.push(0.553 - 0.65 * contrast, 0.74 - 0.56 * contrast, 0.83 - 0.52 * contrast);
          p.setZ(i, level * high - 0.18);
        }
        geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
        this.horizon.add(
          new T.Mesh(geo, new T.MeshBasicMaterial({ fog: false, side: T.DoubleSide, vertexColors: true }))
        );
      }
    }

    async _plantIslands(sites) {
      const T = this.T,
        names = ['trunk1', 'trunk3', 'twig1', 'twig3', 'leaf1', 'leaf3', 'grass1', 'grass2', 'grass3'];
      const shapes = await Promise.all(names.map((k) => this._readScan(k, '.mesh')));
      const bark = new T.MeshLambertMaterial({ map: this._texture('coast/island_tree_01_diff_1k.jpg') });
      const wood = new T.MeshLambertMaterial({ color: 0x584a37, side: T.DoubleSide });
      const foliage = (file, field) => {
        const m = new T.MeshLambertMaterial({
          map: this._texture('coast/' + file + '_diff_1k.jpg'),
          alphaMap: this._texture('coast/' + file + '_alpha_1k.jpg', 1, false),
          alphaTest: field ? 0.29 : 0.34,
          side: T.DoubleSide,
          vertexColors: true
        });
        m.map.anisotropy = m.alphaMap.anisotropy = 1;
        m.userData.spread = { value: 1 };
        m.customProgramCacheKey = () => (field ? 'coastalGrass' : 'coastalLeaves');
        m.onBeforeCompile = (shader) => {
          shader.uniforms.breeze = this.time;
          if (!field) {
            shader.uniforms.spread = m.userData.spread;
            shader.vertexShader =
              'attribute vec3 sprig; uniform float spread;\n' +
              shader.vertexShader.replace(
                '#include <begin_vertex>',
                'vec3 transformed=sprig+(position-sprig)*spread;'
              );
          }
          shader.vertexShader =
            'uniform float breeze;\n' +
            shader.vertexShader.replace(
              '#include <project_vertex>',
              `
            vec4 q=instanceMatrix*vec4(transformed,1.);
            float gust=sin(1.53*breeze - .78*q.x + .57*q.y)+.31*sin(3.7*breeze-.54*q.y-1.6*q.x);
            q.x+=${field ? 'max(0.,q.z-instanceMatrix[3].z)*(.25+.17*gust)' : 'max(0.,q.z-instanceMatrix[3].z)*.009*gust'};
            vec4 mvPosition=modelViewMatrix*q;
            gl_Position=projectionMatrix*mvPosition;
          `
            );
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <output_fragment>',
            `
            outgoingLight+=diffuseColor.rgb*.28;
            #include <output_fragment>
          `
          );
        };
        return m;
      };
      const blades = foliage('grass_medium_01', true);
      // The two tree shapes share a leaf atlas. Lower foliage is in the canopy's shade.
      for (let k = 4; k < names.length; k++) {
        const geo = shapes[k],
          p = geo.attributes.position,
          c = [];
        geo.computeBoundingBox();
        if (k < 6) {
          const centers = [];
          for (let i = 0; i < p.count; i += 4) {
            const v = new T.Vector3()
              .fromBufferAttribute(p, i)
              .add(new T.Vector3().fromBufferAttribute(p, i + 2))
              .multiplyScalar(0.5);
            for (let j = 0; j < 4; j++) centers.push(v.x, v.y, v.z);
          }
          geo.setAttribute('sprig', new T.Float32BufferAttribute(centers, 3));
        }
        for (let i = 0; i < p.count; i++) {
          const height = p.getZ(i) / geo.boundingBox.max.z;
          const light = k >= 6 ? 0.54 + 1.38 * height : 0.55 + 0.95 * height;
          c.push(light, light, light * 0.94);
        }
        geo.setAttribute('color', new T.Float32BufferAttribute(c, 3));
      }
      for (const { g, isl, radius, terrain, trunks, turf } of sites) {
        const rng = seededRandom(isl.lighthouse ? 71356 : 8149);
        const batches = names.map(() => []);
        const add = (k, x, y, z, s, w, h, angle, c) => {
          const obj = new T.Object3D();
          obj.position.set(x, y, z);
          obj.scale.set(s, w, h);
          obj.rotation.z = angle;
          obj.updateMatrix();
          batches[k].push([obj.matrix, c]);
        };
        // Interpolate the actual rendered triangles. Inverting the smooth
        // generator left grass clumps floating on steep parts of the brow.
        const points=turf.geometry.attributes.position.array;
        function elevation(x,y,a,r){
          const sector=Math.min(111,Math.floor((a<0?a+2*Math.PI:a)*56/Math.PI));
          for(let j=Math.max(0,Math.floor(r*21)-2);j<Math.min(21,Math.ceil(r*21)+3);j++){
            const low=j*113+sector;
            for(let face=0;face<2;face++){
              const A=low*3,B=(low+(face?114:113))*3,C=(low+(face?1:114))*3;
              const dx=x-points[A],dy=y-points[A+1];
              const ex=points[B]-points[A],ey=points[B+1]-points[A+1];
              const fx=points[C]-points[A],fy=points[C+1]-points[A+1];
              const det=ex*fy-ey*fx;
              if(Math.abs(det)<1e-8)continue;
              const b=(dx*fy-dy*fx)/det,c=(dy*ex-dx*ey)/det;
              if(b>=-.0001&&c>=-.0001&&b+c<=1.0001)
                return (1-b-c)*points[A+2]+b*points[B+2]+c*points[C+2];
            }
          }
          return terrain(r,a);
        }
        function ground(x, y) {
          const u = x / isl.rx,
            v = y / isl.ry,
            a = Math.atan2(v, u),
            d = Math.hypot(u, v);
          let r = d / radius(a);
          for (let i = 0; i < 3; i++) r = d / radius(a, r);
          return [r, elevation(x,y,a,r)];
        }
        function tree(id, x, y, s, angle) {
          const [r, z] = ground(x, y);
          if (r > 0.77) return;
          const w = s * (0.85 + 0.28 * rng()),
            h = s * (0.8 + 0.25 * rng());
          const green = 0.8 + 0.48 * rng();
          // Keep a clear sightline along the footpath to the gangway.
          if (!isl.lighthouse && x < 1 && Math.abs(y) < 1.28) return;
          trunks.push({x, y, r: .18 + .135*s});
          for (const k of [id, id + 2, id + 4])
            add(
              k,
              x,
              y,
              z - 0.17 * s,
              s,
              w,
              h,
              angle,
              k < 4 ? new T.Color(.82, .78, .72) :
                new T.Color(green*(.79+.18*Math.sin(y)),green*(1+.13*Math.cos(x)),green*(1.34+.39*Math.sin(x)))
            );
        }
        if (isl.lighthouse) {
          // Stagger the taller crowns behind the station. Low salt-pruned trees face the inlet.
          tree(0, -6.65, 1.52, 1.33, 1.2);
          tree(0, -5.4, 4.4, 0.82, 3.8);
          tree(0, 1.71, 5.28, 1.19, 1.77);
          tree(0, 6.46, 3.42, 1.26, 0.73);
          tree(1, -7.52, -2.04, 1.08, 3.58);
          tree(1, -5.17, -2.94, 0.82, 3.15);
          tree(1, 6.31, -0.75, 1.02, -0.65);
          tree(1, 7.51, 2.1, 0.86, 0.25);
          tree(1, -2.11, 5.76, 1.07, 2.2);
        } else {
          for (let j = 0; j < 17; j++) {
            const a = j * 2.39996,
              r = 0.13 + 0.54 * Math.sqrt(j / 16);
            tree(j > 6 ? 1 : 0, Math.cos(a) * isl.rx * r, Math.sin(a) * isl.ry * r, 0.74 + rng() * 0.65, a + 0.5);
          }
        }
        for (let i = 0; i < (isl.lighthouse ? 545 : 385); i++) {
          const x0 = (rng() - 0.5) * isl.rx * 1.67,
            y0 = (rng() - 0.5) * isl.ry * 1.69;
          const dry = rng() < 0.22,
            size = 1.71 + rng() * 2.07;
          const n = 3 + Math.floor(9 * rng());
          for (let j = 0; j < n; j++) {
            const a = rng() * 6.283,
              d = 0.86 * rng();
            const x = x0 + d * Math.cos(a),
              y = y0 + 0.61 * d * Math.sin(a);
            const [r, z] = ground(x, y);
            if (r > 0.81 || z < 1.9) continue;
            if (!isl.lighthouse && x < 1 && Math.abs(y) < .97 + .14*Math.sin(1.8*x)) continue;
            if (isl.lighthouse) {
              const u = (x + 0.55) * 0.929 + (y + 0.4) * 0.371,
                v = -(x + 0.55) * 0.371 + (y + 0.4) * 0.929;
              if (
                (y< -3.4 && Math.abs(x-2)<1.08) ||
                Math.hypot((u - 0.7) / 5.08, v / 3.54) < 1 ||
                (y < -2.8 && Math.abs(x - this._pathX(y)) < 0.48 + rng() * 0.17)
              )
                continue;
            }
            const s = size * (0.74 + 0.48 * rng()),
              t = 0.86 + 0.32 * rng();
            add(
              rng() < 0.82 ? 7 : rng() < 0.5 ? 6 : 8,
              x,
              y,
              z - 0.049,
              s,
              s,
              s * t,
              rng() * 6.28,
              dry ? new T.Color(2.36 * t, 1.58 * t, 1.17 * t) : new T.Color(1.27 * t, 1.65 * t, 1.23 * t)
            );
          }
        }
        // Wind-pruned heather, dry stalks and embedded path gravel.
        // Only three draws per near island. Grass on the dropoffs is sparse.
        const rand=seededRandom(isl.lighthouse?4847:6208);
        const scrub=[],stones=[];
        function keepClear(x,y){
          if(!isl.lighthouse)return x<1.85&&Math.abs(y)<1.24;
          const u=(x+.55)*.929+(y+.4)*.371,v=-(x+.55)*.371+(y+.4)*.929;
          return Math.hypot((u-.7)/5.52,v/3.93)<1 || (y< -2.7&&Math.abs(x-this._pathX(y))<1.08)
            || (y<-5&&Math.abs(x-2)<2.15);
        }
        for(let i=0;i<157;i++){
          const a=i*2.399963,d=.48+.34*rand(),x=Math.cos(a)*d*isl.rx,y=Math.sin(a)*d*isl.ry;
          if(keepClear.call(this,x,y))continue;
          const [r,z]=ground(x,y);
          if(r>.847||z<1.67||Math.sin(x*.94+y*.6)<-.51)continue;
          const w=.57+.7*rand(),h=.41+.54*rand(),colour=rand();
          scrub.push([x,y,z-.167,a,w,h,colour]);
          for(let j=0;j<5;j++){
            const X=x+(rand()-.5)*w*1.87,Y=y+(rand()-.5)*w*1.07;
            const [rr,H]=ground(X,Y);
            if(rr>.91||H<.94)continue;
            const s=1.73+1.52*rand();
            add(7,X,Y,H-.056,s,s,s*1.23,rand()*6.28,new T.Color(1.92,1.61,1.18));
          }
        }
        for(let i=0;i<106;i++){
          const d=rand(),side=i%2?1:-1;
          const py=isl.lighthouse?-3.43-d*3.7:side*(.71+rand()*.29);
          const px=isl.lighthouse?this._pathX(py)+side*(.49+rand()*.25):-8.68+8.53*d;
          for(let j=0;j<4;j++){
            const x=px+(rand()-.5)*.55,y=py+(rand()-.5)*.33;
            const [r,z]=ground(x,y);
            if(r>.78||z<2.31)continue;
            stones.push([x,y,z-.012,rand()*6.28,.016+rand()**3*.089,.43+rand()*.42]);
          }
        }
        if(isl.lighthouse){
          // Small isolated patches along the two shoulders. The actual
          // triangulation, including the submerged rings, seats every tuft.
          const bankRandom=seededRandom(8048);
          for(let i=0;i<39;i++){
            const x=2+(i%2?1:-1)*(1.19+bankRandom()*2.6);
            const y=-9.44+bankRandom()*3.78;
            const [r,z]=ground(x,y);
            if(r>.959||z<1.07)continue;
            const size=.32+bankRandom()*.56;
            scrub.push([x,y,z-.13,bankRandom()*6.28,size,.24+size*.37,bankRandom()]);
            for(let j=0;j<4;j++){
              const u=x+(bankRandom()-.5)*size,v=y+(bankRandom()-.5)*size;
              stones.push([u,v,ground(u,v)[1]-.073,bankRandom()*6.28,.063+.178*bankRandom(),.46+bankRandom()*.35]);
            }
          }
        }
        const plants = new T.Group(),
          meadow = new T.Group(),
          twigs = new T.Group(),
          crowns = [];
        const chips=new T.InstancedMesh(this.footingLow,this.rockFootings.material,stones.length);
        const tmp=new T.Object3D();
        stones.forEach(([x,y,z,a,w,c],i)=>{
          tmp.position.set(x,y,z);tmp.rotation.set(.13,.16,a);tmp.scale.set(w,w*.71,w*.54);
          tmp.updateMatrix();chips.setMatrixAt(i,tmp.matrix);
          chips.setColorAt(i,new T.Color(c*1.46,c*1.34,c*1.21));
        });
        chips.name='Path-side gravel';chips.receiveShadow=true;
        twigs.add(chips);
        // Small overlapping fans, denser in the lee of outcrops. The same
        // blade atlas is reused with a low, spreading growth habit.
        const brush=new T.InstancedMesh(shapes[7],blades,scrub.length*24);
        brush.name='Sea heath';brush.receiveShadow=true;
        scrub.forEach(([x,y,z,a,w,h,col],i)=>{
          for(let k=0;k<24;k++){
            const r=Math.sqrt((k+.5)/24),theta=a+k*2.399963;
            const u=x+w*r*.38*Math.cos(theta),v=y+w*r*.33*Math.sin(theta);
            tmp.position.set(u,v,ground(u,v)[1]-.144);
            tmp.rotation.set(.41*r,0,theta);
            tmp.scale.set(3.66*w,3.67*w,(3.7+4.33*h)*(1-.46*r));
            tmp.updateMatrix();brush.setMatrixAt(i*24+k,tmp.matrix);
            const light=.81+rand()*.39;
            brush.setColorAt(i*24+k,new T.Color(col>.83?2.03:1.06,1.47,col>.83?1.34:.97).multiplyScalar(light));
          }
        });
        twigs.add(brush);
        const leaves = foliage('island_tree_01_leaves', false);
        for (let k = 0; k < names.length; k++) {
          const batch = batches[k],
            mat = k < 2 ? bark : k < 4 ? wood : k < 6 ? leaves : blades;
          const mesh = new T.InstancedMesh(shapes[k], mat, batch.length);
          batch.forEach(([matrix, c], i) => {
            mesh.setMatrixAt(i, matrix);
            mesh.setColorAt(i, c);
          });
          if (k === 4 || k === 5) {
            const full = shapes[k],
              low = new T.BufferGeometry();
            for (const [key, a] of Object.entries(full.attributes)) low.setAttribute(key, a);
            low.setIndex(full.index);
            low.setDrawRange(0, 6 * Math.floor(full.index.count / 18));
            crowns.push({ mesh, low, full });
          }
          mesh.castShadow = k < 6;
          mesh.receiveShadow = true;
          (k >= 6 ? meadow : k === 2 || k === 3 ? twigs : plants).add(mesh);
        }
        const area = new T.Sphere(g.position.clone().setZ(5), isl.rx + 2);
        plants.add(meadow, twigs);
        const sources=[];
        plants.traverse(m=>{
          if(!m.isInstancedMesh||!m.count)return;
          const geo=m.geometry;
          if(!geo.boundingSphere)geo.computeBoundingSphere();
          // Conservative GPU wind/displaced-leaf margin, in mesh coordinates.
          const r=geo.boundingSphere;
          const padding=m.material===blades ? .48*(Math.abs(r.center.z)+r.radius) :
            m.material===leaves ? .12*r.radius+.26 : 0;
          sources.push({source:m,padding});
        });
        this.groves.push({ g, plants, area, meadow, twigs, crowns, sources });
        g.add(plants);
      }
      this.islandShadowsDirty = true;
    }

    _pathX(y) {
      const d = -y - 3.5;
      return 1.83 + 0.48 * d + 1.6 * (1 - Math.cos(d * 0.94));
    }

    async _tower(island) {
      const T = this.T,
        g = new T.Group();
      this.towerTarget = island.position.clone().add(new T.Vector3(-0.5, -0.45, 8.6));
      try {
        const { scene } = await new window.CoastalGLTFLoader().loadAsync('coast/lighthouse.glb');
        // Tevy station v2 is Y-up, with the front steps on +Z.
        const scale = 0.57;
        scene.rotation.x = Math.PI / 2;
        scene.scale.setScalar(scale);
        g.position.set(-0.55, -0.4, 4.93);
        g.rotation.z = 0.38;
        this.lens = scene.getObjectByName('lens');
        scene.traverse((part) => {
          if (!part.isMesh) return;
          const m = part.material;
          part.castShadow = part.receiveShadow = true;
          if (m.map) m.map.anisotropy = 4;
          // Refractive glass forces a second full ocean render per camera in r149.
          // Use tinted transparency at this scale, keeping the lamp visible through the optic.
          if (m.transmission) m.transmission = 0;
          if (m.name === 'lens') {
            m.emissiveIntensity = 1.66;
            m.transparent = true;
            m.opacity = 0.65;
            m.depthWrite = false;
            part.castShadow = false;
          }
          if (m.name === 'glass') {
            m.transparent = true;
            m.opacity = 0.36;
            m.emissive.setRGB(0.023, 0.052, 0.078);
            m.onBeforeCompile = (shader) => {
              shader.vertexShader =
                'varying float glassZ;\n' +
                shader.vertexShader.replace(
                  '#include <worldpos_vertex>',
                  `
                #include <worldpos_vertex>
                glassZ=(modelMatrix*vec4(transformed,1.)).z;
              `
                );
              shader.fragmentShader =
                'varying float glassZ;\n' +
                shader.fragmentShader.replace(
                  '#include <emissivemap_fragment>',
                  `
                #include <emissivemap_fragment>
                totalEmissiveRadiance*=.4+1.8*smoothstep(6.54,7.22,glassZ);
              `
                );
            };
            m.depthWrite = false;
            part.castShadow = false;
          }
        });
        // Coordinates are in the station's original metres, before the ENU rotation.
        this._porchDetails(scene);
        const timber=(await this.stationTrim)?.getObjectByName('KeeperTimber');
        if(timber){
          timber.material=new T.MeshPhongMaterial({vertexColors:true,shininess:11,specular:0x121817});
          timber.castShadow=timber.receiveShadow=true;
          scene.add(timber);
          this.keeperTimber=timber;
        }
        this.keeperShell = scene;
        g.add(scene);
        island.add(g);
        this._beacon(g, -3.6 * scale, 0.6 * scale, 25.32 * scale);
      } catch (error) {
        console.warn('Using procedural light station', error);
        this._fallbackStation(island);
      }
      this.islandShadowsDirty = true;
    }

    _porchDetails(station) {
      const T = this.T;
      const fittings = new T.Group();
      const brass = new T.MeshPhongMaterial({ color: 0xc49a5d, specular: 0x9b7745, shininess: 22 });
      const enamel = new T.MeshPhongMaterial({ color: 0x24322e, specular: 0x524a40 });
      const opal = new T.MeshLambertMaterial({ color: 0xe7e0ca, emissive: 0x43351d });
      const fit = (geo, mat, x, y, z) => {
        const part = new T.Mesh(geo, mat);
        part.position.set(x, y, z);
        part.castShadow = part.receiveShadow = true;
        fittings.add(part);
      };
      const knob = new T.SphereGeometry(0.041, 10, 7);
      fit(knob, brass, 4.055, 2.89, 2.707);
      fit(knob, brass, -3.245, 2.47, 2.855);
      fit(new T.BoxGeometry(0.31, 0.066, 0.018), brass, 3.7, 2.685, 2.685);
      fit(new T.BoxGeometry(0.237, 0.02, 0.012), enamel, 3.7, 2.686, 2.695);
      // A cast bracket and opal bulkhead light beside the keeper's door.
      fit(new T.BoxGeometry(0.1, 0.19, 0.29), enamel, 4.52, 3.66, 2.75);
      fit(new T.CylinderGeometry(0.058, 0.178, 0.117, 16), enamel, 4.52, 3.608, 2.926);
      fit(new T.SphereGeometry(0.084, 14, 10), opal, 4.52, 3.503, 2.926);
      station.add(fittings);
    }

    _beacon(g, x, y, z) {
      const T = this.T;
      const pivot = (this.lighthouseBeam = new T.Group());
      pivot.position.set(x, y, z);
      g.add(pivot);
      const beam = new T.ConeGeometry(2.5, 38, 32, 1, true).translate(0, -19, 0).rotateZ(Math.PI / 2);
      const mat = new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
        side: T.DoubleSide,
        vertexShader:
          'varying float fade;void main(){fade=uv.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: 'varying float fade;void main(){gl_FragColor=vec4(1.,.82,.46,.043*pow(fade,3.));}'
      });
      for (const a of [0, Math.PI]) {
        const m = new T.Mesh(beam, mat);
        m.rotation.z = a;
        pivot.add(m);
      }
    }

    _fallbackStation(island) {
      const T = this.T,
        g = new T.Group();
      island.add(g);
      g.position.set(2.2, -1.5, 5.55);
      const enamel = (color) => new T.MeshPhongMaterial({ color, shininess: 16, specular: 0x141414 });
      const red = enamel(0xba3019),
        chalk = enamel(0xeae5d8),
        iron = enamel(0x24323c),
        glass = enamel(0x184057);
      chalk.side = T.DoubleSide;
      const add = (geo, mat, x, y, z) => {
        const m = new T.Mesh(geo, mat);
        m.position.set(x, y, z);
        g.add(m);
        return m;
      };
      const drum = (base, top, z, h, mat) =>
        add(new T.CylinderGeometry(top, base, h, 36).rotateX(Math.PI / 2), mat, 0, 0, z + h * 0.5);
      const box = (x, y, z, w, d, h, m) => add(new T.BoxGeometry(w, d, h), m, x, y, z);
      drum(2.54, 2.35, -1.5, 1.9, iron);
      drum(2.4, 2.4, 0.38, 0.22, chalk);
      for (let i = 0; i < 5; i++) {
        const r = 1.78 - i * 0.15;
        drum(r, r - 0.15, 0.6 + i * 2.18, 2.18, i % 2 ? red : chalk);
        const a = -0.85 + (i % 2) * 0.28;
        const tile = box(
          Math.cos(a) * (r - 0.046),
          Math.sin(a) * (r - 0.046),
          1.6 + i * 2.18,
          0.105,
          0.42,
          0.86,
          iron
        );
        tile.rotation.z = a;
      }
      drum(1.04, 1.67, 11.5, 0.56, chalk);
      drum(1.74, 1.74, 12.06, 0.17, iron);
      for (const z of [12.65, 13.07]) add(new T.TorusGeometry(1.62, 0.04, 6, 40), iron, 0, 0, z);
      for (let i = 0; i < 14; i++) {
        const a = (i * Math.PI) / 7;
        box(1.62 * Math.cos(a), 1.62 * Math.sin(a), 12.65, 0.05, 0.05, 0.88, iron);
        box(Math.cos(a), Math.sin(a), 13.48, 0.067, 0.067, 1.57, iron);
      }
      drum(1.08, 1.08, 12.22, 0.53, red);
      drum(0.95, 0.95, 12.75, 1.43, new T.MeshBasicMaterial({ color: 0xffe5a0 }));
      drum(1.28, 1.28, 14.18, 0.17, iron);
      drum(1.31, 0.16, 14.35, 0.91, red);
      drum(0.07, 0.045, 15.22, 0.98, iron);
      this.towerTarget = new T.Vector3(island.position.x + 2.2, island.position.y - 1.5, 10);
      // Keepers' quarters and pitched tile roof.
      box(-4, -2, -0.1, 4, 2.85, 3.4, chalk);
      for (const sign of [-1, 1]) box(-4, -2 + sign * 0.77, 1.99, 4.46, 1.94, 0.19, red).rotation.x = -sign * 0.54;
      for (let i = 0; i < 3; i++) box(-5.38 + 1.36 * i, -3.44, 0.75, 0.64, 0.09, 0.95, glass);
      box(-5, -1.7, 2.43, 0.48, 0.48, 1.68, chalk);
      box(-5, -1.7, 3.26, 0.6, 0.6, 0.16, iron);
      box(-4, -3.46, 0.13, 4.08, 0.15, 0.23, iron);
      box(-4, -3.46, 1.51, 4.32, 0.15, 0.13, iron);
      const roofEnd = new T.Shape();
      roofEnd.moveTo(0, -1.42);
      roofEnd.lineTo(-0.89, 0);
      roofEnd.lineTo(0, 1.42);
      for (const sign of [-1, 1]) {
        const end = new T.ShapeGeometry(roofEnd).rotateY((sign * Math.PI) / 2);
        if (sign < 0) end.scale(1, 1, -1);
        add(end, chalk, -4 + sign * 2, -2, 1.6);
      }

      this._beacon(g, 0, 0, 13.5);
    }

    _buildBuoys() {
      const T = this.T;
      const paint = 0xf25313,
        shade = 0xbe330c,
        steel = 0x929ea2,
        ink = 0x192128,
        ivory = 0xfff1dc;
      const base = new T.Group();
      const colorCache = new Map();
      function add(geo, color, x = 0, y = 0, z = 0) {
        if (!colorCache.has(color)) colorCache.set(color, new T.Color(color).convertSRGBToLinear());
        const m = new T.Mesh(geo, null);
        m.position.set(x, y, z);
        m.userData.tint = colorCache.get(color);
        base.add(m);
        return m;
      }
      function drum(r, z, h, color, x = 0, y = 0, n = 36) {
        return add(new T.CylinderGeometry(r, r, h, n).rotateX(Math.PI / 2), color, x, y, z);
      }
      function ring(r, t, z, color) {
        return add(new T.TorusGeometry(r, t, 8, 48), color, 0, 0, z);
      }
      function bar(a, b, r, color) {
        const p = new T.Vector3(...a),
          q = new T.Vector3(...b),
          delta = q.clone().sub(p);
        const m = add(new T.CylinderGeometry(r, r, delta.length(), 8), color);
        m.position.lerpVectors(p, q, 0.5);
        m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), delta.normalize());
        return m;
      }
      function turn(profile, color) {
        add(
          new T.LatheGeometry(
            profile.map((p) => new T.Vector2(...p)),
            56
          ).rotateX(Math.PI / 2),
          color
        );
      }

      // Rounded flotation collar, recessed rubber rubbing strake, counterweight and deck hatch.
      turn(
        [
          [0, -0.82],
          [0.18, -0.82],
          [0.2, -0.76],
          [0.2, -0.45],
          [0.48, -0.28],
          [0.64, -0.18],
          [0.7, -0.04]
        ],
        ink
      );
      turn(
        [
          [0.7, -0.04],
          [0.743, 0.065],
          [0.753, 0.14],
          [0.746, 0.265],
          [0.734, 0.322],
          [0.695, 0.37],
          [0.59, 0.4],
          [0, 0.4]
        ],
        paint
      );
      ring(0.742, 0.042, 0.136, ink);
      ring(0.749, 0.013, 0.207, shade);
      ring(0.67, 0.013, 0.382, shade);
      drum(0.316, 0.411, 0.041, shade);
      drum(0.29, 0.439, 0.025, steel);
      drum(0.25, 0.455, 0.021, ink);
      for (let i = 0; i < 16; i++) {
        const a = (i * Math.PI) / 8,
          x = Math.cos(a),
          y = Math.sin(a);
        drum(0.011, 0.46, 0.02, steel, 0.273 * x, 0.273 * y, 6);
        if (i % 2 === 0) {
          const eye = add(new T.TorusGeometry(0.05, 0.014, 8, 16), steel, x * 0.538, y * 0.538, 0.419);
          eye.rotation.set(Math.PI / 2, 0, a, 'ZXY');
          drum(0.056, 0.406, 0.016, shade, 0.538 * x, 0.538 * y, 16);
        }
      }
      // Four welded legs with a double bay of bracing and a radar reflector.
      function joint(i, k) {
        const a = Math.PI / 4 + (i * Math.PI) / 2,
          r = [0.428, 0.313, 0.196][k];
        return [Math.cos(a) * r, Math.sin(a) * r, [0.41, 0.93, 1.47][k]];
      }
      for (let i = 0; i < 4; i++) {
        const [x, y] = joint(i, 0);
        drum(0.072, 0.426, 0.043, shade, x, y, 12);
        bar(joint(i, 0), joint(i, 2), 0.032, paint);
        for (let k = 0; k < 2; k++) {
          bar(joint(i, k), joint(i + 1, k + 1), 0.014, paint);
          bar(joint(i + 1, k), joint(i, k + 1), 0.014, paint);
          bar(joint(i, k + 1), joint(i + 1, k + 1), 0.021, shade);
        }
      }
      drum(0.089, 0.678, 0.412, ink);
      for (const angle of [0, Math.PI * 0.5])
        add(new T.BoxGeometry(0.334, 0.009, 0.335), steel, 0, 0, 0.686).rotation.z = angle;
      drum(0.176, 0.686, 0.011, steel);
      // Split photovoltaic modules facing outward on all four sides.
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        const plate = (w, h, d, c, x, z) => {
          const m = add(new T.BoxGeometry(w, h, d), c);
          m.rotation.set(0, -0.21, a, 'ZYX');
          m.position.set(0.219 * Math.cos(a) - x * Math.sin(a), 0.219 * Math.sin(a) + x * Math.cos(a), 1.19 + z);
          return m;
        };
        plate(0.028, 0.353, 0.373, steel, 0, 0);
        const cells = plate(0.014, 0.323, 0.345, 0x162f54, 0, 0);
        cells.translateX(0.019);
        for (let j = -2; j <= 2; j++) {
          plate(0.003, 0.003, 0.344, 0x869bb0, j * 0.055, 0).translateX(0.028);
          plate(0.003, 0.324, 0.003, 0x60768c, 0, 0)
            .translateX(0.028)
            .translateZ(j * 0.058);
        }
      }
      drum(0.285, 1.485, 0.066, paint);
      drum(0.224, 1.595, 0.166, ivory);
      ring(0.231, 0.012, 1.665, steel);
      drum(0.254, 1.7, 0.062, paint);
      drum(0.13, 1.762, 0.07, ink);
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        const x = 0.114 * Math.cos(a),
          y = 0.114 * Math.sin(a);
        bar([x, y, 1.78], [x, y, 1.958], 0.007, steel);
      }
      for (let i = 0; i < 5; i++) ring(0.103, 0.006, 1.814 + 0.03 * i, 0xcb7715);
      drum(0.117, 1.964, 0.031, ink);
      drum(0.083, 1.983, 0.013, steel);
      bar([-0.17, 0, 1.71], [-0.17, 0, 2.144], 0.008, ink);
      drum(0.019, 1.767, 0.084, ink, -0.17, 0, 12);
      // Bake rigid painted parts into one shared draw call per buoy.
      const pos = [],
        nor = [],
        col = [],
        idx = [];
      for (const part of base.children) {
        part.updateMatrix();
        const geo = part.geometry.applyMatrix4(part.matrix),
          start = pos.length / 3;
        const { position, normal } = geo.attributes;
        const c = part.userData.tint;
        pos.push(...position.array);
        nor.push(...normal.array);
        for (let i = 0; i < position.count; i++) {
          const z = position.getZ(i);
          const light = 0.66 + 0.34 * T.MathUtils.smoothstep(z, -0.01, 0.29);
          col.push(c.r * light, c.g * light, c.b * light);
        }
        for (const j of geo.index.array) idx.push(j + start);
        geo.dispose();
      }
      const merged = new T.BufferGeometry();
      merged.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      merged.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
      merged.setAttribute('color', new T.Float32BufferAttribute(col, 3));
      merged.setIndex(idx);
      const mat = this.submerged(
        new T.MeshPhongMaterial({ vertexColors: true, shininess: 27, specular: 0x111317 })
      );
      const flare = document.createElement('canvas');
      flare.width = flare.height = 96;
      const ctx = flare.getContext('2d'),
        grad = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
      grad.addColorStop(0, '#fff9c8');
      grad.addColorStop(0.18, '#ffd5529e');
      grad.addColorStop(1, '#ffab1300');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 96, 96);
      const glowMat = new T.SpriteMaterial({
        map: new T.CanvasTexture(flare),
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending
      });
      const lens = new T.CylinderGeometry(0.1, 0.107, 0.16, 24).rotateX(Math.PI / 2);
      const chainMat = this.submerged(new T.MeshPhongMaterial({ color: 0x444842, shininess: 8 }));
      const link = new T.TorusGeometry(0.036, 0.008, 5, 10).scale(1, 1.72, 1);
      this.buoyCoords.forEach((b, i) => {
        const g = new T.Group();
        g.add(new T.Mesh(merged, mat));
        const lantern = new T.Mesh(lens, new T.MeshBasicMaterial({ color: 0xffd644 }));
        lantern.position.z = 1.874;
        const glow = new T.Sprite(glowMat);
        glow.scale.setScalar(0.78);
        glow.position.z = 1.878;
        glow.renderOrder = 21;
        g.add(lantern, glow);
        const panel = document.createElement('canvas');
        panel.width = 512;
        panel.height = 128;
        const pen = panel.getContext('2d');
        pen.fillStyle = '#fff4db';
        pen.fillRect(0, 0, 512, 128);
        pen.fillStyle = '#152129';
        pen.font = 'bold 101px Consolas';
        pen.textAlign = 'center';
        pen.fillText('B-0' + (i + 1), 256, 96);
        const code = new T.CanvasTexture(panel);
        code.encoding = T.sRGBEncoding;
        code.wrapS = T.RepeatWrapping;
        code.repeat.x = 3;
        code.offset.x = -0.25;
        const band = new T.Mesh(
          new T.CylinderGeometry(0.225, 0.225, 0.122, 48, 1, true).rotateX(Math.PI / 2),
          new T.MeshLambertMaterial({ map: code })
        );
        band.position.z = 1.589;
        g.add(band);
        g.position.set(b.x, b.y, 0);
        this.root.add(g);
        const bottom = this.seabedZ(b.x, b.y);
        const count = Math.ceil((-bottom - 0.72) / 0.101);
        const chain = new T.InstancedMesh(link, chainMat, count);
        const piece = new T.Object3D();
        for (let j = 0; j < count; j++) {
          piece.position.z = j / count;
          piece.rotation.set(Math.PI / 2, 0, j % 2 ? Math.PI / 2 : 0, 'ZXY');
          piece.scale.set(1, 1 / (-bottom - 0.72), 1);
          piece.updateMatrix();
          chain.setMatrixAt(j, piece.matrix);
        }
        chain.position.set(b.x, b.y, bottom);
        chain.frustumCulled = false;
        this.benthic.add(chain);
        this.buoys.push({ group: g, x: b.x, y: b.y, lantern, glow, chain, phase: b.x * 0.3 });
      });
    }

    // Compile the textured variant with no pixels, tube or fixtures allocated.
    prepareJacket() {
      if(!this.jacket){
        const T=this.T,slot=new T.Texture();
        this.jacket=this.submerged(new T.MeshPhongMaterial({
          color:0xbaa47e,shininess:9,specular:0x242c31,
          map:slot,normalMap:slot,normalScale:new T.Vector2(.85,.85)
        }));
      }
      return this.jacket;
    }

    _buildPipeline() {
      const T = this.T,
        route = this.route,
        length = route.getLength();
      const concrete = this._texture('coast/concrete_Diffuse.jpg');
      const normal = this._texture('coast/concrete_nor_gl.jpg', 1, false);
      const finish = (color, shine, rough = false) =>
        this.submerged(
          new T.MeshPhongMaterial({
            color,
            shininess: shine,
            specular: 0x242c31,
            ...(rough ? { map: concrete, normalMap: normal, normalScale: new T.Vector2(0.85, 0.85) } : {})
          })
        );
      const jacket=this.prepareJacket();
      jacket.map=concrete;
      jacket.normalMap=normal;
      jacket.needsUpdate=true;
      const joint = finish(0x383936, 17, true);
      const steel = finish(0x768184, 35, true),
        zinc = finish(0xc2c5b9, 26, true);
      const base = finish(0x949588, 5, true),
        seam = finish(0x302e28, 8);
      const enamel = finish(0xf7ad32, 24, true);
      const geo = new T.TubeGeometry(route, Math.ceil(length * 4), 0.325, 36, false);
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) * length) / 2.04);
      this.pipeMesh = new T.Mesh(geo, jacket);
      this.benthic.add(this.pipeMesh);

      // Each fitting uses the local pipe axis (+Y), maintaining an upright saddle even in bends.
      const mount = (s) => {
        const t = Math.min(1, Math.max(0, s / length));
        const obj = new T.Group(),
          y = route.getTangentAt(t);
        const x = new T.Vector3(y.y, -y.x, 0).normalize(),
          z = new T.Vector3().crossVectors(x, y);
        obj.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, z));
        obj.position.copy(route.getPointAt(t));
        obj.userData.pipeBound=new T.Sphere(obj.position,2.8);
        this.benthic.add(obj);
        return obj;
      };
      const collar = (g, y, r, w, mat, theta = 0, span = Math.PI * 2) => {
        const m = new T.Mesh(new T.CylinderGeometry(r, r, w, 36, 1, false, theta, span), mat);
        m.position.y = y;
        g.add(m);
        return m;
      };
      for (let s = 0; s <= length; s += 0.13) {
        const p = route.getPointAt(s / length),
          d = route.getTangentAt(s / length);
        this._shadow(p.x, p.y, 0.96, 0.56, 0.32, Math.atan2(d.y, d.x) + Math.PI * 0.5);
      }
      const offsets = this.pipelinePoints.map((p, k) => {
        let closest = Infinity,
          offset = 0;
        for (let i = 0; i <= 600; i++) {
          const q = route.getPointAt(i / 600),
            d = (p[0] - q.x) ** 2 + (p[1] - q.y) ** 2;
          if (d < closest) {
            closest = d;
            offset = (i * length) / 600;
          }
        }
        return offset;
      });
      this.inspectionSites = [];
      const boltGeo = new T.CylinderGeometry(0.027, 0.027, 0.056, 6);
      const rnd = seededRandom(722);
      for (let i = 0; i < offsets.length; i++) {
        const s = offsets[i];
        // Field-applied sleeve with raised circumferential weld and retaining bands.
        const g = mount(s);
        collar(g, 0, 0.339, 0.54, joint);
        collar(g, 0, 0.349, 0.032, steel);
        for (const side of [-1, 1]) {
          collar(g, side * 0.226, 0.353, 0.046, steel);
          collar(g, side * 0.29, 0.331, 0.018, seam);
        }
        // Separate halves of a sacrificial bracelet anode leave a visible longitudinal gap.
        if (i % 3 === 0) {
          const a = mount(s + (i === offsets.length - 1 ? -1.64 : 1.64));
          collar(a, 0, 0.34, 0.39, seam);
          for (const side of [0, Math.PI]) {
            collar(a, 0, 0.372, 0.34, zinc, side + 0.049, Math.PI - 0.098);
          }
        }
        // Intermittent concrete sleepers and rubber isolation pad.
        const foot = mount(s + (i === offsets.length - 1 ? -0.88 : 0.88));
        const slab = new T.Mesh(new T.BoxGeometry(1.62, 0.56, 0.42), base);
        slab.position.z = -0.57;
        const pad = new T.Mesh(new T.BoxGeometry(0.77, 0.47, 0.055), joint);
        pad.position.z = -0.34;
        foot.add(slab, pad);
        this._shadow(foot.position.x, foot.position.y, 1.44, 0.68, 0.9, foot.rotation.z);
        for (const sign of [-1, 1]) {
          const stop = new T.Mesh(new T.BoxGeometry(0.17, 0.45, 0.17), base);
          stop.position.set(sign * 0.32, 0, -0.283);
          stop.rotation.y = -sign * 0.42;
          foot.add(stop);
        }
        if (i === 0 || i === 4 || i === offsets.length - 1) {
          // Bolted spool flanges only at removable sections.
          const f = mount(s + (i === offsets.length - 1 ? -3.45 : 3.45));
          this.inspectionSites.push(f);
          collar(f, 0, 0.408, 0.09, seam);
          for (const sign of [-1, 1]) {
            collar(f, 0.071 * sign, 0.445, 0.108, steel);
            collar(f, 0.16 * sign, 0.373, 0.068, joint);
            collar(f, 0.28 * sign, 0.33, 0.092, enamel);
            for (let b = 0; b < 16; b++) {
              const ang = (b * Math.PI) / 8;
              const nut = new T.Mesh(boltGeo, zinc);
              nut.position.set(0.392 * Math.sin(ang), sign * 0.144, 0.392 * Math.cos(ang));
              nut.rotation.y = ang;
              f.add(nut);
            }
          }
          // Stencilled station ID, wrapped around the jacket, legible from above.
          const card = document.createElement('canvas');
          card.width = 512;
          card.height = 128;
          const ctx = card.getContext('2d');
          ctx.fillStyle = '#e2b052';
          ctx.fillRect(0, 0, 512, 128);
          ctx.fillStyle = '#23251f';
          ctx.font = 'bold 82px Consolas';
          ctx.textAlign = 'center';
          ctx.fillText('PL-0' + (i + 1) + '  >>', 256, 94);
          for (let j = 0; j < 1700; j++) ctx.clearRect(rnd() * 512, rnd() * 128, rnd() * 5, rnd() * 4);
          const tex = new T.CanvasTexture(card);
          tex.encoding = T.sRGBEncoding;
          tex.center.set(0.5, 0.5);
          tex.rotation = Math.PI / 2;
          const label = this.submerged(new T.MeshPhongMaterial({ map: tex, alphaTest: 0.4 }));
          const decal = new T.Mesh(new T.CylinderGeometry(0.332, 0.332, 0.84, 32, 1, true, 0.01, 0.66), label);
          decal.position.y = 0.88;
          f.add(decal);
        }
        const light = new T.Mesh(new T.SphereGeometry(0.046, 10, 8), new T.MeshBasicMaterial({ color: 0x4adcb8 }));
        light.position.set(0.61, 0, -0.165);
        const socket = new T.Mesh(new T.CylinderGeometry(0.07, 0.09, 0.19, 10), joint);
        socket.rotation.x = Math.PI / 2;
        socket.position.set(0.61, 0, -0.26);
        foot.add(light, socket);
        this.beaconLights.push({ mesh: light, phase: i * 0.8 });
      }

      // Small clustered encrustations favour the lower sides of the jacket.
      const shells = new T.InstancedMesh(
        new T.CylinderGeometry(0.49, 1, 0.83, 8, 1, true).rotateX(Math.PI / 2),
        base,
        1500
      );
      const tmp = new T.Object3D();
      for (let k = 0; k < 125; k++) {
        const start = rnd() * 0.99,
          angle = (0.55 + rnd() * 1.9) * (rnd() > 0.5 ? -1 : 1);
        for (let i = 0; i < 12; i++) {
          const t = start + rnd() * 0.006,
            a = angle + (rnd() - 0.5) * 0.55;
          const p = route.getPointAt(t),
            v = route.getTangentAt(t);
          const r = 0.009 + rnd() ** 2 * 0.032;
          const side = new T.Vector3(v.y, -v.x, 0).normalize();
          const normal = new T.Vector3()
            .crossVectors(side, v)
            .multiplyScalar(Math.cos(a))
            .addScaledVector(side, Math.sin(a));
          tmp.position.copy(p).addScaledVector(normal, 0.325);
          tmp.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), normal);
          tmp.scale.set(r, r * 0.9, r * 1.25);
          tmp.updateMatrix();
          shells.setMatrixAt(k * 12 + i, tmp.matrix);
          shells.setColorAt(k * 12 + i, new T.Color().setHSL(0.055 + rnd() * 0.18, 0.33, 0.17 + rnd() * 0.64));
        }
      }
      this.encrustations = shells;
      this.benthic.add(shells);
      for(const part of this.benthic.children){
        if(part.userData.pipeBound || part===this.pipeMesh || part===shells)
          part.traverse(child=>{if(child.isMesh)child.receiveShadow=true;});
      }
      this.ao.value.needsUpdate = true;
    }

    /**
     * Compute autonomous steering command for surface obstacle avoidance or UUV pipeline following.
     */
    computeAutopilot(mode, coupler, isUUV, sternExtra = 0) {
      if (isUUV) {
        // Follow subsea pipeline waypoints
        const [x, y] = this.pipelinePoints[this.pipeIdx];
        if (Math.hypot(x - coupler.east, y - coupler.north) < 2.8) {
          if (this.pipeIdx === this.pipelinePoints.length - 1) this.pipeDirection = -1;
          if (this.pipeIdx === 0) this.pipeDirection = 1;
          this.pipeIdx += this.pipeDirection;
        }
        const target = this.pipelinePoints[this.pipeIdx];
        const desiredHeading = Math.atan2(target[0] - coupler.east, target[1] - coupler.north);
        const err = wrapAngle(desiredHeading - coupler.heading);
        const rudder = Math.max(-0.52, Math.min(0.52, -err * 1.35));

        return { force: 18, rudder, avoiding: false, label: `管道巡检点 #${this.pipeIdx + 1}` };
      }

      const berth = this.harborMode && this.station?.berth;
      // The bow trails during sternway, the propulsion unit trails otherwise.
      // Turn only in the fairway clear of both the short and the long fingers.
      const reverse = Math.sin(coupler.heading) > 0;
      const trailing = coupler.length * .5 + (reverse ? 0 : sternExtra);
      const tip = berth && (this.station.fingers || []).reduce((edge,f) => Math.min(edge, f.tip), berth.tip ?? 0);
      if (!berth || this.patrolIdx !== 0 || this.castOff?.boat !== coupler) this.castOff = null;
      if (
        this.harborMode &&
        this.patrolIdx === 0 &&
        berth &&
        coupler.east > Math.min(-.75, tip - trailing - 1.1) &&
        (this.castOff?.phase === 'lane' || (!this.castOff && coupler.east >= (berth.tip ?? 0) - trailing)) &&
        Math.abs(coupler.north - berth.y) < berth.beam * 0.5 &&
        Math.abs(Math.sin(coupler.heading)) > 0.4
      ) {
        if (this.castOff?.phase !== 'lane') this.castOff = {boat:coupler, phase:'lane'};
        const reference = (reverse ? Math.PI / 2 : -Math.PI / 2) + Math.atan2(berth.y - coupler.north, 3);
        const rudder = Math.max(
          -0.52,
          Math.min(0.52, 1.6 * wrapAngle(reference - coupler.heading) - 1.3 * coupler.r)
        );
        return {
          departure: berth,
          force: coupler.sailArea ? (reverse ? -34 : 45) : reverse ? -6 : 12,
          rudder: reverse ? -rudder : rudder,
          avoiding: false,
          label: berth.id + (coupler.sailArea ? ' 辅机' : '') + (reverse ? ' 倒车出港' : ' 直行出港')
        };
      }
      const shortHull = !this.harborMode && coupler.length <= 2;
      const patrol = shortHull ? this.lighthousePatrol : this.patrolLoop;
      this.patrolIdx %= patrol.length;
      if (shortHull && Math.hypot(patrol[this.patrolIdx][0] - coupler.east, patrol[this.patrolIdx][1] - coupler.north) < 10)
        this.patrolIdx = (this.patrolIdx + 1) % patrol.length;
      const target = this.harborMode && this.patrolIdx === 0 ? [0, -15] : patrol[this.patrolIdx];
      let dx = target[0] - coupler.east;
      let dy = target[1] - coupler.north;
      if (Math.hypot(dx, dy) < 5.0) {
        this.patrolIdx = (this.patrolIdx + 1) % patrol.length;
      }
      const goalLen = Math.hypot(dx, dy) || 1;
      let vx = dx / goalLen;
      let vy = dy / goalLen;
      let avoiding = false;

      let siteAvoidance = false;
      const stationObstacles = this.station?.obstacles || [];
      const obstacles = [
        ...stationObstacles,
        ...this.reefs.map((r) => ({ x: r.x, y: r.y, r: r.r + 4.8 })),
        ...this.islands.map((i) => ({ x: i.x, y: i.y, r: Math.max(i.rx, i.ry) + 5.5 }))
      ];
      for (const obs of obstacles) {
        const ox = coupler.east - obs.x;
        const oy = coupler.north - obs.y;
        const d = Math.hypot(ox, oy);
        if (d < obs.r && d > 0.1) {
          const push = ((obs.r - d) / obs.r) * 2.6;
          vx += (ox / d) * push;
          vy += (oy / d) * push;
          if (stationObstacles.includes(obs)) siteAvoidance = true;
          avoiding = true;
        }
      }
      const desiredHeading = Math.atan2(vx, vy);
      const err = wrapAngle(desiredHeading - coupler.heading);
      const rudder = Math.max(-0.52, Math.min(0.52, err * 1.4));
      // A displacement hull cannot pivot at the end of a narrow slip. In
      // the basin make one backing turn before taking the first northbound
      // leg. Latch the phase so crossing the exit line cannot re-arm it.
      if (this.castOff && this.patrolIdx === 0) {
        const trip = this.castOff;
        const east = coupler.east, headingX = Math.sin(coupler.heading);
        if (trip.phase === 'lane') trip.phase = coupler.u < 0 ? 'back' : 'turn';
        // Turning space between the western reef / solar field and the pier.
        // Small hulls can complete a forward turn without another gear change.
        if (trip.phase === 'turn' && coupler.length > 3 && east < -14 && headingX < -.45)
          trip.phase = 'back';
        if (trip.phase === 'back' && (Math.abs(err) < .31 ||
            (headingX > 0 && east < -22) || (headingX < 0 && east > -4)))
          trip.phase = 'out';
        const backing = trip.phase === 'back';
        const steer = Math.max(-.52, Math.min(.52, 1.45 * err - 1.7 * coupler.r));
        return {
          motoring: !!coupler.sailArea,
          force: coupler.sailArea ? (backing ? -40 : 45) : backing ? -14 : 18,
          rudder: coupler.u < 0 ? -steer : steer,
          avoiding,
          label: backing ? '港池倒车转向' : '驶向港口航点'
        };
      }
      return {
        force: avoiding ? 14 : 20,
        rudder: shortHull ? Math.max(-.52, Math.min(.52, rudder - .25 * coupler.r)) : rudder,
        avoiding,
        label: siteAvoidance
          ? '场站避障中'
          : avoiding
            ? '礁石避障中'
            : `${this.harborMode ? '场站巡航点' : '巡航点'} #${this.patrolIdx + 1}`
      };
    }

    update(waveField, t) {
      this.station?.update(waveField, t);
      if (this.lighthouseBeam) {
        this.lighthouseBeam.rotation.z = t * 0.65;
        if (this.lens) this.lens.rotation.y = t * 0.65;
      }
      for (const b of this.buoys) {
        const s = waveField.sample(b.x, b.y, t);
        b.group.position.z = s.z;
        b.group.rotation.set(Math.atan(s.dzdy) * 0.85, -Math.atan(s.dzdx) * 0.85, 0, 'ZYX');
        if (b.lantern) {
          const flash = Math.sin(t * 4.0 + b.phase) > 0.35;
          b.lantern.material.color.setHex(flash ? 0xfff39e : 0xe57b12);
          b.glow.visible = flash;
          const anchor = new this.T.Vector3(0, 0, -0.795).applyQuaternion(b.group.quaternion);
          anchor.add(b.group.position).sub(b.chain.position);
          b.chain.scale.z = anchor.length();
          b.chain.quaternion.setFromUnitVectors(new this.T.Vector3(0, 0, 1), anchor.normalize());
        }
      }
      this.time.value = t;
      for (const b of this.beaconLights) {
        const on = Math.sin(t * 3.5 + b.phase) > 0.2;
        b.mesh.material.color.setHex(on ? 0x26ffb5 : 0x0b4032);
      }
    }
  }

  global.MarineEnvironment = MarineEnvironment;
})(window);
