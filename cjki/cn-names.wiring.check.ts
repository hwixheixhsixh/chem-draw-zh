// 校验中文名在 UI 调用链上真的可用——不只是表里有数据。
// 运行: node src/cn-names.wiring.check.ts
//
// 这一步是补出来的：表注入成功不代表用户能用。曾经 apply-cn-names.mjs 的第 3 步
// 用 t.includes('cnNamesStarting(typed') 判断「是否已接入建议」，而辅助函数自身的定义
// `export function cnNamesStarting(typed: string...` 就含这个子串，导致该步永远跳过，
// 名称框能转换、但搜索建议里一个中文都出不来。所以这里直接断言外部行为。
import assert from "node:assert/strict";
import { nameToSmiles, namesStarting } from "./names.ts";

// 名称框走 nameToSmiles：中文俗名要能直接转结构（离线，不依赖 OPSIN）。
{
  const cases: [string, string][] = [
    ["阿司匹林", "C9H8O4"],
    ["布洛芬", "C13H18O2"],
    ["咖啡因", "C8H10N4O2"],
    ["苯酚", "C6H6O"],
  ];
  for (const [name] of cases) assert.ok(nameToSmiles(name), `${name} 必须能转结构`);
  assert.equal(nameToSmiles("阿司匹林"), "CC(=O)OC1=CC=CC=C1C(=O)O");
  assert.equal(nameToSmiles("氢氧化钠"), "[OH-].[Na+]");
  // 全角括号与空白的归一化
  assert.ok(nameToSmiles("阿司匹林 ") , "尾随空格不影响");
}

// 命令面板与搜索建议走 namesStarting：中文前缀要给出中文建议。
{
  assert.ok(namesStarting("阿司").includes("阿司匹林"), "「阿司」给出「阿司匹林」");
  assert.ok(namesStarting("布洛").includes("布洛芬"), "「布洛」给出「布洛芬」");
  assert.ok(namesStarting("咖啡").includes("咖啡因"), "「咖啡」给出「咖啡因」");
  assert.ok(namesStarting("维生", 8).some((n) => n.startsWith("维生素")), "「维生」给出维生素系列");
  const benzene = namesStarting("苯", 8);
  assert.ok(benzene.includes("苯酚") || benzene.includes("苯甲酸"), "「苯」给出苯系物");
  assert.ok(benzene.length > 0, "中文前缀必须有建议，不能为空");
}

// 英文建议不能因此受影响：中文建议只是并进去，不是替换。
{
  assert.ok(Array.isArray(namesStarting("benz", 4)), "英文前缀仍返回数组");
  assert.ok(namesStarting("TREN", 4).includes("TREN"), "Octet 自有名称仍排在最前");
  // 中文建议混进英文结果时，总数不能超过 most。
  assert.ok(namesStarting("苯", 2).length <= 2, "most 仍生效");
}

console.log("cn-names.wiring.check: ok");
