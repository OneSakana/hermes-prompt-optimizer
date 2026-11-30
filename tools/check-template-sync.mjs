// 校验 desktop/plugin.js 内联元提示词与 prompts/*.md 逐字一致
import { readFileSync } from 'fs';
const src = readFileSync('desktop/plugin.js', 'utf8');
const files = {
  'prompts/optimize-minimal.md': 'OPTIMIZE_MINIMAL',
  'prompts/optimize-full.md': 'OPTIMIZE_FULL',
  'prompts/iterate.md': 'ITERATE',
};
let ok = true;
for (const [file, name] of Object.entries(files)) {
  const disk = readFileSync(file, 'utf8').replace(/\n$/, '');
  const m = src.match(new RegExp('const ' + name + ' = `([\\s\\S]*?)`;'));
  if (!m) { console.log(name + ': NOT FOUND'); ok = false; continue; }
  const same = m[1] === disk;
  console.log(file + ' <-> ' + name + ': ' + (same ? 'IDENTICAL' : 'DIFF'));
  if (!same) {
    console.log('  disk len=' + disk.length + ' inline len=' + m[1].length);
    ok = false;
  }
}
process.exit(ok ? 0 : 1);
