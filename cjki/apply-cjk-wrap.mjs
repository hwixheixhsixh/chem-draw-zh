// 中文显示修复第 2 项：richtext.ts 的 wrap() 支持 CJK 断行
// 用法: node apply-cjk-wrap.mjs <上游仓库目录>
//
// 上游 wrap() 只在空格处断行，中文没有空格 → 一整段中文永不断行。
// 但它的断行机制是「把断点处的字符替换成 \n」：拉丁文正好借此吃掉空格，
// 直接让汉字也成为断点则会把这个汉字换成 \n —— 每折一行丢一个字。
// 所以这里分两种断点：
//   空格处  → 空格换成 \n（上游原行为，不变）
//   汉字处  → \n 插在该字之前，该字保留，并归入下一行
// soft 的语义是「换行后文本里的 \n 位置」，插入会让下标偏移，故一并重算。
import fs from 'node:fs';
import path from 'node:path';

const dir = process.argv[2];
if (!dir) { console.error('用法: node apply-cjk-wrap.mjs <上游仓库目录>'); process.exit(1); }
const p = path.join(dir, 'src/richtext.ts');
let t = fs.readFileSync(p, 'utf8');

if (t.includes('插入在该字之前')) { console.log('已打过补丁（含不丢字修法），跳过'); process.exit(0); }

// ---------- 1) 断点常量 ----------
const anchor = 'export function wrap(';
if (!t.includes(anchor)) { console.error('!! 未找到 wrap 定义'); process.exit(1); }
if (!t.includes('CJK_BREAK')) {
  t = t.replace(anchor, `// [cjk-patch] 可断行的中文字符（汉字、假名、全角标点）：中文文本没有空格，须逐字断行。
const CJK_BREAK = /[\\u2E80-\\u9FFF\\uAC00-\\uD7A3\\uF900-\\uFAFF\\uFE30-\\uFE4F\\uFF00-\\uFF60]/;
${anchor}`);
}

// ---------- 2) 断点扫描：CJK 字符处也算断点 ----------
{
  const old = `        if (text[i] !== " ") continue;`;
  const neu = `        // [cjk-patch] 中文没有空格：CJK 字符处也是断行点，否则一整段中文永不断行
        if (text[i] !== " " && !CJK_BREAK.test(text[i]) && !CJK_BREAK.test(text[i - 1])) continue;`;
  if (t.includes(old)) t = t.replace(old, neu);
  else if (!t.includes('CJK 字符处也是断行点')) { console.error('!! 未找到断行判断行'); process.exit(1); }
}

// ---------- 3) 断在汉字处时，该字归下一行（不被换行符吃掉） ----------
{
  const old = `      soft.push(brk);
      from = brk + 1;`;
  const neu = `      soft.push(brk);
      // [cjk-patch] 断在空格处：空格被换行替代，跳过它；断在汉字处：该字属于下一行，不能跳过。
      from = text[brk] === " " ? brk + 1 : brk;`;
  if (t.includes(old)) t = t.replace(old, neu);
  else if (!t.includes('该字属于下一行')) { console.error('!! 未找到断点推进行'); process.exit(1); }
}

// ---------- 4) 落盘断点：空格替换为换行，汉字前插入换行；soft 按新文本重算下标 ----------
{
  const old = `  const breaks = new Set(soft);
  let at = 0;
  return { runs: runs.map((r) => { const t = r.text.split("").map((ch, k) => (breaks.has(at + k) ? "\\n" : ch)).join(""); at += r.text.length; return { ...r, text: t }; }), soft };`;
  const neu = `  const breaks = new Set(soft);
  // [cjk-patch] 断点在空格处：空格换成换行；断点在汉字处：换行插入在该字之前，该字保留（否则每折一行丢一个字）。
  // soft 供调用方按换行后文本定位软换行，因此下标要在这里按新文本重算，不能用旧下标。
  const placed: number[] = [];
  let at = 0, out = 0;
  const wrapped = runs.map((r) => {
    let s = "";
    for (let k = 0; k < r.text.length; k++) {
      const ch = r.text[k];
      if (breaks.has(at + k)) {
        placed.push(out);
        s += "\\n";
        out++;
        if (ch !== " ") { s += ch; out++; }
      } else { s += ch; out++; }
    }
    at += r.text.length;
    return { ...r, text: s };
  });
  return { runs: wrapped, soft: placed };`;
  if (t.includes(old)) t = t.replace(old, neu);
  else if (!t.includes('换行插入在该字之前')) { console.error('!! 未找到断点落盘代码'); process.exit(1); }
}

fs.writeFileSync(p, t, 'utf8');
console.log('richtext.ts：wrap() 支持 CJK 断行（断在汉字处不丢字）');
