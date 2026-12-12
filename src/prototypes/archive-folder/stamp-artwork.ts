function toSvgDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
}

export const PRIMARY_STAMP_SVG_URI = toSvgDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 172 236" width="172" height="236">
  <rect width="172" height="236" fill="#f5efe2"/>
  <rect x="6" y="6" width="160" height="224" fill="#f7f2e7"/>

  <!-- Warm vermilion sun disc -->
  <circle cx="131" cy="64" r="14" fill="#d95b38"/>

  <!-- Subtle pale cloud bands behind peak -->
  <path d="M10 78 Q38 71 66 78 T122 76 T166 79 L166 100 L10 100 Z" fill="#ece4d3"/>

  <!-- Stylized wave field (seigaiha-inspired arches) -->
  <g fill="#4c93a8" stroke="#f5efe2" stroke-width="2.2">
    <path d="M8 106 Q30 88 52 106 Q74 88 96 106 Q118 88 140 106 Q154 94 166 104 L166 210 L8 210 Z"/>
  </g>
  <g fill="none" stroke="#f5efe2" stroke-width="2" stroke-linecap="round" opacity="0.92">
    <path d="M8 118 Q28 103 48 118 T88 118 T128 118 T166 118"/>
    <path d="M8 131 Q28 116 48 131 T88 131 T128 131 T166 131"/>
    <path d="M8 144 Q28 129 48 144 T88 144 T128 144 T166 144"/>
    <path d="M8 157 Q28 142 48 157 T88 157 T128 157 T166 157"/>
    <path d="M8 170 Q28 155 48 170 T88 170 T128 170 T166 170"/>
    <path d="M8 183 Q28 168 48 183 T88 183 T128 183 T166 183"/>
    <path d="M8 196 Q28 181 48 196 T88 196 T128 196 T166 196"/>
  </g>

  <!-- Pine bough perch -->
  <path d="M12 162 C52 154 108 152 160 158" fill="none" stroke="#23323a" stroke-width="4.5" stroke-linecap="round"/>
  <path d="M14 162 C54 155 108 153 158 158" fill="none" stroke="#d8cfc0" stroke-width="1.4" stroke-linecap="round"/>
  <g fill="#2e6a56" stroke="#1e2d33" stroke-width="1.3">
    <ellipse cx="26" cy="148" rx="11" ry="4" transform="rotate(-24 26 148)"/>
    <ellipse cx="42" cy="168" rx="11" ry="4" transform="rotate(18 42 168)"/>
    <ellipse cx="144" cy="147" rx="10" ry="3.8" transform="rotate(20 144 147)"/>
  </g>

  <!-- Stylized origami / woodblock crane emblem -->
  <g stroke="#1b262c" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round">
    <!-- Feet -->
    <path d="M82 146 L79 156 M97 146 L101 156" stroke="#d95b38" stroke-width="2.6"/>
    <!-- Tail feathers -->
    <path d="M107 125 L140 105 L127 132 Z" fill="#2c7591"/>
    <!-- Body -->
    <ellipse cx="90" cy="121" rx="28" ry="27" fill="#3a89a4"/>
    <!-- Cream belly -->
    <path d="M67 119 C67 140 84 147 98 144 C108 141 111 131 108 121 C100 125 91 124 85 117 C78 111 71 112 67 119 Z" fill="#f7f3e8"/>
    <!-- Wing -->
    <path d="M92 117 C106 111 124 114 128 124 C118 134 102 135 90 128 Z" fill="#2b6e88"/>
    <path d="M98 122 L119 120 M96 126 L114 126" stroke="#f5efe2" stroke-width="1.4"/>
    <!-- Head & eye -->
    <circle cx="80" cy="103" r="14" fill="#3a89a4"/>
    <path d="M68 103 C70 96 78 93 85 97 C89 100 88 109 80 112 C73 113 68 109 68 103 Z" fill="#f7f3e8"/>
    <circle cx="77" cy="102" r="2.2" fill="#1b262c" stroke="none"/>
    <!-- Beak -->
    <path d="M66 105 L56 109 L67 112 Z" fill="#d95b38"/>
    <!-- Small berry -->
    <circle cx="60" cy="116" r="3.6" fill="#d95b38"/>
  </g>

  <!-- Crisp bottom stamp band -->
  <rect x="6" y="206" width="160" height="24" fill="#f5efe2"/>

  <!-- Bold Japanese woodblock headline -->
  <text x="86" y="42" text-anchor="middle" font-family="'Hiragino Sans', 'Noto Sans JP', sans-serif" font-size="25" font-weight="700" letter-spacing="2" fill="#1e2426">採集記録</text>

  <!-- Vertical left caption -->
  <text x="23" y="64" font-family="'Hiragino Sans', 'Noto Sans JP', sans-serif" font-size="11.5" font-weight="600" fill="#1e2426" style="writing-mode: vertical-rl; letter-spacing: 2px;">技能の標本</text>

  <!-- Denomination & footer -->
  <text x="15" y="198" font-family="ui-sans-serif, system-ui, sans-serif" font-size="16" font-weight="700" fill="#1e2426">84<tspan font-size="11">円</tspan></text>
  <text x="14" y="222" font-family="ui-monospace, SFMono-Regular, monospace" font-size="10.5" font-weight="700" letter-spacing="0.8" fill="#1e2426">ARCHIVE</text>
  <text x="158" y="222" text-anchor="end" font-family="'Hiragino Sans', 'Noto Sans JP', sans-serif" font-size="11.5" font-weight="700" letter-spacing="1" fill="#1e2426">東京標本</text>
</svg>
`);

export const SECONDARY_STAMP_SVG_URI = toSvgDataUri(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 172 236" width="172" height="236">
  <defs>
    <radialGradient id="paperWash" cx="35%" cy="30%" r="85%">
      <stop offset="0%" stop-color="#f5f1e6"/>
      <stop offset="100%" stop-color="#e8e2d2"/>
    </radialGradient>
  </defs>
  <rect width="172" height="236" fill="url(#paperWash)"/>

  <!-- Subtle paper flecks -->
  <g fill="#8c8374" opacity="0.14">
    <circle cx="32" cy="44" r="0.9"/>
    <circle cx="78" cy="28" r="0.7"/>
    <circle cx="114" cy="96" r="0.8"/>
    <circle cx="48" cy="118" r="0.7"/>
    <circle cx="96" cy="182" r="0.9"/>
    <circle cx="26" cy="198" r="0.8"/>
  </g>

  <!-- Delicate botanical twig with vermilion berries & finch silhouette -->
  <g stroke="#5e534a" stroke-linecap="round" stroke-linejoin="round" fill="none">
    <path d="M18 214 C46 186 78 168 124 157" stroke-width="1.6"/>
    <path d="M56 183 C44 176 34 172 23 175" stroke-width="1.1"/>
    <path d="M74 174 C76 190 71 203 63 213" stroke-width="1.1"/>
    <path d="M100 163 C111 169 119 177 125 186" stroke-width="1"/>
  </g>

  <!-- Translucent ink leaves -->
  <g fill="#c9baa8" stroke="#6c5f54" stroke-width="0.9" opacity="0.82">
    <path d="M40 176 C29 170 22 172 19 179 C28 182 35 180 40 176 Z"/>
    <path d="M68 186 C64 198 66 208 71 214 C77 205 76 193 68 186 Z"/>
    <path d="M98 165 C106 173 115 177 123 176 C118 168 109 164 98 165 Z"/>
  </g>

  <!-- Small vermilion autumn berries -->
  <circle cx="34" cy="177" r="2.6" fill="#be4b3c"/>
  <circle cx="110" cy="169" r="2.5" fill="#be4b3c"/>
  <circle cx="116" cy="166" r="1.8" fill="#d1604d"/>

  <!-- Quiet perched sparrow-finch sketch -->
  <g stroke="#4b443e" stroke-width="1.2" stroke-linejoin="round">
    <path d="M74 161 L72 170 M82 160 L84 168" stroke="#5e534a" stroke-width="1.2"/>
    <!-- Tail -->
    <path d="M61 153 L41 165 L57 160 Z" fill="#8b8278"/>
    <!-- Body -->
    <ellipse cx="75" cy="147" rx="16" ry="12" transform="rotate(-12 75 147)" fill="#ded7ca"/>
    <!-- Wing -->
    <path d="M64 146 C72 139 83 140 87 147 C79 154 68 153 64 146 Z" fill="#a79c8f"/>
    <path d="M68 145 L82 145 M67 148 L79 149" stroke="#f5f1e6" stroke-width="0.8"/>
    <!-- Head -->
    <circle cx="88" cy="136" r="7.5" fill="#8f8984"/>
    <path d="M84 139 C88 142 93 141 95 137 C93 134 88 134 84 139 Z" fill="#ebe5da"/>
    <circle cx="91" cy="135" r="1.2" fill="#231f1d" stroke="none"/>
    <!-- Tiny red cheek & beak -->
    <path d="M95 135 L100 137 L95 139 Z" fill="#be4b3c" stroke="#8a3328" stroke-width="0.7"/>
  </g>

  <!-- Vertical Japanese editorial title on right -->
  <text x="136" y="26" font-family="'Hiragino Mincho ProN', 'Noto Serif JP', Georgia, serif" font-size="16" font-weight="500" fill="#2d2926" style="writing-mode: vertical-rl; letter-spacing: 2.5px;">静かな記録</text>
  <text x="135" y="132" font-family="'Hiragino Mincho ProN', 'Noto Serif JP', Georgia, serif" font-size="9.5" fill="#635b52" style="writing-mode: vertical-rl; letter-spacing: 2px;">標本帖</text>

  <!-- Bottom-right denomination -->
  <text x="154" y="205" text-anchor="end" font-family="Georgia, 'Times New Roman', serif" font-size="22" font-weight="600" fill="#2d2926">63<tspan font-size="12" dx="1">円</tspan></text>
  <text x="154" y="220" text-anchor="end" font-family="ui-monospace, SFMono-Regular, monospace" font-size="9.5" font-weight="600" letter-spacing="1.2" fill="#4f4841">FIELD NO.02</text>
</svg>
`);
