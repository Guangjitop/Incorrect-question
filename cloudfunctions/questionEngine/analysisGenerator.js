/**
 * analysisGenerator.js — 无 LLM 解析生成模块 v2
 *
 * v2 变更：
 * - 相似度阈值 0.3 → 0.82
 * - source 值: 'retrieved' / 'template'
 * - 模板格式: "本题考查{top1_tag}。关键信息有{evidence}。答案为{answer}。"
 * - 输出 similar_question_id 字段
 */

const templates = require('./dictionaries/analysis_templates.json');
const { tokenize } = require('./knowledgeTagger');

const SIMILARITY_THRESHOLD = 0.82;

/**
 * 计算余弦相似度
 */
function cosineSimilarity(tokensA, tokensB) {
  if (!tokensA.length || !tokensB.length) return 0;

  const freqA = {};
  const freqB = {};
  for (const t of tokensA) freqA[t] = (freqA[t] || 0) + 1;
  for (const t of tokensB) freqB[t] = (freqB[t] || 0) + 1;

  const allTerms = new Set([...Object.keys(freqA), ...Object.keys(freqB)]);

  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (const term of allTerms) {
    const a = freqA[term] || 0;
    const b = freqB[term] || 0;
    dotProduct += a * b;
    normA += a * a;
    normB += b * b;
  }

  if (normA === 0 || normB === 0) return 0;
  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * 在历史题库中检索最相似的题目
 * @param {string} questionText - 当前题目文本
 * @param {Array<Object>} historyQuestions - 历史题目列表
 * @param {number} [threshold=0.82] - v2 阈值
 * @returns {{ bestMatch: Object|null, similarity: number }}
 */
function findSimilarQuestion(questionText, historyQuestions, threshold = SIMILARITY_THRESHOLD) {
  if (!historyQuestions || historyQuestions.length === 0) {
    return { bestMatch: null, similarity: 0 };
  }

  const queryTokens = tokenize(questionText);
  if (queryTokens.length === 0) {
    return { bestMatch: null, similarity: 0 };
  }

  let bestMatch = null;
  let bestSimilarity = 0;

  for (const hist of historyQuestions) {
    const histText = hist.content
      || (hist.structuredData && hist.structuredData.stem)
      || (hist.structuredData && hist.structuredData.question)
      || '';
    if (!histText) continue;

    const histTokens = tokenize(histText);
    const sim = cosineSimilarity(queryTokens, histTokens);

    if (sim > bestSimilarity) {
      bestSimilarity = sim;
      bestMatch = hist;
    }
  }

  if (bestSimilarity < threshold) {
    return { bestMatch: null, similarity: bestSimilarity };
  }

  return { bestMatch, similarity: bestSimilarity };
}

/**
 * v2 模板生成
 * 模板格式: "本题考查{top1_tag}。关键信息有{evidence}。答案为{answer}。"
 */
function generateFromTemplate(structuredQuestion) {
  const { answer = '', knowledge_tags = [] } = structuredQuestion;

  // 提取 top1 tag
  const top1Tag = knowledge_tags.length > 0
    ? (typeof knowledge_tags[0] === 'string' ? knowledge_tags[0] : knowledge_tags[0].topic || knowledge_tags[0].tag || '相关知识点')
    : '相关知识点';

  // 提取 evidence
  const evidenceList = [];
  for (const tag of knowledge_tags) {
    if (tag && tag.evidence) {
      for (const ev of tag.evidence) {
        if (!evidenceList.includes(ev)) {
          evidenceList.push(ev);
        }
      }
    }
  }
  const evidenceStr = evidenceList.length > 0
    ? evidenceList.slice(0, 5).join('、')
    : '题目所给条件';

  if (answer) {
    return `本题考查${top1Tag}。关键信息有${evidenceStr}。答案为${answer}。`;
  } else {
    return `本题考查${top1Tag}。关键信息有${evidenceStr}。（建议人工补充答案和详细解析）`;
  }
}

/**
 * 主入口：v2 解析生成
 * @returns {{ text: string, source: 'retrieved'|'template', similar_question_id: string|null, similarity: number }}
 */
function generateAnalysisWithoutLlm(structuredQuestion, historyQuestions = []) {
  if (!structuredQuestion) {
    return {
      text: '（引擎未能生成解析，请人工补充。）',
      source: 'template',
      similar_question_id: null,
      similarity: 0,
    };
  }

  const { stem = '', question = '' } = structuredQuestion;
  const questionText = stem || question;

  // 策略1：相似题检索（阈值 0.82）
  if (historyQuestions.length > 0 && questionText) {
    const { bestMatch, similarity } = findSimilarQuestion(questionText, historyQuestions);

    if (bestMatch) {
      const matchAnalysis = bestMatch.analysis
        || (bestMatch.structuredData && bestMatch.structuredData.analysis)
        || '';

      if (matchAnalysis.trim()) {
        return {
          text: matchAnalysis.trim(),
          source: 'retrieved',
          similar_question_id: bestMatch._id || bestMatch.id || null,
          similarity: Math.round(similarity * 1000) / 1000,
        };
      }
    }
  }

  // 策略2：v2 模板生成
  const templateText = generateFromTemplate(structuredQuestion);
  return {
    text: templateText,
    source: 'template',
    similar_question_id: null,
    similarity: 0,
  };
}

module.exports = {
  generateAnalysisWithoutLlm,
  findSimilarQuestion,
  generateFromTemplate,
  cosineSimilarity,
  SIMILARITY_THRESHOLD,
};
