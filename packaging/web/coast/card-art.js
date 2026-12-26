// Original pocket field illustrations. Keep the silhouette and the catch colours
// readable at both the collection size and the 90 px battle portrait size.
(function (global) {
  'use strict';
  const species = ['黑鲷', '黄鳍鲷', '花鲈', '真鲷', '海星', '珍珠贝', '海马', '座头鲸', '礁甲蟹', '灯笼鱼', '绯潮水母', '月翼鳐', '珊瑚冠', '深渊巨章'];
  const firstDiscovery = species.length;
  const discoveries = ['slipper', 'bottle', 'summit', 'spyglass', 'dream', 'skipper', 'sandmark', 'watch'];
  species.push('飞旋拖鞋', '漂流瓶', '云端瞭望塔', '追光望远镜', '枕浪入梦', '逐浪舵手', '沙滩留言', '观测室哨兵');
  const palettes = [
    ['#152e42', '#497382', '#b5d3cd', '#f8f4df', '#557a84', '#172e40', '#538798', '#dcbf77'],
    ['#285c64', '#759d91', '#ebdf9e', '#f8ffec', '#688d86', '#a85211', '#ffe164', '#ffe675'],
    ['#173447', '#437d89', '#b9d6cb', '#ecf8ee', '#567e8b', '#214457', '#81b3b9', '#c4dcaf'],
    ['#96324a', '#eb785e', '#ffb27e', '#fff3d5', '#bf6359', '#a03940', '#ff9853', '#ffcc61']
  ];
  const many = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');
  const path = (d, fill, alpha = 1, stroke = 'none', width = 1) =>
    `<path d="${d}" fill="${fill}" opacity="${alpha}" stroke="${stroke}" stroke-width="${width}"/>`;
  const line = (d, color, width = 1, alpha = 1) => path(d, 'none', alpha, color, width);
  const dot = (x, y, r, c, a = 1) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" opacity="${a}"/>`;
  const oval = (x, y, w, h, c, a = 1) =>
    `<ellipse cx="${x}" cy="${y}" rx="${w}" ry="${h}" fill="${c}" opacity="${a}"/>`;
  const group = (transform, content) => `<g transform="${transform}">${content}</g>`;
  const ink = '#092638',
    light = '#fffee2';
  let counter = 0;
  global.seaCardArt = function (id) {
    const discovery = discoveries.indexOf(id);
    const type = discovery >= 0 ? discovery + firstDiscovery : Number.isInteger(+id) && species[+id] ? +id : 0;
    const uid = 'seaBio' + ++counter + '-';
    const ref = (k) => 'url(#' + uid + k + ')';
    let defs = '';
    function gradient(key, colors, dir = 'down') {
      const radial = dir === 'radial',
        tag = radial ? 'radialGradient' : 'linearGradient';
      const axis = radial
        ? ''
        : dir === 'down'
          ? 'x2="0" y2="1"'
          : dir === 'slant'
            ? 'x2="1" y2="1"'
            : 'x2="1" y2="0"';
      defs +=
        `<${tag} id="${uid + key}" ${axis}>` +
        colors
          .map((c, i) => {
            const [color, opacity = 1] = c.split('/');
            return `<stop offset="${i / (colors.length - 1)}" stop-color="${color}" stop-opacity="${opacity}"/>`;
          })
          .join('') +
        `</${tag}>`;
      return ref(key);
    }
    const clip = (key, d, body) => {
      key = 'mask-' + key;
      defs += `<clipPath id="${uid + key}"><path d="${d}"/></clipPath>`;
      return `<g clip-path="${ref(key)}">${body}</g>`;
    };
    // The discovery paintings share a horizon, but each has its own time of day.
    const sparkle = (x, y, size, color = light) =>
      group('translate(' + x + ' ' + y + ') scale(' + size + ')',
        path('M0 -1Q.07 -.1 .74 0Q.08 .08 0 1Q-.08 .08 -.74 0Q-.07 -.1 0 -1Z', color));
    const finish = (art) =>
      `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${species[type]}" viewBox="0 0 292 178" preserveAspectRatio="xMidYMid slice" style="display:block;width:100%;height:100%;fill:none;stroke:none;stroke-linecap:round;stroke-linejoin:round"><defs>${defs}</defs>${art}</svg>`;
    const shadow = gradient('shadow', ['#021330/.8', '#031c31/0'], 'radial');
    const shimmer = gradient('shimmer', ['#fffedb/.98', '#ffdc77/.42', '#e78447/0'], 'radial');
    const edge = gradient('edge', ['#051127/0', '#051127/0', '#081530/.34'], 'radial');
    const vignette = path('M0 0H292V178H0Z', edge);
    function voyage() {
      const brass = gradient('brass', ['#93532e', '#fff8ad', '#efb752', '#8a4122', '#562432', '#d48c40']);
      const glass = gradient('glass', ['#fffae2', '#7dfdf4', '#1787af', '#153460', '#371d51'], 'slant');
      const ring = (r, c, w) => `<circle r="${r}" fill="none" stroke="${c}" stroke-width="${w}"/>`;
      const rim = (d, fill) => path(d, fill, 1, ink, 2.4);
      const night = type === 18 || type === 21;
      const dusk = type === 16 || type === 17;
      const sky = gradient('sky', night ? ['#081534', '#23316c', '#6d619d', '#f5a581'] :
        dusk ? ['#1c3861', '#ac6271', '#fc995e', '#fff0b4'] : ['#095d84', '#50c7d4', '#fff6c0']);
      const swell = gradient('swell', night ? ['#5878ab', '#19346a', '#091730'] :
        dusk ? ['#ed996b', '#4c5c82', '#183555', '#091a32'] : ['#2494ae', '#154969', '#0b243e']);
      const sunX = type === 16 ? 104 : type === 19 ? 206 : 78;
      function horizon() {
        const stars = many(36, i => dot((i * 81) % 292, 4 + i * i % 86, .6 + i % 4 * .34, light, .8));
        const cloud = path('M0 0Q11 -5 27 -4Q35 -17 52 -12Q69 -34 82 -11Q103 -10 113 -4L152 0Z', light, .39);
        const gull = path('M0 0q8 -3 13 3q5 -10 16 -9q-11 4 -15 14q-5 -7 -14 -8Z', ink, .86);
        return path('M0 0H292V99H0Z', sky) +
          (night || dusk ? stars : '') +
          (night ? '' : dot(sunX, 73, 96, shimmer) + dot(sunX, 73, 24, light)) +
          group('translate(-21 64) scale(.91 .68)', cloud) +
          group('translate(164 53) scale(1.29 .85)', cloud) +
          path('M0 98V73L25 69L34 73L50 75L74 87L110 97L171 95L212 77L236 79L265 61L292 67V99Z', '#25476b', .49) +
          path('M0 97V79Q17 78 41 91L99 97L202 96L244 85L254 87L292 72V100Z', '#122e4c', .8) +
          path('M0 97H292V178H0Z', swell) +
          line('M0 97H292', light, 1, .6) +
          (night ? '' : group('translate(48 39) scale(.79)', gull) + group('translate(31 26) scale(.51)', gull) +
            group('translate(221 61) scale(.51)', gull) + oval(sunX, 99, 69, 55, shimmer, .75)) +
          many(29, i => line(`M${(i * 83) % 292} ${99 + (i * 47) % 78}l${7 + i % 17} -1`, '#aefbf9', 1.7, .38)) +
          many(15, i => line(`M${sunX - 12 + (i * 11) % 15 - i} ${100 + i * 3}h${5 + 27 * i % 23}`, light, 1 + i % 2, .68));
      }
      function surf() {
        return path('M-4 122Q33 103 89 130T202 131Q258 108 299 116V180H-4Z', '#1187a4') +
          path('M-5 139Q42 104 106 139Q150 161 224 130Q270 111 296 127V181H-5Z', '#62e4db') +
          path('M-3 145Q39 122 91 145T225 143Q274 119 302 129V182H-3Z', '#105274') +
          path('M-5 136Q18 110 75 123L45 121Q69 122 94 136Q5 107 -6 158M211 137Q263 103 303 122L298 129Q276 110 211 137', light) +
          line('M11 156Q42 138 114 162M169 163Q198 160 231 145T296 147', '#95ffea', 2.5) +
          many(15, i => dot((i % 2 ? 247 : 12) + (i * 47) % 41, 95 + (i * 23) % 45, 1 + i % 3, light, .83));
      }
      function slipper() {
        const upper = gradient('sunset', ['#ffec96', '#ff9a26', '#eb5226'], 'slant');
        const sole = 'M-40 -34C-48 -77 14 -92 38 -56C53 -32 23 4 25 35C32 92 -32 94 -32 39C-32 14 -36 -9 -40 -34Z';
        const strap = 'M-31 18C-32 -7 -9 -25 -5 -44Q22 -25 29 5';
        const slip = group('translate(7 7)', rim(sole, '#0b2e54')) + group('translate(3 3)', path(sole, '#43d8d1')) +
          rim(sole, upper) + group('scale(.89 .92)', line(sole, '#fff1a1', 2)) +
          many(6, i => line(`M-22 ${13 + i * 7}q16 9 41 -7`, '#b74920', 1.6, .48)) +
          group('translate(2 6)', line(strap, '#ae3922', 15, .65)) +
          line(strap, '#56372d', 15) + line(strap, '#fdf4dc', 12) + line(strap, '#acc4bc', 5) +
          line('M-34 14Q-33 -3 -14 -27M4 -41Q26 -23 32 -4', 'white', 2.6) +
          dot(-5, -42, 10, ink) + dot(-5, -42, 8, brass) + sparkle(-5, -42, 8);
        return horizon() + surf() + oval(151, 145, 112, 23, shadow) +
          path('M158 124C-65 124 43 27 155 50C33 41 17 113 158 114M175 32Q263 52 258 83Q254 54 175 32', '#fffcd2', .94) +
          group('translate(144 83) rotate(54) scale(1.09 1.19)', slip) +
          path('M84 114C262 128 303 37 170 30C296 34 281 136 84 114', light) +
          sparkle(228, 92, 12) + sparkle(62, 69, 8);
      }
      function bottle() {
        const seaGlass = gradient('seaGlass', ['#7bfbe2', '#1aabb9', '#115e8a', '#132f69', '#32caeb']);
        const paper = gradient('paper', ['#a65c30', '#f0b469', '#fff6bb', '#ffdb8d', '#8c4333']);
        const flask = 'M-75 -34H11Q27 -34 36 -19Q40 -13 74 -13V13Q40 12 36 19Q27 34 11 34H-75Q-89 34 -89 0T-75 -34Z';
        const note = rim('M-68 -12L13 -14Q23 -4 16 14L-65 16Z', paper) +
          oval(-65, 2, 7, 15, '#964235') + oval(-64, 2, 4, 11, '#ffd285') +
          line('M-58 -4H-33M-58 1H-38M-59 6H-35M-11 -5H8M-11 1H2', '#8c4328', 1.4) +
          path('M-27 -13H-20Q-16 2 -20 15H-27Q-23 3 -27 -13Z', '#c63034') +
          dot(-22, 3, 9, '#882233') + dot(-22, 1, 8, '#ee5137') + sparkle(-22, 1, 7);
        const message = path(flask, seaGlass, .93, ink, 3) + group('rotate(-5 -24 3)', note) +
          line('M-82 12Q-80 30 -71 29H6Q25 30 33 17M-82 -14Q-80 -30 -72 -30H5Q25 -30 31 -18', '#aeffed', 2.6) +
          path('M-71 -24L4 -25L-2 -20L-70 -18ZM-54 -14L-36 -16L-60 21L-70 22Z', '#ecffff', .52) +
          rim('M68 -11L92 -12L92 12L68 11Z', paper) + oval(91, 0, 4, 12, '#924933') +
          rim('M62 -16H72V16H62Z', seaGlass) + line('M65 -12H67M44 -9H59', 'white', 2.5) +
          line('M46 -12Q42 0 47 12M51 -12Q47 0 52 12M46 -11C28 -52 80 -38 47 -10Q52 -30 79 -25', '#76243a', 5) +
          line('M46 -12Q42 0 47 12M51 -12Q47 0 52 12M46 -11C28 -52 80 -38 47 -10Q52 -30 79 -25', '#ff5638', 3.4);
        return horizon() + surf() + oval(132, 145, 123, 29, shadow) + dot(148, 93, 101, shimmer) +
          group('translate(145 85) rotate(-31) scale(1.09)', message) +
          path('M18 122Q48 125 68 143T136 143Q89 172 61 144Q31 120 18 122', '#cdffff') +
          sparkle(96, 82, 13) + sparkle(168, 106, 9) + sparkle(213, 97, 6);
      }
      function summit() {
        const stone = gradient('stone', ['#ffecca', '#e79a65', '#9f5752', '#362b48'], 'right');
        const tower = rim('M-26 77L-15 0H15L27 77Z', stone) +
          path('M-19 23Q5 29 19 22L21 40Q0 47 -21 41Z', '#b53034') +
          path('M-14 3L-18 74L-23 78L-16 0ZM-18 -17H19V-3H-18Z', light, .8) +
          rim('M-24 -5H24L19 5H-20ZM-23 -25L0 -41L23 -25Z', '#542435') +
          line('M0 -42V-51M-16 -6V-24H16V-6M-27 -6V-14H27V-6M-6 -25V-6M6 -6V-25', ink, 2.5) +
          line('M0 55V69M0 13V19', ink, 7) + line('M-1 55V69M-1 13V19', light, 3) +
          path('M1 -50Q13 -56 32 -45Q11 -43 1 -39Z', '#ff603b') + dot(0, -15, 48, shimmer) + sparkle(0, -15, 16);
        return horizon() + path('M166 44L0 12V70ZM166 44L292 22V61Z', '#fff6b1', .51) +
          group('translate(166 60)', tower) +
          path('M0 169L67 155L108 125L156 116L207 121L241 150L292 160V179H0Z', '#11233a') +
          path('M66 155L109 125L153 114L129 137L144 130L100 173L111 150L70 173L92 151Z', '#a96053') +
          path('M0 178L73 156L112 124L154 114L207 119L153 119L112 131L100 141L74 160Z', '#ffd088') +
          line('M177 123L153 130L186 135L143 145L179 152L128 169', '#fbd37e', 2.4) +
          line('M211 139L201 131L221 153M43 152H13M262 140H285', '#fff2b4', 1.4);
      }
      function spyglass() {
        const tube = rim('M-98 -13H-53V13H-98Z', brass) + rim('M-57 -18H0V18H-57Z', brass) +
          rim('M-7 -26H70V26H-7Z', brass) + rim('M4 -25H54V25H4Z', glass) +
          line('M13 -18H46M-49 -12H-18M-91 -8H-67', light, 2.3) +
          many(5, i => line(`M${10 + 9 * i} 15v8`, '#ffbb69', 2)) +
          rim('M-104 -16H-93V16H-104Z', glass) + oval(70, 0, 21, 35, ink) + oval(70, 0, 19, 33, brass) +
          oval(73, 0, 14, 29, ink) + oval(73, 0, 12, 26, glass) +
          path('M63 -3Q68 -33 78 -19L64 8Z', light, .8) + sparkle(67, -14, 11);
        return horizon() + dot(202, 46, 87, shimmer) +
          line('M64 120Q172 171 227 58M61 117Q154 188 228 60', '#361d32', 5) +
          line('M64 120Q172 171 227 58M61 117Q154 188 228 60', '#e89c44', 2.8) +
          group('translate(151 86) rotate(-27) scale(1.08)', tube) +
          sparkle(158, 53, 13) + sparkle(104, 87, 6) + sparkle(240, 32, 7);
      }
      function dream() {
        const moon = gradient('moon', ['#fffef3', '#ffe48a', '#ff974d'], 'slant');
        const cloud = gradient('cloud', ['#c5fbfc', '#767fce', '#333575']);
        return horizon() + dot(143, 75, 117, shimmer) +
          path('M165 15C94 30 143 129 206 77C195 152 87 141 87 71Q88 9 165 15Z', moon, 1, '#fff1ac', 2) +
          line('M101 72Q108 81 116 72M108 91Q118 95 123 87', '#632d42', 2.7) +
          oval(104, 83, 6, 3, '#fc8962') + line('M142 30L166 61M164 49L185 47', light, 1, .68) +
          sparkle(166, 62, 14) + sparkle(187, 45, 8) + sparkle(68, 59, 9) + sparkle(233, 28, 12) +
          path('M33 135Q45 118 65 121Q72 99 101 106Q127 116 148 116Q185 114 200 98Q228 92 231 111Q249 104 262 120Q238 126 227 141Q191 168 82 146Z', cloud, 1, '#f2eefe', 2.3) +
          path('M59 137Q95 113 132 131T219 119Q190 153 140 138T59 137', '#e7daff') +
          line('M57 154Q134 173 206 151M200 160L230 151', light, 1.8) + sparkle(207, 113, 12);
      }
      function skipper() {
        const wood = gradient('wood', ['#642f37', '#df7236', '#ffdf82', '#964027', '#371c2d'], 'right');
        const spoke = rim('M-4 0L-6 -49Q-13 -71 -5 -74H5Q13 -71 6 -49L4 0Z', wood) +
          path('M-8 -54H8V-48H-8ZM-8 -40H8V-34H-8Z', brass) + line('M-3 -58V-70', light, 1.6);
        const wheel = many(8, i => group('rotate(' + i * 45 + ')', spoke)) +
          ring(46, ink, 18) + ring(46, brass, 14) + ring(46, '#7b3626', 8) +
          many(8, i => group('rotate(' + i * 45 + ')', dot(0, 46, 5, ink) + dot(0, 46, 4, brass))) +
          dot(0, 0, 23, ink) + dot(0, 0, 21, brass) + dot(0, 0, 16, glass) +
          path('M0 -15L4 -3L13 0L4 3L0 15L-4 3L-13 0L-4 -3Z', light) + dot(0, 0, 3, '#e26a31');
        return horizon() + surf() + path('M0 134L146 167L292 134V180H0Z', '#733831', 1, ink, 3) +
          line('M0 137L146 170L292 137', '#fbd57a', 3) +
          group('translate(146 90) rotate(-14) scale(1.07)', wheel) + sparkle(112, 56, 12) + sparkle(197, 88, 7);
      }
      function sandmark() {
        const sand = gradient('sand', ['#ffe3a2', '#edad62', '#964336'], 'slant');
        const foam = 'M0 23Q45 -4 103 22T222 40Q261 31 292 58V178H0Z';
        const heart = 'M146 146C132 126 52 108 81 69Q109 39 146 83Q179 46 204 69C234 94 173 125 146 146Z';
        return path('M0 0H292V178H0Z', swell) +
          group('translate(0 -14)', path(foam, '#64dbd7', 1, light, 1.7)) +
          path(foam, sand, 1, '#fffcdf', 6) +
          many(54, i => dot((i * 127) % 292, 54 + (i * 23) % 124, .6 + i % 3 * .45, i % 2 ? '#96402f' : light, .5)) +
          group('translate(0 4)', line(heart, '#ffe9a3', 9)) + line(heart, '#b06232', 8) +
          group('translate(0 -2)', line(heart, '#78372c', 4)) +
          group('translate(177 137) rotate(-32)', oval(36, 8, 59, 13, shadow) +
            rim('M0 0L71 -6L84 -3L78 5Z', brass) + line('M12 -1L74 -4', light, 1.6)) +
          path('M49 87L57 103L75 102L61 114L65 129L49 119L32 129L39 111L26 101L44 103Z', '#de5237', 1, '#ffc588', 2) +
          sparkle(147, 106, 16) + sparkle(24, 12, 12) + sparkle(230, 42, 8);
      }
      function watch() {
        const sweep = gradient('scope', ['#277575', '#124a57', '#0b263d'], 'radial');
        const radar = dot(0, 0, 62, ink) + dot(0, 0, 59, brass) + dot(0, 0, 54, sweep) +
          many(3, i => ring(16 + 17 * i, '#72cdb4', 1.1)) +
          line('M0 -51V51M-51 0H51M-35 -35L35 35M35 -35L-35 35', '#89ecd8', .9, .68) +
          path('M0 0L7 -49Q35 -47 45 -22Z', '#80ffd4', .48) + line('M0 0L45 -22', '#ceffe9', 3) +
          dot(24, -18, 20, shimmer) + dot(24, -18, 5, light) + dot(-22, 27, 4, '#fabe67') +
          line('M-35 -22L-22 -14L-8 -22L4 -15L24 -18', '#fcffad', 2.3);
        return horizon() + dot(78, 53, 37, shimmer) + dot(78, 53, 14, light) +
          line('M0 6Q146 32 292 6M44 0L33 155M248 0L259 155', ink, 11) +
          path('M0 134Q146 103 292 134V182H0Z', ink) + line('M0 137Q146 107 292 137', brass, 4) +
          many(6, i => line(`M${i * 12 + 10} 148l-3 11M${225 + i * 12} 148l3 11`, i % 2 ? '#ffc263' : '#6bbec8', 6)) +
          group('translate(146 91)', radar) + sparkle(109, 46, 12) + sparkle(189, 133, 7);
      }
      const paintings = [slipper, bottle, summit, spyglass, dream, skipper, sandmark, watch];
      return paintings[type - firstDiscovery]() + vignette;
    }
    if (type >= firstDiscovery) return finish(voyage());
    const rare = type === 7 || type >= 10;
    // Match the water to the habitat, with a lighter column behind the subject.
    const inshore = [
      ['#1c8b96', '#0e5069', '#0d344f', '#07172d'],
      ['#63c8af', '#187e83', '#124459', '#091d32'],
      ['#569599', '#276275', '#183a50', '#071a2a'],
      ['#7195b5', '#345e86', '#1c3656', '#152036']
    ];
    const deep = type === 9 || type === 13;
    const shade = gradient(
      'aqua',
      deep ? ['#224168', '#0d274e', '#101432', '#080c20'] :
      rare ? ['#454675', '#233865', '#0b1b40', '#080e29'] : inshore[type % 4]
    );
    const bloom = gradient(
      'bloom',
      rare ? ['#ffce77/.53', '#849ad7/.24', '#27376a/0'] : ['#adffcf/.59', '#56dbc2/.25', '#30acaf/0'],
      'radial'
    );
    const beam = gradient('rays', rare ? ['#ffe89c/.32', '#d69251/0'] : ['#aef8da/.3', '#76d8ca/0']);
    function water() {
      const back =
        `<rect width="292" height="178" fill="${shade}"/>` +
        oval(type === 6 ? 142 : 114, 65, 192, 130, bloom) +
        oval(111, -8, 118, 59, shimmer, deep ? .13 : .55) +
        path(
          'M28 -2L76 -2 -19 121 -58 119ZM86 -2L99 -2 -12 168 -42 168ZM125 -2L191 -2 115 160 18 166ZM201 -2L214 -2 171 124 143 125Z',
          beam, deep ? .36 : .92
        ) +
        line('M-7 3Q36 17 75 8T145 6T228 8T312 8M44 15Q94 8 136 14M184 13L214 15L247 12', '#c2ffe7', 1.3, 0.21) +
        path('M0 150Q60 135 110 152T218 151T310 132L310 186H0Z', '#0b4655', 0.56) +
        path('M0 160Q41 146 91 158T189 163T292 147V178H0Z', '#071f36', 0.8);
      // Repeatable waterborne specks, without changing the simulator RNG.
      const flecks = many(34, (i) =>
        dot(
          ((i * 127 + type * 17) % 283) + 4,
          8 + ((i * i * 13 + 17 * i + type * 5) % 157),
          0.6 + (i % 4) * 0.22,
          '#bdffdf',
          0.13 + (i % 5) * 0.064
        )
      );
      const bubbles = many(8, (i) => {
        const x = [18, 23, 13, 271, 265, 276, 239, 220][i],
          y = [32, 44, 55, 113, 127, 138, 29, 19][i],
          r = [3, 1.8, 4, 3, 5, 1.6, 2.8, 1.2][i];
        return (
          `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="#cbffef" stroke-width=".8" opacity=".44"/>` +
          dot(x - r * 0.36, y - r * 0.49, r * 0.19, '#dbfff1', 0.8)
        );
      });
      const frond = path(
        'M0 0C5 -22 -21 -37 -12 -63C-12 -42 9 -39 5 0M6 0C16 -23 4 -43 24 -64C12 -41 25 -23 9 0M11 0C24 -24 40 -17 39 -47C46 -28 34 -8 13 0M1 0C-5 -21 -22 -10 -28 -38Q-24 -8 1 0',
        '#082b3d',
        0.93
      );
      // Distant shoal, rim-lit rocks and a pair of branching corals.
      const reefEdge =
        path('M0 137L17 147L42 144L66 161L94 161L118 178H0Z', '#061a32') +
        path('M0 136L18 145L43 143L65 160L96 160L61 163L40 147L14 149Z', '#4bbdb3', .61) +
        line('M46 168Q55 149 46 129M48 142Q38 137 39 124M47 150Q61 143 59 135M62 166L70 150', rare ? '#d88380' : '#2a918b', 4, .86) +
        path('M0 147L23 159L48 155L62 172L96 178H0Z', '#081129');
      const shoal = many(5, i => group(`translate(${197 + i * 16} ${21 + (i * 7 + type) % 17}) scale(${.48 + (i % 3) * .14})`,
        path('M0 0Q8 -8 18 -2L24 -6V6L18 2Q8 9 0 0Z', '#061c37', .55)));
      return (
        back +
        shoal +
        flecks +
        reefEdge + group('translate(292 0) scale(-1 1)', reefEdge) +
        group('translate(12 181)', frond) +
        group('translate(276 183) scale(-1 1.28)', frond) +
        bubbles +
        (rare ? sparkle(64, 45, 8, '#ffd985') + sparkle(238, 125, 6) + sparkle(222, 58, 5) : '')
      );
    }
    function eye(x, y, r, gold) {
      return (
        dot(x, y, r + 1.2, ink) +
        dot(x, y, r, gold) +
        dot(x, y + 0.5, r * 0.75, '#071729') +
        dot(x - r * 0.26, y - r * 0.37, r * 0.23, 'white') +
        dot(x + r * 0.3, y + r * 0.19, r * 0.095, '#a3ffff')
      );
    }
    function fish() {
      const bass = type === 2,
        red = type === 3,
        gold = type === 1;
      const [back, upper, side, belly, low, root, tip, iris] = palettes[type];
      const skin = gradient('skin', [back, upper, side, belly, low]);
      const fin = gradient('fin', [root, tip, root], 'slant');
      const operculum = gradient('gill', [back, upper, side, belly], 'slant');
      const tail = 'M212 78Q240 77 269 49C267 68 261 82 250 90Q264 106 267 127Q234 101 209 101Z';
      const shape = bass
        ? 'M18 99L26 90Q53 66 84 60Q138 41 192 68Q209 77 227 78L227 101Q204 99 178 110Q102 133 47 114L23 108Z'
        : 'M22 98Q30 90 39 76Q67 41 109 42Q160 39 197 68Q213 79 225 78L225 101Q203 99 183 116Q142 146 91 135Q57 128 39 113L25 108Z';
      const dorsal = bass
        ? 'M71 65L81 46L83 53L94 35L94 50L109 32L108 49L123 37L122 50L137 43L141 54Q164 38 182 41Q193 56 194 75Z'
        : 'M65 61L72 37L76 44L85 26L89 37L98 20L100 33L113 17L115 32L127 19L129 32L141 23L143 35L155 27L157 39L168 34L173 43Q195 45 204 77Z';
      const scales = `<pattern id="${uid}scales" width="13" height="10" patternUnits="userSpaceOnUse"><path d="M0 0Q8 5 0 10M6.5 -5Q14.5 0 6.5 5Q14.5 10 6.5 15" stroke="${back}" stroke-width="1" opacity=".46" fill="none"/><path d="M.5 1Q5 5 1 8M8 6L10 8" fill="none" stroke="${light}" stroke-width="1" opacity=".73"/></pattern>`;
      defs += scales;
      const tailRays = many(9, (i) =>
        line(`M215 ${82 + i * 2}Q239 ${83 + i * 2} 270 ${52 + i * 9}`, light, 1, 0.5)
      );
      const dorsalRays = many(15, (i) => line(`M${69 + 9 * i} 74l${13 - i * 0.53} -62`, light, 1.3, 0.59));
      let out =
        oval(146, 141, 118, 19, shadow) +
        path(tail, fin, 1, ink, 2) +
        clip('tail', tail, tailRays) +
        path(dorsal, fin, 1, ink, 1.7) +
        clip('crown', dorsal, dorsalRays);
      const pelvic = 'M73 116Q89 148 119 152L103 118ZM136 120Q162 143 194 139L181 106Z';
      out += group(
        bass ? 'translate(0 -19)' : 'translate(0 0)',
        path(pelvic, fin, 1, root, 1.6) +
          clip(
            'pelvic',
            pelvic,
            many(14, (i) => line(`M${66 + i * 9} 110l29 43`, light, 1, 0.58))
          )
      );
      const bars = many(6, (i) => path(`M${86 + i * 20} 41q12 32 8 71q11 -49 1 -68Z`, back, 0.38));
      const spots = many(36, (i) => {
        const x = 84 + ((i * 29) % 118),
          y = 61 + ((i * 13) % 28);
        return oval(
          x,
          y,
          red ? 1.8 : 1.6 + (i % 3) * 0.4,
          red ? 1.35 : 1.3 + (i % 3) * 0.4,
          red ? '#90f7f0' : '#0d3141',
          0.93
        );
      });
      const stripes = many(6, (i) =>
        line(`M81 ${57 + 10 * i} Q137 ${48 + 10 * i} 209 ${78 + 4 * i}`, '#886a31', 1.1, 0.43)
      );
      const pattern = path('M68 42H229V138H72Q87 91 68 42', ref('scales'), 0.73);
      out +=
        path(shape, skin, 1, '#092838', 2.4) +
        clip(
          'side',
          shape,
          pattern +
            (red || bass ? spots : gold ? stripes : bars) +
            line('M42 76Q92 22 192 67', light, 3, 0.52) +
            line('M70 76Q132 59 212 88', back, 2, 0.61) +
            line('M70 77Q132 60 212 89', light, 1.25, 0.67) +
            line('M56 118Q113 147 168 117', light, 3, 0.5) +
            path('M16 99L43 59Q64 66 74 77Q92 93 68 124L25 116Z', operculum, 0.78)
        );
      const pectoral = 'M80 95Q102 84 136 95Q117 106 87 109Q79 105 80 95Z';
      out +=
        path(pectoral, fin, 0.94, root, 1.5) +
        clip(
          'wing',
          pectoral,
          many(6, (i) => line(`M81 ${95 + 2 * i}L132 ${93 + i}`, light, 0.95, 0.66))
        );
      out +=
        line('M65 74Q84 92 66 117M69 73Q85 80 83 95', back, 2.1) + line('M65 79Q80 94 63 116', light, 1.6, 0.79);
      out +=
        line(bass ? 'M18 99Q35 110 57 98' : 'M22 98Q38 106 48 101', ink, 2.7) +
        line('M27 106Q34 109 44 106', light, 1.7, 0.93) +
        line('M30 93l9 -4', root, 1.7) +
        dot(40, 88, 1.7, back) +
        eye(54, bass ? 84 : 81, 9.3, iris);
      return group('rotate(3 147 89)', out +
        path(bass ? 'M86 65Q128 41 180 67Q124 54 86 65Z' : 'M69 59Q115 26 179 61Q108 43 69 59Z', light, .59) +
        sparkle(99, bass ? 58 : 48, 6));
    }

    function star() {
      const glow = gradient('sun', ['#ffc764', '#f4813a', '#df4b31', '#873246'], 'slant');
      const rays = gradient('ridged', ['#ef6638', '#ffbd68', '#df522c'], 'right');
      let outline = 'M-24 -32';
      // Trace each arm into the next, leaving the centre as one continuous disk.
      for (let i = 0; i < 5; i++) {
        const c = Math.cos((i * 2 * Math.PI) / 5),
          s = Math.sin((i * 2 * Math.PI) / 5);
        const p = (x, y) => Math.round(x * c - y * s) + ' ' + Math.round(y * c + x * s);
        outline +=
          'C' +
          p(-13, -46) +
          ' ' +
          p(-12, -82) +
          ' ' +
          p(1, -80) +
          'C' +
          p(13, -78) +
          ' ' +
          p(10, -50) +
          ' ' +
          p(24, -33);
      }
      const studs = many(
        7,
        (i) =>
          dot(0, -19 - i * 8.6, 3.6 - i * 0.29, '#b24130') + dot(-0.5, -20 - i * 8.6, 3.2 - i * 0.29, '#ffe8a8')
      );
      const rows = many(8, (i) => {
        const x = 14 - i * 1.43,
          y = -23 - 6.3 * i;
        return (
          dot(x, y, 1.5, '#ffdda0') +
          dot(-x, y, 1.5, '#ffdda0') +
          dot(-x - 3, y - 3, 1, '#ad2d2f') +
          dot(x + 3, y - 3, 1, '#ad2d2f')
        );
      });
      const arm = path('M-17 -18Q-8 -44 0 -76Q7 -48 17 -18L0 -9Z', rays, 0.79) + studs + rows;
      const body =
        path(outline + 'Z', glow, 1, '#652c38', 2.4) +
        many(5, (i) => group('rotate(' + i * 72 + ')', arm)) +
        dot(0, 0, 14, '#db4d2b') +
        dot(0, 0, 11, '#fda450') +
        many(5, (i) => group('rotate(' + 72 * i + ')', dot(0, -6, 2.6, '#fff0bb'))) +
        dot(0, 0, 3, '#d96236');
      return oval(144, 146, 119, 27, shadow) + group('translate(147 94) rotate(-9) scale(1.26 .96)', body);
    }
    function pearl() {
      const outer = gradient('shellPaint', ['#a9e8df', '#4f8196', '#294564', '#725e87']);
      const inner = gradient('nacre', ['#fff4da', '#aad9d7', '#649cb5', '#836f9c', '#3c4469']);
      const pearl = gradient('orb', ['#fffff8', '#fff2e9', '#bfe3e4', '#9998c7', '#697faf'], 'radial');
      const base = gradient('lip', ['#b6ffeb', '#e2b4ca', '#4d7298', '#1d3954']);
      const shell =
        'M85 108Q38 77 68 52Q75 38 90 39Q97 27 114 30Q130 14 149 23Q166 15 182 30Q199 26 208 42Q224 42 228 57Q248 80 204 110Z';
      const ridges = many(15, (i) => {
        const x = 47 + i * 14;
        return (
          line('M147 116Q' + (0.34 * 147 + 0.66 * x) + ' 61 ' + x + ' 17', '#21375c', 3.8, 0.48) +
          line('M147 116Q' + (0.34 * 147 + 0.66 * x + 3) + ' 61 ' + (x + 4) + ' 18', light, 2.4, 0.66)
        );
      });
      const bowl =
        'M51 106Q61 93 81 105Q126 124 207 104Q224 94 242 105Q242 121 227 129Q210 138 197 146Q149 167 97 146Q55 130 51 106Z';
      let result =
        oval(151, 146, 125, 22, shadow) +
        path(shell, outer, 1, ink, 2) +
        clip('shell', shell, ridges) +
        path('M78 92Q56 63 99 48Q151 28 199 50Q237 72 205 103Q154 129 78 92Z', inner, 0.93, '#f3e5cf', 2.2) +
        line('M85 85Q69 69 109 54Q155 39 195 56', '#efffef', 1.6, 0.7) +
        path(bowl, base, 1, ink, 2) +
        clip(
          'bowl',
          bowl,
          many(13, (i) => line(`M${50 + i * 16} 100Q${78 + i * 12} 140 ${118 + i * 6} 164`, '#ebdef2', 2, 0.38))
        ) +
        oval(146, 108, 95, 23, '#f4d3cb') +
        oval(146, 105, 88, 19, '#465170') +
        oval(144, 108, 79, 13, '#1a324d') +
        dot(147, 87, 36, pearl) +
        oval(139, 77, 24, 21, '#fffdf3', 0.51) +
        oval(131, 69, 10, 6, 'white', 0.89) +
        dot(157, 101, 4.5, 'white', 0.65) +
        path(
          'M54 104Q92 123 146 121Q189 124 239 104Q238 115 220 117Q206 128 186 127Q167 135 146 130Q122 136 104 127Q84 128 72 117Q58 116 54 104',
          base,
          1,
          '#dbfff1',
          1.7
        );
      const gleam = path('M0 -16Q2 -2 13 0Q2 1 0 15Q-1 1 -13 0Q-1 -1 0 -16', 'white');
      return result + group('translate(119 59)', gleam) + group('translate(177 78) scale(.53)', gleam);
    }
    function horse() {
      const suit = gradient('golden', ['#f9d17c', '#f3a648', '#bb5023', '#612d3b'], 'slant');
      const belly = gradient('flank', ['#fff3ad', '#ffc358', '#da5c20'], 'right');
      const crest = gradient('mane', ['#fb935c', '#c84538', '#96303a'], 'right');
      const horse =
        'M93 59L112 48Q117 33 131 30L124 17L139 23L144 13L154 25L166 22L162 34Q185 44 186 65Q190 80 179 95Q169 109 170 118Q172 130 187 130Q204 129 199 117Q194 111 189 118Q187 127 182 122Q178 111 190 106Q209 101 215 120Q216 142 194 150Q161 163 142 139Q119 115 134 90Q142 72 151 64Q145 60 137 63Q129 70 117 65L99 74Q89 73 93 59Z';
      const spine = path(
        'M157 39L181 29L176 43L195 44L186 57L202 64L187 72L198 86L178 89L184 99L167 101L160 61Z',
        crest,
        1,
        '#612738',
        2
      );
      const dorsal =
        path('M180 70Q210 62 218 72Q214 95 172 101Z', '#fa9b57', 0.87, '#ffdc8b', 1.7) +
        many(6, (i) => line(`M178 85L${217 - i * 3} ${71 + i * 4}`, '#ffda78', 1.3, 0.86));
      const ridges = many(9, (i) => {
        const x = 154 - i * 2.6 + Math.max(0, i - 5) * 4,
          y = 69 + 8 * i;
        return (
          line(`M${x - 4} ${y}q12 9 36 3`, '#8e3a28', 2, 0.75) +
          line(`M${x - 4} ${y - 2}q16 9 35 3`, '#ffe6a2', 1.4, 0.88) +
          dot(x + 23, y + 3, 2.3, '#fff0af')
        );
      });
      const tail = path(
        'M145 121Q157 152 183 148Q212 146 212 120Q209 105 193 107Q215 117 197 135Q176 146 160 124Z',
        '#f08a32'
      );
      const head =
        eye(129, 47, 8, '#ffe885') +
        line('M98 66L115 59Q126 64 133 58', '#712829', 2) +
        line('M94 60L99 70', '#863f2b', 2.8) +
        line('M139 39Q154 42 146 56', '#a14621', 2) +
        dot(151, 46, 2, '#ffdf91') +
        dot(143, 31, 2, '#fff1b0');
      const detailing =
        path('M140 144Q111 110 150 68Q156 63 161 67Q141 110 157 135Z', belly) +
        ridges +
        tail +
        line('M162 127Q168 143 190 139Q208 136 206 121', '#ffdf74', 2.3);
      return (
        oval(160, 145, 102, 20, shadow) +
        group(
          'translate(-6 1)',
          spine + dorsal + path(horse, suit, 1, '#702f28', 2.4) + clip('horse', horse, detailing) + head
        )
      );
    }
    function humpback() {
      const blue = gradient('blue', ['#8bbad0', '#366186', '#17315b', '#0d193a', '#18294e']);
      const throat = gradient('throat', ['#f7deb1', '#bfdadd', '#6b8ead', '#314e76'], 'slant');
      const gold = gradient('gold', ['#f8b25d', '#fff2bf', '#e99b46'], 'right');
      const back =
        'M14 61Q21 47 49 45Q69 39 91 46Q104 43 133 49Q147 54 155 57Q162 58 171 53Q174 51 172 56L169 64Q185 75 195 81Q217 95 234 86L249 81Q251 91 244 99Q222 119 191 120Q129 130 77 112Q36 101 19 79Q13 73 14 61Z';
      const fluke =
        'M233 90Q243 77 235 65Q230 50 208 32Q231 29 252 44Q256 46 257 55Q267 43 284 42Q267 57 262 74Q258 91 238 101Z';
      const lower = 'M14 63Q25 58 46 68Q85 73 113 86Q136 106 194 119Q92 144 26 98Z';
      const pleats = many(10, (i) =>
        line(
          `M${12 + i * 4} ${62 + i * 0.6}Q${31 + i * 4} ${90 - i} ${63 + i * 8} ${113 + i}`,
          '#335576',
          1.35,
          0.82
        )
      );
      const shine = path('M0 -10Q1 -1 9 0Q1 1 0 10Q-1 1 -9 0Q-1 -1 0 -10', '#ffde87');
      let out =
        oval(162, 146, 139, 26, shadow) +
        group('translate(42 27)', shine) +
        group('translate(189 38) scale(.61)', shine) +
        group('translate(251 124) scale(.82)', shine) +
        many(22, (i) =>
          dot((i * 51 + 25) % 280, ((i * i * 17 + 21) % 126) + 16, 0.6 + (i % 3) * 0.55, '#ffca79', 0.77)
        );
      out +=
        path('M81 93Q94 130 64 143Q97 145 124 113Z', throat, 1, ink, 2) +
        path(fluke, blue, 1, gold, 2) +
        line('M215 34Q243 46 250 70M280 45Q267 50 256 73', '#b9d5db', 1.6, 0.67) +
        path(back, blue, 1, ink, 2.4) +
        clip(
          'whale',
          back,
          path(lower, throat) +
            pleats +
            path('M13 55Q29 34 96 43Q182 59 210 94Q172 64 83 54Q43 47 13 61', '#93c9de', 0.53) +
            many(17, (i) => dot(29 + i * 4.8, 53 + 4 * Math.sin(0.87 * i), 0.8 + (i % 3) * 0.42, '#eaf2d8', 0.75))
        ) +
        line(
          'M14 61Q21 47 49 45Q69 39 91 46Q104 43 133 49Q147 54 155 57Q162 58 171 53M170 65Q211 96 233 87',
          gold,
          2.4
        ) +
        line('M16 63Q22 57 46 67Q66 71 80 77Q86 80 92 79', '#0a1e35', 2.6) +
        line('M17 65Q30 63 44 71Q61 74 74 77', '#ffecbc', 1.4) +
        eye(90, 76, 4.4, '#e1a65d') +
        path(
          'M104 90Q122 90 138 106Q165 126 208 149Q194 154 186 149Q176 151 162 144Q141 143 130 128Q113 120 104 90Z',
          throat,
          1,
          ink,
          2.2
        ) +
        path('M104 89Q119 85 147 111Q166 131 198 145Q155 133 137 117Q126 110 104 89Z', '#35577b') +
        line('M107 99Q121 128 140 134Q167 149 203 150', gold, 1.7) +
        many(7, (i) => dot(124 + i * 9.1, 114 + 8 * i - 0.6 * i * i, 1.25, '#fff2ce'));
      return out;
    }
    // Creatures of the outer reef. Each has its own silhouette and colour story.
    function reef() {
      const amber=gradient('amber',['#fff3ac','#e9873a','#942838','#412337'],'slant');
      const cold=gradient('cold',['#dcffff','#64e2f0','#35599f','#292550'],'slant');
      const orchid=gradient('orchid',['#ffdbc6','#e76d8f','#8d4f9e','#30264d']);
      const glint=gradient('glint',['#fffedc','#f2ca47/.55','#69f6c8/0'],'radial');
      const bow=(d,fill)=>path(d,fill,1,ink,3);
      const tint='#fff1c4';
      const reflect=(f)=>f+group('translate(292 0) scale(-1 1)',f);
      if(type===8){
        const legs=many(3,i=>group('translate(0 '+(i*10)+') rotate('+(-17+i*10)+' 123 114)',bow('M132 111L82 105L63 121L50 143L69 131L88 117L136 128Z',amber)));
        return reflect(legs+bow('M116 99Q75 95 82 66L103 54L82 55Q82 37 60 28Q31 53 54 79Q66 106 101 114Z',amber)+line('M54 64Q56 43 62 38',tint,4))+
          bow('M90 77Q114 44 146 56Q181 46 201 76L191 115Q146 145 101 115Z',amber)+
          reflect(bow('M99 89Q102 66 126 67L144 90L124 110Z','#c15536')+line('M110 78Q119 74 128 80',tint,3)+eye(121,69,10,'#fad875'))+
          reflect(line('M57 75Q65 92 87 98M100 98L113 113L128 118',tint,2,.7)+
            many(4,i=>dot(65+i*4,68+i*5,2.7-i*.4,tint,.83)))+
          path('M146 71L157 93L146 119L135 93Z','#f7ca86')+dot(146,92,18,glint)+dot(146,92,6,cold)+sparkle(144,90,6);
      }
      if(type===9)return path('M198 87Q244 70 251 53Q224 97 248 128Q228 110 187 118L174 97Z',cold,1,ink,3)+
        line('M113 69C104 15 177 15 189 55',tint,3)+dot(112,60,48,glint)+dot(112,60,7,tint)+
        bow('M62 111Q94 56 149 63Q199 68 219 97Q176 127 138 132Q93 139 62 111Z',cold)+
        path('M130 82Q168 91 182 111L149 103L125 94Z','#204580')+line('M64 111Q84 118 113 108',ink,3)+
        line('M134 70Q172 64 201 89M139 87L170 104M219 94L235 81M217 100L235 110',tint,1.7,.7)+
        eye(99,94,13,'#ffc957')+many(8,i=>dot(104+i*12,125-i*i*.38,2.35,'#bcfcf3'))+sparkle(112,60,13);
      if(type===10)return many(14,i=>line('M'+(91+i*8)+' 84q'+(i%2?34:-21)+' 18 -4 30t'+(i%3?-7:18)+' '+(16+i%5*6),i%2?'#f392ae':'#fadaaa',i%3+1,.94))+
        bow('M67 92Q73 31 143 24Q213 18 221 92Q208 105 195 96Q183 107 168 97Q150 109 136 97Q120 105 106 96Q88 106 67 92Z',orchid)+
        oval(145,81,75,38,glint,.66)+
        line('M72 91Q79 100 94 91Q104 100 118 91Q129 102 145 92Q160 102 172 91Q181 99 198 91Q208 97 216 90',tint,2)+
        many(6,i=>line('M144 32Q'+(84+i*25)+' 60 '+(83+i*24)+' 94','#ffdbb1',1.9,.65))+line('M84 62Q113 21 161 31',tint,4)+many(8,i=>dot(86+i*17,81-4*Math.sin(i),3,tint))+sparkle(103,43,9);
      if(type===11)return line('M146 84C176 150 267 96 246 151',tint,4)+
        bow('M34 32Q58 74 99 68Q123 50 146 56Q174 44 194 62Q228 48 252 16Q244 77 198 96L150 125Q92 119 67 97Q42 80 34 32Z',cold)+
        path('M68 85Q109 99 147 65Q179 92 232 57Q204 94 148 124Q102 111 68 85Z','#22417d')+
        bow('M118 69L103 40L131 55L149 56L169 32L166 68Q147 93 118 69Z',cold)+eye(123,61,5,tint)+eye(162,57,5,tint)+
        reflect(line('M79 94Q102 109 133 114M86 91Q110 103 129 105','#8eefff',2,.77))+
        many(12,i=>dot(76+i*12,77+13*Math.sin(i),1.9,tint))+sparkle(206,62,10);
      if(type===12){
        const coral=many(5,i=>group('rotate('+(-58+i*29)+' 146 135)',line('M146 135Q133 110 146 59M142 90L126 76L125 55M142 107L159 95L165 76','#742541',12)+line('M146 135Q133 110 146 59M142 90L126 76L125 55M142 107L159 95L165 76','#fe8b7f',8)+dot(146,57,5,tint)+dot(125,54,4,tint)));
        return coral+oval(146,130,59,18,amber)+line('M91 125Q150 143 201 125',tint,3)+
          many(5,i=>dot(112+i*17,138-Math.pow(i-2,2),4,cold))+
          dot(147,121,36,glint)+dot(147,118,14,cold)+sparkle(142,111,13);
      }
      const arm = 'M142 85Q96 95 73 124T47 103Q51 90 59 103';
      const arms = many(4, i => group('rotate(' + (i * 34 - 63) + ' 146 94)',
        line(arm, ink, 19) + line(arm, orchid, 14) +
        line('M115 95Q79 116 68 134', '#fac395', 3.8) +
        many(5, j => dot(52 + j * 4.4, 135 - (j - 2) ** 2 * 1.8, 2.1, tint))));
      return reflect(arms)+bow('M111 80C80 16 195 1 188 63Q188 84 177 105Q145 128 112 106Z',orchid)+
        eye(120,87,10,'#ffb76c')+eye(175,87,10,'#ffb76c')+line('M126 48Q140 29 155 36',tint,3)+
        many(7,i=>dot(127+i*6,61-10*Math.sin(i*.7),2.7,tint));
    }
    const picture =
      type < 4 ? fish() : type === 4 ? star() : type === 5 ? pearl() : type === 6 ? horse() : type === 7 ? humpback() : reef();
    const subject = type < 4 ? group('translate(16 9) scale(.89)', picture) :
      type === 7 ? group('translate(21 17) scale(.83)', picture) :
      type === 13 ? group('translate(16 2) scale(.89 .84)', picture) : picture;
    return finish(water() + subject + vignette);
  };
  // Brass masks, hand cut lenses, and the lighthouse keeper's sea coat.
  global.seaPortrait = function (keeper) {
    const trim='#ebbe6c', dark='#081826';
    const name=keeper?'watcher':'diver';
    const metal='url(#'+name+'-brass)', cloth='url(#'+name+'-cloth)';
    const defs='<defs><linearGradient id="'+name+'-brass" x1="0" x2=".94" y1=".13" y2=".61"><stop stop-color="#fff9c1"/><stop offset=".23" stop-color="#d39a42"/><stop offset=".54" stop-color="#754426"/><stop offset=".83" stop-color="#efb252"/><stop offset="1" stop-color="#986037"/></linearGradient><linearGradient id="'+name+'-cloth" x2=".82" y2=".22"><stop stop-color="#437589"/><stop offset="1" stop-color="#081f32"/></linearGradient></defs>';
    const torso=path('M1 136L9 98L44 81L76 80L113 100L121 134',cloth,1,dark,3);
    const portraits=keeper?
      path('M30 53L39 33L83 31L93 68L75 89L46 86L32 67Z','#b8744a')+
      path('M36 42L54 44L49 61L43 60L38 69Z','#e4ab74')+
      path('M58 48L63 65L52 65L57 60Z','#e3aa76')+
      path('M22 51L39 44L36 66L48 73L56 68L73 75L85 64L88 47L94 58L92 87L80 80L82 97L67 114L47 107L32 89L29 95L25 72L20 76Z','#bac1b6',1,dark,1.7)+
      path('M26 63Q33 81 47 86L53 103L32 84ZM86 66L64 95L62 111L79 94Z','#708990')+
      path('M37 79L49 67L58 67L69 68L81 80L61 75L55 76Z','#f1e3c1')+
      path('M33 49Q47 43 55 52L40 53ZM62 52Q76 45 82 50L80 54L64 55Z','#ffe6ae')+
      dot(46,56,2.2,dark)+dot(72,56,2.2,dark)+
      path('M26 45Q13 36 14 20L59 7L105 22L99 33L86 42Z',cloth,1,dark,3)+
      path('M28 34L88 33L89 44L29 46Z',metal)+
      path('M22 45Q37 37 92 40L82 47L44 45L23 52Z',dark)+
      dot(57,30,11,metal)+dot(57,30,8,dark)+path('M57 22L60 30L57 37L54 30Z',trim)+
      path('M11 110L6 75L28 83L43 114L16 97L31 124M106 124L114 78L88 85L75 117L99 100L83 124',cloth,1,trim,2):
      path('M20 89L12 105L6 92L10 67L116 67L115 101L100 109L92 89Z',metal,1,dark,3)+
      path('M28 72V39Q28 17 59 17Q93 17 93 37V82Q60 112 28 72Z',metal,1,dark,3)+
      path('M31 37Q49 17 82 29L93 44L87 75L61 94L35 80L26 56Z','#a3bbbd')+
      path('M26 39L40 30L65 30L85 43L82 67L61 77L32 69L24 53Z',dark,1,'#e4f7ed',2)+
      path('M29 41L63 33L74 42L61 42L28 56Z','#345d71')+
      path('M31 59L45 53L53 56L43 61ZM58 54L73 49L76 55L62 59Z','#62fff8',1,'#d0fffa',2)+
      path('M31 73L58 83L85 73L80 86L60 98L38 87Z',cloth)+
      dot(90,57,13,metal)+dot(90,57,8,dark)+dot(90,57,4,'#91fff2')+
      line('M93 46L100 20',trim,3)+dot(100,19,4,'#ffad52')+
      path('M30 89L61 102L89 90L81 113L60 123L30 105Z',cloth,1,trim,3);
    return '<svg viewBox="0 0 120 120" aria-hidden="true">'+defs+dot(60,60,60,keeper?'#813d32':'#106066')+
      many(20,i=>group('rotate('+i*18+' 60 60)',path('M60 0L54 41L63 45Z','#ffdc8e',.22)))+
      torso+portraits+'</svg>';
  };
  global.seaArenaArt = function(){
    const ochre='#ffd07b';
    const cliff=path('M0 175L68 206L110 364L180 360L245 419L335 460L266 544L0 613Z','#0d2736')+
      path('M0 159L49 213L43 266L117 383L189 406L215 434L14 406Z','#245060')+
      path('M0 245L68 396L155 426L91 423L229 489L111 499L0 546Z','#0b1a2e')+
      many(39,i=>line('M'+(i*5)+' '+(468+i%5*11)+'l'+(17+i%6*9)+' 0','#80dcd0',1.6,.37));
    const tower=group('translate(1340 154)',path('M36 217L89 208L76 47L49 45Z','#173849')+
      path('M37 220L57 213L61 44L46 40Z','#7d7873')+
      path('M33 40L88 40L81 53L43 56Z','#091e32')+
      path('M44 11L79 11L79 37L44 37Z','#ff9c43')+
      path('M34 14L60 -10L92 14Z','#081725')+line('M60 -10V-29M36 38H87M47 38V14M74 38V14','#31384a',4)+
      many(3,i=>path('M54 '+(68+i*42)+'h6v14h-6Z',ochre))+
      dot(61,25,95,'url(#seaSun)')+dot(61,25,9,'#fff8ce'));
    return '<svg class="ebbArt" viewBox="0 0 1600 940" preserveAspectRatio="none" aria-hidden="true">'+
      '<defs><linearGradient id="seaSky" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#070e22"/><stop offset=".24" stop-color="#123858"/><stop offset=".44" stop-color="#467184"/><stop offset=".5" stop-color="#195768"/><stop offset="1" stop-color="#031529"/></linearGradient><radialGradient id="seaSun"><stop stop-color="#fff7ac"/><stop offset=".26" stop-color="#ffbc5f" stop-opacity=".59"/><stop offset="1" stop-color="#ec7352" stop-opacity="0"/></radialGradient><radialGradient id="globe"><stop stop-color="#37928c"/><stop offset=".67" stop-color="#103949"/><stop offset="1" stop-color="#052031"/></radialGradient><linearGradient id="metalRing" x2=".88" y2=".2"><stop stop-color="#795433"/><stop offset=".36" stop-color="#f0cf84"/><stop offset=".68" stop-color="#805831"/><stop offset="1" stop-color="#e6b36d"/></linearGradient></defs>'+
      '<rect width="1600" height="940" fill="url(#seaSky)"/>'+
      many(125,i=>dot((i*111.3)%1600,42+((i*i*1.9)%292),i%4===0?1.64:.82,'#f6f3d0',.66))+
      dot(171,205,180,'url(#seaSun)',.55)+dot(171,205,83,'#f9e3ab',.87)+dot(196,191,75,'#37506a',.85)+
      path('M0 311Q155 337 278 279T841 324T1600 291V460H0Z','#183f58',.5)+
      path('M0 390Q244 254 515 357T1200 356T1600 324V419H0Z','#153449',.8)+
      path('M1401 179L759 194L850 324Z','#ffe699',.13)+tower+cliff+group('translate(1600 0) scale(-1 1)',cliff)+
      many(66,i=>line('M'+(i%2===1?1530-i%7*30:i%7*26)+' '+(506+i*3)+'q22 -7 54 2t58 0','#89d5c9',1.6,.25))+
      group('translate(800 407) scale(1 .507)',dot(0,0,642,'#020a18',.68)+dot(0,0,626,'#262e35')+
        dot(0,0,610,'url(#globe)')+many(5,i=>'<circle r="'+[622,613,593,557,548][i]+'" stroke="url(#metalRing)" fill="none" opacity=".69" stroke-width="'+(i===1?6:2)+'"/>')+
        many(160,i=>group('rotate('+i*2.25+')',line('M0 560V'+(i%10===0?590:i%5===0?583:570),ochre,i%10===0?4:2,.6)))+
        many(16,i=>group('rotate('+i*22.5+')',path('M0 0L-27 151L0 '+(i%4===0?510:i%2===0?367:254)+'L27 151Z','#f4d688',.16)+path('M0 0V'+(i%4===0?510:i%2===0?367:254)+'L27 151Z','#12333b',.56)))+
        many(6,i=>'<circle r="'+(56+i*87)+'" stroke="#79d4c3" stroke-width="1.7" opacity=".15" fill="none"/>'))+
      path('M0 773Q800 651 1600 773V940H0Z','#051726',.88)+line('M0 773Q800 651 1600 773',ochre,2,.56)+'</svg>';
  };
})(window);
