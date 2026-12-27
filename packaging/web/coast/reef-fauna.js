// Reef swimmers, in metres. Local Y points towards the snout and Z towards the back.
// Every animal is one indexed mesh. All parts bend in the same rest coordinates.
(function (global) {
  'use strict';
  const {sin, cos, PI, abs, min, max, sqrt, exp, pow} = Math;
  const tau = 2 * PI;
  const sat = x => max(0, min(1, x));
  const mix = (a, b, t) => a + (b - a) * t;
  const bell = x => exp(-x * x);
  const round = (x, power) => Math.sign(x) * pow(abs(x), power);

  // Cubic interpolation preserves the round section where a broad head
  // meets a tapering neck, without a crease at each profile station.
  function profile(rows, x) {
    let i = 1;
    while (i < rows.length - 1 && rows[i][0] < x) ++i;
    const a = rows[max(0, i - 2)], b = rows[i - 1], c = rows[i], d = rows[min(i + 1, rows.length - 1)];
    const len = c[0] - b[0], t = sat((x - b[0]) / len);
    return b.slice(1).map((v, j) => {
      const k = j + 1;
      const left = (c[k] - a[k]) * len / (c[0] - a[0]);
      const right = (d[k] - v) * len / (d[0] - b[0]);
      return mix(v, c[k], t * t * (3 - 2 * t)) + t * (1 - t) * ((1 - t) * left - t * right);
    });
  }

  function sculpt(T, build, density=1) {
    const points = [], colors = [], skin = [], faces = [], palette = new Map();
    function point(x, y, z, hex, light = 1, part = 0, u = 0, v = 0) {
      if (!palette.has(hex)) palette.set(hex, new T.Color(hex).convertSRGBToLinear());
      const c = palette.get(hex);
      points.push(x, y, z);
      colors.push(c.r * light, c.g * light, c.b * light);
      skin.push(part, u, v);
    }
    // The angular dimension wraps. Only the geometry's two end rows
    // may collapse to points. This keeps side normals continuous.
    function rings(n, m, sample) {
      // Coastal residents are normally seen at 3–15 m. Preserve all parts
      // and deformation weights, thinning only their parametric ring samples.
      if(density<1){
        n=max(5,Math.round(n*density));
        m=max(8,4*Math.round(m*density/4));
      }
      for (let i = 0; i <= n; i++) {
        const first = points.length / 3;
        for (let j = 0; j < m; j++) sample(i / n, tau * j / m);
        if (i) for (let j = 0; j < m; j++) {
          const a = first + j, b = first + (j + 1) % m;
          faces.push(a - m, b - m, b, a - m, b, a);
        }
      }
    }
    function oval(x, y, z, w, l, h, color, part = 0) {
      rings(9, 16, (u, a) => {
        const b = PI * (u - .5);
        point(x + w * cos(a) * cos(b), y + l * sin(a) * cos(b), z + h * sin(b), color, 1, part);
      });
    }
    function eye(side, x, y, z, r, iris) {
      oval(side * x, y, z, .62*r, 1.25*r, 1.12*r, 0x302c23);
      oval(side * (x + .28*r), y + .08*r, z, .55*r, r, .94*r, iris);
      oval(side * (x + .47*r), y + .16*r, z, .46*r, .82*r, .81*r, 0x0a1416);
      oval(side * (x + .89*r), y + .36*r, z + .28*r, .09*r, .18*r, .16*r, 0xd7f6f3);
    }
    build({point, rings, oval, eye});
    const geo = new T.BufferGeometry();
    geo.setIndex(faces);
    geo.setAttribute('position', new T.Float32BufferAttribute(points, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    geo.setAttribute('reefPart', new T.Float32BufferAttribute(skin, 3));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    geo.boundingSphere.radius *= 1.18;
    return geo;
  }

  function greenTurtle({point, rings, oval, eye}) {
    // The carapace and plastron share a flared, scalloped margin.
    rings(62, 144, (t, a) => {
      const phi = PI * t, r = sin(phi), h = cos(phi);
      const lip = bell(h * 8), v = r * sin(a), u = r * cos(a);
      const scute = .5 + .5*cos(24 * a);
      const scale = 1 + lip * (.038 + (.009 + .014*sat(-v))*scute);
      const x = .44 * u * (1 + .15 * v) * scale;
      const y = -.055 + .6 * v * scale - .018*bell(u*7)*sat(-v);
      const ridge = .013*bell(u*6) + .009*bell((abs(u)-.52)*11);
      const z = .008 + (h > 0 ? .244 : .148) * h - .031*v*v +
        .013*lip + max(0,h)*ridge + .011*scute*bell((h-.21)*4);
      point(x, y, z, 0xe3c98c, .87 + .14*h, 1.5-.8*h, u, v);
    });
    // Neck, jaw and beak all come from one continuous set of cross-sections.
    const head = [[.27,.091,.051,-.03],[.45,.127,.091,-.027],[.57,.105,.096,-.015],
      [.64,.133,.121,.006],[.72,.143,.132,.019],[.79,.119,.109,.014],
      [.85,.071,.071,-.005],[.879,.029,.034,-.019],[.887,.001,.001,-.023]];
    rings(46, 48, (t, a) => {
      const y = mix(.27,.887,t), [w,h,z] = profile(head, y);
      const arc = sin(a), wrinkles = 1 + .025 * cos(y * 173 + cos(a)) * bell((y - .52) / .083);
      point(w * cos(a) * wrinkles, y, z + h * arc * wrinkles, 0xe4c788, .84 + .15 * arc, 3,
        y, .127 * Math.asin(arc));
    });
    for (const s of [-1,1]) {
      eye(s, .123, .756, .051, .026, 0xc4a450);
      oval(s*.026,.858,.046,.0065,.009,.0045,0x2b2823);
      rings(20, 7, (t,a) => {
        const y = .748 + .136 * t, [w,h,z] = profile(head, y);
        const dz = -.39 - .1 * sin(t * PI);
        point(s * (w * sqrt(1 - dz * dz) + .002 * cos(a)), y, z + h * dz + .003 * sin(a), 0x503922);
      });
      // Slender leading edge, wide paddle, flexible swept-back tips.
      const flipper = [[0,.315,.097,.069],[.17,.327,.12,.07],[.38,.304,.109,.055],
        [.56,.259,.119,.045],[.77,.149,.104,.032],[.92,.012,.069,.02],[1,-.122,0,0]];
      rings(42, 24, (t, a) => {
        const [center, radius, depth] = profile(flipper, t);
        const y = center + radius * cos(a), x = .201 + .865 * t;
        point(s*x, y, -.05 + depth * sin(a) + .028 * sin(t * PI), 0xe2ca90, 1, 4, x, y);
      });
      rings(32, 20, (t,a) => {
        const w = .111 * pow(sin(PI*t),.48) * (1 - .17 * cos(PI*t));
        const x = .168 + .215*t + w*cos(a), y = -.30 - .463*t + .047*cos(a);
        const z = -.06 - .052*t + .40*w*sin(a) + .04*cos(a)*sin(PI*t);
        point(s*x, y, z, 0xe4cc98, .89, 5, x, y);
      });
    }
    rings(16, 14, (t,a) => {
      const r = .052*pow(1-t,.65);
      point(r*cos(a), -.53-.242*t, -.065-.029*t + .73*r*sin(a), 0xb89e69, .77+.15*sin(a));
    });
  }

  const turtleSwim = `
    vec3 reefWarp(vec3 p) {
      float cycle = 2.04*reefTime + .23*sin(.48*reefTime);
      float s = sign(p.x);
      if (reefPart.x == 4.) {
        vec3 q = vec3(abs(p.x)-.224,p.y-.31,p.z+.05);
        float span = max(0.,q.x/.84);
        float beat = cycle - .77*span + s*.055;
        float lift = (.62+.15*cos(.39*reefTime))*sin(beat)+.1;
        float sweep = .24*cos(beat-.4)-.09;
        q.yz = reefRotate(q.yz,.47*cos(beat)*smoothstep(0.,.38,span));
        q.xz = reefRotate(q.xz,lift);
        q.xy = reefRotate(q.xy,sweep);
        p = vec3((.224+q.x)*s,.31+q.y,-.05+q.z);
      } else if (reefPart.x == 5.) {
        float rudder = max(0.,-.36-p.y);
        p.z += rudder*.26*sin(cycle-.5+s*.18);
        p.x += rudder*.13*cos(cycle);
      } else if (p.y>.42) {
        p.z += .043*smoothstep(.42,.79,p.y)*sin(.63*reefTime+.84);
      }
      return p;
    }`;
  const turtleSkin = `
    vec3 reefPaint(vec3 c, vec3 p, vec3 tag) {
      vec2 q = tag.yz;
      vec3 paint = c;
      if (tag.x>.5 && tag.x<2.5) {
        // Five vertebral plates, paired costals and the necklace of smaller marginals.
        float r = length(q);
        float y = q.y*2.81+.02;
        float zig = abs(fract(y)-.5);
        float x = abs(q.x) / sqrt(max(.16,1.-.95*q.y*q.y));
        float limit = .405-.266*zig;
        float seam = min(abs(x-limit),.32*abs(fract(y+step(limit,x)*.5)-.5));
        float angle = atan(q.x,q.y+.00001);
        float rim = .84 + .016*cos(24.*angle);
        float scale = min(abs(r-rim),r>rim ? .226*abs(fract(angle*3.82)-.5) : seam);
        float amber = reefNoise(q*9.)*.38 + reefNoise(q*32.)*.23 +
          .13*reefNoise(q*67.) + .11*sin(103.*scale+reefNoise(q*16.)*4.);
        vec3 plate = mix(vec3(.025,.033,.016),vec3(.39,.235,.062),smoothstep(.22,.84,amber));
        vec3 edge = vec3(.56,.42,.17);
        float underside = smoothstep(1.48,1.75,tag.x+.066*amber);
        float lip = 1.-smoothstep(.015,.056,abs(tag.x-1.493));
        vec3 dark = mix(vec3(.038,.031,.013),vec3(.21,.144,.075),underside);
        float border = smoothstep(.845,.885,r);
        float grain = .5+.5*cos(24.*angle);
        plate *= 1.+border*(.33*grain-.19+.12*sin(125.*r));
        plate = mix(plate,edge,.27*border+.43*lip);
        plate = mix(plate,c*(.66+.64*amber),underside);
        plate = mix(plate,edge,.53*(1.-smoothstep(.006,.027,scale)));
        paint = mix(dark,plate,smoothstep(.002,.014,scale));
      } else if (tag.x>2.5 && tag.x<5.5) {
        // Irregular horny plates with narrow cream seams.
        vec2 uv = q * (tag.x<3.5 ? 18. : 20.);
        vec2 cell = floor(uv), f = fract(uv);
        float near1 = 2., near2 = 2., pigment = 0.;
        for (int i=-1; i<=1; i++) for (int j=-1; j<=1; j++) {
          vec2 d = vec2(float(i),float(j));
          float h = reefHash(cell+d);
          vec2 offset = vec2(h,reefHash(cell+d+8.));
          float dist = length(d + .24 + .52*offset - f);
          if(dist < near1) { near2=near1; near1=dist; pigment=h; }
          else near2 = min(near2,dist);
        }
        vec3 spot = mix(vec3(.038,.031,.014),vec3(.185,.149,.071),pigment);
        float mask = smoothstep(.043,.144,near2-near1);
        if (tag.x<3.5) mask *= smoothstep(.48,.66,p.y)*smoothstep(-.082,-.036,q.y)*(1.-smoothstep(.814,.88,p.y));
        else mask *= smoothstep(-.164,-.078,p.z);
        paint = mix(c*.77,spot,mask);
      }
      return paint;
    }`;
  // A single foil across the entire disc. The fluid crease travels outward
  // to the trailing tips; dorsal and pelvic fins stay attached to the trunk.
  function oceanManta({point, rings, oval, eye}) {
    const sections = [[0,.71,-.733,.176],[.136,.706,-.691,.167],[.25,.684,-.61,.129],
      [.325,.588,-.536,.096],[.445,.479,-.48,.073],[.65,.387,-.417,.058],
      [.89,.272,-.382,.043],[1.105,.124,-.371,.032],[1.323,-.081,-.39,.022],
      [1.46,-.257,-.446,.012],[1.55,-.514,-.514,0]];
    rings(108, 52, (t,a) => {
      const x = (t-.5) * 3.1, span = abs(x);
      const [front, back, h] = profile(sections, span);
      const u = .5 + .5*cos(a), y = mix(back,front,u);
      const lead = min(.95, max(0,.87 - span));
      const camber = sat((front-back)*2.1);
      const z = h * round(sin(a),1 - .35 * lead) * (.47 + .98*u) +
        .038*sin(u*PI)*camber - .037*span*span - .048 * pow(u,6) * lead;
      point(x,y,z,0x25374a, .8 + .25*u, 1, sin(a), u);
    });
    // The cephalic lobes curl into funnels, opening towards the mouth.
    for (const s of [-1,1]) {
      rings(28,26,(t,a) => {
        const width = (.098 - .046*t) * sqrt(sat((1-t)*8));
        const y = .526 + .486*t;
        const x = .234 + .076*sin(PI*t) - .051*t*t + width*cos(a);
        const curl = sin(2.68*t);
        const z = -.021 + .108*t*t + width*(.48*sin(a)*(1-.62*t)+curl*(cos(a)+.72*cos(a)**2));
        const rolled = sin(a)>.03 || abs(cos(a))>.83;
        point(s*x,y,z, rolled ? 0x1a2d39 : 0xc4d1c8);
      });
      oval(s*.263,.521,.051,.067,.117,.061,0x223448);
      eye(s,.307,.557,.054,.037,0x878674);
      oval(s*.245,.383,.109,.039,.056,.013,0x10222d);
      // The trailing pelvic fins taper continuously into the base of the whip.
      rings(17,14,(t,a)=>{
        const w=.124*sqrt(1-t)*(.93+.11*sin(PI*t));
        const x=.134+.055*t+w*cos(a);
        const z=-.025-.022*t+.32*w*sin(a);
        point(s*x,-.507-.326*t,z,sin(a)>0 ? 0x253243 : 0x889ea3);
      });
    }
    // An arched black oral cavity framed by a pale lower lip.
    rings(28,20,(t,a) => {
      const x = (t-.5)*.466, curve = sqrt(max(0,1-(2*t-1)**2));
      point(x,.681+.038*curve+.018*cos(a),-.052+.056*curve*sin(a),0x08161f);
    });
    rings(24,10,(t,a) => {
      const x = (t-.5)*.46, curve = sqrt(max(0,1-(2*t-1)**2));
      point(x,.681+.036*curve+.012*cos(a),-.052-.052*curve+.012*sin(a),0xcad5ce);
    });
    rings(20,16,(t,a) => {
      point(.04*(1-t)*sin(a),-.576-.24*t + .152*(1-t)*cos(a), .01+.198*t, 0x1a2b3a);
    });
    rings(48,10,(t,a) => {
      const r = .043*exp(-10*t) + .013*(1-t) + .001;
      point(r*cos(a),-.6-1.55*t, r*sin(a)-.082*t-.009,0x233340);
    });
  }
  const mantaSwim = `
    vec3 reefWarp(vec3 p) {
      float u = max(0.,(abs(p.x)-.214)/1.34);
      float beat = 1.62*reefTime + .2*sin(.37*reefTime) - 1.32*u + .86*p.y
        + .118*sign(p.x)*sin(.7*reefTime);
      float flap = (.58+.07*sin(.44*reefTime))*sin(beat)+.092*sin(beat*2.-.4);
      // Integrate the arc: at a steep stroke the span must shorten in projection.
      p.z += u*u*flap;
      p.x -= sign(p.x)*.56*u*u*u*flap*flap;
      p.z += .056*sin(beat-.87)*sin(3.14*u)*smoothstep(.16,.50,-p.y);
      float tail = max(0.,-p.y-.68);
      p.x += .085*tail*tail*sin(1.11*reefTime-2.85*tail);
      p.z += .055*tail*sin(1.45*reefTime-2.4*tail);
      p.z += .063*max(0.,p.y-.65)*sin(reefTime*1.72);
      return p;
    }`;
  const mantaSkin = `
    uniform float mantaSeed;
    vec3 reefPaint(vec3 c, vec3 p, vec3 tag) {
      if(tag.x<.5) return c;
      float s=abs(p.x), f=tag.z;
      float grain=reefNoise(p.xy*39.);
      vec3 back = c*(.7+.27*grain+.39*reefNoise(p.xy*8.));
      // White shoulder flashes, dark trailing edges and flecked ivory belly.
      float flash = abs(p.y-.47+.59*s);
      float shoulder = smoothstep(.072,.16,s)*(1.-smoothstep(.43,.82,s));
      back=mix(back,vec3(.49,.54,.53),shoulder*(1.-smoothstep(.05,.115,flash+.048*grain)));
      back+=vec3(.059,.086,.095)*smoothstep(.81,.97,f);
      vec3 belly = mix(vec3(.17,.24,.29),vec3(.86,.88,.79),smoothstep(.021,.253,f));
      float margin = smoothstep(.94,.997,f)+.7*smoothstep(1.28,1.54,s);
      belly*=1.-.47*margin;
      vec2 marks = p.xy*vec2(11.,13.)+vec2(mantaSeed,.42*mantaSeed);
      vec2 id=floor(marks);
      vec2 jitter=vec2(reefHash(id),reefHash(id+4.));
      float radius = .13+.21*reefHash(id+7.);
      float d=length(fract(marks)-.5+.31*(jitter-.5));
      float chest = (1.-smoothstep(.27,.49,s))*(1.-smoothstep(.02,.24,p.y));
      belly *= 1.-.86*(1.-smoothstep(radius-.05,radius,d))*step(.47,jitter.x)*chest;
      for(int i=0;i<5;i++) {
        float bend = .351-.081*float(i)-.048*cos(17.*s);
        float line = abs(p.y-bend);
        float width = .014*(1.-smoothstep(.03,.112,abs(s-.174)));
        belly *= 1.-.83*(1.-smoothstep(0.,.01,line-width))*smoothstep(.001,.005,width);
      }
      return mix(belly,back,smoothstep(-.35,-.13,tag.y));
    }`;

  function whaleShark({point,rings,oval}) {
    // Axial distance, half breadth, half depth and elevation of the spine.
    const spine = [[-5,.002,.01,-.075],[-4.72,.12,.177,-.058],[-4.39,.154,.207,-.052],
      [-3.6,.202,.266,-.041],[-2.8,.261,.371,-.037],[-1.8,.39,.544,-.018],
      [-.8,.554,.717,.016],[.35,.732,.867,.03],[1.72,.923,.938,.052],
      [2.62,1.006,.9,.048],[3.42,1.046,.788,.027],[4.21,1.08,.646,.003],
      [4.91,1.05,.524,-.018],[5.3,.981,.408,-.027],[5.49,.888,.296,-.045],
      [5.568,.658,.183,-.055],[5.61,.001,.004,-.063]];
    function section(y, a, gap = 0) {
      const [w,h,center] = profile(spine, y);
      const power = 1 - .33 * sat((y-2.5)/2.35);
      const u = abs(sin(a));
      // Lateral keels follow the shoulders, flattening towards the tail stock.
      const keel = (.045*bell((u-.088)*33)+.037*bell((u-.431)*29)+.029*bell((u-.713)*31)) *
        sat((4.09-y)*1.8)*sat((y+4.54)*.75)*sat(2 + 45*sin(a));
      const x = (w+keel+gap)*round(cos(a),power);
      const z = center + (h+gap)*round(sin(a),power);
      return [x,y,z];
    }
    // Concentrate sections around each gill. The recesses and their rounded
    // leading lips are part of the skin, including its spots and countershading.
    const stations = [];
    for (let i=0;i<=72;i++) stations.push([mix(-5,2.70,i/72)]);
    for (let k=4;k>=0;k--) {
      const y = 3.91-.225*k;
      for (const dy of [-.1,-.071,-.042,-.023,-.011,0,.013,.028,.051,.079,.10])
        stations.push([y+dy,k,dy]);
    }
    for (let i=1;i<=44;i++) stations.push([mix(4.01,5.61,1-(1-i/44)**1.53)]);
    rings(stations.length-1,96,(t,a) => {
      const [base,k,dy] = stations[Math.round(t*(stations.length-1))];
      let y=base, opening=0, lip=0;
      if (k !== undefined) {
        const u = sat((Math.asin(sin(a))+.69-.019*k)/(1.304-.046*k));
        const arch = sin(PI*u);
        const width = .34+.66*sqrt(arch);
        y -= .106*arch*(1.07-.17*u);
        opening = arch**.62 * bell((dy+.008)/(.023*width));
        lip = arch * bell((dy-.036)/(.044*width));
      }
      const p = section(y,a,.039*lip-.048*opening);
      const ry = sat((y+4.4)/7.1);
      point(...p,0x354958, .75+.21*sin(a)+.12*sin(y*2.14)+.16*lip,
        1-.45*opening, sin(a), .44+.58*ry);
    });
    for (const s of [-1,1]) {
      // A low orbital ridge surrounds the iris; conform it to the curved cheek.
      rings(24,32,(r,a) => {
        const y = 5.239+.157*r*cos(a), z = .024+.116*r*sin(a);
        const [,h,cz] = profile(spine,y);
        const relief = .055*bell(r*2.2)+.028*bell((r-.72)*7)-.005*r*r;
        const x = section(y,Math.asin(round((z-cz)/h,1/.67)))[0]+relief;
        const color = r<.34 ? 0x081423 : r<.43 ? 0x998863 : r<.50 ? 0x527177 :
          r<.60 ? 0x102436 : r<.78 ? 0x425966 : 0x2c4051;
        const fleck = r>.34 && r<.5 ? .18*sin(a*23) : 0;
        point(s*x,y,z,color,.87+fleck+.18*sin(a));
      });
      oval(s*1.047,5.257,.045,.007,.014,.01,0xf4fff7);
      oval(s*.873,5.492,.029,.039,.024,.019,0x132029);
      // Triangular pectorals extend downwards from behind the gills.
      const pectoral = [[0,2.35,.97,.181],[.22,2.26,.794,.163],[.55,1.98,.564,.105],
        [.88,1.45,.259,.05],[1,.978,0,0]];
      rings(34,24,(t,a) => {
        const [mid,w,h] = profile(pectoral,t);
        const x = .657 + 1.894*t, y = mid+w*cos(a);
        const z = -.392 - .756*t + .276*t*t + h*sin(a) + .061*cos(a)*(1-t);
        point(s*x,y,z,0x405361,1,2,sin(a),1);
      });
      // The smaller paired pelvic fins sit below the first dorsal.
      rings(18,16,(t,a) => {
        point(s*(.174+.674*t),-1.04-.785*t+.542*(1-t)*cos(a),
          -.479-.186*t+.08*(1-t)*sin(a),0x788689,1,2,sin(a),1);
      });
    }
    // Wide terminal mouth. Recessed dark opening between rounded lips.
    rings(52,24,(t,a) => {
      const u=2*t-1, x=.994*u, r=sqrt(sat(1-u*u));
      const y=5.606 - .324*u**10, z=-.097 + .017*u*u;
      point(x,y+.061*cos(a)*r,z+.091*sin(a)*r,0x111d25);
    });
    for (const sign of [-1,1]) rings(48,12,(t,a) => {
      const u = t*2-1, r = sqrt(sat(1-u*u));
      const z = -.097 + .017*u*u + sign*.084*r;
      point(.995*u,5.598-.324*u**10+.052*r*cos(a),z+.037*r*sin(a), sign>0 ? 0x7a8587 : 0xc6c9b9);
    });
    function foil(stations,part,light=1) {
      rings(32,20,(t,a) => {
        const [z,front,back,thickness] = profile(stations,t);
        const f = .5+.5*cos(a);
        point(sin(a)*thickness,mix(back,front,f),z,0x384a59,light*(.76+.31*f),part,1,1);
      });
    }
    foil([[0,.37,.56,-1.51,.18],[.26,.83,.412,-1.319,.146],[.72,1.43,-.197,-.969,.084],
      [.94,1.68,-.657,-.965,.042],[1,1.696,-.944,-.945,0]],3);
    foil([[0,.171,-2.43,-3.49,.11],[.6,.523,-2.884,-3.275,.057],[1,.652,-3.318,-3.32,0]],3);
    foil([[0,-.171,-2.39,-3.36,.1],[.5,-.46,-2.77,-3.27,.042],[1,-.612,-3.36,-3.36,0]],3,1.54);
    // Tall heterocercal caudal fin; a thin trailing edge folds behind each lobe.
    foil([[0,-1.52,-6.14,-6.141,0],[.091,-1.304,-5.68,-6.04,.039],
      [.25,-.683,-4.91,-5.524,.089],[.412,-.104,-4.421,-5.246,.122],
      [.56,.384,-4.595,-5.377,.126],[.78,1.284,-5.21,-5.847,.091],
      [.96,1.899,-6.01,-6.309,.038],[1,1.964,-6.372,-6.373,0]],3);
  }

  const sharkSwim = `
    vec3 reefWarp(vec3 p) {
      // Lateral travelling wave, strongest in the caudal peduncle. The small
      // forebody recoil balances the moving tail. Fins follow the same axis.
      float u = clamp((2.88-p.y)/9.25,0.,1.);
      float phase = 1.51*reefTime + .13*sin(.74*reefTime);
      float stroke = phase + .59*p.y;
      p.x += 1.32*u*u*sin(stroke) - .106*max(0.,p.y)*.18*sin(phase-.25);
      p.y += .25*u*u*u*(.42+.58*cos(stroke)*cos(stroke));
      if (reefPart.x == 2.) p.z += .125*max(0.,abs(p.x)-.87)*sin(phase*.77+p.y*.32);
      return p;
    }`;
  const sharkSkin = `
    vec3 reefPaint(vec3 c, vec3 p, vec3 tag) {
      if(tag.x < .5) return c;
      vec2 uv=p.yz;
      float mask=1.;
      if(tag.x<1.5) {
        float arc=asin(clamp(tag.y,-.9999,.9999));
        uv=vec2(p.y,(1.571-arc)*sign(p.x)*tag.z);
        mask=smoothstep(-.59,-.31,tag.y+.09*reefNoise(uv*6.));
        c=mix(vec3(.66,.7,.628),c,mask);
      } else if (tag.x<2.5) {
        uv=p.yx;
        mask=smoothstep(-.42,.25,tag.y);
        c=mix(vec3(.44,.505,.496),c,mask);
      }
      float stripe = uv.x*1.16+.067*sin(uv.y*6.4+.5*uv.x)+.035*reefNoise(uv*13.);
      float line = 1.-smoothstep(.005,.069,abs(fract(stripe)-.5));
      vec2 q=vec2(stripe*3.,uv.y*3.95+.21*sin(uv.x*2.2));
      q.x += .125*mod(floor(q.y),2.);
      vec2 id=floor(q);
      float h=reefHash(id);
      vec2 jitter=vec2(h,reefHash(id+3.));
      float d=length((fract(q)-.5+.387*(jitter-.5))*vec2(1.04,1.));
      float spot=1.-smoothstep(.134,.236,d+.069*h);
      float fleck=reefNoise(uv*36.);
      float mark = max((.077+.149*reefNoise(uv*3.))*line,spot*(.62+.35*h));
      float mouth = 1.-smoothstep(5.23,5.55,p.y);
      c *= .84+.23*fleck+.22*reefNoise(uv*9.);
      vec3 skin=mix(c,vec3(.715,.77,.721),mark*mouth*mask);
      return mix(vec3(.004,.009,.014),skin,smoothstep(.59,.993,tag.x));
    }`;
  // Distant swimmers share the same streamlined construction. The dolphin
  // has a melon, a distinct beak and paired horizontal flukes. The reef shark
  // has a tapered snout, two dorsals and a forked vertical caudal fin.
  function pelagic({point,rings,oval,eye}, dolphin) {
    const body = dolphin ?
      [[-1.209,0,0,-.044],[-1.108,.039,.046,-.04],[-.874,.06,.087,-.031],
        [-.53,.117,.151,-.016],[.05,.217,.235,.007],[.463,.223,.235,.018],
        [.79,.173,.185,.019],[.947,.148,.162,.018],[1.054,.108,.116,.006],
        [1.109,.069,.054,-.055],[1.312,.053,.044,-.063],[1.36,0,0,-.064]] :
      [[-1.013,0,0,0],[-.943,.045,.059,.004],[-.66,.068,.08,.002],
        [-.3,.102,.121,.002],[.248,.147,.178,.014],[.62,.149,.149,.008],
        [.86,.111,.104,-.004],[1.035,.074,.061,-.009],[1.132,0,0,-.022]];
    const slate=dolphin?0x46657b:0x63727a;
    rings(62,24,(t,a) => {
      const y=mix(body[0][0],body[body.length-1][0],t), [w,h,z]=profile(body,y);
      point(w*cos(a),y,z+h*sin(a),slate,1,1,sin(a));
    });
    const vertical = (stations,tip) => rings(19,12,(t,a) => {
      const [z,front,back,r] = profile(stations,t);
      point(r*sin(a),mix(back,front,.5+.5*cos(a)),z,t>tip?0x182732:slate);
    });
    if (dolphin) {
      vertical([[0,.165,.405,-.231,.047],[.42,.301,.196,-.111,.04],
        [.78,.451,-.028,-.114,.024],[1,.501,-.233,-.234,0]],1);
      oval(0,.883,.207,.032,.017,.009,0x17242a);
    } else {
      vertical([[0,.099,.367,-.174,.042],[.7,.332,.087,-.074,.031],
        [1,.415,-.089,-.09,0]],.83);
      vertical([[0,.055,-.451,-.699,.022],[1,.156,-.648,-.649,0]],.81);
      vertical([[0,-.312,-1.225,-1.226,0],[.36,0,-.892,-1.052,.039],
        [.91,.374,-1.181,-1.297,.014],[1,.418,-1.314,-1.315,0]],.92);
    }
    for(const s of [-1,1]){
      const eyeY = dolphin ? .893 : .867;
      eye(s, dolphin ? .154 : .106, eyeY, dolphin ? .002 : .018, .018, 0x927857);
      rings(20,6,(t,a) => {
        const y = dolphin ? .935+.414*t : .825+.152*t;
        const [w,h,z]=profile(body,y), f=dolphin?-.47+.52*t:-.741;
        point(s*(w*sqrt(1-f*f)+.0027*cos(a)),y,z+h*f+.0031*sin(a),0x15272e);
      });
      if (!dolphin) for(let i=0;i<5;i++) {
        const y=.726-i*.041;
        rings(9,5,(t,a) => {
          const [w,h,z]=profile(body,y);
          const f=t*1.19-.55;
          point(s*(w*sqrt(1-f*f)+.003*cos(a)), y+.004*sin(a) + .019*t, z+h*f,0x31424b);
        });
      }
      rings(18,14,(t,a) => {
        const sweep = dolphin ? .459 : .355;
        const x = (dolphin ? .141 : .097) + (dolphin ? .311 : .427)*t;
        point(s*x,.533-sweep*t+.162*(1-t)*cos(a),
          (dolphin?-.111:-.062)-.16*t+.036*(1-t)*sin(a),t>.83&&!dolphin?0x152533:slate);
      });
      if (dolphin) rings(21,12,(t,a) => {
        const chord=.108*(1-t)+.035*sin(PI*t);
        point(s*.384*t,-1.13-.203*t+chord*cos(a),-.044+.043*(1-t)*sin(a),slate);
      });
      else rings(11,8,(t,a) => {
        point(s*(.037+.104*t),-.344-.147*t+.095*cos(a)*(1-t),-.078-.042*t+.019*(1-t)*sin(a),slate);
      });
    }
  }
  const dolphinSwim = `
    vec3 reefWarp(vec3 p) {
      float phase=reefTime*3.34;
      float tail=max(0.,.24-p.y);
      p.z+=.144*tail*tail*sin(phase+1.98*p.y)+.035*max(p.y,0.)*cos(phase);
      p.y+=.028*tail*tail*tail;
      return p;
    }`;
  const reefSharkSwim = `
    vec3 reefWarp(vec3 p) {
      float phase=reefTime*2.58;
      float tail=max(0.,.3-p.y);
      p.x+=.139*tail*tail*sin(phase+2.55*p.y)-.033*p.y*sin(phase);
      p.y+=.018*tail*tail*tail;
      return p;
    }`;
  const pelagicSkin = `
    vec3 reefPaint(vec3 c, vec3 p, vec3 tag) {
      if (tag.x<.5) return c;
      float flank=tag.y+.15*sin(p.y*6.)-.24*smoothstep(.52,.91,p.y);
      vec3 skin=mix(c*1.82,c*.71,smoothstep(-.32,.63,flank));
      return mix(vec3(.68,.76,.73),skin,smoothstep(-.67,-.46,flank));
    }`;

  // Recalculate normals from the deformed tangent plane so the specular
  // response follows a paddling flipper or a folding wing. Leave project_vertex
  // intact for the host's world-space water and caustic pass.
  function surface(T, finish, name, time, motion, paint) {
    const m = new T.MeshPhongMaterial({vertexColors:true,side:T.DoubleSide,
      specular:new T.Color(.056,.075,.082),shininess:26});
    m.customProgramCacheKey = () => 'reef-swimmer-' + name;
    const seed = time.value;
    m.onBeforeCompile = shader => {
      shader.uniforms.reefTime = time;
      if (paint === mantaSkin) shader.uniforms.mantaSeed = {value:seed};
      shader.vertexShader = `
        uniform float reefTime;
        attribute vec3 reefPart;
        varying vec3 reefRest;
        varying vec3 reefTag;
        vec2 reefRotate(vec2 p,float a) {
          return mat2(cos(a),sin(a),-sin(a),cos(a))*p;
        }
        ${motion}
      ` + shader.vertexShader.replace('#include <beginnormal_vertex>', `
        #include <beginnormal_vertex>
        reefRest = position;
        reefTag = reefPart;
        vec3 reefP = reefWarp(position);
        vec3 reefN = dot(normal,normal)>.5 ? normal : vec3(0.,0.,1.);
        vec3 reefAxis = abs(reefN.z)<.84 ? vec3(0.,0.,1.) : vec3(0.,1.,0.);
        vec3 reefU = normalize(cross(reefAxis,reefN));
        vec3 reefV = cross(reefN,reefU);
        vec3 reefDx = reefWarp(position+.002*reefU)-reefP;
        vec3 reefDy = reefWarp(position+.002*reefV)-reefP;
        objectNormal = normalize(cross(reefDx,reefDy));
      `).replace('#include <begin_vertex>', 'vec3 transformed = reefP;');
      shader.fragmentShader = `
        varying vec3 reefRest;
        varying vec3 reefTag;
        float reefHash(vec2 p) {
          vec3 h = fract(vec3(p.xyx) * vec3(.1031,.1030,.0973));
          h += dot(h,h.yzx+33.33);
          return fract((h.x+h.y)*h.z);
        }
        float reefNoise(vec2 p) {
          vec2 i=floor(p),f=fract(p);
          f=f*f*(3.-2.*f);
          return mix(mix(reefHash(i),reefHash(i+vec2(1.,0.)),f.x),
              mix(reefHash(i+vec2(0.,1.)),reefHash(i+vec2(1.)),f.x),f.y);
        }
        ${paint}
      ` + shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        diffuseColor.rgb = reefPaint(diffuseColor.rgb,reefRest,reefTag);
      `);
    };
    return finish(m);
  }

  global.createReefFauna = function (T, scene, finish, resident) {
    if(resident==='skins')return [
      surface(T,finish,'Green turtle',{value:0},turtleSwim,turtleSkin),
      surface(T,finish,'Oceanic manta',{value:0},mantaSwim,mantaSkin)
    ];
    const swimmers = [];
    function animal(name, geometry, motion, paint, offset=0, speed=1) {
      const root = new T.Group(), clock = {value:offset};
      const mesh = new T.Mesh(geometry,surface(T,finish,name,clock,motion,paint));
      root.name = name;
      root.add(mesh);
      scene.add(root);
      swimmers.push({mesh,clock,offset,speed});
      return root;
    }
    // In the main sea a small bank has one resident. Avoid allocating the other seven animals.
    if(resident==='turtle')return {turtle:animal('Green turtle',sculpt(T,greenTurtle,.62),turtleSwim,turtleSkin),update};
    if(resident==='ray')return {rays:[animal('Oceanic manta',sculpt(T,oceanManta,.66),mantaSwim,mantaSkin)],update};
    const turtle = animal('Green turtle',sculpt(T,greenTurtle),turtleSwim,turtleSkin);
    const disc = sculpt(T,oceanManta);
    const rays = [0,1,2].map(i => animal('Oceanic manta',disc,mantaSwim,mantaSkin,2.79*i,1+.064*i));
    const shark = animal('Whale shark',sculpt(T,whaleShark),sharkSwim,sharkSkin);
    const flukes = sculpt(T, builder => pelagic(builder,true));
    const dolphins = [0,1].map(i => animal('Dolphin',flukes,dolphinSwim,pelagicSkin,1.27*i,1+.04*i));
    const reefShark = animal('Reef shark',sculpt(T,builder => pelagic(builder,false)),reefSharkSwim,pelagicSkin);
    function update(t) {
      for (const actor of swimmers) {
        const phase = actor.offset + actor.speed*t;
        actor.clock.value = phase;
        actor.mesh.rotation.x = .033*sin(phase*1.22);
        actor.mesh.rotation.y = .052*sin(phase*.88+.34);
        actor.mesh.position.z = .037*sin(phase*1.6-.34);
      }
    }
    return {turtle,rays,shark,dolphins,reefShark,update};
  };
})(window);
