// 云函数：errorQuestion
// 功能：错题的完整 CRUD、分页列表（筛选+搜索）、批量删除/移动/标记

const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;
const $ = db.command.aggregate;
const collection = db.collection('error_questions');

// ========== 统一响应格式 ==========
const success = (data = {}, message = '操作成功') => ({ code: 0, data, message });
const fail = (message = '操作失败', code = -1) => ({ code, data: null, message });

// ========== 主入口：路由分发 ==========
exports.main = async (event, context) => {
  const { action } = event;
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;

  try {
    switch (action) {
      case 'add':
        return await handleAdd(event, openid);
      case 'list':
        return await handleList(event, openid);
      case 'detail':
        return await handleDetail(event, openid);
      case 'update':
        return await handleUpdate(event, openid);
      case 'delete':
        return await handleDelete(event, openid);
      case 'batchDelete':
        return await handleBatchDelete(event, openid);
      case 'batchMove':
        return await handleBatchMove(event, openid);
      case 'batchMark':
        return await handleBatchMark(event, openid);
      case 'getReviewList':
        return await handleGetReviewList(event, openid);
      case 'updateReviewStatus':
        return await handleUpdateReviewStatus(event, openid);
      case 'getReviewQueue':
        return await handleGetReviewQueue(event, openid);
      case 'reviewUpdate':
        return await handleReviewUpdate(event, openid);
      default:
        return fail(`未知操作: ${action}`);
    }
  } catch (err) {
    console.error('【errorQuestion 云函数异常】', err);
    return fail(err.message || '服务器内部错误');
  }
};

// ================================================================
//  新增错题
//  参数: subject, subjectType, content, imageFileID, croppedFileID,
//        mastery(1-5), folder, tags
// ================================================================
async function handleAdd(event, openid) {
  const {
    subject = '',
    subjectType = '',
    content = '',
    imageFileID = '',
    croppedFileID = '',
    mastery = 1,
    folder = 'default',
    tags = [],
    // 新增质量及结构化相关字段
    raw_text = '',
    confidence = 0,
    layout_blocks = [],
    questionType = 'unknown',
    structuredData = {},
    formatVersion = 2, // 标记为第二代结构化数据
    // 引擎自动填充字段
    answer = '',
    analysis = '',
    knowledge_tags = [],
    engine_confidence = 0,
    needs_review = false,
    review_status = 'none',
  } = event;

  if (!subject || !content) {
    return fail('学科和题目内容不能为空');
  }

  const now = db.serverDate();
  const { _id } = await collection.add({
    data: {
      _openid: openid,
      subject,
      subjectType,
      content, // 兼容现有列表和详情，前端统一传 final_text 至 content
      imageFileID,
      croppedFileID,
      mastery: Number(mastery),
      folder,
      tags,
      // 错题录入质量与结构化字段
      raw_text,
      final_text: content,
      confidence,
      layout_blocks,
      questionType,
      structuredData,
      formatVersion,
      // 引擎自动填充字段
      answer,
      analysis,
      knowledge_tags,
      engine_confidence,
      needs_review,
      review_status,
      reviewCount: 0,
      nextReviewTime: now,
      createdAt: now,
      updatedAt: now,
    },
  });

  return success({ _id }, '错题添加成功');
}

// ================================================================
//  错题列表（分页 + 筛选 + 搜索）
//  参数: page(从1开始), pageSize, subject, subjects, mastery, masteryLevels,
//        startDate, endDate, keyword
// ================================================================
async function handleList(event, openid) {
  const {
    page = 1,
    pageSize = 20,
    subject,
    subjects,
    mastery,
    masteryLevels,
    startDate,
    endDate,
    keyword,
  } = event;

  // 构建查询条件（仅本用户数据）
  const condition = { _openid: openid };

  // 学科筛选
  if (subjects && subjects.length > 0) {
    condition.subjectType = _.in(subjects);
  } else if (subject) {
    // 兼容老的查询方式（如果有的话）
    condition.subjectType = subject; // 或保持 condition.subject 根据需要
  }

  // 掌握程度筛选
  if (masteryLevels && masteryLevels.length > 0) {
    condition.mastery = _.in(masteryLevels.map(Number));
  } else if (mastery !== undefined && mastery !== null) {
    condition.mastery = Number(mastery);
  }

  // 时间范围筛选
  if (startDate || endDate) {
    condition.createdAt = {};
    if (startDate) {
      condition.createdAt = _.and([
        condition.createdAt,
        _.gte(new Date(startDate)),
      ]);
    }
    if (endDate) {
      condition.createdAt = _.and([
        condition.createdAt,
        _.lte(new Date(endDate)),
      ]);
    }
    // 简化：同时有 start 和 end 时用 gte + lte 组合
    if (startDate && endDate) {
      condition.createdAt = _.gte(new Date(startDate)).and(_.lte(new Date(endDate)));
    }
  }

  // 关键词搜索（模糊匹配题目内容和学科名称）
  // 云数据库用正则实现 like 查询
  if (keyword) {
    const reg = db.RegExp({ regexp: keyword, options: 'i' });
    condition[Symbol.for('or')] = undefined; // 清理
    // 使用 _.or 组合搜索条件
    const keywordCondition = _.or([
      { content: reg },
      { subject: reg },
    ]);
    // 将关键词条件合并到主条件
    Object.assign(condition, { ...condition });
    // 重新构建：需要用 where 链式调用
    // 这里改用聚合查询来支持复杂条件
    return await handleListWithKeyword(condition, keyword, page, pageSize, openid);
  }

  // 计算总数
  const countRes = await collection.where(condition).count();
  const total = countRes.total;

  // 分页查询，按创建时间倒序
  const skip = (page - 1) * pageSize;
  const { data: list } = await collection
    .where(condition)
    .orderBy('createdAt', 'desc')
    .skip(skip)
    .limit(pageSize)
    .get();

  return success({
    list,
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.ceil(total / pageSize),
    },
  }, '查询成功');
}

/**
 * 带关键词搜索的列表查询
 * 使用聚合管道以支持 OR + AND 复合条件
 */
async function handleListWithKeyword(baseCondition, keyword, page, pageSize, openid) {
  const reg = db.RegExp({ regexp: keyword, options: 'i' });

  // 移除可能的冲突字段，构建纯净的筛选条件
  const pureCondition = { _openid: openid };
  if (baseCondition.subject) pureCondition.subject = baseCondition.subject;
  if (baseCondition.subjectType) pureCondition.subjectType = baseCondition.subjectType;
  if (baseCondition.mastery) pureCondition.mastery = baseCondition.mastery;
  if (baseCondition.createdAt) pureCondition.createdAt = baseCondition.createdAt;

  // 最终查询条件：基础筛选 + 关键词 OR 匹配
  const finalCondition = _.and([
    pureCondition,
    _.or([
      { content: reg },
      { subject: reg },
    ]),
  ]);

  // 获取总数
  const countRes = await collection.where(finalCondition).count();
  const total = countRes.total;

  // 分页查询
  const skip = (page - 1) * pageSize;
  const { data: list } = await collection
    .where(finalCondition)
    .orderBy('createdAt', 'desc')
    .skip(skip)
    .limit(pageSize)
    .get();

  return success({
    list,
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.ceil(total / pageSize),
    },
  }, '搜索成功');
}

// ================================================================
//  查看单条错题详情
//  参数: id
// ================================================================
async function handleDetail(event, openid) {
  const { id } = event;
  if (!id) return fail('缺少参数: id');

  const { data } = await collection.doc(id).get();

  // 权限校验：只能查看自己的错题
  if (data._openid !== openid) {
    return fail('无权访问该错题', 403);
  }

  return success(data, '查询成功');
}

// ================================================================
//  更新错题
//  参数: id, updateData(要更新的字段对象)
// ================================================================
async function handleUpdate(event, openid) {
  const { id, updateData = {} } = event;
  if (!id) return fail('缺少参数: id');

  // 先检查权限
  const { data: existing } = await collection.doc(id).get();
  if (existing._openid !== openid) {
    return fail('无权修改该错题', 403);
  }

  // 禁止前端篡改 _openid 和 _id
  delete updateData._openid;
  delete updateData._id;
  delete updateData.createdAt;

  updateData.updatedAt = db.serverDate();

  const res = await collection.doc(id).update({ data: updateData });

  return success({ updated: res.stats.updated }, '更新成功');
}

// ================================================================
//  单条删除
//  参数: id
// ================================================================
async function handleDelete(event, openid) {
  const { id } = event;
  if (!id) return fail('缺少参数: id');

  // 权限校验
  const { data: existing } = await collection.doc(id).get();
  if (existing._openid !== openid) {
    return fail('无权删除该错题', 403);
  }

  // 同时删除关联的云存储文件（如果有）
  const fileIDs = [existing.imageFileID, existing.croppedFileID].filter(Boolean);
  if (fileIDs.length > 0) {
    try {
      await cloud.deleteFile({ fileList: fileIDs });
    } catch (e) {
      console.warn('删除云存储文件失败（不影响主流程）', e);
    }
  }

  await collection.doc(id).remove();

  return success({ deleted: 1 }, '删除成功');
}

// ================================================================
//  批量删除
//  参数: ids (Array<String>)
// ================================================================
async function handleBatchDelete(event, openid) {
  const { ids = [] } = event;
  if (!ids.length) return fail('请提供要删除的错题 ID 列表');

  // 云数据库单次 where + remove 最安全，确保只删自己的
  const res = await collection
    .where({
      _openid: openid,
      _id: _.in(ids),
    })
    .remove();

  return success({ deleted: res.stats.removed }, `成功删除 ${res.stats.removed} 道错题`);
}

// ================================================================
//  批量移动到文件夹
//  参数: ids (Array<String>), folder (String)
// ================================================================
async function handleBatchMove(event, openid) {
  const { ids = [], folder = '' } = event;
  if (!ids.length) return fail('请提供要移动的错题 ID 列表');
  if (!folder) return fail('请指定目标文件夹');

  const res = await collection
    .where({
      _openid: openid,
      _id: _.in(ids),
    })
    .update({
      data: {
        folder,
        updatedAt: db.serverDate(),
      },
    });

  return success({ updated: res.stats.updated }, `成功移动 ${res.stats.updated} 道错题`);
}

// ================================================================
//  批量标记掌握程度
//  参数: ids (Array<String>), mastery (Number 1-5)
// ================================================================
async function handleBatchMark(event, openid) {
  const { ids = [], mastery = 5 } = event;
  if (!ids.length) return fail('请提供要标记的错题 ID 列表');

  const masteryVal = Number(mastery);
  if (masteryVal < 1 || masteryVal > 5) {
    return fail('掌握程度取值范围为 1-5');
  }

  const res = await collection
    .where({
      _openid: openid,
      _id: _.in(ids),
    })
    .update({
      data: {
        mastery: masteryVal,
        updatedAt: db.serverDate(),
      },
    });

  return success({ updated: res.stats.updated }, `成功标记 ${res.stats.updated} 道错题`);
}

// ================================================================
//  获取待复习错题列表
//  参数: limit (可选)
// ================================================================
async function handleGetReviewList(event, openid) {
  const { limit = 20 } = event;

  // 查询条件：
  // 1. 本人的错题
  // 2. nextReviewTime <= 当前时间，或者 (nextReviewTime不存在，且掌握程度不是已掌握(5))
  const condition = _.and([
    { _openid: openid },
    _.or([
      { nextReviewTime: _.lte(new Date()) },
      { nextReviewTime: _.exists(false), mastery: _.lt(5) }
    ])
  ]);

  const { data: list } = await collection
    .where(condition)
    .orderBy('createdAt', 'asc') // 优先复习最早的
    .limit(limit)
    .get();

  return success({ list }, '获取复习列表成功');
}

// ================================================================
//  更新题目复习状态
//  参数: id, mastery (1:未掌握, 3:模糊, 5:已掌握)
// ================================================================
async function handleUpdateReviewStatus(event, openid) {
  const { id, mastery } = event;
  if (!id) return fail('缺少参数: id');
  if (![1, 3, 5].includes(Number(mastery))) return fail('无效的掌握程度');

  const { data: existing } = await collection.doc(id).get();
  if (existing._openid !== openid) {
    return fail('无权修改该错题', 403);
  }

  const currentCount = existing.reviewCount || 0;
  const nextCount = currentCount + 1;
  const m = Number(mastery);
  
  // 简单间隔计算
  let offsetDays = 1;
  if (m === 1) {
    offsetDays = 1; // 明天再复习
  } else if (m === 3) {
    // 模糊，天数递增，但不超过7天
    offsetDays = Math.min(nextCount * 2, 7);
  } else if (m === 5) {
    // 认识，默认间隔更长
    offsetDays = Math.min(nextCount * 5 + 2, 30);
  }

  const nextDate = new Date();
  nextDate.setDate(nextDate.getDate() + offsetDays);

  const res = await collection.doc(id).update({
    data: {
      mastery: m,
      reviewCount: nextCount,
      nextReviewTime: nextDate,
      updatedAt: db.serverDate(),
    }
  });

  return success({ updated: res.stats.updated, nextReviewTime: nextDate }, '复习状态更新成功');
}

// ================================================================
//  获取引擎复核队列（needs_review=true 且未审批的题目）
//  参数: page, pageSize, subject?(可选过滤)
// ================================================================
async function handleGetReviewQueue(event, openid) {
  const { page = 1, pageSize = 20, subject } = event;

  const condition = {
    _openid: openid,
    needs_review: true,
    review_status: _.neq('approved'),
  };
  if (subject) condition.subject = subject;

  const { total } = await collection.where(condition).count();
  const skip = (page - 1) * pageSize;
  const { data: list } = await collection
    .where(condition)
    .orderBy('createdAt', 'desc')
    .skip(skip)
    .limit(pageSize)
    .get();

  return success({
    list,
    pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
  }, '复核队列查询成功');
}

// ================================================================
//  人工复核回写
//  参数: id, answer?, analysis?, knowledge_tags?, review_status('approved'|'rejected')
// ================================================================
async function handleReviewUpdate(event, openid) {
  const { id, answer, analysis, knowledge_tags, review_status } = event;
  if (!id) return fail('缺少参数: id');

  const validStatuses = ['approved', 'rejected', 'pending'];
  if (review_status && !validStatuses.includes(review_status)) {
    return fail('review_status 取值须为 approved/rejected/pending');
  }

  // 权限校验
  const { data: existing } = await collection.doc(id).get();
  if (existing._openid !== openid) {
    return fail('无权修改该错题', 403);
  }

  const updateData = { updatedAt: db.serverDate() };

  if (answer !== undefined) updateData.answer = answer;
  if (analysis !== undefined) updateData.analysis = analysis;
  if (knowledge_tags !== undefined) updateData.knowledge_tags = knowledge_tags;
  if (review_status) {
    updateData.review_status = review_status;
    // 审批通过后取消复核标记
    if (review_status === 'approved') {
      updateData.needs_review = false;
    }
  }

  // 同步更新 structuredData 中的对应字段
  if (answer !== undefined || analysis !== undefined) {
    const sd = existing.structuredData || {};
    if (answer !== undefined) sd.answer = answer;
    if (analysis !== undefined) sd.analysis = analysis;
    updateData.structuredData = sd;

    // 同步更新兼容 content 字段
    let contentParts = [existing.content || ''];
    if (answer !== undefined) {
      contentParts = contentParts.filter(p => !p.startsWith('【答案】'));
      contentParts.push(`【答案】\n${answer}`);
    }
    if (analysis !== undefined) {
      contentParts = contentParts.filter(p => !p.startsWith('【解析】'));
      contentParts.push(`【解析】\n${analysis}`);
    }
  }

  const res = await collection.doc(id).update({ data: updateData });
  return success({ updated: res.stats.updated }, '复核更新成功');
}
