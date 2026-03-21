/**
 * confidenceScorer.js — 置信度与复核标记计算模块 v2
 *
 * v2 加权评分模型：
 * | 维度                    | 权重 | 字段名                  |
 * |------------------------|------|-------------------------|
 * | 结构完整度              | 0.30 | structure_completeness  |
 * | 正则命中质量            | 0.20 | regex_hit_quality       |
 * | 标签匹配质量            | 0.25 | tag_match_quality       |
 * | 相似题可靠度            | 0.25 | similarity_reliability  |
 *
 * 总分 confidence = 0.30*s1 + 0.20*s2 + 0.25*s3 + 0.25*s4
 */

const WEIGHTS = {
  structure_completeness: 0.30,
  regex_hit_quality: 0.20,
  tag_match_quality: 0.25,
  similarity_reliability: 0.25,
};

const DEFAULT_THRESHOLD = 0.75;

/**
 * s1 - 结构完整度：直接使用 extractionResult.structure_completeness
 */
function calcStructureCompleteness(result) {
  // 优先使用 extractor 已计算的 structure_completeness
  if (typeof result.structure_completeness === 'number') {
    return result.structure_completeness;
  }

  // fallback: 手动计算
  let score = 0;
  const stem = result.stem || result.question || '';
  if (stem && stem.trim().length > 0) score += 0.4;
  if (result.answer && (typeof result.answer === 'string' ? result.answer.trim().length > 0 : true)) score += 0.3;
  if (result.analysis && (typeof result.analysis === 'string' ? result.analysis.trim().length > 0 : true)) score += 0.2;

  const qType = result.questionType || '';
  if (qType === 'single_choice' || qType === 'multiple_choice' || qType === 'choice') {
    const opts = result.options;
    const optCount = opts ? (Array.isArray(opts) ? opts.length : Object.keys(opts).length) : 0;
    if (optCount >= 2) score += 0.1;
  } else {
    score += 0.1;
  }

  return Math.min(score, 1.0);
}

/**
 * s2 - 正则命中质量：ruleHits / ruleAttempts
 */
function calcRegexHitQuality(result) {
  const hits = result.ruleHits || 0;
  const attempts = result.ruleAttempts || 1;
  return Math.min(hits / attempts, 1.0);
}

/**
 * s3 - 标签匹配质量：基于 top1 与 top3 分数分布 + 证据充分性
 */
function calcTagMatchQuality(knowledgeTags) {
  if (!knowledgeTags || knowledgeTags.length === 0) return 0;

  const top1Score = knowledgeTags[0].score || 0;

  // 分数分布: top1 占比高说明区分度好
  const totalScore = knowledgeTags.reduce((sum, t) => sum + (t.score || 0), 0);
  const distribution = totalScore > 0 ? top1Score / totalScore : 0;

  // 证据充分性: 平均证据数量
  const avgEvidence = knowledgeTags.reduce((sum, t) => {
    const evCount = (t.evidence && t.evidence.length) || 0;
    return sum + evCount;
  }, 0) / knowledgeTags.length;
  const evidenceFactor = Math.min(avgEvidence / 3, 1); // 3 条证据为满分

  // 综合：top1 分数 * 0.5 + 分布 * 0.25 + 证据 * 0.25
  const quality = 0.5 * Math.min(top1Score, 1) + 0.25 * distribution + 0.25 * evidenceFactor;

  return Math.round(Math.min(quality, 1.0) * 100) / 100;
}

/**
 * s4 - 相似题可靠度：检索相似度或模板可靠度
 */
function calcSimilarityReliability(analysisResult) {
  if (!analysisResult) return 0;

  if (analysisResult.source === 'retrieved') {
    // 检索到相似题，用相似度直接作为可靠度
    return Math.min(analysisResult.similarity || 0, 1.0);
  }

  if (analysisResult.source === 'template') {
    // 模板生成，给一个基础可靠度
    // 有答案时可靠度高一些
    const text = analysisResult.text || analysisResult.analysis || '';
    if (text.includes('建议人工补充')) return 0.2;
    return 0.4;
  }

  return 0;
}

/**
 * 主入口：v2 验证并评分
 * @param {Object} params
 * @param {Object} params.extractionResult - structuredExtractor 的输出
 * @param {Array} params.knowledgeTags - knowledgeTagger 的输出
 * @param {Object} params.analysisResult - analysisGenerator 的输出
 * @param {number} [params.threshold=0.75] - 复核阈值
 * @returns {{ confidence: number, review_required: boolean, scores: Object, review_reasons: string[] }}
 */
function validateAndScore({
  extractionResult = {},
  knowledgeTags = [],
  analysisResult = {},
  threshold = DEFAULT_THRESHOLD,
} = {}) {
  const scores = {
    structure_completeness: calcStructureCompleteness(extractionResult),
    regex_hit_quality: calcRegexHitQuality(extractionResult),
    tag_match_quality: calcTagMatchQuality(knowledgeTags),
    similarity_reliability: calcSimilarityReliability(analysisResult),
  };

  // 加权总分
  const confidence = Math.round((
    scores.structure_completeness * WEIGHTS.structure_completeness +
    scores.regex_hit_quality * WEIGHTS.regex_hit_quality +
    scores.tag_match_quality * WEIGHTS.tag_match_quality +
    scores.similarity_reliability * WEIGHTS.similarity_reliability
  ) * 100) / 100;

  // 复核原因
  const review_reasons = [];
  if (scores.structure_completeness < 0.5) review_reasons.push('结构不完整（缺少题干或答案）');
  if (scores.regex_hit_quality < 0.3) review_reasons.push('正则命中率低');
  if (scores.tag_match_quality === 0) review_reasons.push('未匹配到知识点标签');

  const stem = extractionResult.stem || extractionResult.question || '';
  if (!stem || stem.trim().length < 5) {
    review_reasons.push('题干过短或为空');
  }

  const review_required = confidence < threshold || review_reasons.length > 0;

  return {
    confidence,
    review_required,
    scores,
    review_reasons,
  };
}

module.exports = {
  validateAndScore,
  calcStructureCompleteness,
  calcRegexHitQuality,
  calcTagMatchQuality,
  calcSimilarityReliability,
  WEIGHTS,
  DEFAULT_THRESHOLD,
};
