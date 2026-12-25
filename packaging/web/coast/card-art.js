// Original pocket field illustrations. Keep the silhouette and the catch colours
// readable at both the collection size and the 90 px battle portrait size.
(function (global) {
  'use strict';
  const species = ['黑鲷', '黄鳍鲷', '花鲈', '真鲷', '海星', '珍珠贝', '海马', '座头鲸'];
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
    const type = Number.isInteger(+id) && species[+id] ? +id : 0;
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
    const rare = type === 7;
    const shade = gradient(
      'aqua',
      rare ? ['#35486f', '#153661', '#0b1b40', '#080e29'] : ['#267b84', '#125364', '#09334a', '#061e33']
    );
    const bloom = gradient(
      'bloom',
      rare ? ['#ffce77/.35', '#619ac8/.13', '#27376a/0'] : ['#80f1ca/.44', '#56dbc2/.18', '#30acaf/0'],
      'radial'
    );
    const beam = gradient('rays', rare ? ['#ffe89c/.43', '#d69251/0'] : ['#aef8da/.18', '#76d8ca/0']);
    const shadow = gradient('shadow', ['#021330/.8', '#031c31/0'], 'radial');
    function water() {
      const back =
        `<rect width="292" height="178" fill="${shade}"/>` +
        oval(type === 6 ? 142 : 114, 65, 192, 130, bloom) +
        path(
          'M28 -2L76 -2 -19 121 -58 119ZM86 -2L99 -2 -12 168 -42 168ZM125 -2L191 -2 115 160 18 166ZM201 -2L214 -2 171 124 143 125Z',
          beam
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
      return (
        back +
        flecks +
        group('translate(12 181)', frond) +
        group('translate(276 183) scale(-1 1.28)', frond) +
        bubbles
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
      return group('rotate(3 147 89)', out);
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
    const picture =
      type < 4 ? fish() : type === 4 ? star() : type === 5 ? pearl() : type === 6 ? horse() : humpback();
    return `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${species[type]}" viewBox="0 0 292 178" preserveAspectRatio="xMidYMid slice" style="display:block;width:100%;height:100%;fill:none;stroke:none;stroke-linecap:round;stroke-linejoin:round"><defs>${defs}</defs>${water()}${picture}</svg>`;
  };
})(window);
