/**
 * knowledgeTagger.js — 知识点标签匹配引擎 v2
 *
 * v2 变更：
 * - 使用三段评分公式：topic_score = 0.5*exact + 0.3*synonym + 0.2*pattern
 * - 输出 {topic, score, evidence: string[]}
 * - 支持外部传入 knowledge_dict（可选）
 * - 新增历史/地理/政治科目映射
 * - 命中词去重计分
 */

const knowledgeTree = require('./dictionaries/knowledge_tree.json');
const synonymsData = require('./dictionaries/synonyms.json');
const BM25_K1 = 1.5;
const BM25_B = 0.75;

// ==================== 停用词表 ====================
const STOP_WORDS = new Set([
  '的', '了', '在', '是', '我', '有', '和', '就', '不', '人', '都',
  '一', '一个', '上', '也', '很', '到', '说', '要', '去', '你', '会',
  '着', '没有', '看', '好', '自己', '这', '他', '她', '它', '们',
  '那', '些', '什么', '怎么', '如何', '为什么', '多少', '几',
  '把', '被', '从', '对', '于', '与', '而', '且', '或', '但',
  '如果', '那么', '因为', '所以', '虽然', '但是', '可以', '可能',
  '已经', '正在', '将', '会', '能', '应该', '必须',
  '个', '只', '次', '件', '种', '条',
  '求', '设', '已知', '则', '若', '当', '令',
  'the', 'a', 'an', 'is', 'are', 'was', 'were', 'be',
  'to', 'of', 'in', 'for', 'on', 'with', 'at', 'by',
  'and', 'or', 'but', 'not', 'that', 'this', 'it',
]);

// ==================== 同义词索引构建 ====================
let synonymIndex = null;

function buildSynonymIndex() {
  if (synonymIndex) return synonymIndex;
  synonymIndex = {};
  const groups = synonymsData.groups || [];
  for (const group of groups) {
    for (const word of group) {
      synonymIndex[word] = group.filter(w => w !== word);
    }
  }
  return synonymIndex;
}

/**
 * 简易中文分词
 */
function tokenize(text) {
  if (!text) return [];

  const tokens = text
    .replace(/[，。；：！？、,.:;!?\s\n\r\t（）()\[\]【】{}""''「」《》<>/\\|@#$%^&*+=~`]/g, ' ')
    .split(/\s+/)
    .filter(t => t.length > 0 && !STOP_WORDS.has(t));

  const result = [...tokens];
  for (const token of tokens) {
    if (token.length >= 4) {
      for (let i = 0; i <= token.length - 2; i++) {
        const bi = token.slice(i, i + 2);
        if (!STOP_WORDS.has(bi)) {
          result.push(bi);
        }
      }
    }
  }

  return result;
}

/**
 * 同义词扩展
 */
function expandWithSynonyms(tokens) {
  const idx = buildSynonymIndex();
  const expanded = new Set(tokens);
  for (const token of tokens) {
    const syns = idx[token];
    if (syns) {
      for (const s of syns) {
        expanded.add(s);
      }
    }
  }
  return Array.from(expanded);
}

/**
 * 将知识点 entry 转成 BM25 文档词袋（用于预筛）
 */
function entryToTerms(entry) {
  const terms = [];
  const pushSafe = (value) => {
    if (typeof value !== 'string') return;
    const v = value.trim();
    if (v) terms.push(v);
  };

  pushSafe(entry.knowledgePoint);
  pushSafe(entry.chapter);
  (entry.keywords || []).forEach(pushSafe);
  (entry.synonyms || []).forEach(pushSafe);

  // patterns 只做轻量降噪，不参与复杂正则分词
  (entry.patterns || []).forEach((pat) => {
    if (typeof pat !== 'string') return;
    const plain = pat.replace(/[.*+?^${}()|[\]\\]/g, ' ').trim();
    if (plain) {
      plain.split(/\s+/).forEach(pushSafe);
    }
  });

  return terms;
}

/**
 * BM25 预筛：只用于候选排序/截断，不改变最终 v2 评分公式
 */
function bm25PrescoreCandidates(queryTokens, candidates) {
  if (!Array.isArray(candidates) || candidates.length === 0) return [];
  const queryTerms = Array.from(new Set((queryTokens || []).filter(Boolean)));
  if (queryTerms.length === 0) {
    return candidates.map(entry => ({ entry, bm25: 0 }));
  }

  const docs = candidates.map(entryToTerms);
  const docLengths = docs.map(d => Math.max(d.length, 1));
  const avgdl = docLengths.reduce((a, b) => a + b, 0) / docLengths.length;

  const df = {};
  for (const term of queryTerms) {
    let count = 0;
    for (const doc of docs) {
      if (doc.includes(term)) count++;
    }
    df[term] = count;
  }

  const N = docs.length;
  return candidates.map((entry, idx) => {
    const doc = docs[idx];
    const dl = docLengths[idx];
    const tf = {};
    for (const t of doc) {
      tf[t] = (tf[t] || 0) + 1;
    }

    let score = 0;
    for (const term of queryTerms) {
      const freq = tf[term] || 0;
      if (!freq) continue;
      const termDf = df[term] || 0;
      const idf = Math.log(1 + (N - termDf + 0.5) / (termDf + 0.5));
      const denom = freq + BM25_K1 * (1 - BM25_B + BM25_B * (dl / avgdl));
      score += idf * ((freq * (BM25_K1 + 1)) / denom);
    }

    return {
      entry,
      bm25: Math.round(score * 1000) / 1000,
    };
  });
}

/**
 * v2 三段评分：对单个 topic entry 计算匹配分
 * topic_score = 0.5 * exact_keyword_hits + 0.3 * synonym_hits + 0.2 * pattern_hits
 * 
 * 命中词去重后计分，scores 归一化为 0~1
 * 
 * @param {string} questionText - 原始题目文本
 * @param {string[]} textTokens - 题目分词 token 集合
 * @param {Object} entry - 知识点词典 entry
 * @returns {{ score: number, evidence: string[] }}
 */
function calcTopicScore(questionText, textTokens, entry) {
  const evidence = [];
  const tokenSet = new Set(textTokens);
  const expandedSet = new Set(expandWithSynonyms(textTokens));

  // --- exact keyword hits ---
  const keywords = entry.keywords || [];
  const hitKeywords = new Set();
  for (const kw of keywords) {
    // 精确匹配：token 中含有 keyword，或 keyword 是文本子串
    if (tokenSet.has(kw) || questionText.includes(kw)) {
      hitKeywords.add(kw);
    }
  }
  const exactRate = keywords.length > 0 ? hitKeywords.size / keywords.length : 0;
  for (const kw of hitKeywords) {
    evidence.push(`关键词命中:${kw}`);
  }

  // --- synonym hits ---
  const synonyms = entry.synonyms || [];
  const hitSynonyms = new Set();
  for (const syn of synonyms) {
    if (expandedSet.has(syn) || questionText.includes(syn)) {
      hitSynonyms.add(syn);
    }
  }
  const synonymRate = synonyms.length > 0 ? hitSynonyms.size / synonyms.length : 0;
  for (const syn of hitSynonyms) {
    evidence.push(`同义词命中:${syn}`);
  }

  // --- pattern hits ---
  const patterns = entry.patterns || [];
  const hitPatterns = new Set();
  for (const pat of patterns) {
    try {
      const regex = new RegExp(pat, 'i');
      if (regex.test(questionText)) {
        hitPatterns.add(pat);
      }
    } catch (_) {
      // 无效正则，跳过
    }
  }
  const patternRate = patterns.length > 0 ? hitPatterns.size / patterns.length : 0;
  for (const pat of hitPatterns) {
    evidence.push(`模式命中:${pat}`);
  }

  // 综合评分
  const score = 0.5 * exactRate + 0.3 * synonymRate + 0.2 * patternRate;

  return {
    score: Math.round(score * 100) / 100,
    evidence,
  };
}

/**
 * 主入口：匹配知识点标签 v2
 * @param {string} questionText - 题目文本（题干+选项）
 * @param {string} subject - 学科标识
 * @param {string} [grade] - 年级（可选）
 * @param {number} [topN=3] - 返回 top-N 个标签（v2 默认3个）
 * @param {Object} [externalDict] - 外部知识点词典（可选，格式同 knowledge_tree）
 * @returns {Array<{topic: string, score: number, evidence: string[]}>}
 */
function matchKnowledgeTags(questionText, subject, grade, topN = 3, externalDict) {
  if (!questionText || !subject) {
    return [];
  }

  // 使用外部词典或内置词典
  const dict = externalDict || knowledgeTree;
  const entries = dict.entries || [];

  // 按学科过滤
  let candidates = entries.filter(e => {
    const subjectMatch = e.subject === subject || e.subject === mapSubjectType(subject);
    const gradeMatch = !grade || e.grade === grade;
    return subjectMatch && gradeMatch;
  });

  if (candidates.length === 0) {
    candidates = entries;
  }

  // 分词
  const textTokens = tokenize(questionText);
  if (textTokens.length === 0) return [];

  // 预筛：BM25 内部排序/过滤（仅加速和提纯候选，不改变最终评分定义）
  const bm25Ranked = bm25PrescoreCandidates(textTokens, candidates).sort((a, b) => b.bm25 - a.bm25);
  const prefilterSize = candidates.length <= 30
    ? candidates.length
    : Math.min(candidates.length, Math.max(topN * 8, 30));
  const prefilteredCandidates = bm25Ranked.slice(0, prefilterSize).map(item => item.entry);

  // 对预筛候选 topic 计算 v2 三段评分
  const scored = prefilteredCandidates.map(entry => {
    const { score, evidence } = calcTopicScore(questionText, textTokens, entry);
    return {
      topic: entry.knowledgePoint,
      score,
      evidence,
      entry,
    };
  });

  // 按得分降序排列
  scored.sort((a, b) => b.score - a.score);

  // 取 top-N，且得分 > 0
  return scored
    .filter(s => s.score > 0)
    .slice(0, topN)
    .map(s => ({
      topic: s.topic,
      score: s.score,
      evidence: s.evidence,
    }));
}

// ==================== 辅助函数 ====================

function mapSubjectType(type) {
  const map = {
    'chinese': 'chinese', '语文': 'chinese',
    'math': 'math', '数学': 'math',
    'english': 'english', '英语': 'english',
    'physics': 'physics', '物理': 'physics',
    'chemistry': 'chemistry', '化学': 'chemistry',
    'biology': 'biology', '生物': 'biology',
    'history': 'history', '历史': 'history',
    'geography': 'geography', '地理': 'geography',
    'politics': 'politics', '政治': 'politics',
  };
  return map[type] || type;
}

function mapSubjectLabel(subject) {
  const map = {
    'chinese': '语文', 'math': '数学', 'english': '英语',
    'physics': '物理', 'chemistry': '化学', 'biology': '生物',
    'history': '历史', 'geography': '地理', 'politics': '政治',
  };
  return map[subject] || subject;
}

module.exports = {
  matchKnowledgeTags,
  tokenize,
  expandWithSynonyms,
  calcTopicScore,
  bm25PrescoreCandidates,
  entryToTerms,
  mapSubjectType,
  mapSubjectLabel,
};
