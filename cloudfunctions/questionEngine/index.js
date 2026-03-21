/**
 * 云函数：questionEngine v2
 * 功能：错题结构化解析与标签引擎（不依赖 LLM）
 *
 * API:
 *   processV2    — 单题处理（v2 输出格式）
 *   processOne   — 单题处理（向后兼容 v1）
 *   processBatch  — 批量异步处理
 *   getTaskStatus — 查询批量任务状态
 */

const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;
const errQuesCol = db.collection('error_questions');

const { preprocessText } = require('./textPreprocessor');
const { parseQuestionFromOcr } = require('./structuredExtractor');
const { matchKnowledgeTags } = require('./knowledgeTagger');
const { generateAnalysisWithoutLlm } = require('./analysisGenerator');
const { validateAndScore } = require('./confidenceScorer');

// ========== 统一响应 ==========
const success = (data = {}, message = '操作成功') => ({ code: 0, data, message });
const fail = (message = '操作失败', code = -1) => ({ code, data: null, message });

// ========== 主入口 ==========
exports.main = async (event, context) => {
  const { action } = event;
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;

  try {
    switch (action) {
      case 'processV2':
        return await handleProcessV2(event, openid);
      case 'processOne':
        return await handleProcessOne(event, openid);
      case 'processBatch':
        return await handleProcessBatch(event, openid);
      case 'getTaskStatus':
        return await handleGetTaskStatus(event, openid);
      default:
        return fail(`未知操作: ${action}`);
    }
  } catch (err) {
    console.error('【questionEngine 云函数异常】', err);
    return fail(err.message || '服务器内部错误');
  }
};

// ================================================================
//  v2 单题处理：严格 v2 JSON schema 输出
//  参数: text, subject, grade?, knowledge_dict?, config?
// ================================================================
async function handleProcessV2(event, openid) {
  const {
    text,
    subject,
    grade,
    knowledge_dict,
    config = {},
  } = event;

  if (!text || !subject) {
    return fail('缺少参数: text 和 subject 必填');
  }

  const threshold = config.confidence_threshold || 0.75;
  const topK = config.top_k_tags || 3;

  const result = await processV2Pipeline(text, subject, grade, knowledge_dict, topK, threshold, openid);
  return success(result, '结构化解析完成');
}

/**
 * v2 核心管道
 */
async function processV2Pipeline(rawText, subject, grade, knowledgeDict, topK, threshold, openid) {
  // Step 1: 文本预处理
  const { cleanedText, clean_actions } = preprocessText(rawText);

  // Step 2: 结构化抽取
  const extraction = parseQuestionFromOcr(cleanedText);

  // Step 3: 知识点标签匹配
  const stemForTag = extraction.stem +
    (extraction.options ? '\n' + Object.values(extraction.options).join('\n') : '');
  const tags = matchKnowledgeTags(stemForTag, subject, grade, topK, knowledgeDict);

  // Step 4: 解析生成
  let historyQuestions = [];
  try {
    const histRes = await errQuesCol
      .where({ _openid: openid, subject: subject })
      .orderBy('createdAt', 'desc')
      .limit(50)
      .field({ content: true, structuredData: true, analysis: true, _id: true })
      .get();
    historyQuestions = histRes.data || [];
  } catch (e) {
    console.warn('查询历史题库失败（不影响主流程）:', e.message);
  }

  const analysisResult = generateAnalysisWithoutLlm(
    {
      ...extraction,
      knowledge_tags: tags,
    },
    historyQuestions
  );

  // 如果抽取到了解析，优先用抽取的
  const finalAnalysis = extraction.analysis || analysisResult.text;
  const finalAnalysisSource = extraction.analysis ? 'retrieved' : analysisResult.source;

  // Step 5: 置信度评分
  const scoring = validateAndScore({
    extractionResult: extraction,
    knowledgeTags: tags,
    analysisResult: {
      ...analysisResult,
      text: finalAnalysis,
    },
    threshold,
  });

  // 构造 v2 输出
  return {
    subject,
    cleaned_text: cleanedText,
    clean_actions,
    question_type: extraction.questionType,
    structure: {
      stem: extraction.stem || null,
      options: extraction.options || null,
      answer: extraction.answer || null,
      analysis: finalAnalysis || null,
      parse_warnings: extraction.parse_warnings || [],
    },
    tags: tags.map(t => ({
      topic: t.topic,
      score: t.score,
      evidence: t.evidence,
    })),
    explanation: {
      source: finalAnalysisSource,
      similar_question_id: analysisResult.similar_question_id || null,
      text: finalAnalysis || null,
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
}

// ================================================================
//  v1 兼容：单题处理
// ================================================================
async function handleProcessOne(event, openid) {
  const { text, subject, grade, questionType: hintType } = event;

  if (!text || !subject) {
    return fail('缺少参数: text 和 subject 必填');
  }

  const result = await processOnePipeline(text, subject, grade, hintType, openid);
  return success(result, '结构化解析完成');
}

async function processOnePipeline(text, subject, grade, hintType, openid) {
  const startTime = Date.now();

  const { cleanedText, clean_actions } = preprocessText(text);
  const extraction = parseQuestionFromOcr(cleanedText);

  if (hintType && extraction.questionType === 'qa') {
    extraction.questionType = hintType;
  }

  const stemForTag = extraction.stem +
    (extraction.options ? '\n' + Object.values(extraction.options).join('\n') : '');
  const knowledgeTags = matchKnowledgeTags(stemForTag, subject, grade);

  let historyQuestions = [];
  try {
    const histRes = await errQuesCol
      .where({ _openid: openid, subject: subject })
      .orderBy('createdAt', 'desc')
      .limit(50)
      .field({ content: true, structuredData: true, analysis: true })
      .get();
    historyQuestions = histRes.data || [];
  } catch (e) {
    console.warn('查询历史题库失败（不影响主流程）:', e.message);
  }

  const analysisResult = generateAnalysisWithoutLlm(
    {
      ...extraction,
      knowledge_tags: knowledgeTags,
    },
    historyQuestions
  );

  const finalAnalysis = extraction.analysis || analysisResult.text;

  const scoring = validateAndScore({
    extractionResult: extraction,
    knowledgeTags,
    analysisResult,
  });

  const elapsed = Date.now() - startTime;

  return {
    question: extraction.stem,
    questionType: extraction.questionType,
    options: extraction.options,
    answer: extraction.answer,
    analysis: finalAnalysis,
    analysisSource: extraction.analysis ? 'extracted' : analysisResult.source,
    knowledge_tags: knowledgeTags,
    engine_confidence: scoring.confidence,
    needs_review: scoring.review_required,
    confidence_scores: scoring.scores,
    review_reasons: scoring.review_reasons,
    blankCount: extraction.blankCount,
    preprocessing: {
      clean_actions,
      cleanedText,
    },
    elapsed_ms: elapsed,
  };
}

// ================================================================
//  批量异步处理
// ================================================================
async function handleProcessBatch(event, openid) {
  const { items = [] } = event;

  if (!items.length) return fail('缺少参数: items 不能为空');
  if (items.length > 100) return fail('单次批量最多 100 题');

  const taskId = `batch_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  let tasksCol;
  try {
    tasksCol = db.collection('engine_tasks');
  } catch (e) {
    tasksCol = db.collection('engine_tasks');
  }

  await tasksCol.add({
    data: {
      _openid: openid,
      taskId,
      status: 'processing',
      total: items.length,
      completed: 0,
      failed: 0,
      results: [],
      errors: [],
      createdAt: db.serverDate(),
      updatedAt: db.serverDate(),
    },
  });

  const MAX_TIME = 50 * 1000;
  const batchStart = Date.now();
  const results = [];
  const errors = [];
  let completed = 0;
  let failed = 0;

  for (let i = 0; i < items.length; i++) {
    if (Date.now() - batchStart > MAX_TIME) {
      for (let j = i; j < items.length; j++) {
        errors.push({ index: j, error: '云函数超时，未处理', retryable: true });
        failed++;
      }
      break;
    }

    const item = items[i];
    try {
      // 批量也使用 v2 管道
      const result = await processV2Pipeline(
        item.text,
        item.subject,
        item.grade,
        item.knowledge_dict,
        item.config?.top_k_tags || 3,
        item.config?.confidence_threshold || 0.75,
        openid
      );
      results.push({ index: i, ...result });
      completed++;
    } catch (err) {
      errors.push({ index: i, error: err.message, retryable: true });
      failed++;
    }

    if ((i + 1) % 10 === 0 || i === items.length - 1) {
      try {
        await tasksCol.where({ taskId }).update({
          data: {
            completed,
            failed,
            results,
            errors,
            updatedAt: db.serverDate(),
          },
        });
      } catch (e) {
        console.warn('更新任务进度失败:', e.message);
      }
    }
  }

  const finalStatus = failed > 0 && completed === 0 ? 'failed'
    : failed > 0 ? 'partial'
    : 'done';

  try {
    await tasksCol.where({ taskId }).update({
      data: {
        status: finalStatus,
        completed,
        failed,
        results,
        errors,
        updatedAt: db.serverDate(),
      },
    });
  } catch (e) {
    console.warn('更新最终任务状态失败:', e.message);
  }

  return success({
    taskId,
    status: finalStatus,
    total: items.length,
    completed,
    failed,
  }, '批量处理完成');
}

// ================================================================
//  查询批量任务状态
// ================================================================
async function handleGetTaskStatus(event, openid) {
  const { taskId } = event;
  if (!taskId) return fail('缺少参数: taskId');

  const tasksCol = db.collection('engine_tasks');
  const { data: tasks } = await tasksCol
    .where({ _openid: openid, taskId })
    .limit(1)
    .get();

  if (tasks.length === 0) {
    return fail('任务不存在或无权访问');
  }

  return success(tasks[0], '查询成功');
}
