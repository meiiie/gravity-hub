/** Small, original vector scenes. Decorative product diagrams, not live sessions. */
export function renderHomeArt(cat: string) {
  const neko = (x: number, y: number, size: number) => cat.replace('<svg ', `<svg x="${x}" y="${y}" width="${size}" height="${size}" `);
  return {
    local: `<svg viewBox="0 0 640 360" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="local-glow" x1="300" y1="20" x2="300" y2="340" gradientUnits="userSpaceOnUse"><stop stop-color="#a6eada"/><stop offset="1" stop-color="#e5f8ed"/></linearGradient>
        <clipPath id="local-screen"><rect x="195" y="57" width="318" height="183" rx="5"/></clipPath>
      </defs>
      <circle cx="347" cy="175" r="154" fill="url(#local-glow)"/>
      <ellipse cx="341" cy="194" rx="261" ry="121" stroke="#80bdae" stroke-opacity=".5" transform="rotate(-12 341 194)"/>
      <ellipse cx="341" cy="194" rx="223" ry="88" stroke="#80bdae" stroke-opacity=".35" transform="rotate(-12 341 194)"/>
      <path d="M83 231C99 151 217 128 295 147M468 176c68-45 115-40 125-7" stroke="#518f84" stroke-dasharray="3 6"/>
      <g class="art-arrival"><g class="art-piece">
        <path d="M328 258h51l7 35h-65l7-35Z" fill="#94c8b9" stroke="#609e90"/>
        <rect x="296" y="291" width="116" height="9" rx="4.5" fill="#f5fffa" stroke="#78af9e"/>
        <rect x="184" y="29" width="340" height="235" rx="14" fill="#f4fff9" stroke="#73ad9b"/>
        <circle cx="201" cy="43" r="2" fill="#7fae9f"/><circle cx="209" cy="43" r="2" fill="#7fae9f"/><circle cx="217" cy="43" r="2" fill="#7fae9f"/>
        <rect x="195" y="57" width="318" height="183" rx="5" fill="#074653"/>
        <image href="/home-assets/aqua-meadow.webp" x="195" y="42" width="318" height="212" opacity=".2" clip-path="url(#local-screen)"/>
        <path d="m230 92-8 7 8 7m18-14 8 7-8 7m-11 3 5-20" stroke="#b4ffed" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M223 131h93m-93 14h126m-112 14h61m-61 14h95m-109 14h48" stroke="#b3e9d9" stroke-opacity=".5" stroke-width="4" stroke-linecap="round"/>
        ${neko(384, 102, 104)}
        <path d="M343 252h22" stroke="#7caf9f" stroke-width="3" stroke-linecap="round"/>
      </g></g>
      <g class="art-arrival" data-arrive-x="-18"><g class="art-piece art-detail"><rect x="56" y="215" width="118" height="54" rx="14" fill="#f5fff9" stroke="#91c4b2"/><path d="m78 235-6 7 6 7m12-14 6 7-6 7" stroke="#187f76" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><text x="110" y="248" fill="#225f59" font-size="13" font-family="monospace">CODE</text></g></g>
      <g class="art-arrival" data-arrive-x="18"><g class="art-piece art-detail"><rect x="496" y="144" width="104" height="53" rx="14" fill="#f5fff9" stroke="#91c4b2"/><circle cx="518" cy="170" r="6" stroke="#187f76" stroke-width="1.5"/><path d="M524 170h12m-3 0v5" stroke="#187f76" stroke-width="1.5" stroke-linecap="round"/><text x="548" y="175" fill="#225f59" font-size="12" font-family="monospace">KEYS</text></g></g>
      <circle cx="124" cy="109" r="4" fill="#3b9e8c"/><path d="M558 71v12m-6-6h12" stroke="#4a9a8a" stroke-linecap="round"/>
      <text class="art-detail" x="353" y="332" text-anchor="middle" fill="#316a60" font-size="10" letter-spacing="2" font-family="monospace">MÁY CỦA BẠN</text>
    </svg>`,
    agents: `<svg viewBox="0 0 520 300" fill="none" aria-hidden="true">
      <ellipse cx="258" cy="155" rx="201" ry="98" stroke="#a0d3c4" transform="rotate(-13 258 155)"/>
      <ellipse cx="258" cy="155" rx="157" ry="69" stroke="#b3dfd0" transform="rotate(15 258 155)"/>
      <path d="m140 81 77 43m-71 96 71-47m87-49 77-43m-76 95 77 44m-122-100V60" stroke="#69ad9d" stroke-dasharray="3 5"/>
      <circle cx="260" cy="153" r="64" fill="#d6f5e7" stroke="#a0d5c2"/>
      <circle cx="260" cy="153" r="48" fill="#f8fffa" stroke="#8ac6b0"/>
      <g class="art-arrival"><g class="art-piece">${neko(219, 109, 82)}</g></g>
      <g class="art-arrival" data-arrive-x="-18"><g class="art-piece"><rect x="26" y="56" width="147" height="48" rx="24" fill="#f8fffa" stroke="#a0ccbb"/><text x="99" y="86" text-anchor="middle" fill="#1f655e" font-size="17">Antigravity</text></g></g>
      <g class="art-arrival" data-arrive-x="18"><g class="art-piece"><rect x="345" y="56" width="149" height="48" rx="24" fill="#f8fffa" stroke="#a0ccbb"/><text x="420" y="86" text-anchor="middle" fill="#1f655e" font-size="17">Claude Code</text></g></g>
      <g class="art-arrival" data-arrive-y="-10"><g class="art-piece"><rect x="211" y="13" width="98" height="44" rx="22" fill="#f8fffa" stroke="#a0ccbb"/><text x="260" y="41" text-anchor="middle" fill="#1f655e" font-size="17">Codex</text></g></g>
      <g class="art-arrival" data-arrive-x="-18"><g class="art-piece"><rect x="43" y="211" width="139" height="48" rx="24" fill="#f8fffa" stroke="#a0ccbb"/><text x="113" y="241" text-anchor="middle" fill="#1f655e" font-size="17">OpenCode</text></g></g>
      <g class="art-arrival" data-arrive-x="18"><g class="art-piece"><rect x="344" y="211" width="134" height="48" rx="24" fill="#f8fffa" stroke="#a0ccbb"/><text x="411" y="241" text-anchor="middle" fill="#1f655e" font-size="17">Neko Core</text></g></g>
      <circle cx="91" cy="164" r="3" fill="#579e89"/><circle cx="440" cy="144" r="3" fill="#579e89"/>
    </svg>`,
    devices: `<svg viewBox="0 0 520 300" fill="none" aria-hidden="true">
      <circle cx="280" cy="145" r="132" fill="#d7eeec"/>
      <ellipse cx="266" cy="224" rx="203" ry="45" stroke="#a7ccca" transform="rotate(-8 266 224)"/>
      <g class="art-arrival" data-arrive-x="-12"><g class="art-piece">
        <rect x="62" y="35" width="313" height="208" rx="12" fill="#f9fffd" stroke="#6c9e9c"/>
        <path d="M63 60h311" stroke="#b7d5d0"/><circle cx="77" cy="48" r="2" fill="#70a6a0"/><circle cx="85" cy="48" r="2" fill="#70a6a0"/><circle cx="93" cy="48" r="2" fill="#70a6a0"/>
        <rect x="76" y="75" width="68" height="152" rx="5" fill="#e7f3ee"/><path d="M88 91h29m-29 20h39m-39 14h29m-29 14h39" stroke="#8eafa3" stroke-width="3" stroke-linecap="round"/>
        <path d="M164 88h90" stroke="#447d73" stroke-width="5" stroke-linecap="round"/>
        <rect x="161" y="108" width="197" height="39" rx="7" stroke="#c4dbd4"/>
        <circle cx="179" cy="127" r="4" fill="#228a74"/><path d="M193 121h88m-88 12h61" stroke="#a7c9ba" stroke-width="3" stroke-linecap="round"/>
        <rect x="161" y="156" width="197" height="39" rx="7" stroke="#c4dbd4"/>
        <circle cx="179" cy="175" r="4" fill="#228a74"/><path d="M193 169h66m-66 12h88" stroke="#a7c9ba" stroke-width="3" stroke-linecap="round"/>
        <path d="M46 244h345l-14 10H60l-14-10Z" fill="#c8dcd4" stroke="#7fa59a"/>
      </g></g>
      <g class="art-arrival" data-arrive-x="20" data-arrive-y="8"><g class="art-piece">
        <rect x="334" y="69" width="117" height="218" rx="24" fill="#0b4b55"/>
        <rect x="340" y="76" width="105" height="204" rx="18" fill="#f7fffa"/>
        <path d="M380 84h26" stroke="#37776f" stroke-width="3" stroke-linecap="round"/>
        <circle cx="356" cy="106" r="4" fill="#268e79"/><path d="M367 106h43" stroke="#4d8275" stroke-width="3" stroke-linecap="round"/>
        <rect x="349" y="123" width="87" height="38" rx="6" fill="#e3f2e9"/><path d="M359 136h48m-48 12h64" stroke="#8eb7a5" stroke-width="3" stroke-linecap="round"/>
        <rect x="349" y="169" width="87" height="38" rx="6" fill="#e3f2e9"/><path d="M359 182h61m-61 12h39" stroke="#8eb7a5" stroke-width="3" stroke-linecap="round"/>
        <rect x="349" y="215" width="87" height="38" rx="6" fill="#e3f2e9"/><path d="M359 228h47m-47 12h60" stroke="#8eb7a5" stroke-width="3" stroke-linecap="round"/>
        <path d="M379 271h28" stroke="#6ba28c" stroke-width="3" stroke-linecap="round"/>
      </g></g>
      <path d="M434 26v16m-8-8h16" stroke="#5b9c94" stroke-linecap="round"/><circle cx="38" cy="162" r="4" fill="#6fa5a0"/>
    </svg>`,
    journey: `<svg class="journey-art" viewBox="0 0 380 104" fill="none" aria-hidden="true">
      <ellipse cx="190" cy="86" rx="169" ry="12" fill="#c7e8db" fill-opacity=".55"/>
      <path d="M75 57C118 57 122 36 164 36M217 36c42 0 47 21 91 21" stroke="#91beb0" stroke-dasharray="3 6"/>
      <path class="trail-draw" pathLength="1" stroke-dasharray="1" d="M75 64C118 64 122 43 164 43M217 43c42 0 47 21 91 21" stroke="#238c83" stroke-opacity=".55" stroke-linecap="round"/>
      <g class="art-arrival" data-arrive-x="-12"><g class="art-piece">
        <rect x="18" y="26" width="70" height="47" rx="7" fill="#f2fff8" stroke="#79aa9c"/>
        <rect x="24" y="32" width="58" height="34" rx="3" fill="#0b5261"/>
        <path d="m36 42-5 5 5 5m9-10 5 5-5 5m12 0h11" stroke="#b5f8e5" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M10 74h86l-7 7H17l-7-7Z" fill="#d7eee2" stroke="#79aa9c"/>
      </g></g>
      <g class="art-arrival" data-arrive-y="-12"><g class="art-piece">
        <circle cx="190" cy="44" r="34" fill="#ebfff2" stroke="#a2cdbc"/>
        <ellipse cx="190" cy="44" rx="46" ry="17" stroke="#71ad9a" transform="rotate(-24 190 44)"/>
        ${neko(165, 18, 50)}
      </g></g>
      <g class="art-arrival" data-arrive-x="12"><g class="art-piece">
        <rect x="307" y="17" width="39" height="67" rx="10" fill="#0b5261"/>
        <rect x="311" y="22" width="31" height="57" rx="6" fill="#effff5"/>
        <path d="M322 26h10" stroke="#83b3a2" stroke-width="2" stroke-linecap="round"/>
        <path d="m319 49 5 5 10-12" stroke="#208c77" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M321 73h12M354 25v10m-5-5h10" stroke="#83b3a2" stroke-linecap="round"/>
      </g></g>
    </svg>`,
    horizon: `<svg viewBox="0 0 1440 460" preserveAspectRatio="xMidYMid slice" fill="none" aria-hidden="true">
      <path d="M1155 55a42 42 0 1 0 31 69 37 37 0 0 1-31-69Z" fill="#ddfff1"/>
      <path d="M547 460c124-163 247-194 386-202 177-10 227-115 507-137v339H547Z" fill="#0a6370"/>
      <path d="M535 460c193-120 345-108 487-146 166-46 221-107 418-96v242H535Z" fill="#08717a"/>
      <path d="M758 460c176-151 392-80 682-173v173H758Z" fill="#0c8586"/>
      <path d="M845 460c64-53 227-58 238-89 9-24-78-29-46-47 39-23 150-37 168-47-70 31-229 30-242 56-15 29 79 35 63 50-18 17-165 29-266 77h85Z" fill="#c1f4e3" fill-opacity=".6"/>
      <path d="M752 349c97-49 187-49 268-70m-105 105c123-46 267-37 456-107m-277 143c93-28 210-24 346-68" stroke="#a0f2d7" stroke-opacity=".23"/>
      <circle cx="1000" cy="107" r="2" fill="#beecdf"/><circle cx="1302" cy="186" r="2" fill="#beecdf"/><path d="M1290 57v10m-5-5h10" stroke="#beecdf" stroke-linecap="round"/>
      <g class="horizon-cat">${neko(1186, 235, 84)}</g>
    </svg>`,
  };
}
