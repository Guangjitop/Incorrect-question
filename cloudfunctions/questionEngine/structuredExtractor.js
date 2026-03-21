/**
 * structuredExtractor.js — 正则+状态机结构化抽取模块 v2
 *
 * 支持题型：单选题、多选题、填空题、判断题、简答/解答题
 * 
 * v2 变更：
 * - 选项正则 A-H
 * - 题型枚举: single_choice / multiple_choice / fill_blank / qa / unknown
 * - 输出 stem（替代 question）、options 改为对象 {A:"...", B:"..."}
 * - 新增 parse_warnings / structure_completeness
 * - 多选答案自动检测 multiple_choice
 */

// ==================== 正则模式库 ====================
const PATTERNS = {
  // 选项头匹配：A. A、A) A） 等（扩展到 H）
  optionHead: /^[A-H]\s*[.、)）．]\s*/i,
  optionLine: /^([A-H])\s*[.、)）．]\s*([\s\S]*?)$/i,

  // 答案段标记
  answerMark: /^(【(参考)?答案?】|(?:参考)?答案)\s*[：:]?\s*/i,
  answerMarkInline: /(【(参考)?答案?】|(?:参考)?答案)\s*[：:]?\s*/i,

  // 解析段标记
  analysisMark: /^【?(解析|解答|分析|解题思路|详解|考点分析)\s*】?\s*[：:]?\s*/i,
  analysisMarkInline: /【?(解析|解答|分析|解题思路|详解|考点分析)\s*】?\s*[：:]?\s*/i,

  // 填空标记
  blankSlot: /[_]{2,}|（\s*）|\(\s*\)/g,

  // 判断题答案标记
  judgeAnswer: /^[√×✓✗对错TF]$|^正确$|^错误$|^对$|^错$/i,
  judgeKeywords: /判断[题对错]|[√×✓✗]|对\s*[还或]\s*错|正确\s*[还或]\s*错误/,

  // 题号前缀
  questionNumber: /^[\d一二三四五六七八九十]+\s*[.、．]\s*/,

  // 多选答案检测：多个字母连写或逗号分隔
  multipleAnswer: /^[A-H]{2,}$|^[A-H](?:[,，\s]+[A-H])+$/i,
};

// ==================== 状态枚举 ====================
const STATE = {
  STEM: 'STEM',
  OPTIONS: 'OPTIONS',
  ANSWER: 'ANSWER',
  ANALYSIS: 'ANALYSIS',
  DONE: 'DONE',
};

/**
 * 检测题型（v2 枚举）
 * @param {string} text
 * @returns {'single_choice'|'multiple_choice'|'fill_blank'|'qa'|'unknown'}
 */
function detectQuestionType(text) {
  if (!text) return 'unknown';

  const lines = text.split('\n');
  let optionCount = 0;
  for (const line of lines) {
    if (PATTERNS.optionHead.test(line.trim())) {
      optionCount++;
    }
  }
  // 有 >= 2 个选项 → 选择题（具体单选/多选由答案决定）
  if (optionCount >= 2) return 'single_choice';

  // 有填空标记
  const blanks = text.match(PATTERNS.blankSlot);
  if (blanks && blanks.length > 0) return 'fill_blank';

  // 含判断关键词
  if (PATTERNS.judgeKeywords.test(text)) return 'qa'; // 判断题归入 qa

  return 'qa';
}

/**
 * 移除题号前缀
 */
function stripQuestionNumber(text) {
  return text.replace(PATTERNS.questionNumber, '').trim();
}

/**
 * 核心：状态机抽取 v2
 */
function extractStructured(text) {
  if (!text || typeof text !== 'string') {
    return {
      questionType: 'unknown',
      stem: '',
      options: null,
      answer: null,
      analysis: null,
      blankCount: 0,
      ruleHits: 0,
      ruleAttempts: 0,
      parse_warnings: ['输入文本为空'],
      structure_completeness: 0,
    };
  }

  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  let questionType = detectQuestionType(text);

  let state = STATE.STEM;
  const stemLines = [];
  const optionEntries = []; // [{ key: 'A', value: '...' }, ...]
  const answerLines = [];
  const analysisLines = [];
  const parse_warnings = [];

  let ruleHits = 0;
  let ruleAttempts = 0;

  let currentOptionKey = null;
  let currentOptionValue = null;

  const flushOption = () => {
    if (currentOptionKey && currentOptionValue !== null) {
      optionEntries.push({ key: currentOptionKey, value: currentOptionValue.trim() });
    }
    currentOptionKey = null;
    currentOptionValue = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // 检查是否为答案段开始
    ruleAttempts++;
    if (PATTERNS.answerMark.test(line)) {
      ruleHits++;
      state = STATE.ANSWER;
      const content = line.replace(PATTERNS.answerMarkInline, '').trim();
      if (content) answerLines.push(content);
      flushOption();
      continue;
    }

    // 检查是否为解析段开始
    ruleAttempts++;
    if (PATTERNS.analysisMark.test(line)) {
      ruleHits++;
      state = STATE.ANALYSIS;
      const content = line.replace(PATTERNS.analysisMarkInline, '').trim();
      if (content) analysisLines.push(content);
      flushOption();
      continue;
    }

    // 根据当前状态处理
    switch (state) {
      case STATE.STEM: {
        ruleAttempts++;
        const optMatch = line.match(PATTERNS.optionLine);
        if (optMatch && (questionType === 'single_choice' || questionType === 'multiple_choice')) {
          ruleHits++;
          state = STATE.OPTIONS;
          flushOption();
          currentOptionKey = optMatch[1].toUpperCase();
          currentOptionValue = optMatch[2].trim();
        } else {
          stemLines.push(line);
        }
        break;
      }

      case STATE.OPTIONS: {
        ruleAttempts++;
        const optMatch = line.match(PATTERNS.optionLine);
        if (optMatch) {
          ruleHits++;
          flushOption();
          currentOptionKey = optMatch[1].toUpperCase();
          currentOptionValue = optMatch[2].trim();
        } else {
          if (currentOptionKey) {
            currentOptionValue += ' ' + line;
          } else {
            stemLines.push(line);
          }
        }
        break;
      }

      case STATE.ANSWER:
        answerLines.push(line);
        break;

      case STATE.ANALYSIS:
        analysisLines.push(line);
        break;
    }
  }

  flushOption();

  // 构造题干
  let stem = stemLines.join('\n');
  stem = stripQuestionNumber(stem);

  // 构造 options 对象
  let options = null;
  if (optionEntries.length > 0) {
    options = {};
    for (const opt of optionEntries) {
      options[opt.key] = opt.value;
    }
  }

  // 答案
  let answer = answerLines.join('\n').trim() || null;

  // 多选检测：根据答案判断
  if (answer && questionType === 'single_choice' && PATTERNS.multipleAnswer.test(answer.replace(/[,，\s]/g, ''))) {
    // 清理答案格式
    const cleaned = answer.replace(/[,，\s]/g, '');
    if (cleaned.length >= 2) {
      questionType = 'multiple_choice';
      answer = cleaned.split('').join('');
    }
  }

  // 判断题特殊处理
  if (questionType === 'qa' && !answer && stemLines.length > 0) {
    const lastStemLine = stemLines[stemLines.length - 1] || '';
    if (PATTERNS.judgeAnswer.test(lastStemLine.trim())) {
      answer = lastStemLine.trim();
      stemLines.pop();
      stem = stemLines.join('\n');
      stem = stripQuestionNumber(stem);
      ruleHits++;
    }
    ruleAttempts++;
  }

  // 解析
  const analysis = analysisLines.join('\n').trim() || null;

  // 填空题统计
  let blankCount = 0;
  if (questionType === 'fill_blank') {
    const blanks = stem.match(PATTERNS.blankSlot);
    blankCount = blanks ? blanks.length : 0;
  }

  // parse_warnings
  if (!stem || stem.trim().length < 2) {
    parse_warnings.push('题干缺失或过短');
  }
  if (!answer) {
    parse_warnings.push('答案字段缺失');
  }
  if (!analysis) {
    parse_warnings.push('解析字段缺失');
  }
  if ((questionType === 'single_choice' || questionType === 'multiple_choice') && (!options || Object.keys(options).length < 2)) {
    parse_warnings.push('选择题选项不足（少于2个）');
  }

  // structure_completeness
  let completeness = 0;
  const weights = { stem: 0.3, answer: 0.3, analysis: 0.2, options: 0.2 };
  if (stem && stem.trim().length >= 2) completeness += weights.stem;
  if (answer) completeness += weights.answer;
  if (analysis) completeness += weights.analysis;
  if (questionType === 'single_choice' || questionType === 'multiple_choice') {
    if (options && Object.keys(options).length >= 2) completeness += weights.options;
  } else {
    completeness += weights.options; // 非选择题不需要选项，直接给满
  }
  completeness = Math.round(completeness * 100) / 100;

  return {
    questionType,
    stem,
    options,
    answer,
    analysis,
    blankCount,
    ruleHits,
    ruleAttempts: Math.max(ruleAttempts, 1),
    parse_warnings,
    structure_completeness: completeness,
  };
}

/**
 * 便捷入口
 */
function parseQuestionFromOcr(text) {
  return extractStructured(text);
}

function extractAnswerAndAnalysis(text) {
  const result = extractStructured(text);
  return {
    answer: result.answer,
    analysis: result.analysis,
  };
}

module.exports = {
  detectQuestionType,
  extractStructured,
  parseQuestionFromOcr,
  extractAnswerAndAnalysis,
  PATTERNS,
  stripQuestionNumber,
};
