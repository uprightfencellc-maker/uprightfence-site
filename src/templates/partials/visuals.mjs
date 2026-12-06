/**
 * Shared Visual Partials & Escaping Utilities
 * Guarantees self-contained unique SVG <defs> IDs (zero cross-SVG url(#...) bugs)
 * and responsive WebP + JPEG <picture> elements with explicit dimensions.
 */

let svgCounter = 0;

export function resetSvgCounter() {
  svgCounter = 0;
}

export function escapeHtml(value) {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function makeUniqueId(prefix, uid) {
  svgCounter += 1;
  const clean = uid ? String(uid).replace(/[^a-zA-Z0-9_-]/g, "") : "";
  return clean ? `${prefix}-${clean}-${svgCounter}` : `${prefix}-${svgCounter}`;
}

export function renderBrandMark({ size = 22 } = {}) {
  const s = Number(size) || 22;
  return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
  <rect x="3" y="4" width="3.5" height="16" rx="1" fill="currentColor" />
  <rect x="10.25" y="2" width="3.5" height="18" rx="1" fill="#FFFFFF" />
  <rect x="17.5" y="4" width="3.5" height="16" rx="1" fill="currentColor" />
  <rect x="2" y="9" width="20" height="2.2" rx="0.6" fill="currentColor" opacity="0.88" />
  <rect x="2" y="15" width="20" height="2.2" rx="0.6" fill="currentColor" opacity="0.88" />
</svg>`;
}

export function renderResponsivePicture({
  basePath = "./",
  srcWebp,
  srcWebpSm = "",
  srcJpg,
  width,
  height,
  alt,
  sizes = "(max-width: 768px) 100vw, 50vw",
  className = "",
  priority = false,
}) {
  const loadingAttr = "eager";
  const fetchPriorityAttr = priority ? ' fetchpriority="high"' : "";
  const classAttr = className ? ` class="${escapeHtml(className)}"` : "";
  const fullWebp = srcWebp ? `${basePath}${srcWebp}` : "";
  const fullWebpSm = srcWebpSm ? `${basePath}${srcWebpSm}` : "";
  const fullJpg = `${basePath}${srcJpg}`;

  const srcsetParts = [];
  if (fullWebpSm) srcsetParts.push(`${escapeHtml(fullWebpSm)} 800w`);
  if (fullWebp) srcsetParts.push(`${escapeHtml(fullWebp)} ${Number(width) || 960}w`);

  const sourceTag =
    srcsetParts.length > 0
      ? `<source type="image/webp" srcset="${srcsetParts.join(", ")}" sizes="${escapeHtml(sizes)}" />`
      : "";

  return `<picture>
  ${sourceTag}
  <img src="${escapeHtml(fullJpg)}" alt="${escapeHtml(alt)}" width="${Number(width) || 960}" height="${Number(height) || 536}" loading="${loadingAttr}" decoding="async"${fetchPriorityAttr}${classAttr} />
</picture>`;
}

export function renderFrostLineBlueprint({ uid = "frost" } = {}) {
  const safeUid = makeUniqueId("uf36c", uid);
  return `<svg data-spec-id="${escapeHtml(safeUid)}" viewBox="0 0 420 340" width="420" height="340" role="img" aria-label="Cross-section diagram showing 36-inch concrete post footing below Ohio frost line in dense Miami Valley clay soil">
  <rect x="0" y="0" width="420" height="118" fill="#1E2B33" />
  <rect x="0" y="118" width="420" height="115" fill="#2A353B" />
  <rect x="0" y="233" width="420" height="107" fill="#222C32" />
  <line x1="0" y1="118" x2="420" y2="118" stroke="#6FA37A" stroke-width="3" />
  <line x1="0" y1="233" x2="420" y2="233" stroke="#CB7A43" stroke-width="1.8" stroke-dasharray="7 5" />
  <text x="14" y="225" fill="#E69D67" font-size="10.5" font-family="monospace" font-weight="700">OHIO FROST LINE (~24&quot;–36&quot;)</text>
  <text x="14" y="138" fill="#B7C4CE" font-size="10" font-family="monospace">MIAMI VALLEY</text>
  <text x="14" y="151" fill="#B7C4CE" font-size="10" font-family="monospace">CLAY SOIL</text>
  <path d="M168 122 L248 122 L258 292 L158 292 Z" fill="#6F7D87" stroke="#A6B4BF" stroke-width="1.5" />
  <rect x="158" y="292" width="100" height="22" fill="#46545E" stroke="#8796A1" stroke-width="1" />
  <circle cx="174" cy="303" r="3" fill="#9FB0BC" />
  <circle cx="192" cy="306" r="3.5" fill="#9FB0BC" />
  <circle cx="212" cy="301" r="3" fill="#9FB0BC" />
  <circle cx="232" cy="306" r="3.5" fill="#9FB0BC" />
  <circle cx="246" cy="301" r="2.8" fill="#9FB0BC" />
  <path d="M168 122 Q208 110 248 122 Z" fill="#8C9AA4" />
  <rect x="192" y="18" width="32" height="278" fill="#C47B46" stroke="#F0C19B" stroke-width="1.5" />
  <line x1="208" y1="18" x2="208" y2="296" stroke="#934E20" stroke-width="1" opacity="0.55" />
  <line x1="296" y1="118" x2="296" y2="314" stroke="#FFFFFF" stroke-width="1.4" />
  <line x1="288" y1="118" x2="304" y2="118" stroke="#FFFFFF" stroke-width="1.4" />
  <line x1="288" y1="314" x2="304" y2="314" stroke="#FFFFFF" stroke-width="1.4" />
  <text x="310" y="198" fill="#FFFFFF" font-size="13" font-family="monospace" font-weight="700">36&quot; MIN</text>
  <text x="310" y="214" fill="#B7C4CE" font-size="10.5" font-family="monospace">EMBEDMENT</text>
  <text x="246" y="86" fill="#E6ECF0" font-size="10" font-family="monospace">CROWNED COLLAR</text>
  <text x="246" y="99" fill="#B7C4CE" font-size="9.5" font-family="monospace">SHEDS RAINWATER</text>
  <text x="266" y="308" fill="#E6ECF0" font-size="10" font-family="monospace">GRAVEL DRAIN BASE</text>
</svg>`;
}

export function renderFenceElevation(
  type,
  { uid = "", label = "", viewBox = "0 0 400 220", decorative = true, ariaLabel = "" } = {}
) {
  const norm = String(type || "wood").toLowerCase();
  const isTall = viewBox === "0 0 400 240";
  const heightAttr = isTall ? 240 : 220;
  const barHeight = 32;
  const barY = heightAttr - barHeight;
  const groundY = barY - 22;
  const labelY = barY + 20;
  const a11yAttrs = decorative
    ? 'aria-hidden="true" focusable="false"'
    : `role="img" aria-label="${escapeHtml(ariaLabel || label || `${norm} fence architectural elevation`)}"`;

  // 1. Wood / Cedar Board-on-Board
  if (norm === "wood" || norm === "cedar" || norm === "wood-bob") {
    const skyId = makeUniqueId("wsky", uid || norm);
    const caption = label || "6' BOARD-ON-BOARD CEDAR + CAP RAIL";
    return `<svg viewBox="${escapeHtml(viewBox)}" width="400" height="${heightAttr}" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" ${a11yAttrs}>
  <defs>
    <linearGradient id="${escapeHtml(skyId)}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#F2EDE4" />
      <stop offset="100%" stop-color="#DFD7C8" />
    </linearGradient>
  </defs>
  <rect width="400" height="${heightAttr}" fill="url(#${escapeHtml(skyId)})" />
  <rect x="0" y="${groundY}" width="400" height="${barY - groundY}" fill="#6E8B63" />
  <rect x="18" y="${groundY}" width="364" height="5" fill="#131A1F" opacity="0.22" />
  <g fill="#B66632" stroke="#6E3B18" stroke-width="1.2">
    <rect x="20" y="48" width="28" height="${groundY - 48}" />
    <rect x="50" y="48" width="28" height="${groundY - 48}" fill="#C77842" />
    <rect x="80" y="48" width="28" height="${groundY - 48}" />
    <rect x="110" y="48" width="28" height="${groundY - 48}" fill="#C77842" />
    <rect x="140" y="48" width="28" height="${groundY - 48}" />
    <rect x="170" y="48" width="28" height="${groundY - 48}" fill="#C77842" />
    <rect x="200" y="48" width="28" height="${groundY - 48}" />
    <rect x="230" y="48" width="28" height="${groundY - 48}" fill="#C77842" />
    <rect x="260" y="48" width="28" height="${groundY - 48}" />
    <rect x="290" y="48" width="28" height="${groundY - 48}" fill="#C77842" />
    <rect x="320" y="48" width="28" height="${groundY - 48}" />
    <rect x="350" y="48" width="28" height="${groundY - 48}" fill="#C77842" />
  </g>
  <rect x="16" y="40" width="368" height="10" rx="1.5" fill="#7D4119" />
  <rect x="0" y="${barY}" width="400" height="${barHeight}" fill="#131A1F" />
  <rect x="0" y="${barY}" width="400" height="1.5" fill="#E69D67" opacity="0.45" />
  <text x="16" y="${labelY}" fill="#F4F6F8" font-size="10.5" font-family="monospace" font-weight="700" letter-spacing="0.4">${escapeHtml(caption)}</text>
</svg>`;
  }

  // 2. Vinyl Privacy / Pool
  if (norm === "vinyl" || norm === "vinyl-privacy" || norm === "vinyl-pool") {
    const skyId = makeUniqueId("vsky", uid || norm);
    const isPool = norm === "vinyl-pool";
    const caption = label || (isPool ? "6' TONGUE & GROOVE VINYL POOL PRIVACY" : "SPEC: 6' HEAVY-WALL TONGUE & GROOVE VINYL");
    const skyTop = isPool ? "#DCE7EE" : "#ECE7DE";
    const skyBot = isPool ? "#C4D6E1" : "#DCD5C8";
    const ground = isPool ? "#739468" : "#93AA8B";
    return `<svg viewBox="${escapeHtml(viewBox)}" width="400" height="${heightAttr}" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" ${a11yAttrs}>
  <defs>
    <linearGradient id="${escapeHtml(skyId)}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${skyTop}" />
      <stop offset="100%" stop-color="${skyBot}" />
    </linearGradient>
  </defs>
  <rect width="400" height="${heightAttr}" fill="url(#${escapeHtml(skyId)})" />
  <rect x="0" y="${groundY}" width="400" height="${barY - groundY}" fill="${ground}" />
  <rect x="22" y="${groundY}" width="356" height="5" fill="#131A1F" opacity="0.18" />
  <g stroke="#26333C" stroke-width="1.5">
    <rect x="44" y="48" width="144" height="${groundY - 48}" fill="#FFFFFF" />
    <rect x="212" y="48" width="144" height="${groundY - 48}" fill="#FFFFFF" />
    <line x1="68" y1="48" x2="68" y2="${groundY}" stroke="#D7D2C8" />
    <line x1="92" y1="48" x2="92" y2="${groundY}" stroke="#D7D2C8" />
    <line x1="116" y1="48" x2="116" y2="${groundY}" stroke="#D7D2C8" />
    <line x1="140" y1="48" x2="140" y2="${groundY}" stroke="#D7D2C8" />
    <line x1="164" y1="48" x2="164" y2="${groundY}" stroke="#D7D2C8" />
    <line x1="236" y1="48" x2="236" y2="${groundY}" stroke="#D7D2C8" />
    <line x1="260" y1="48" x2="260" y2="${groundY}" stroke="#D7D2C8" />
    <line x1="284" y1="48" x2="284" y2="${groundY}" stroke="#D7D2C8" />
    <line x1="308" y1="48" x2="308" y2="${groundY}" stroke="#D7D2C8" />
    <line x1="332" y1="48" x2="332" y2="${groundY}" stroke="#D7D2C8" />
    <rect x="44" y="48" width="144" height="12" fill="#F6F4EF" />
    <rect x="44" y="${groundY - 12}" width="144" height="12" fill="#F6F4EF" />
    <rect x="212" y="48" width="144" height="12" fill="#F6F4EF" />
    <rect x="212" y="${groundY - 12}" width="144" height="12" fill="#F6F4EF" />
    <rect x="24" y="36" width="20" height="${groundY - 30}" fill="#FFFFFF" />
    <polygon points="21,36 34,25 47,36" fill="#FFFFFF" />
    <rect x="190" y="36" width="20" height="${groundY - 30}" fill="#FFFFFF" />
    <polygon points="187,36 200,25 213,36" fill="#FFFFFF" />
    <rect x="356" y="36" width="20" height="${groundY - 30}" fill="#FFFFFF" />
    <polygon points="353,36 366,25 379,36" fill="#FFFFFF" />
  </g>
  <rect x="0" y="${barY}" width="400" height="${barHeight}" fill="#131A1F" />
  <rect x="0" y="${barY}" width="400" height="1.5" fill="#E69D67" opacity="0.45" />
  <text x="16" y="${labelY}" fill="#F4F6F8" font-size="10.5" font-family="monospace" font-weight="700" letter-spacing="0.4">${escapeHtml(caption)}</text>
</svg>`;
  }

  // 3. Ornamental Aluminum & Pool
  if (norm === "aluminum" || norm === "aluminum-pool") {
    const skyId = makeUniqueId("asky", uid || norm);
    const caption = label || "SPEC: 4'–5' POOL-CODE ORNAMENTAL ALUMINUM";
    return `<svg viewBox="${escapeHtml(viewBox)}" width="400" height="${heightAttr}" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" ${a11yAttrs}>
  <defs>
    <linearGradient id="${escapeHtml(skyId)}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#E4ECF1" />
      <stop offset="100%" stop-color="#CEDCE4" />
    </linearGradient>
  </defs>
  <rect width="400" height="${heightAttr}" fill="url(#${escapeHtml(skyId)})" />
  <rect x="0" y="${groundY}" width="400" height="${barY - groundY}" fill="#9FB8AE" />
  <rect x="34" y="${groundY - 40}" width="332" height="40" rx="2" fill="#4D98BA" opacity="0.34" />
  <rect x="26" y="${groundY}" width="348" height="4" fill="#131A1F" opacity="0.16" />
  <g stroke="#182228" stroke-width="2.4">
    <line x1="30" y1="62" x2="370" y2="62" stroke-width="4" />
    <line x1="30" y1="80" x2="370" y2="80" stroke-width="3" />
    <line x1="30" y1="${groundY - 12}" x2="370" y2="${groundY - 12}" stroke-width="4" />
    <rect x="26" y="54" width="12" height="${groundY - 48}" fill="#182228" stroke="none" />
    <rect x="194" y="54" width="12" height="${groundY - 48}" fill="#182228" stroke="none" />
    <rect x="362" y="54" width="12" height="${groundY - 48}" fill="#182228" stroke="none" />
    <line x1="56" y1="62" x2="56" y2="${groundY - 8}" />
    <line x1="78" y1="62" x2="78" y2="${groundY - 8}" />
    <line x1="100" y1="62" x2="100" y2="${groundY - 8}" />
    <line x1="122" y1="62" x2="122" y2="${groundY - 8}" />
    <line x1="144" y1="62" x2="144" y2="${groundY - 8}" />
    <line x1="166" y1="62" x2="166" y2="${groundY - 8}" />
    <line x1="224" y1="62" x2="224" y2="${groundY - 8}" />
    <line x1="246" y1="62" x2="246" y2="${groundY - 8}" />
    <line x1="268" y1="62" x2="268" y2="${groundY - 8}" />
    <line x1="290" y1="62" x2="290" y2="${groundY - 8}" />
    <line x1="312" y1="62" x2="312" y2="${groundY - 8}" />
    <line x1="334" y1="62" x2="334" y2="${groundY - 8}" />
  </g>
  <rect x="0" y="${barY}" width="400" height="${barHeight}" fill="#131A1F" />
  <rect x="0" y="${barY}" width="400" height="1.5" fill="#E69D67" opacity="0.45" />
  <text x="16" y="${labelY}" fill="#F4F6F8" font-size="10.5" font-family="monospace" font-weight="700" letter-spacing="0.4">${escapeHtml(caption)}</text>
</svg>`;
  }

  // 4. Residential Chain-Link (SELF-CONTAINED unique pattern ID)
  if (norm === "chainlink" || norm === "chain-link" || norm === "chainlink-black") {
    const meshId = makeUniqueId("mesh", uid || norm);
    const skyId = makeUniqueId("clsky", uid || norm);
    const caption = label || "SPEC: BLACK VINYL-COATED & GALVANIZED CHAIN-LINK";
    return `<svg viewBox="${escapeHtml(viewBox)}" width="400" height="${heightAttr}" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" ${a11yAttrs}>
  <defs>
    <linearGradient id="${escapeHtml(skyId)}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#EAECE7" />
      <stop offset="100%" stop-color="#D7DDD3" />
    </linearGradient>
    <pattern id="${escapeHtml(meshId)}" width="22" height="22" patternUnits="userSpaceOnUse">
      <path d="M0 11 L11 0 L22 11 L11 22 Z" fill="none" stroke="#394954" stroke-width="1.35" />
    </pattern>
  </defs>
  <rect width="400" height="${heightAttr}" fill="url(#${escapeHtml(skyId)})" />
  <rect x="0" y="${groundY}" width="400" height="${barY - groundY}" fill="#8CA385" />
  <rect x="34" y="58" width="332" height="${groundY - 58}" fill="url(#${escapeHtml(meshId)})" />
  <line x1="30" y1="58" x2="370" y2="58" stroke="#182228" stroke-width="5" />
  <line x1="34" y1="${groundY - 2}" x2="366" y2="${groundY - 2}" stroke="#182228" stroke-width="1.8" stroke-dasharray="6 3" />
  <rect x="28" y="50" width="10" height="${groundY - 44}" rx="2" fill="#182228" />
  <rect x="195" y="50" width="10" height="${groundY - 44}" rx="2" fill="#182228" />
  <rect x="362" y="50" width="10" height="${groundY - 44}" rx="2" fill="#182228" />
  <rect x="0" y="${barY}" width="400" height="${barHeight}" fill="#131A1F" />
  <rect x="0" y="${barY}" width="400" height="1.5" fill="#E69D67" opacity="0.45" />
  <text x="16" y="${labelY}" fill="#F4F6F8" font-size="10.5" font-family="monospace" font-weight="700" letter-spacing="0.4">${escapeHtml(caption)}</text>
</svg>`;
  }

  // 5. Commercial Warehouse Chain-Link (SELF-CONTAINED unique pattern ID — fixes legacy broken url(#mesh))
  if (norm === "commercial-chainlink") {
    const meshId = makeUniqueId("cmesh", uid || norm);
    const skyId = makeUniqueId("csky", uid || norm);
    const caption = label || "8' COMMERCIAL WAREHOUSE PERIMETER";
    return `<svg viewBox="${escapeHtml(viewBox)}" width="400" height="${heightAttr}" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" ${a11yAttrs}>
  <defs>
    <linearGradient id="${escapeHtml(skyId)}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#233039" />
      <stop offset="100%" stop-color="#182128" />
    </linearGradient>
    <pattern id="${escapeHtml(meshId)}" width="20" height="20" patternUnits="userSpaceOnUse">
      <path d="M0 10 L10 0 L20 10 L10 20 Z" fill="none" stroke="#899DAA" stroke-width="1.35" />
    </pattern>
  </defs>
  <rect width="400" height="${heightAttr}" fill="url(#${escapeHtml(skyId)})" />
  <rect x="0" y="${groundY}" width="400" height="${barY - groundY}" fill="#161F25" />
  <rect x="20" y="50" width="360" height="${groundY - 50}" fill="url(#${escapeHtml(meshId)})" opacity="0.95" />
  <line x1="20" y1="50" x2="380" y2="50" stroke="#E6ECF0" stroke-width="5" />
  <g stroke="#E69D67" stroke-width="1.4" opacity="0.9">
    <line x1="20" y1="34" x2="380" y2="34" />
    <line x1="20" y1="42" x2="380" y2="42" />
  </g>
  <rect x="16" y="30" width="10" height="${groundY - 24}" fill="#E6ECF0" />
  <rect x="195" y="30" width="10" height="${groundY - 24}" fill="#E6ECF0" />
  <rect x="374" y="30" width="10" height="${groundY - 24}" fill="#E6ECF0" />
  <rect x="0" y="${barY}" width="400" height="${barHeight}" fill="#0F151A" />
  <rect x="0" y="${barY}" width="400" height="1.5" fill="#E69D67" opacity="0.55" />
  <text x="16" y="${labelY}" fill="#F4F6F8" font-size="10.5" font-family="monospace" font-weight="700" letter-spacing="0.4">${escapeHtml(caption)}</text>
</svg>`;
  }

  // 6. Dumpster Enclosure
  if (norm === "dumpster-enclosure") {
    const skyId = makeUniqueId("dsky", uid || norm);
    const caption = label || "COMMERCIAL STEEL-FRAME DUMPSTER ENCLOSURE";
    return `<svg viewBox="${escapeHtml(viewBox)}" width="400" height="${heightAttr}" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" ${a11yAttrs}>
  <defs>
    <linearGradient id="${escapeHtml(skyId)}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#222E36" />
      <stop offset="100%" stop-color="#172026" />
    </linearGradient>
  </defs>
  <rect width="400" height="${heightAttr}" fill="url(#${escapeHtml(skyId)})" />
  <rect x="0" y="${groundY}" width="400" height="${barY - groundY}" fill="#141C21" />
  <rect x="34" y="46" width="160" height="${groundY - 46}" fill="#94552B" stroke="#E6ECF0" stroke-width="3" />
  <rect x="206" y="46" width="160" height="${groundY - 46}" fill="#A46032" stroke="#E6ECF0" stroke-width="3" />
  <line x1="34" y1="106" x2="366" y2="106" stroke="#182228" stroke-width="4" />
  <rect x="22" y="38" width="12" height="${groundY - 32}" fill="#E6ECF0" />
  <rect x="366" y="38" width="12" height="${groundY - 32}" fill="#E6ECF0" />
  <rect x="194" y="90" width="12" height="32" rx="2" fill="#E69D67" />
  <rect x="198" y="${groundY - 34}" width="4" height="40" fill="#E6ECF0" />
  <rect x="6" y="${groundY - 44}" width="10" height="46" rx="4" fill="#E69D67" />
  <rect x="384" y="${groundY - 44}" width="10" height="46" rx="4" fill="#E69D67" />
  <rect x="0" y="${barY}" width="400" height="${barHeight}" fill="#0F151A" />
  <rect x="0" y="${barY}" width="400" height="1.5" fill="#E69D67" opacity="0.55" />
  <text x="16" y="${labelY}" fill="#F4F6F8" font-size="10.5" font-family="monospace" font-weight="700" letter-spacing="0.4">${escapeHtml(caption)}</text>
</svg>`;
  }

  // 7. Automatic Gate Schematic Fallback
  if (norm === "automatic-gate") {
    const skyId = makeUniqueId("gsky", uid || norm);
    const caption = label || "CANTILEVER SLIDE GATE + KEYPAD ACCESS";
    return `<svg viewBox="${escapeHtml(viewBox)}" width="400" height="${heightAttr}" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" ${a11yAttrs}>
  <defs>
    <linearGradient id="${escapeHtml(skyId)}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#202B33" />
      <stop offset="100%" stop-color="#151D23" />
    </linearGradient>
  </defs>
  <rect width="400" height="${heightAttr}" fill="url(#${escapeHtml(skyId)})" />
  <rect x="0" y="${groundY}" width="400" height="${barY - groundY}" fill="#141C21" />
  <g stroke="#E6ECF0" stroke-width="2.2">
    <rect x="36" y="58" width="276" height="92" fill="none" stroke-width="4" />
    <line x1="36" y1="58" x2="128" y2="150" stroke="#E69D67" stroke-width="2.4" />
    <line x1="128" y1="58" x2="220" y2="150" stroke="#E69D67" stroke-width="2.4" />
    <line x1="220" y1="58" x2="312" y2="150" stroke="#E69D67" stroke-width="2.4" />
    <rect x="26" y="48" width="12" height="${groundY - 42}" fill="#E6ECF0" stroke="none" />
    <rect x="312" y="48" width="12" height="${groundY - 42}" fill="#E6ECF0" stroke="none" />
  </g>
  <rect x="348" y="102" width="8" height="${groundY - 102}" fill="#9FB0BC" />
  <rect x="342" y="90" width="20" height="18" rx="3" fill="#E69D67" />
  <rect x="0" y="${barY}" width="400" height="${barHeight}" fill="#0F151A" />
  <rect x="0" y="${barY}" width="400" height="1.5" fill="#E69D67" opacity="0.55" />
  <text x="16" y="${labelY}" fill="#F4F6F8" font-size="10.5" font-family="monospace" font-weight="700" letter-spacing="0.4">${escapeHtml(caption)}</text>
</svg>`;
  }

  // 8. Default: Commercial Industrial Steel Security Perimeter
  const skyId = makeUniqueId("ssky", uid || norm);
  const caption = label || "COMMERCIAL: 6'–8' INDUSTRIAL STEEL PERIMETER";
  return `<svg viewBox="${escapeHtml(viewBox)}" width="400" height="${heightAttr}" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" ${a11yAttrs}>
  <defs>
    <linearGradient id="${escapeHtml(skyId)}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#202C34" />
      <stop offset="100%" stop-color="#151D23" />
    </linearGradient>
  </defs>
  <rect width="400" height="${heightAttr}" fill="url(#${escapeHtml(skyId)})" />
  <rect x="0" y="${groundY}" width="400" height="${barY - groundY}" fill="#141C21" />
  <g stroke="#E69D67" stroke-width="1.6" opacity="0.9">
    <line x1="28" y1="40" x2="372" y2="40" />
    <line x1="28" y1="50" x2="372" y2="50" />
  </g>
  <g stroke="#E6ECF0" stroke-width="2.4">
    <line x1="28" y1="66" x2="372" y2="66" stroke-width="4" />
    <line x1="28" y1="${groundY - 8}" x2="372" y2="${groundY - 8}" stroke-width="4" />
    <rect x="24" y="36" width="12" height="${groundY - 30}" fill="#E6ECF0" stroke="none" />
    <rect x="194" y="36" width="12" height="${groundY - 30}" fill="#E6ECF0" stroke="none" />
    <rect x="364" y="36" width="12" height="${groundY - 30}" fill="#E6ECF0" stroke="none" />
    <line x1="56" y1="56" x2="56" y2="${groundY - 6}" />
    <line x1="84" y1="56" x2="84" y2="${groundY - 6}" />
    <line x1="112" y1="56" x2="112" y2="${groundY - 6}" />
    <line x1="140" y1="56" x2="140" y2="${groundY - 6}" />
    <line x1="168" y1="56" x2="168" y2="${groundY - 6}" />
    <line x1="226" y1="56" x2="226" y2="${groundY - 6}" />
    <line x1="254" y1="56" x2="254" y2="${groundY - 6}" />
    <line x1="282" y1="56" x2="282" y2="${groundY - 6}" />
    <line x1="310" y1="56" x2="310" y2="${groundY - 6}" />
    <line x1="338" y1="56" x2="338" y2="${groundY - 6}" />
  </g>
  <rect x="0" y="${barY}" width="400" height="${barHeight}" fill="#0F151A" />
  <rect x="0" y="${barY}" width="400" height="1.5" fill="#E69D67" opacity="0.55" />
  <text x="16" y="${labelY}" fill="#F4F6F8" font-size="10.5" font-family="monospace" font-weight="700" letter-spacing="0.4">${escapeHtml(caption)}</text>
</svg>`;
}

export function renderProjectVisual(project, { basePath = "./", uid = "", priority = false } = {}) {
  if (project && (project.imageJpg || project.imageWebp)) {
    return renderResponsivePicture({
      basePath,
      srcWebp: project.imageWebp,
      srcWebpSm: project.imageWebpSm || "",
      srcJpg: project.imageJpg || project.imageWebp,
      width: project.width || 960,
      height: project.heightPx || 536,
      alt: project.alt || project.title,
      sizes: "(max-width: 768px) 100vw, 33vw",
      priority,
    });
  }

  return renderFenceElevation(project?.svgType || project?.category || "wood", {
    uid: uid || project?.id || "project",
    label: project?.svgLabel || "",
    viewBox: "0 0 400 240",
    decorative: true,
  });
}
