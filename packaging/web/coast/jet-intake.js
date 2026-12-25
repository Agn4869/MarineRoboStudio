// Inboard half of the launch waterjet. Metres, +X forward, +Y port, +Z up.
// The shaft centre on the transom is (0, 0, 0). All parts are stationary.
(function (global) {
  'use strict';
  global.createJetIntake = function (T) {
    const root = new T.Group();
    root.name = 'Waterjet · intake and driveline';
    const tau = 2 * Math.PI;
    const cast = finish('Painted casting', 0x74818a, .36, .52);
    const base = finish('Mounting shoe', 0x58656e, .39, .52);
    const edge = finish('Machined rim', 0xaab6c0, .3, .62);
    const steel = finish('Stainless hardware', 0xc4c9ce, .26, .78);
    const fastener = finish('Oxidised steel', 0x434c54, .26, .78);
    const bore = finish('Intake interior', 0x43525c, .51, .37);
    const seal = finish('Gaskets', 0x1c262b, .64, .08);
    const coupling = finish('Drive flange', 0x30383e, .32, .68);
    const alloy = finish('Bronze inserts', 0xa48457, .32, .72);
    function finish(name, hex, roughness, metalness) {
      return new T.MeshStandardMaterial({
        name, color: new T.Color(hex).convertSRGBToLinear(), roughness, metalness
      });
    }

    // Collapse repeated fasteners and fittings by finish after modelling.
    // Keep the indexed, smoothed vertex normals of the elbow and the lathed parts.
    const batches = new Map();
    function add(g, material) {
      if (!batches.has(material)) batches.set(material, { p: [], n: [], indices: [] });
      const { p, n, indices } = batches.get(material);
      const first = p.length / 3;
      const { position, normal } = g.attributes;
      for (let k = 0; k < position.count; k++) {
        p.push(position.getX(k), position.getY(k), position.getZ(k));
        n.push(normal.getX(k), normal.getY(k), normal.getZ(k));
      }
      const size = g.index ? g.index.count : position.count;
      for (let i = 0; i < size; i++) indices.push(first + (g.index ? g.index.getX(i) : i));
    }
    const point = a => new T.Vector3(...a);
    function pipe(points, radius, mat, steps = 28, closed = false) {
      const path = new T.CatmullRomCurve3(points.map(point), closed);
      add(new T.TubeGeometry(path, steps, radius, 9, closed), mat);
    }
    // All turned parts start on the local Y axis, then align to the specified normal.
    function along(g, axis, at) {
      const q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), point(axis));
      return g.applyQuaternion(q).translate(...at);
    }
    const X = [1, 0, 0], Z = [0, 0, 1];
    function turn(axis, at, sections, mat, segs = 56) {
      const shape = sections.map(([h, r]) => new T.Vector2(r, h));
      add(along(new T.LatheGeometry(shape, segs), axis, at), mat);
    }
    function drum(axis, at, r, height, mat, fillet = .002, segs = 48) {
      const f = Math.min(fillet, height * .45, r * .35);
      turn(axis, at, [
        [0, 0], [0, r-f], [.29*f, r-.29*f], [f, r],
        [height-f, r], [height-.29*f, r-.29*f], [height, r-f], [height, 0]
      ], mat, segs);
    }
    function bolt(at, axis, r, head = steel) {
      const move = d => at.map((v, i) => v + d * r * axis[i]);
      add(along(new T.CylinderGeometry(1.34*r, 1.34*r, .19*r, 16), axis, move(.08)), fastener);
      turn(axis, move(.16), [[0, r], [.62*r, r], [.74*r, .87*r], [.74*r, 0]], head, 6);
      add(along(new T.CylinderGeometry(.37*r, .37*r, .035*r, 6), axis, move(.90)), fastener);
    }
    function plate(shape, z, depth, mat, f = .002) {
      const geo = new T.ExtrudeGeometry(shape, {
        depth: depth - 2*f, bevelEnabled: true, bevelSize: f,
        bevelThickness: f, bevelSegments: 3, curveSegments: 16, steps: 1
      });
      add(geo.translate(0, 0, z + f), mat);
    }
    function roundRect(x, y, w, d, r) {
      const p = new T.Shape();
      p.moveTo(x+r, y);
      p.lineTo(x+w-r, y);
      p.quadraticCurveTo(x+w, y, x+w, y+r);
      p.lineTo(x+w, y+d-r);
      p.quadraticCurveTo(x+w, y+d, x+w-r, y+d);
      p.lineTo(x+r, y+d);
      p.quadraticCurveTo(x, y+d, x, y+d-r);
      p.lineTo(x, y+r);
      p.quadraticCurveTo(x, y, x+r, y);
      return p;
    }

    // The roof of the passage becomes the forward lip. The lower half becomes
    // the much shorter aft lip. Each endpoint is shared with the shoe aperture.
    const centre = .706, halfL = .419, halfB = .234;
    const power = a => Math.sign(a) * Math.pow(Math.abs(a), .76);
    function rim(angle, wall = 0) {
      return [centre + (halfL + wall) * power(Math.cos(angle)), (halfB + wall) * power(Math.sin(angle))];
    }
    function passage(t, a, wall) {
      const u = Math.cos(a), v = Math.sin(a);
      const [x, y] = rim(a, wall);
      const r = .218 + wall;
      const s = 1-t, start = s*s*s, b = 3*s*s*t, c = 3*s*t*t, end = t*t*t;
      return [
        b * (.181 + .106*u) + c*x*.68 + end*x,
        (start+b)*r*v + (c+end)*y,
        (start+b)*r*u + c*(-.155+.135*u) + end*(-.296)
      ];
    }
    function loft(rows, sample, reverse, material) {
      const p = [], ids = [], sides = 96;
      for (let i = 0; i <= rows; i++) for (let j = 0; j < sides; j++) {
        p.push(...sample(i / rows, j * tau / sides));
        if (!i) continue;
        const a = (i-1)*sides + j, b = (i-1)*sides + ((j+1)%sides);
        const c = a+sides, d = b+sides;
        if (reverse) ids.push(a,b,c, c,b,d);
        else ids.push(a,c,b, c,d,b);
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
      g.setIndex(ids);
      g.computeVertexNormals();
      add(g, material);
    }
    loft(42, (t,a) => passage(t,a,.031), false, cast);
    loft(42, (t,a) => passage(t,a,0), true, bore);
    // Cylindrical throat and stepped mounting collar, open through the centre.
    turn(X,[0,0,0],[[0,.218],[0,.256],[.003,.261],[.041,.261],[.047,.257],[.049,.245]],base);
    turn(X,[0,0,0],[[.045,.247],[.047,.254],[.051,.254],[.053,.248]],edge);
    turn(X,[0,0,0],[[.052,.245],[.055,.251],[.078,.251],[.083,.247],[.098,.244]],cast);

    const shoe = roundRect(.008, -.336, 1.27, .672, .038);
    const opening = new T.Path();
    for (let i = 0; i < 96; i++) {
      const xy = rim(i*tau/96);
      if (!i) opening.moveTo(...xy);
      else opening.lineTo(...xy);
    }
    opening.closePath();
    shoe.holes.push(opening);
    plate(shoe,-.33,.035,base,.003);
    // Rolled inlet lip and weld bead close the joint around the bell.
    loft(6, (t,a) => {
      const f = t*Math.PI/2;
      return [...rim(a, .004*(1-Math.cos(f))), -.294-.034*Math.sin(f)];
    }, true, bore);
    pipe(Array.from({length:72},(_,i)=>[...rim(tau*i/72,.031),-.291]), .005,cast,120,true);
    for (const side of [-1,1]) {
      for (const x of [.071,.22,.378,.55,.724,.9,1.071,1.218])
        bolt([x,.305*side,-.295],Z,.0095,steel);
      for (const x of [.128,1.187]) {
        const y = .228*side;
        plate(roundRect(x-.05,y-.044,.1,.088,.013),-.295,.047,cast,.003);
        bolt([x,y,-.248],Z,.015);
      }
      // Raised web on each shoulder follows the loft, rather than a straight gusset.
      const ridge = Array.from({length:20},(_,i)=>passage(.052+.929*i/19,side*.88,.031));
      pipe(ridge,.013,cast,48);
      for (const x of [.26,.495,.745,.96]) {
        const y = side * (.25 - .032*Math.abs(x-.7));
        const tip = -.09 - .17*(x-.26);
        const shape = new T.Shape();
        shape.moveTo(x-.047,-.292);
        shape.lineTo(x-.042,tip-.015);
        shape.quadraticCurveTo(x-.04,tip,x-.023,tip);
        shape.lineTo(x+.017,tip);
        shape.lineTo(x+.063,-.292);
        shape.closePath();
        const g = new T.ExtrudeGeometry(shape, {
          depth:.037, bevelSegments:3, bevelSize:.004, bevelThickness:.004, curveSegments:5
        });
        add(g.rotateX(Math.PI/2).translate(0,y+.0185+side*.0225,0),cast);
      }
    }
    for (const y of [-.136,0,.136]) bolt([1.239,y,-.295],Z,.0095);
    // A narrow set of streamlined intake bars inside the flush opening.
    for (let i = -3; i <= 3; i++) {
      const y = i*.055;
      const length = halfL*Math.pow(1-Math.pow(Math.abs(y)/halfB,2/.76),.76/2)+.008;
      plate(roundRect(centre-length,y-.004,2*length,.008,.003),-.329,.025,base,.0016);
    }

    // Internal flow straighteners and shaft bearing are visible through the slot.
    turn(X,[0,0,0],[[.012,0],[.012,.07],[.113,.07],[.174,.059],[.238,.053],[.31,.053]],bore);
    // A fairing around the shaft penetrates the curved roof of the intake.
    // Its lower half is wetted; the upper half is buried in the bearing boss.
    const fairing = new T.LatheGeometry([
      [.275,.053],[.31,.063],[.353,.092],[.39,.127],[.432,.151],
      [.52,.154],[.57,.143],[.602,.117],[.632,.109],[.677,.105]
    ].map(([x,r])=>new T.Vector2(r,x)),48,Math.PI/2,Math.PI);
    add(fairing.rotateZ(-Math.PI/2),bore);
    for (let j=0; j<7; j++) {
      const g = new T.BoxGeometry(.059,.011,.17).translate(.083,0,.139);
      add(g.rotateX(tau*j/7),base);
    }
    // Inspection hatch. The collar blends into the roof and carries a double
    // flange, a recessed lid, a radial bolt circle and a lifting bridge.
    const capX = .293;
    turn(Z,[capX,0,0],[
      [.096,.183],[.115,.207],[.127,.219],[.134,.222],[.154,.222],
      [.161,.217],[.173,.198],[.18,.193],[.26,.19],[.267,.196],[.271,.215]
    ],cast,80);
    drum(Z,[capX,0,.265],.217,.018,base,.003,80);
    drum(Z,[capX,0,.283],.209,.004,seal,.001,80);
    drum(Z,[capX,0,.287],.222,.024,cast,.004,80);
    turn(Z,[capX,0,0],[[.308,.173],[.314,.165],[.317,.151],[.317,.094],[.32,.082],[.321,0]],cast,80);
    turn(Z,[capX,0,0],[[.295,.221],[.296,.2226],[.3,.2226],[.301,.221]],edge,80);
    for (let j=0; j<10; j++) {
      const a = tau*(j+.5)/10;
      bolt([capX+.19*Math.cos(a), .19*Math.sin(a), .311],Z,.011);
    }
    for (const y of [-.057,.057]) {
      drum(Z,[capX,y,.318],.018,.013,base);
      drum(Z,[capX,y,.331],.014,.005,edge);
    }
    pipe([[-.057,.333],[-.057,.348],[-.048,.357],[0,.358],[.048,.357],[.057,.348],[.057,.333]]
      .map(([y,z])=>[capX,y,z]),.0065,steel);
    for (const side of [-1,1]) {
      // Short transverse struts cast into the inspection neck.
      const outline = new T.Shape();
      outline.moveTo(.171,.097);
      outline.lineTo(.205,.131);
      outline.lineTo(.195,.185);
      outline.lineTo(.191,.253);
      outline.lineTo(.161,.22);
      outline.closePath();
      const rib = new T.ExtrudeGeometry(outline, {depth:.022,bevelSize:.003,bevelThickness:.003,bevelSegments:3});
      add(rib.rotateX(Math.PI/2).rotateZ(side*Math.PI/2).translate(capX-side*.011,0,0),cast);
    }

    // Tapered bearing housing, service plug, stepped seal carrier and polished shaft.
    // The first cylinder is open at the rear where it intersects the elbow.
    turn(X,[0,0,0],[
      [.426,.129],[.497,.145],[.514,.146],[.523,.143],[.54,.128],
      [.688,.108],[.7,.111],[.71,.124],[.726,.124],[.735,.117],[.747,.102],
      [.838,.091],[.848,.096],[.854,.096]
    ],cast,64);
    drum(X,[.707,0,0],.129,.022,cast,.004,64);
    drum(X,[.729,0,0],.12,.004,seal,.001,64);
    drum(X,[.733,0,0],.126,.019,base,.003,64);
    for (let i=0; i<10; i++) {
      const a = (i+.5)*tau/10;
      bolt([.752,.111*Math.sin(a),.111*Math.cos(a)],X,.0084);
    }
    drum(X,[.844,0,0],.1,.024,cast,.004,64);
    drum(X,[.868,0,0],.095,.009,edge,.002,64);
    drum(X,[.877,0,0],.089,.052,base,.004,64);
    drum(X,[.929,0,0],.071,.008,seal);
    drum(X,[.937,0,0],.058,.143,steel);
    for(const x of [.956,1.014]) drum(X,[x,0,0],.0595,.004,fastener,.001);
    drum(Z,[.803,0,.085],.021,.019,base);
    drum(Z,[.803,0,.104],.013,.009,alloy,.001,6);
    drum(Z,[.803,0,.113],.0065,.011,steel);
    // Detachable dark drive coupling. Bolt holes are cut through the flange.
    drum(X,[1.025,0,0],.068,.073,coupling,.004);
    drum(X,[1.049,0,0],.07,.012,fastener,.002);
    drum(X,[1.098,0,0],.082,.017,coupling,.003);
    const flange = new T.Shape();
    flange.absarc(0,0,.118,0,tau,false);
    const hole = (x,y,r) => {
      const p = new T.Path();
      p.absarc(x,y,r,0,tau,true);
      flange.holes.push(p);
    };
    hole(0,0,.035);
    for(let i=0; i<8; i++) hole(.095*Math.cos(tau*i/8),.095*Math.sin(tau*i/8),.0085);
    const drive = new T.ExtrudeGeometry(flange,{
      depth:.018,bevelSize:.0012,bevelThickness:.0012,bevelSegments:2,curveSegments:24
    });
    add(drive.rotateY(Math.PI/2).translate(1.113,0,0),coupling);
    turn(X,[1.132,0,0],[[0,.07],[.004,.07],[.007,.068],[.007,.035],[.006,.034],[0,.034]],fastener);
    drum(X,[1.115,0,0],.033,.002,seal,.0004);
    bolt([1.117,0,0],X,.015);

    for (const [material, {p, n, indices}] of batches) {
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(p, 3));
      geo.setAttribute('normal', new T.Float32BufferAttribute(n, 3));
      geo.setIndex(indices);
      const mesh = new T.Mesh(geo, material);
      mesh.name = material.name;
      mesh.castShadow = mesh.receiveShadow = true;
      root.add(mesh);
    }
    return root;
  };
})(window);
