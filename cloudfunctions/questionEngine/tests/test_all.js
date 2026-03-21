/**
 * questionEngine v2 测试套件
 *
 * 运行方式：
 *   cd d:/GJl/tool/1/job/Incorrect-question/cloudfunctions/questionEngine
 *   node tests/test_all.js
 */

// ==================== 测试基础设施 ====================
let passed = 0;
let failed = 0;
const failures = [];

function assert(condition, testName) {
  if (condition) {
    passed++;
    console.log(`  ✅ ${testName}`);
  } else {
    failed++;
    failures.push(testName);
    console.error(`  ❌ ${testName}`);
  }
}

function assertEqual(actual, expected, testName) {
  const eq = JSON.stringify(actual) === JSON.stringify(expected);
  if (!eq) {
    console.error(`     Expected: ${JSON.stringify(expected)}`);
    console.error(`     Actual:   ${JSON.stringify(actual)}`);
  }
  assert(eq, testName);
}

function assertIncludes(str, substr, testName) {
  assert(typeof str === 'string' && str.includes(substr), testName);
}

function assertInRange(v, min, max, testName) {
  assert(typeof v === 'number' && v >= min && v <= max, `${testName} (${v} in [${min}, ${max}])`);
}

function section(name) {
  console.log(`\n━━━ ${name} ━━━`);
}

// ==================== 模块加载 ====================
const {
  preprocessText,
  removeInvisibleChars,
  normalizeFullHalfWidth,
  normalizeOptionLabels,
} = require('../textPreprocessor');

const {
  extractStructured,
  parseQuestionFromOcr,
} = require('../structuredExtractor');

const {
  matchKnowledgeTags,
  tokenize,
  calcTopicScore,
  bm25PrescoreCandidates,
  mapSubjectType,
} = require('../knowledgeTagger');

const {
  generateAnalysisWithoutLlm,
  findSimilarQuestion,
  SIMILARITY_THRESHOLD,
} = require('../analysisGenerator');

const {
  validateAndScore,
  calcStructureCompleteness,
  calcRegexHitQuality,
  calcTagMatchQuality,
  calcSimilarityReliability,
  WEIGHTS,
} = require('../confidenceScorer');

// ==================== 1. textPreprocessor ====================
section('textPreprocessor v2');

(() => {
  const input = '\uFEFF测试\u200B文本\u200D内容';
  const result = removeInvisibleChars(input);
  assertEqual(result, '测试文本内容', '清除 BOM/零宽字符');
})();

(() => {
  const input = '０１２ＡＢＣ（）＝';
  const result = normalizeFullHalfWidth(input);
  assertEqual(result, '012ABC()=', '全半角统一');
})();

(() => {
  const input = 'A） 选项1\nB、 选项2\nh) 选项8';
  const result = normalizeOptionLabels(input);
  assertIncludes(result, 'A. 选项1', '选项编号统一 A）→A.');
  assertIncludes(result, 'B. 选项2', '选项编号统一 B、→B.');
  assertIncludes(result, 'H. 选项8', '选项编号统一 h)→H.');
})();

(() => {
  const input = '\uFEFF己知 x=1O，求鰔';
  const { cleanedText, clean_actions } = preprocessText(input);
  assertIncludes(cleanedText, '已知', '预处理修正错字');
  assertIncludes(cleanedText, '10', '预处理修正数字形近字');
  assert(Array.isArray(clean_actions), 'clean_actions 为数组');
  assert(clean_actions.some(a => a.includes('→')), 'clean_actions 包含可读明细（原词→新词）');
})();

(() => {
  const { cleanedText, clean_actions } = preprocessText('');
  assertEqual(cleanedText, '', '空输入 cleanedText 为空');
  assertEqual(clean_actions.length, 0, '空输入 clean_actions 为空');
})();

// ==================== 2. structuredExtractor ====================
section('structuredExtractor v2');

(() => {
  const text = [
    '下列说法正确的是：',
    'A. 选项A',
    'B. 选项B',
    'C. 选项C',
    'D. 选项D',
    'E. 选项E',
    'F. 选项F',
    'G. 选项G',
    'H. 选项H',
    '答案：A',
    '解析：示例解析',
  ].join('\n');

  const result = extractStructured(text);
  assertEqual(result.questionType, 'single_choice', '题型=single_choice');
  assert(result.stem.includes('下列说法正确'), '使用 stem 字段');
  assert(result.options && typeof result.options === 'object', 'options 为对象');
  assertEqual(Object.keys(result.options).length, 8, '支持 A-H 8 个选项');
  assertEqual(result.options.H, '选项H', 'H 选项成功提取');
})();

(() => {
  const text = [
    '哪些说法正确？',
    'A. 甲',
    'B. 乙',
    'C. 丙',
    'D. 丁',
    '答案：A,B',
    '解析：多选题示例',
  ].join('\n');

  const result = extractStructured(text);
  assertEqual(result.questionType, 'multiple_choice', '答案 A,B 自动识别 multiple_choice');
})();

(() => {
  const text = '求解方程 x²-5x+6=0';
  const result = extractStructured(text);
  assert(Array.isArray(result.parse_warnings), 'parse_warnings 为数组');
  assert(result.parse_warnings.some(w => w.includes('答案字段缺失')), '缺失答案会记录 parse_warnings');
  assert(result.parse_warnings.some(w => w.includes('解析字段缺失')), '缺失解析会记录 parse_warnings');
  assertInRange(result.structure_completeness, 0, 1, 'structure_completeness 在 0~1');
})();

(() => {
  const result = parseQuestionFromOcr('计算 1+1\n答案：2');
  assert(typeof result.stem === 'string', 'parseQuestionFromOcr 输出 stem');
  assertEqual(result.answer, '2', 'parseQuestionFromOcr 输出 answer');
})();

// ==================== 3. knowledgeTagger ====================
section('knowledgeTagger v2');

(() => {
  assertEqual(mapSubjectType('历史'), 'history', '历史映射正确');
  assertEqual(mapSubjectType('地理'), 'geography', '地理映射正确');
  assertEqual(mapSubjectType('政治'), 'politics', '政治映射正确');
})();

(() => {
  const entry = {
    keywords: ['一元二次方程'],
    synonyms: ['二次方程'],
    patterns: ['x²'],
  };
  const result = calcTopicScore('求解一元二次方程 x²-5x+6=0', tokenize('求解一元二次方程 x²-5x+6=0'), entry);
  assertInRange(result.score, 0.9, 1, '三段评分：全命中高分');
  assert(result.evidence.length >= 2, '三段评分：evidence 有命中证据');
})();

(() => {
  const entry = {
    keywords: ['方程'],
    synonyms: ['函数'],
    patterns: ['勾股定理'],
  };
  const result = calcTopicScore('解方程', tokenize('解方程'), entry);
  assertEqual(result.score, 0.5, '三段评分：仅关键词命中 = 0.5');
})();

(() => {
  const tags = matchKnowledgeTags('秦始皇统一六国并推行郡县制，强化中央集权。', 'history', undefined, 3);
  assert(tags.length > 0, '历史学科可匹配标签');
  assert(tags[0].topic && typeof tags[0].topic === 'string', '标签输出 topic 字段');
  assert(typeof tags[0].score === 'number', '标签输出 score 字段');
  assert(Array.isArray(tags[0].evidence), '标签输出 evidence 字段');
})();

(() => {
  const candidates = [
    { knowledgePoint: '一元二次方程', chapter: '数与代数', keywords: ['一元二次方程', '求根公式'], synonyms: ['二次方程'], patterns: [] },
    { knowledgePoint: '光合作用', chapter: '生物', keywords: ['光合作用'], synonyms: ['光能合成'], patterns: [] },
  ];
  const ranked = bm25PrescoreCandidates(tokenize('求解一元二次方程并用求根公式'), candidates);
  assertEqual(ranked.length, 2, 'BM25 预筛返回全部候选分数');
  assert(ranked[0].bm25 >= ranked[1].bm25 || ranked[1].bm25 >= ranked[0].bm25, 'BM25 分数字段可用');
})();

// ==================== 4. analysisGenerator ====================
section('analysisGenerator v2');

(() => {
  assertEqual(SIMILARITY_THRESHOLD, 0.82, '相似题阈值为 0.82');
})();

(() => {
  const history = [
    { _id: 'q1', content: '求解一元二次方程 x²-5x+6=0', analysis: '可用因式分解法' },
  ];
  const r1 = findSimilarQuestion('求解一元二次方程 x²-5x+6=0', history, 0.82);
  assert(r1.bestMatch !== null, '阈值=0.82 时可命中高相似题');

  const r2 = findSimilarQuestion('求解一元二次方程 x²-5x+6=0', history, 1.01);
  assertEqual(r2.bestMatch, null, '阈值高于 1 时不命中（边界覆盖）');
})();

(() => {
  const history = [
    { _id: 'q2', content: '求解一元二次方程 x²-5x+6=0', analysis: '可用因式分解法' },
  ];

  const retrieved = generateAnalysisWithoutLlm({
    stem: '求解一元二次方程 x²-5x+6=0',
    answer: 'A',
    knowledge_tags: [{ topic: '一元二次方程', score: 0.9, evidence: ['关键词命中:一元二次方程'] }],
  }, history);

  assertEqual(retrieved.source, 'retrieved', '检索命中时 source=retrieved');
  assertEqual(retrieved.similar_question_id, 'q2', '检索命中时输出 similar_question_id');

  const templated = generateAnalysisWithoutLlm({
    stem: '某开放题',
    answer: '略',
    knowledge_tags: [{ topic: '函数', score: 0.8, evidence: ['关键词命中:函数'] }],
  }, []);

  assertEqual(templated.source, 'template', '未命中时 source=template');
  assertIncludes(templated.text, '本题考查', '模板文本符合 v2 格式');
})();

// ==================== 5. confidenceScorer ====================
section('confidenceScorer v2');

(() => {
  const totalWeight = WEIGHTS.structure_completeness + WEIGHTS.regex_hit_quality + WEIGHTS.tag_match_quality + WEIGHTS.similarity_reliability;
  assertEqual(totalWeight, 1, '权重和为 1');
})();

(() => {
  const extraction = {
    questionType: 'single_choice',
    stem: '下列说法正确的是？',
    options: { A: '甲', B: '乙', C: '丙', D: '丁' },
    answer: 'A',
    analysis: '示例解析',
    ruleHits: 6,
    ruleAttempts: 8,
    structure_completeness: 1,
  };

  const tags = [
    { topic: '一元二次方程', score: 0.9, evidence: ['关键词命中:一元二次方程', '模式命中:x²'] },
    { topic: '函数', score: 0.2, evidence: ['关键词命中:函数'] },
  ];

  const analysis = { source: 'retrieved', similarity: 0.88, text: '可用因式分解法' };
  const scored = validateAndScore({ extractionResult: extraction, knowledgeTags: tags, analysisResult: analysis, threshold: 0.75 });

  assert(typeof scored.review_required === 'boolean', 'review_required 为布尔');
  assertInRange(scored.scores.structure_completeness, 0, 1, 's1 范围正确');
  assertInRange(scored.scores.regex_hit_quality, 0, 1, 's2 范围正确');
  assertInRange(scored.scores.tag_match_quality, 0, 1, 's3 范围正确');
  assertInRange(scored.scores.similarity_reliability, 0, 1, 's4 范围正确');

  const expected = Math.round((
    scored.scores.structure_completeness * WEIGHTS.structure_completeness +
    scored.scores.regex_hit_quality * WEIGHTS.regex_hit_quality +
    scored.scores.tag_match_quality * WEIGHTS.tag_match_quality +
    scored.scores.similarity_reliability * WEIGHTS.similarity_reliability
  ) * 100) / 100;
  assertEqual(scored.confidence, expected, '总分权重符合 v2 公式');
})();

(() => {
  const rich = calcTagMatchQuality([
    { score: 0.9, evidence: ['a', 'b', 'c'] },
    { score: 0.4, evidence: ['d'] },
    { score: 0.1, evidence: [] },
  ]);
  const poor = calcTagMatchQuality([{ score: 0.3, evidence: [] }]);
  assert(rich > poor, 'tag_match_quality 受 top1/top3 分布与证据影响');
})();

(() => {
  const s1 = calcStructureCompleteness({ stem: '题干', answer: '答案', analysis: '解析', questionType: 'qa' });
  const s2 = calcRegexHitQuality({ ruleHits: 2, ruleAttempts: 4 });
  const s3 = calcSimilarityReliability({ source: 'template', text: '本题考查函数。关键信息有关键词命中:函数。答案为A。' });
  assertInRange(s1, 0, 1, 'calcStructureCompleteness 可用');
  assertEqual(s2, 0.5, 'calcRegexHitQuality 可用');
  assertInRange(s3, 0, 1, 'calcSimilarityReliability 可用');
})();

// ==================== 6. v2 输出格式断言（集成） ====================
section('v2 输出格式断言');

(() => {
  const rawText = [
    '已知一元二次方程 x²-5x+6=0，求其根。',
    'A. x=2或3',
    'B. x=1或6',
    'C. x=-2或-3',
    'D. x=0或5',
    '答案：A',
    '解析：因式分解 (x-2)(x-3)=0',
  ].join('\n');

  const subject = 'math';
  const { cleanedText, clean_actions } = preprocessText(rawText);
  const extraction = extractStructured(cleanedText);
  const stemForTag = extraction.stem + (extraction.options ? ('\n' + Object.values(extraction.options).join('\n')) : '');
  const tags = matchKnowledgeTags(stemForTag, subject, undefined, 3);
  const analysisResult = generateAnalysisWithoutLlm({ ...extraction, knowledge_tags: tags }, []);
  const scoring = validateAndScore({ extractionResult: extraction, knowledgeTags: tags, analysisResult, threshold: 0.75 });

  const v2 = {
    subject,
    cleaned_text: cleanedText,
    clean_actions,
    question_type: extraction.questionType,
    structure: {
      stem: extraction.stem || null,
      options: extraction.options || null,
      answer: extraction.answer || null,
      analysis: extraction.analysis || analysisResult.text || null,
      parse_warnings: extraction.parse_warnings || [],
    },
    tags,
    explanation: {
      source: extraction.analysis ? 'retrieved' : analysisResult.source,
      similar_question_id: analysisResult.similar_question_id || null,
      text: extraction.analysis || analysisResult.text || null,
    },
    scores: {
      structure_completeness: scoring.scores.structure_completeness,
      regex_hit_quality: scoring.scores.regex_hit_quality,
      tag_match_quality: scoring.scores.tag_match_quality,
      similarity_reliability: scoring.scores.similarity_reliability,
      confidence: scoring.confidence,
    },
    review_required: scoring.review_required,
  };

  // v2 schema 关键断言
  assert(['single_choice', 'multiple_choice', 'fill_blank', 'qa', 'unknown'].includes(v2.question_type), 'question_type 枚举符合 v2');
  assert(typeof v2.structure.stem === 'string', 'structure.stem 存在');
  assert(v2.structure.options === null || typeof v2.structure.options === 'object', 'structure.options 为对象或 null');
  assert(Array.isArray(v2.clean_actions), 'clean_actions 为 string[]');
  assert(v2.clean_actions.every(x => typeof x === 'string'), 'clean_actions 元素类型为 string');
  assert(Array.isArray(v2.structure.parse_warnings), 'parse_warnings 为数组');
  assertInRange(v2.scores.structure_completeness, 0, 1, 'structure_completeness 在 0~1');
  assertInRange(v2.scores.regex_hit_quality, 0, 1, 'regex_hit_quality 在 0~1');
  assertInRange(v2.scores.tag_match_quality, 0, 1, 'tag_match_quality 在 0~1');
  assertInRange(v2.scores.similarity_reliability, 0, 1, 'similarity_reliability 在 0~1');
  assertInRange(v2.scores.confidence, 0, 1, 'confidence 在 0~1');
  assert(typeof v2.review_required === 'boolean', 'review_required 类型正确');
})();

// ==================== 汇总 ====================
section('测试结果汇总');

console.log(`\n总计: ${passed + failed} 个测试`);
console.log(`通过: ${passed}`);
console.log(`失败: ${failed}`);

if (failures.length > 0) {
  console.log('\n失败列表:');
  failures.forEach((f) => console.log(`  - ${f}`));
}

const rate = passed / (passed + failed) * 100;
console.log(`\n通过率: ${rate.toFixed(1)}%`);

if (rate >= 95) {
  console.log('通过率 >= 95%，满足验收标准。');
} else {
  console.log('通过率 < 95%，需要继续排查。');
}

process.exit(failed > 0 ? 1 : 0);
