/** Original Neko after-hours workbench illustration; no remote artwork or fonts. */
export const homeScene = `
<svg viewBox="0 0 640 580" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs>
    <linearGradient id="desk-lamp" x1="461" y1="232" x2="413" y2="402" gradientUnits="userSpaceOnUse"><stop stop-color="#F5CB7F" stop-opacity=".65"/><stop offset="1" stop-color="#F5CB7F" stop-opacity="0"/></linearGradient>
    <pattern id="desk-grain" width="7" height="7" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".6" fill="#F0EAD8" opacity=".1"/><circle cx="5" cy="5" r=".5" fill="#111F18" opacity=".2"/></pattern>
  </defs>
  <rect width="640" height="580" rx="10" fill="#283D32"/>
  <rect x="20" y="20" width="600" height="540" rx="3" stroke="#E7DFC9" stroke-opacity=".22"/>
  <path d="M20 54H620M42 536H598" stroke="#E7DFC9" stroke-opacity=".22"/>
  <g class="scene-fine" fill="#D0D6BF" font-family="ui-monospace,monospace" font-size="10" letter-spacing="1.5"><text x="42" y="42">NEKO / HOMEBASE</text><text x="499" y="42">AFTER HOURS.</text></g>
  <path d="M367 330V165a99 99 0 0 1 198 0v165H367Z" fill="#172C25" stroke="#52694F" stroke-width="4"/>
  <path d="M466 67V328M368 228H564" stroke="#52694F" stroke-width="3"/>
  <circle cx="507" cy="133" r="27" fill="#EBCD8E"/><circle cx="519" cy="123" r="26" fill="#172C25"/>
  <g fill="#C9CBB1"><circle cx="410" cy="123" r="1.5"/><circle cx="437" cy="178" r="1"/><circle cx="541" cy="200" r="1.5"/><path d="m395 195 2-5 2 5 5 2-5 2-2 5-2-5-5-2 5-2Z"/></g>
  <path d="m390 330 34-42 31 17 40-29 46 54" fill="#334B39"/><path d="m419 330 40-24 26 7 28-13 28 30" fill="#3D5740"/>
  <path d="M61 370H523L599 438H120L61 370Z" fill="#CC7751" stroke="#14291F" stroke-width="3"/>
  <path d="M120 438H599V460H120V438Z" fill="#A95C3D" stroke="#14291F" stroke-width="3"/>
  <path d="M152 461V532M553 461V532" stroke="#D3BB8E" stroke-width="13"/>
  <path d="M164 461V532M541 461V532" stroke="#172C25" stroke-width="4"/>
  <path class="scene-lamp-glow" d="m440 228 38 12 34 152H326l114-164Z" fill="url(#desk-lamp)" opacity=".65"/>
  <path d="M541 397V270L472 224" stroke="#E2D3A7" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="541" cy="270" r="9" fill="#CC7751" stroke="#172C25" stroke-width="3"/>
  <path d="m454 201 43 28-22 23-41-28 20-23Z" fill="#E9D8A7" stroke="#172C25" stroke-width="3"/>
  <path d="M520 394H562l15 13h-72l15-13Z" fill="#E9D8A7" stroke="#172C25" stroke-width="3"/>
  <rect x="119" y="166" width="328" height="218" rx="12" fill="#E6DFCA" stroke="#182C22" stroke-width="6"/>
  <rect x="133" y="182" width="300" height="178" rx="4" fill="#162B22"/>
  <circle cx="283" cy="174" r="2" fill="#68745C"/>
  <path d="M134 214H432" stroke="#AFC0A0" stroke-opacity=".3"/>
  <g class="scene-screen-label" font-family="ui-monospace,monospace" font-size="11"><text x="150" y="202" fill="#B6C4AA">~/your-workspace</text><text x="372" y="202" fill="#E6C48B">neko</text></g>
  <rect x="148" y="230" width="269" height="36" rx="3" fill="#334C39"/>
  <circle class="scene-signal" cx="164" cy="248" r="3" fill="#E5B97C"/>
  <g class="scene-screen-label" font-family="ui-monospace,monospace" font-size="11"><text x="178" y="252" fill="#EFE8D3">Claude Code</text><text x="365" y="252" fill="#D8BB88">01</text><text x="178" y="288" fill="#BCC7AE">Antigravity</text><text x="365" y="288" fill="#BCC7AE">02</text></g>
  <circle cx="164" cy="284" r="3" stroke="#829878"/>
  <path d="M150 307H416" stroke="#AFC0A0" stroke-opacity=".25"/>
  <path d="m153 324 6 5-6 5" stroke="#E5B97C" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M169 329H291M169 339H253" stroke="#9EAE91" stroke-opacity=".6" stroke-width="3" stroke-linecap="round"/>
  <path d="M272 384H301L309 411h-45l8-27Z" fill="#C2C1A6" stroke="#182C22" stroke-width="3"/>
  <path d="M249 413H323l13 10h-100l13-10Z" fill="#E6DFCA" stroke="#182C22" stroke-width="3"/>
  <path d="m192 426 155-1 27 20H208l-16-19Z" fill="#D8D0B7" stroke="#273C2B" stroke-width="2"/>
  <path d="m209 432 136-1M218 439H356M228 426l16 19M250 426l16 19M273 426l16 19M296 426l16 19M319 426l16 19" stroke="#718067" stroke-width="1.5"/>
  <g transform="translate(108 88)">
    <path d="M33 73C2 73 0 99 7 115" stroke="#E0CDA6" stroke-width="12" stroke-linecap="round"/>
    <ellipse cx="61" cy="60" rx="35" ry="24" fill="#D8C49B"/>
    <path d="m26 42-2-32 24 13h25L94 7l-2 36c-2 20-64 23-66-1Z" fill="#EFDEB6"/>
    <path d="M39 38q6 8 12 0m19 0q6 8 12 0" stroke="#314633" stroke-width="2.5" stroke-linecap="round"/>
    <path d="m57 45 4 3 4-3" stroke="#A35B3E" stroke-width="2" stroke-linecap="round"/>
    <path d="M46 74h15m10 0h15" stroke="#A48D68" stroke-width="3" stroke-linecap="round"/>
  </g>
  <path d="M471 359h38v31a6 6 0 0 1-6 6h-26a6 6 0 0 1-6-6v-31Z" fill="#EAD5A7" stroke="#1E3527" stroke-width="3"/>
  <path d="M509 365h8a10 10 0 0 1 0 20h-8" stroke="#EAD5A7" stroke-width="6"/>
  <path class="scene-steam" d="M483 349c-8-8 8-10 0-18m13 18c-8-8 8-10 0-18" stroke="#D6D6B9" stroke-opacity=".6" stroke-width="2" stroke-linecap="round"/>
  <path d="M547 348h43v13h-43z" fill="#E0C995" stroke="#1E3527" stroke-width="2"/><path d="M542 362h54v13h-54z" fill="#57724A" stroke="#1E3527" stroke-width="2"/>
  <path d="M164 275C66 260 51 321 67 364s40 47 76 45" stroke="#E6BD83" stroke-opacity=".7" stroke-width="2" stroke-dasharray="4 7"/>
  <circle class="scene-signal" cx="65" cy="324" r="4" fill="#E6BD83"/><circle class="scene-signal" cx="99" cy="402" r="4" fill="#E6BD83"/>
  <g transform="rotate(-11 105 449)">
    <rect x="61" y="374" width="96" height="159" rx="15" fill="#EFE6CC" stroke="#152B20" stroke-width="5"/>
    <rect x="69" y="388" width="80" height="127" rx="7" fill="#36503B"/>
    <path d="M94 381h30" stroke="#5D7153" stroke-width="3" stroke-linecap="round"/>
    <text class="scene-phone-label" x="81" y="408" fill="#E9DEC0" font-family="ui-monospace,monospace" font-size="10">neko /</text>
    <path d="M81 425h55M81 434h42M81 449h52M81 458h31" stroke="#C0C9AB" stroke-width="3" stroke-linecap="round"/>
    <rect x="80" y="478" width="58" height="20" rx="3" fill="#DEB780"/><path d="M92 488h34m-5-4 5 4-5 4" stroke="#3A4E35" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="109" cy="523" r="3" fill="#829273"/>
  </g>
  <g class="scene-fine" fill="#D2D6BD" font-family="ui-monospace,monospace" font-size="10" letter-spacing="1.2"><text x="183" y="520">AGENT Ở LẠI.</text><text x="183" y="535">BẠN MANG MẠCH NGHĨ ĐI.</text></g>
  <path d="M532 493h42v28m-16-14 16 14 14-14" stroke="#E4BC80" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  <rect width="640" height="580" rx="10" fill="url(#desk-grain)" pointer-events="none"/>
</svg>
`;
