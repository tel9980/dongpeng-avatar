#!/usr/bin/env node
/**
 * 一键出图：读 东蓬氧化_徽标优化版.svg（亮蓝·完整版）为源，
 * 派生 完整版 / 标准版 / 极简版 × 亮蓝 / 香槟金，导出多尺寸 PNG，并同步编辑器与转曲 SVG。
 * 用法：node build.js
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

let sharp;
try {
  sharp = require('sharp');
} catch {
  sharp = require('/usr/local/lib/node_modules/@deepseek-ai/dsh/node_modules/sharp');
}

const DIR = path.join(__dirname, '..');
const BASE = fs.readFileSync(path.join(DIR, 'src', '东蓬氧化_徽标优化版.svg'), 'utf8');

/* ---------------- 主题：亮蓝 / 香槟金 ---------------- */
const THEMES = {
  blue: null, // 源文件本身就是亮蓝
  champagne: {
    bg: ['#D8C4A0', '#EFE2CA', '#B99A6C'],
    glow: '#FFF7E6',
    gold: ['#8A5F22', '#6E4A18', '#4E3410'],
    metal: ['#4A3620', '#2F2213', '#61492C', '#241A10'],
    film: ['#F6E3BC', '#B98A44', '#6E4A18'],
    shadow: '#E8D9BE',
    light: '#4A3620',
    small: '#5A3A12',
    phone: '#6E4310',
    hex: ['#F2E6D0', '#C9A874', '#8A6A3E'],
    hexInner: '#3A2A17',
    hexStroke: '#E6D2AE',
    hexRect: '#2E2113',
    name: '财务',
    nameSpacing: 6,
    label: '香槟金底',
  },
};

function recolor(svg, t) {
  if (!t) return svg;
  const setStop = (id, v) => {
    svg = svg.replace(new RegExp(`(<stop[^>]*id="${id}"[^>]*>)`), (m) =>
      m.replace(/stop-color="#[0-9A-Fa-f]{6}"/, `stop-color="${v}"`));
  };
  ['bg1', 'bg2', 'bg3'].forEach((id, i) => setStop(id, t.bg[i]));
  ['g1', 'g2', 'g3'].forEach((id, i) => setStop(id, t.gold[i]));
  ['m1', 'm2', 'm3', 'm4'].forEach((id, i) => setStop(id, t.metal[i]));
  ['h1', 'h2', 'h3'].forEach((id, i) => setStop(id, t.hex[i]));
  ['f1', 'f2', 'f3'].forEach((id, i) => setStop(id, t.film[i]));
  svg = svg.replace(/(<radialGradient id="halo"[\s\S]*?stop-color=")[^"]+/, `$1${t.glow}`);
  svg = svg.replace(/flood-color="#0A1E30"/, `flood-color="${t.shadow}"`);
  svg = svg.replace(/(id="hexInner"[^>]*fill=")[^"]+(")/, `$1${t.hexInner}$2`)
           .replace(/(id="hexInner"[^>]*stroke=")[^"]+(")/, `$1${t.hexStroke}$2`)
           .replace(/(id="hexRect"[^>]*fill=")[^"]+(")/, `$1${t.hexRect}$2`)
           .replace(/(id="hexRect"[^>]*stroke=")[^"]+(")/, `$1${t.hexStroke}$2`);
  ['t-services', 't-name'].forEach((id) => {
    svg = svg.replace(new RegExp(`(<(?:text|polygon|rect)[^>]*id="${id}"[^>]*?fill=")#[0-9A-Fa-f]{6}`), `$1${t.light}`);
  });
  ['t-entitle', 't-sloganCn'].forEach((id) => {
    svg = svg.replace(new RegExp(`(<text[^>]*id="${id}"[^>]*?fill=")#[0-9A-Fa-f]{6}`), `$1${t.small}`);
  });
  svg = svg.replace(/(<text id="t-phone"[\s\S]*?fill=")[^"]+("[\s\S]*?stroke=")[^"]+/, `$1${t.phone}$2${t.phone}`);
  svg = svg.replace(/>罗开</, `>${t.name}<`);
  svg = svg.replace(/(<text id="t-name"[\s\S]*?letter-spacing=")\d+(" fill=")/, `$1${t.nameSpacing}$2`);
  svg = svg.replace('亮蓝拉丝底', t.label);
  return svg;
}

/* ---------------- 结构操作 ---------------- */
function groupSpan(svg, id) {
  const m = new RegExp(`<g\\b[^>]*id="${id}"[^>]*>`).exec(svg);
  if (!m) return null;
  const openStart = m.index;
  const openEnd = m.index + m[0].length;
  let depth = 1;
  const re = /<g\b[^>]*>|<\/g>/g;
  re.lastIndex = openEnd;
  let t;
  while ((t = re.exec(svg))) {
    depth += t[0].startsWith('</') ? -1 : 1;
    if (depth === 0) return { openStart, openEnd, closeStart: t.index, closeEnd: t.index + t[0].length };
  }
  return null;
}

function removeById(svg, id) {
  const g = groupSpan(svg, id);
  if (g) return svg.slice(0, g.openStart) + svg.slice(g.closeEnd);
  return svg.replace(new RegExp(`\\s*<text\\b[^>]*id="${id}"[^>]*>[\\s\\S]*?</text>`), '');
}

function unwrapById(svg, id) {
  const g = groupSpan(svg, id);
  if (!g) return svg;
  return svg.slice(0, g.openStart) + svg.slice(g.openEnd, g.closeStart) + svg.slice(g.closeEnd);
}

function setText(svg, id, attr, value) {
  return svg.replace(new RegExp(`(<text[^>]*id="${id}"[^>]*?\\b${attr}=")[^"]*(")`), `$1${value}$2`);
}
function setTransform(svg, id, value) {
  return svg.replace(new RegExp(`(<g[^>]*id="${id}"[^>]*?\\btransform=")[^"]*(")`), `$1${value}$2`);
}

/* ---------------- 三个尺寸档 ---------------- */
const VARIANTS = {
  full: {
    svgName: (label) => (label === '亮蓝' ? '东蓬氧化_徽标优化版' : '东蓬氧化_财务_香槟金'),
    pngPrefix: (label) => (label === '亮蓝' ? '东蓬氧化_徽标优化' : '东蓬氧化_财务_香槟金'),
    make: (svg) => svg, // 原样：640 完整版
    editor: (label) => (label === '亮蓝' ? '东蓬氧化_徽标优化_编辑器.html' : '东蓬氧化_财务_香槟金_编辑器.html'),
  },
  std: {
    svgName: (label) => `东蓬氧化_标准版_${label}`,
    pngPrefix: (label) => `东蓬氧化_标准版_${label}`,
    make: (svg) => {
      ['t-entitle', 't-sloganCn', 'divider', 't-services', 'swatchBar', 'contactDivider', 't-name']
        .forEach((id) => (svg = removeById(svg, id)));
      svg = unwrapById(svg, 'content');
      svg = setTransform(svg, 'emblem', 'translate(320, 165) scale(1.05)');
      svg = setText(svg, 't-title', 'y', 355);
      svg = setText(svg, 't-title', 'font-size', 125);
      svg = setText(svg, 't-phone', 'y', 485);
      svg = setText(svg, 't-phone', 'font-size', 44);
      return svg;
    },
  },
  mini: {
    svgName: (label) => `东蓬氧化_极简版_${label}`,
    pngPrefix: (label) => `东蓬氧化_极简版_${label}`,
    make: (svg) => {
      ['t-entitle', 't-sloganCn', 'divider', 't-services', 'swatchBar', 'contactGroup']
        .forEach((id) => (svg = removeById(svg, id)));
      svg = unwrapById(svg, 'content');
      svg = svg.replace(/\s*<circle cx="320" cy="320" r="295"[^/]*\/>/, ''); // 小尺寸只留外环
      svg = setTransform(svg, 'emblem', 'translate(320, 225) scale(1.3)');
      svg = setText(svg, 't-title', 'y', 452);
      svg = setText(svg, 't-title', 'font-size', 116);
      return svg;
    },
  },
};

const SIZES = [640, 256, 128, 96, 64, 48];

/* ---------------- 出图 ---------------- */
function bodyForEditor(svg) {
  let body = svg.replace(/^<\?xml[^\n]*\n/, '').replace(/^<!--[^\n]*-->\n/, '').trim();
  return body.replace(/<svg /, '<svg id="poster" ');
}

async function render(svg, outBase, circleOnly) {
  const mask = (n) =>
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${n}" height="${n}"><circle cx="${n / 2}" cy="${n / 2}" r="${n / 2}" fill="#fff"/></svg>`);
  for (const size of SIZES) {
    const sq = await sharp(Buffer.from(svg)).resize(size, size).png().toBuffer();
    if (!circleOnly || size === 640) {
      fs.writeFileSync(`${outBase}_方形_${size}.png`, sq);
    }
    const ci = await sharp(sq).composite([{ input: mask(size), blend: 'dest-in' }]).png().toBuffer();
    fs.writeFileSync(`${outBase}_圆形_${size}.png`, ci);
  }
}

function outline(svgPath, outPath) {
  try {
    execFileSync('python3', [path.join(__dirname, 'outline_svg.py'), svgPath, outPath], { stdio: 'pipe' });
    return true;
  } catch (e) {
    console.warn('  转曲失败：', e.message.split('\n')[0]);
    return false;
  }
}

(async () => {
  for (const [key, v] of Object.entries(VARIANTS)) {
    for (const [tname, theme] of Object.entries(THEMES)) {
      const label = tname === 'blue' ? '亮蓝' : '香槟金';
      const svgName = v.svgName(label);
      const svg = recolor(v.make(BASE), theme);
      const outSvg = path.join(DIR, 'src', `${svgName}.svg`);
      fs.writeFileSync(outSvg, svg);
      await render(svg, path.join(DIR, 'png', v.pngPrefix(label)));
      outline(outSvg, path.join(DIR, 'src', `${svgName}_转曲.svg`));
      if (v.editor) {
        const editor = path.join(DIR, 'editor', v.editor(label));
        if (fs.existsSync(editor)) {
          let html = fs.readFileSync(editor, 'utf8');
          html = html.replace(/<svg id="poster"[\s\S]*?<\/svg>/, bodyForEditor(svg));
          fs.writeFileSync(editor, html);
        }
      }
      console.log(`✔ ${svgName}  (${SIZES.join('/')})`);
    }
  }
})();
