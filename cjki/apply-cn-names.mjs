// 中文俗名 → 结构：接入 Octet 的名称解析链
// 用法: node apply-cn-names.mjs <上游仓库目录>
// 做法：
//   1) 复制 cn-names.ts（内置中文名表）
//   2) names.ts 的 nameToSmiles() 在 OPSIN 之前查中文表
//   3) 中文名同时进入搜索建议（namesStarting）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = process.argv[2];
const here = path.dirname(fileURLToPath(import.meta.url));
if (!dir) { console.error('用法: node apply-cn-names.mjs <上游仓库目录>'); process.exit(1); }
const rel = p => path.join(dir, p);
const MARK = '// [cn-names-patch]';
let n = 0;

// ---------- 1) 内置中文名表 ----------
{
  const src = fs.readFileSync(path.join(here, 'cn-names.ts'), 'utf8');
  fs.writeFileSync(rel('src/cn-names.ts'), src, 'utf8');
  console.log('[1/4] src/cn-names.ts 已就位');
  // 校验脚本：一条查表数据（Indigo 校验分子式），一条查 UI 接线（名称框与搜索建议）。
  for (const [file, label] of [['cn-names.check.ts', '表数据校验'], ['cn-names.wiring.check.ts', 'UI 接线校验']]) {
    const from = path.join(here, file);
    if (fs.existsSync(from)) { fs.writeFileSync(rel(`src/${file}`), fs.readFileSync(from, 'utf8'), 'utf8'); console.log(`    ${label} ${file} 已就位`); }
  }
}

// ---------- 2) nameToSmiles 接入 ----------
{
  const p = rel('src/names.ts');
  let t = fs.readFileSync(p, 'utf8');
  if (t.includes('CN_NAMES')) { console.log('[2/4] names.ts 已接入，跳过'); }
  else {
    // import
    const importAnchor = 'import { COMMON, commonKey } from "./common.ts";';
    if (!t.includes(importAnchor)) { console.error('!! 找不到 import 锚点'); process.exit(1); }
    t = t.replace(importAnchor, importAnchor + '\n' + `${MARK} 中文俗名表（离线）：阿司匹林、布洛芬、咖啡因… 由 Wikidata 生成并校验。\nimport { CN_NAMES } from "./cn-names.ts";`);

    // 在 nameToSmiles 的自有词典之后插入（必须在 `if (!opsin) return undefined` 之前，
    // 否则 OPSIN 未加载时中文表永远查不到——v1.1.3 正是这个结构）。
    const anchors = [
      // v1.1.3：CAS/自有词典之后，核酸/肽链之前
      {
        old: `  const cas = casNumber(s), mine = own.get(commonKey(s)) ?? (cas ? own.get(commonKey(cas)) : undefined);
  if (mine) return mine.smiles;`,
        neu: `  const cas = casNumber(s), mine = own.get(commonKey(s)) ?? (cas ? own.get(commonKey(cas)) : undefined);
  if (mine) return mine.smiles;
  ${MARK} 中文俗名先查内置表：OPSIN 只认英文系统名，中文名它读不了；离线可用。
  const cn = cnNameSmiles(s);
  if (cn) return cn;`,
      },
      // v1.1.2：旧注释行
      {
        old: `  // "rna: AACGUU" and "dna: ATGC" are built as SMILES, without OPSIN.`,
        neu: `  ${MARK} 中文俗名先查内置表：中文名 OPSIN 读不了（它只认英文系统名）。
  const cn = cnNameSmiles(s);
  if (cn) return cn;
  // "rna: AACGUU" and "dna: ATGC" are built as SMILES, without OPSIN.`,
      },
    ];
    const hit = anchors.find((a) => t.includes(a.old));
    if (!hit) { console.error('!! 找不到 nameToSmiles 插入点（版本结构未知）'); process.exit(1); }
    t = t.replace(hit.old, hit.neu);

    // 追加辅助函数（放在 nameToSmiles 之后）
    const helper = `
${MARK} 中文名查表。键已做全角/异体字归一，见 cnNameKey。
function cnNameSmiles(s: string): string | undefined {
  return CN_NAMES[s] ?? CN_NAMES[cnNameKey(s)] ?? undefined;
}
// 归一化：去空白、全角转半角、去掉「（）」等标点，便于用户随手输入。
export function cnNameKey(s: string): string {
  return s
    .replace(/[\\u3000\\s]+/g, "")
    .replace(/[\\uFF01-\\uFF5E]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
    .replace(/[（(]/g, "").replace(/[）)]/g, "")
    .replace(/[，,、]/g, "")
    .trim();
}
// 以中文名开头的建议（给搜索框用）。
export function cnNamesStarting(typed: string, most = 8): string[] {
  const k = cnNameKey(typed);
  if (!k || !/[\\u4e00-\\u9fff]/.test(k)) return [];
  return Object.keys(CN_NAMES).filter((name) => cnNameKey(name).startsWith(k)).sort((a, b) => a.length - b.length).slice(0, most);
}
`;
    t = t.replace('function one(s: string): string | undefined {', helper + '\nfunction one(s: string): string | undefined {');
    fs.writeFileSync(p, t, 'utf8');
    n++;
    console.log('[2/4] names.ts：nameToSmiles 接入中文表');
  }
}

// ---------- 3) 搜索建议接入 ----------
// 注意：判断条件不能写成 t.includes('cnNamesStarting(typed')——辅助函数自身的定义
// `export function cnNamesStarting(typed: string...` 就含这个子串，会让本步永远跳过。
// 要判断注入点自己的标记。
{
  const p = rel('src/names.ts');
  let t = fs.readFileSync(p, 'utf8');
  const MARK3 = `${MARK} 中文名建议`;
  if (t.includes(MARK3)) { console.log('[3/4] 搜索建议已接入，跳过'); }
  else {
    const head = `export function namesStarting(typed: string, most = 8): string[] {
  const q = commonKey(typed.trim());
  if (!q) return [];`;
    const headNew = `export function namesStarting(typed: string, most = 8): string[] {
  ${MARK3}：输入「阿司」给出「阿司匹林」，与英文建议一起排序。
  const cnHits = cnNamesStarting(typed, most);
  const q = commonKey(typed.trim());
  if (!q) return cnHits;`;
    if (!t.includes(head)) { console.error('!! namesStarting 结构不符，跳过建议接入'); }
    else {
      t = t.replace(head, headNew);
      const ret = `  return [...mine, ...octetStarting(typed, q, most - mine.length).filter((n) => !own.has(commonKey(n)))];`;
      const retNew = `  return [...new Set([...cnHits, ...mine, ...octetStarting(typed, q, most - mine.length).filter((n) => !own.has(commonKey(n)))])].slice(0, most);`;
      if (!t.includes(ret)) { console.error('!! namesStarting 的 return 结构不符，跳过建议接入'); }
      else {
        t = t.replace(ret, retNew);
        fs.writeFileSync(p, t, 'utf8');
        n++;
        console.log('[3/4] namesStarting：并入中文建议');
      }
    }
  }
}

console.log(`\n完成 ${n} 处改动。`);

