/**
 * Personal Plan Card Editor, Plain-Text Copy & Offline 1080x1620 PNG Exporter
 * (WP6: src/plancard.js).
 *
 * Design: Warm cream sticker-book phone wallpaper (SPEC_PATCH_v2 §E, MASTER_SPEC §4.6).
 * Zero external fonts (uses system font stack), zero network requests.
 */

import { get as getState, set as setState } from './core/state.js';
import { getUi, getLang, t } from './core/i18n.js';

const CANVAS_W = 1080;
const CANVAS_H = 1620;

const FONT_STACK =
  '"Avenir Next", "SF Pro Rounded", "Segoe UI", "PingFang SC", "Noto Sans SC", system-ui, -apple-system, sans-serif';

const PALETTE = {
  bg: '#F4EAD6',
  dot: 'rgba(46, 36, 51, 0.08)',
  paper: '#FFF8EC',
  paperAlt: '#FAF0DC',
  lilac: '#D9D0F0',
  lilacSoft: '#EDE8FA',
  calmSoft: '#E3F2EA',
  warmSoft: '#FFF1D0',
  crisisSoft: '#FDE8EE',
  ink: '#2E2433',
  inkSoft: '#594B63',
  teal: '#22736E',
  marker: '#F6CE2E',
  dot1: '#E9773A',
  dot2: '#F6CE2E',
  dot3: '#7BC496',
};

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Derive default + user-edited plan card fields from current state and i18n.
 */
export function buildPlanCardData(stateSnap = getState(), ui = getUi()) {
  const lang = stateSnap?.lang || getLang() || 'en-GB';
  const isZh = lang === 'zh-CN';
  const plan = stateSnap?.plan || {};

  const defaultPrimary = isZh
    ? 'Stratford Station（奥林匹克公园出口，无台阶有电梯，步行约 20 分钟）'
    : 'Stratford Station (Olympic Park exit — step-free with lift, ~20 min walk)';

  const defaultBackup = isZh
    ? '在 Marshgate 内等候人群散去（7:00–22:00 开放），或用 TfL Go 查看 Stratford International / Pudding Mill Lane（DLR）'
    : 'Wait inside Marshgate (open 7:00–22:00), or check Stratford International / Pudding Mill Lane (DLR) on TfL Go';

  // Landmarks from state.landmarks
  const landmarkLabels = (stateSnap?.landmarks || [])
    .map((id) => ui?.landmarks?.[id] || id)
    .filter(Boolean);
  const defaultLandmarks = landmarkLabels.length
    ? landmarkLabels.join(isZh ? '、' : ' · ')
    : isZh
    ? '银色吉事果餐车、伦敦水上运动中心、红色螺旋塔、Marshgate 前台'
    : 'Silver Churros van · London Aquatics Centre · Red spiral tower · Marshgate reception';

  // Phrases & communication tags
  const phraseTexts = (stateSnap?.phrases || [])
    .map((id) => {
      const p = ui?.phrases?.[id];
      return p ? (typeof p === 'string' ? p : p.text) : id;
    })
    .filter(Boolean);

  const commTags = new Set();
  const COMM_TAG_KEYS = new Set(['phrase', 'point', 'note', 'friend', 'help']);
  for (const entry of stateSnap?.log || []) {
    for (const tg of entry.tags || []) {
      if (COMM_TAG_KEYS.has(tg)) {
        commTags.add(ui?.strategyLabels?.[tg] || t(`tags.${tg}`));
      }
    }
  }

  const commParts = [];
  if (commTags.size) commParts.push([...commTags].join(isZh ? '、' : ', '));
  if (phraseTexts.length) commParts.push(phraseTexts.map((p) => (isZh ? `「${p}」` : `"${p}"`)).join(' '));
  const defaultComm = commParts.length
    ? commParts.join(isZh ? '；' : ' — ')
    : isZh
    ? '说短句、用手指、出示纸条或手机屏幕（如：「请给我一份意面。」「抱歉，我需要先离开一下。」）'
    : 'Short phrases, pointing, or showing a note/screen (e.g. "Can I have the pasta, please?", "Sorry, I need to step out.")';

  // Contacts (exact guide numbers)
  const defaultContacts = isZh
    ? 'Marshgate 前台（24h）：020 8016 7900\nOne Pool Street 前台（24h）：020 8016 8500\nOne Desk IT：Marshgate 二层，周一至周五 9:00–17:00（支持在线文字聊天）\n学生支持：+44 (0)20 3108 8836 / askUCL\n危机热线（24h）：0800 073 0066 · 紧急情况：999'
    : 'Marshgate Reception (24h): 020 8016 7900\nOne Pool Street Reception (24h): 020 8016 8500\nOne Desk IT: Marshgate Floor 2, Mon–Fri 9:00–17:00 (live text chat)\nStudent Support: +44 (0)20 3108 8836 / askUCL\nCrisis Line (24h): 0800 073 0066 · Emergency: 999';

  // Sensory tools from packed items + preset
  const packedNames = (stateSnap?.items || [])
    .map((id) => ui?.prologue?.items?.[id]?.name || ui?.items?.[id]?.name || id)
    .filter(Boolean);
  const presetName =
    ui?.settings?.presets?.[stateSnap?.settings?.preset] ||
    t(`setup.presets.${stateSnap?.settings?.preset || 'standard'}`);
  const defaultTools = packedNames.length
    ? `${packedNames.join(isZh ? '、' : ' · ')} (${isZh ? '偏好预设：' : 'Preset: '}${presetName})`
    : isZh
    ? `偏好预设：${presetName}（可随时带耳机、太阳镜、水和零食或纸条）`
    : `Preset: ${presetName} (optional tools: headphones, sunglasses, water & snack, note)`;

  return {
    lang,
    primaryRoute: (plan.primaryRoute || '').trim() || defaultPrimary,
    backupRoute: (plan.backupRoute || '').trim() || defaultBackup,
    landmarks: (plan.landmarksText || '').trim() || defaultLandmarks,
    communication: (plan.communicationText || '').trim() || defaultComm,
    contacts: (plan.contactsText || '').trim() || defaultContacts,
    sensoryTools: (plan.toolsText || '').trim() || defaultTools,
    customNote: (plan.customNote || '').trim(),
  };
}

/**
 * Format the plan card as clean plain text for copying to Notes / phone.
 */
export function formatPlanCardText(planData, lang = getLang()) {
  const isZh = lang === 'zh-CN';
  const lines = [
    isZh ? '=== 我的 UCL East 个人计划卡 ===' : '=== My UCL East Personal Plan Card ===',
    '',
    isZh ? '1. 两种回家方式' : '1. Two ways home',
    `${isZh ? '• 主要路线：' : '• Main route: '}${planData.primaryRoute}`,
    `${isZh ? '• 备用方案：' : '• Backup plan: '}${planData.backupRoute}`,
    '',
    isZh ? '2. 我记住的地标' : '2. Landmarks I noticed',
    planData.landmarks,
    '',
    isZh ? '3. 我用过的沟通方式与短句' : '3. Ways I communicated & phrases',
    planData.communication,
    '',
    isZh ? '4. 需要时联系谁' : '4. Who to contact',
    planData.contacts,
    '',
    isZh ? '5. 我的感官小工具' : '5. My sensory tools',
    planData.sensoryTools,
  ];

  if (planData.customNote) {
    lines.push('', isZh ? '6. 我的补充备注' : '6. My personal note', planData.customNote);
  }

  lines.push(
    '',
    isZh
      ? '每位自闭症人士都不相同。请把这当作参考。'
      : 'Every autistic person is different. Use this as a guide.'
  );

  return lines.join('\n');
}

/**
 * Copy plain-text plan card to clipboard (with fallback textarea for mobile/non-HTTPS).
 */
export async function copyPlanCardText(planData, lang = getLang()) {
  const text = formatPlanCardText(planData, lang);
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return { ok: true, text };
    }
  } catch {
    // fall through to textarea copy
  }

  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return { ok, text };
  } catch {
    return { ok: false, text };
  }
}

/* ==========================================================================
   Offline 1080x1620 Canvas2D Sticker-Style Phone Wallpaper Renderer
   ========================================================================== */

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawTopRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/**
 * Wrap mixed CJK + Latin text cleanly without mid-word breaks or truncation.
 */
function wrapMixedText(ctx, text, maxWidth, maxLines = 10) {
  const paragraphs = String(text || '').split(/\r?\n/);
  const lines = [];

  for (const para of paragraphs) {
    if (!para.trim()) continue;
    // Tokenize into CJK single chars, Latin words, or spaces
    const tokens = para.match(/[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]|[^\s\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]+|\s+/g) || [];
    let current = '';

    for (const tok of tokens) {
      const candidate = current ? current + tok : tok.trimStart();
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current.trim()) lines.push(current.trimEnd());
        // If single token exceeds maxWidth, split char-by-char
        if (ctx.measureText(tok.trimStart()).width > maxWidth) {
          let chunk = '';
          for (const ch of tok.trimStart()) {
            if (ctx.measureText(chunk + ch).width <= maxWidth) {
              chunk += ch;
            } else {
              if (chunk) lines.push(chunk);
              chunk = ch;
            }
          }
          current = chunk;
        } else {
          current = tok.trimStart();
        }
      }
      if (lines.length >= maxLines) break;
    }
    if (current.trim() && lines.length < maxLines) {
      lines.push(current.trimEnd());
    }
    if (lines.length >= maxLines) break;
  }

  return lines;
}

/**
 * Render the personal plan card to an offscreen 1080x1620 Canvas2D.
 */
export function renderPlanCardCanvas(planData, lang = planData?.lang || getLang()) {
  const isZh = lang === 'zh-CN';
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_W;
  canvas.height = CANVAS_H;
  const ctx = canvas.getContext('2d');

  // 1. Warm cream dotted background
  ctx.fillStyle = PALETTE.bg;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  ctx.fillStyle = PALETTE.dot;
  for (let gx = 28; gx < CANVAS_W; gx += 36) {
    for (let gy = 28; gy < CANVAS_H; gy += 36) {
      ctx.beginPath();
      ctx.arc(gx, gy, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 2. Main Dani-style sticker window frame
  const winX = 48;
  const winY = 48;
  const winW = CANVAS_W - 96;
  const winH = CANVAS_H - 96;
  const radius = 34;

  // Hard sticker drop shadow
  ctx.fillStyle = PALETTE.ink;
  drawRoundedRect(ctx, winX, winY + 10, winW, winH, radius);
  ctx.fill();

  // Window body
  ctx.fillStyle = PALETTE.paper;
  drawRoundedRect(ctx, winX, winY, winW, winH, radius);
  ctx.fill();

  // Window lilac titlebar
  const barH = 92;
  ctx.fillStyle = PALETTE.lilac;
  drawTopRoundedRect(ctx, winX, winY, winW, barH, radius);
  ctx.fill();

  // Titlebar bottom divider
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(winX, winY + barH);
  ctx.lineTo(winX + winW, winY + barH);
  ctx.stroke();

  // 3 window dots
  const dotColors = [PALETTE.dot1, PALETTE.dot2, PALETTE.dot3];
  dotColors.forEach((col, i) => {
    ctx.beginPath();
    ctx.arc(winX + 44 + i * 38, winY + barH / 2, 13, 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = PALETTE.ink;
    ctx.stroke();
  });

  // Titlebar label
  ctx.fillStyle = PALETTE.ink;
  ctx.font = `800 32px ${FONT_STACK}`;
  ctx.textBaseline = 'middle';
  ctx.fillText(
    isZh ? 'UCL East · 我的个人计划卡' : 'UCL East · My Personal Plan Card',
    winX + 168,
    winY + barH / 2 + 1
  );

  // Outer window border
  ctx.lineWidth = 5.5;
  ctx.strokeStyle = PALETTE.ink;
  drawRoundedRect(ctx, winX, winY, winW, winH, radius);
  ctx.stroke();

  // 3. Sections
  const sections = [
    {
      badge: '1',
      title: isZh ? '两种回家方式' : 'Two ways home',
      fill: PALETTE.calmSoft,
      body: `${isZh ? '主要：' : 'Main: '}${planData.primaryRoute}\n${isZh ? '备用：' : 'Backup: '}${planData.backupRoute}`,
      maxLines: 5,
    },
    {
      badge: '2',
      title: isZh ? '我记住的地标' : 'Landmarks I noticed',
      fill: PALETTE.warmSoft,
      body: planData.landmarks,
      maxLines: 3,
    },
    {
      badge: '3',
      title: isZh ? '沟通方式与短句' : 'Communication & phrases',
      fill: PALETTE.lilacSoft,
      body: planData.communication,
      maxLines: 4,
    },
    {
      badge: '4',
      title: isZh ? '需要时联系谁' : 'Who to contact',
      fill: PALETTE.crisisSoft,
      body: planData.contacts,
      maxLines: 6,
    },
    {
      badge: '5',
      title: isZh ? '我的感官小工具' : 'My sensory tools',
      fill: PALETTE.paperAlt,
      body: planData.customNote
        ? `${planData.sensoryTools}\n${isZh ? '备注：' : 'Note: '}${planData.customNote}`
        : planData.sensoryTools,
      maxLines: 4,
    },
  ];

  const padX = winX + 40;
  const cardW = winW - 80;
  const contentMaxW = cardW - 56;
  const bodyFontSize = 24;
  const lineH = 35;

  // Pre-measure section heights to fit cleanly within available vertical space
  ctx.font = `600 ${bodyFontSize}px ${FONT_STACK}`;
  const measured = sections.map((sec) => {
    const wrapped = wrapMixedText(ctx, sec.body, contentMaxW, sec.maxLines);
    const headerH = 52;
    const bodyH = Math.max(1, wrapped.length) * lineH;
    const cardH = headerH + bodyH + 26;
    return { ...sec, lines: wrapped, cardH };
  });

  const availH = winH - barH - 122; // leave footer space
  const totalCardsH = measured.reduce((sum, m) => sum + m.cardH, 0);
  const gap = Math.max(14, Math.min(24, Math.floor((availH - totalCardsH) / Math.max(1, measured.length))));

  let cursorY = winY + barH + 28;

  for (const sec of measured) {
    // Card shadow
    ctx.fillStyle = PALETTE.ink;
    drawRoundedRect(ctx, padX, cursorY + 5, cardW, sec.cardH, 22);
    ctx.fill();

    // Card fill
    ctx.fillStyle = sec.fill;
    drawRoundedRect(ctx, padX, cursorY, cardW, sec.cardH, 22);
    ctx.fill();

    // Card border
    ctx.lineWidth = 4;
    ctx.strokeStyle = PALETTE.ink;
    drawRoundedRect(ctx, padX, cursorY, cardW, sec.cardH, 22);
    ctx.stroke();

    // Yellow numbered marker pill
    const badgeCx = padX + 36;
    const badgeCy = cursorY + 34;
    ctx.beginPath();
    ctx.arc(badgeCx, badgeCy, 19, 0, Math.PI * 2);
    ctx.fillStyle = PALETTE.marker;
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = PALETTE.ink;
    ctx.stroke();

    ctx.fillStyle = PALETTE.ink;
    ctx.font = `900 22px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(sec.badge, badgeCx, badgeCy + 1);

    // Section title
    ctx.textAlign = 'left';
    ctx.font = `800 27px ${FONT_STACK}`;
    ctx.fillText(sec.title, padX + 68, badgeCy + 1);

    // Body lines
    ctx.font = `600 ${bodyFontSize}px ${FONT_STACK}`;
    ctx.fillStyle = PALETTE.ink;
    ctx.textBaseline = 'top';
    let ly = cursorY + 62;
    for (const line of sec.lines) {
      ctx.fillText(line, padX + 28, ly);
      ly += lineH;
    }

    cursorY += sec.cardH + gap;
  }

  // 4. Footer disclaimer & privacy note
  const footerY = winY + winH - 64;
  ctx.fillStyle = PALETTE.inkSoft;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 22px ${FONT_STACK}`;
  ctx.fillText(
    isZh
      ? '每位自闭症人士都不相同。请把这当作参考。'
      : 'Every autistic person is different. Use this as a guide.',
    CANVAS_W / 2,
    footerY
  );
  ctx.font = `600 18px ${FONT_STACK}`;
  ctx.fillText(
    isZh
      ? '本地离线生成 · 你的计划卡只保存在这台设备上'
      : 'Generated offline · Saved only on this device',
    CANVAS_W / 2,
    footerY + 30
  );

  return canvas;
}

/**
 * Trigger offline download of the 1080x1620 PNG plan card.
 */
export function downloadPlanCardPng(planData, lang = planData?.lang || getLang()) {
  const canvas = renderPlanCardCanvas(planData, lang);
  const dateStr = new Date().toISOString().slice(0, 10);
  const filename = `ucl-east-plan-card-${dateStr}.png`;

  try {
    const dataUrl = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return { ok: true, filename, dataUrl, width: canvas.width, height: canvas.height };
  } catch {
    return { ok: false, filename, dataUrl: '', width: canvas.width, height: canvas.height };
  }
}

/**
 * Render interactive Personal Plan Card editor + Export PNG / Copy Text buttons.
 */
export function renderPlanCardEditor(container, { stateSnap = getState(), ui = getUi(), onUpdate } = {}) {
  if (!container) return;
  const lang = stateSnap?.lang || getLang() || 'en-GB';
  const isZh = lang === 'zh-CN';
  const data = buildPlanCardData(stateSnap, ui);
  const pcUi = ui?.ending?.planCard || {};

  container.innerHTML = `
    <div class="wp6-plan-editor">
      <p style="margin:0 0 10px; font-size:var(--text-sm); color:var(--ink-soft); font-weight:600;">
        ${esc(pcUi.subtitle || (isZh ? '写下发生变化时可以怎么做的简短计划，保存在手机里。' : 'A short plan you can save on your phone for when things change.'))}
      </p>

      <div class="wp6-field-group">
        <label class="wp6-label" for="wp6-pc-primary">${esc(isZh ? '1a. 主要回家方式' : '1a. Main way home')}</label>
        <textarea id="wp6-pc-primary" class="wp6-textarea" rows="2" data-plan-field="primaryRoute">${esc(data.primaryRoute)}</textarea>
      </div>

      <div class="wp6-field-group">
        <label class="wp6-label" for="wp6-pc-backup">${esc(isZh ? '1b. 备用回家方式' : '1b. Backup way home')}</label>
        <textarea id="wp6-pc-backup" class="wp6-textarea" rows="2" data-plan-field="backupRoute">${esc(data.backupRoute)}</textarea>
      </div>

      <div class="wp6-field-group">
        <label class="wp6-label" for="wp6-pc-landmarks">${esc(pcUi.landmarks || (isZh ? '2. 我记住的地标' : '2. Landmarks I noticed'))}</label>
        <textarea id="wp6-pc-landmarks" class="wp6-textarea" rows="2" data-plan-field="landmarksText">${esc(data.landmarks)}</textarea>
      </div>

      <div class="wp6-field-group">
        <label class="wp6-label" for="wp6-pc-comm">${esc(pcUi.communication || (isZh ? '3. 我用过的沟通方式与短句' : '3. Ways I communicated & phrases'))}</label>
        <textarea id="wp6-pc-comm" class="wp6-textarea" rows="2" data-plan-field="communicationText">${esc(data.communication)}</textarea>
      </div>

      <div class="wp6-field-group">
        <label class="wp6-label" for="wp6-pc-contacts">${esc(pcUi.contacts || (isZh ? '4. 需要时联系谁' : '4. Who to contact'))}</label>
        <textarea id="wp6-pc-contacts" class="wp6-textarea" rows="4" data-plan-field="contactsText">${esc(data.contacts)}</textarea>
      </div>

      <div class="wp6-field-group">
        <label class="wp6-label" for="wp6-pc-tools">${esc(pcUi.sensoryTools || (isZh ? '5. 我的感官小工具' : '5. My sensory tools'))}</label>
        <textarea id="wp6-pc-tools" class="wp6-textarea" rows="2" data-plan-field="toolsText">${esc(data.sensoryTools)}</textarea>
      </div>

      <div class="wp6-field-group">
        <label class="wp6-label" for="wp6-pc-note">${esc(isZh ? '6. 个人补充备注（可选）' : '6. Personal note (optional)')}</label>
        <textarea id="wp6-pc-note" class="wp6-textarea" rows="2" placeholder="${esc(isZh ? '例如：我的教室楼层、朋友名字或提醒……' : 'e.g. my room floor, a quiet spot I liked...')}" data-plan-field="customNote">${esc(data.customNote)}</textarea>
      </div>

      <div class="wp6-btn-row" style="margin-top:12px;">
        <button type="button" class="btn btn-primary" style="flex:1;" data-pc-download-png="1">
          🖼️ ${esc(ui?.common?.downloadPng || (isZh ? '保存图片（PNG）' : 'Save image (PNG)'))}
        </button>
        <button type="button" class="btn btn-warm" style="flex:1;" data-pc-copy-text="1">
          📋 ${esc(ui?.common?.copy || (isZh ? '复制文本' : 'Copy text'))}
        </button>
      </div>
      <div class="wp6-status-msg" data-pc-status="1" aria-live="polite"></div>

      <div class="wp6-png-preview-wrap" data-pc-preview-wrap="1" hidden>
        <div style="font-size:var(--text-xs); font-weight:800; color:var(--ink-soft); margin-bottom:6px;">
          ${esc(isZh ? '1080×1620 手机壁纸预览（长按或点击上方按钮保存）' : '1080×1620 phone wallpaper preview')}
        </div>
        <img class="wp6-png-preview" data-pc-preview-img="1" alt="${esc(isZh ? '个人计划卡图片预览' : 'Personal plan card preview')}" />
      </div>
    </div>
  `;

  const statusEl = container.querySelector('[data-pc-status]');
  const previewWrap = container.querySelector('[data-pc-preview-wrap]');
  const previewImg = container.querySelector('[data-pc-preview-img]');

  const syncFromInputs = () => {
    const nextPlan = { ...(getState().plan || {}) };
    container.querySelectorAll('[data-plan-field]').forEach((el) => {
      nextPlan[el.dataset.planField] = el.value;
    });
    setState({ plan: nextPlan });
    if (typeof onUpdate === 'function') onUpdate(buildPlanCardData(getState(), ui));
  };

  container.querySelectorAll('[data-plan-field]').forEach((el) => {
    el.addEventListener('input', syncFromInputs);
  });

  container.querySelector('[data-pc-download-png]')?.addEventListener('click', () => {
    syncFromInputs();
    const latest = buildPlanCardData(getState(), ui);
    const res = downloadPlanCardPng(latest, lang);
    if (res.dataUrl && previewWrap && previewImg) {
      previewImg.src = res.dataUrl;
      previewWrap.hidden = false;
    }
    if (statusEl) {
      statusEl.textContent = res.ok
        ? isZh
          ? `已生成 1080×1620 PNG（${res.filename}）`
          : `Saved 1080×1620 PNG (${res.filename})`
        : isZh
        ? '图片已生成，请长按下方预览保存。'
        : 'Image generated — save from the preview below.';
    }
  });

  container.querySelector('[data-pc-copy-text]')?.addEventListener('click', async () => {
    syncFromInputs();
    const latest = buildPlanCardData(getState(), ui);
    const res = await copyPlanCardText(latest, lang);
    if (statusEl) {
      statusEl.textContent = res.ok
        ? ui?.common?.copied || (isZh ? '已复制到剪贴板！' : 'Copied to clipboard!')
        : isZh
        ? '浏览器未允许自动复制，请手动复制。'
        : 'Clipboard blocked by browser.';
    }
  });
}

export function init() {
  return {
    buildPlanCardData,
    formatPlanCardText,
    copyPlanCardText,
    renderPlanCardCanvas,
    downloadPlanCardPng,
    renderPlanCardEditor,
  };
}

export default {
  init,
  buildPlanCardData,
  formatPlanCardText,
  copyPlanCardText,
  renderPlanCardCanvas,
  downloadPlanCardPng,
  renderPlanCardEditor,
};
