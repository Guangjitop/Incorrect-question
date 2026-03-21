import { cleanSpaces, standardizeOptions, normalizeText, parseStructuredData } from './formatEngine';

// Node环境下简易测试桩
function assertEqual(actual, expected, testName) {
  if (actual === expected) {
    console.log(`[PASS] ${testName}`);
  } else {
    console.error(`[FAIL] ${testName}\n  Expected: ${JSON.stringify(expected)}\n  Actual:   ${JSON.stringify(actual)}`);
  }
}

function runTests() {
  console.log('--- 开始测试 formatEngine ---');

  // 1. cleanSpaces 测试
  assertEqual(
    cleanSpaces('这是一个  测试\n\n\n连续空行'),
    '这是一个 测试\n连续空行',
    'cleanSpaces: 多余空格与空行合并'
  );

  // 2. standardizeOptions 测试
  assertEqual(
    standardizeOptions('A . 选项1 B 、选项2 C) 选项3 D。选项4'),
    '\nA. 选项1 \nB. 选项2 \nC. 选项3 \nD. 选项4',
    'standardizeOptions: 标准化错乱的 ABCD 前缀'
  );

  // 3. normalizeText 综合测试
  assertEqual(
    normalizeText('  A .   选项1   \n\n B 、选项2  '),
    'A. 选项1 \nB. 选项2',
    'normalizeText: 清理空格并格式化选项'
  );

  // 4. parseStructuredData 结构化拆解测试
  const mockOCRText = '已知 x=1，求 y。\n答案：y=2\n解析：因为x等于1，所以y等于2。';
  const struct = parseStructuredData(mockOCRText);
  assertEqual(struct.stem, '已知 x=1，求 y。', 'parseStructuredData: 题干提取');
  assertEqual(struct.answer, 'y=2', 'parseStructuredData: 答案提取');
  assertEqual(struct.analysis, '因为x等于1，所以y等于2。', 'parseStructuredData: 解析提取');

  console.log('--- 测试结束 ---');
}

runTests();
