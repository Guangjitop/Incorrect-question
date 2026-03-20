// 云函数：user
// 功能：用户管理（登录/资料/绑定/统计/反馈）

const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;
const $ = db.command.aggregate;
const usersCol = db.collection('users');
const errQuesCol = db.collection('error_questions');
const feedbackCol = db.collection('feedbacks');

// ========== 统一响应格式 ==========
const success = (data = {}, message = '操作成功') => ({ code: 0, data, message });
const fail = (message = '操作失败', code = -1) => ({ code, data: null, message });

// ========== 工具函数 ==========
function generateStudentId() {
  // 生成 6 位随机学号
  return String(Math.floor(100000 + Math.random() * 900000));
}

function maskPhone(phone) {
  if (!phone || phone.length < 7) return phone;
  return phone.slice(0, 3) + '****' + phone.slice(-4);
}

function validateEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function validatePhone(phone) {
  return /^1[3-9]\d{9}$/.test(phone);
}

// ========== 主入口 ==========
exports.main = async (event, context) => {
  const { action } = event;
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;

  try {
    switch (action) {
      case 'login':
        return await handleLogin(openid, event);
      case 'getProfile':
        return await handleGetProfile(openid);
      case 'updateProfile':
        return await handleUpdateProfile(openid, event);
      case 'bindContact':
        return await handleBindContact(openid, event);
      case 'getStats':
        return await handleGetStats(openid);
      case 'submitFeedback':
        return await handleSubmitFeedback(openid, event);
      case 'getFeedbackList':
        return await handleGetFeedbackList(openid, event);
      default:
        return fail(`未知操作: ${action}`);
    }
  } catch (err) {
    console.error('【user 云函数异常】', err);
    return fail(err.message || '服务器内部错误');
  }
};

// ================================================================
//  用户登录（保留原有逻辑，增强 studentId 自动生成）
// ================================================================
async function handleLogin(openid, event) {
  const { nickName = '', avatarUrl = '' } = event;
  const now = db.serverDate();

  const { data: existingUsers } = await usersCol
    .where({ _openid: openid })
    .limit(1)
    .get();

  if (existingUsers.length > 0) {
    const user = existingUsers[0];
    const updateData = { updatedAt: now };
    if (nickName) updateData.nickName = nickName;
    if (avatarUrl) updateData.avatarUrl = avatarUrl;
    // 补发学号（老用户可能没有）
    if (!user.studentId) {
      updateData.studentId = generateStudentId();
    }

    await usersCol.doc(user._id).update({ data: updateData });

    return success({
      userId: user._id,
      openid,
      nickName: nickName || user.nickName,
      avatarUrl: avatarUrl || user.avatarUrl,
      studentId: user.studentId || updateData.studentId,
      isNewUser: false,
    });
  }

  // 新用户
  const studentId = generateStudentId();
  const { _id } = await usersCol.add({
    data: {
      _openid: openid,
      nickName,
      avatarUrl,
      studentId,
      email: '',
      phone: '',
      createdAt: now,
      updatedAt: now,
    },
  });

  return success({
    userId: _id,
    openid,
    nickName,
    avatarUrl,
    studentId,
    isNewUser: true,
  });
}

// ================================================================
//  获取用户资料
// ================================================================
async function handleGetProfile(openid) {
  const { data: users } = await usersCol
    .where({ _openid: openid })
    .limit(1)
    .get();

  if (users.length === 0) {
    return fail('用户未注册，请先登录', 401);
  }

  const user = users[0];
  return success({
    userId: user._id,
    nickName: user.nickName || '',
    avatarUrl: user.avatarUrl || '',
    studentId: user.studentId || '',
    email: user.email || '',
    phone: user.phone || '',
    maskedPhone: maskPhone(user.phone || ''),
    createdAt: user.createdAt,
  });
}

// ================================================================
//  更新用户资料（昵称、头像）
// ================================================================
async function handleUpdateProfile(openid, event) {
  const { nickName, avatarUrl } = event;

  const { data: users } = await usersCol
    .where({ _openid: openid })
    .limit(1)
    .get();

  if (users.length === 0) {
    return fail('用户未注册', 401);
  }

  const updateData = { updatedAt: db.serverDate() };
  if (nickName !== undefined) updateData.nickName = nickName;
  if (avatarUrl !== undefined) updateData.avatarUrl = avatarUrl;

  await usersCol.doc(users[0]._id).update({ data: updateData });

  return success({
    nickName: nickName !== undefined ? nickName : users[0].nickName,
    avatarUrl: avatarUrl !== undefined ? avatarUrl : users[0].avatarUrl,
  }, '资料更新成功');
}

// ================================================================
//  绑定联系方式（邮箱/手机）
// ================================================================
async function handleBindContact(openid, event) {
  const { type, value } = event;

  if (!type || !value) {
    return fail('请提供绑定类型和值');
  }

  if (type === 'email' && !validateEmail(value)) {
    return fail('邮箱格式不正确');
  }
  if (type === 'phone' && !validatePhone(value)) {
    return fail('手机号格式不正确');
  }
  if (type !== 'email' && type !== 'phone') {
    return fail('绑定类型仅支持 email 或 phone');
  }

  const { data: users } = await usersCol
    .where({ _openid: openid })
    .limit(1)
    .get();

  if (users.length === 0) {
    return fail('用户未注册', 401);
  }

  const updateData = {
    [type]: value,
    updatedAt: db.serverDate(),
  };

  await usersCol.doc(users[0]._id).update({ data: updateData });

  // 返回更新后的完整用户信息
  const { data: updatedUsers } = await usersCol
    .where({ _openid: openid })
    .limit(1)
    .get();

  const u = updatedUsers[0];
  return success({
    email: u.email || '',
    phone: u.phone || '',
    maskedPhone: maskPhone(u.phone || ''),
  }, '绑定成功');
}

// ================================================================
//  获取错题统计数据
// ================================================================
async function handleGetStats(openid) {
  // 1. 总数
  const { total: totalCount } = await errQuesCol
    .where({ _openid: openid })
    .count();

  if (totalCount === 0) {
    return success({
      totalCount: 0,
      todayReviewCount: 0,
      bySubject: [],
      byMastery: [],
      recentDays: [],
      masteredRate: 0,
    }, '暂无错题数据');
  }

  // 1.5 今日待复习数
  const { total: todayReviewCount } = await errQuesCol
    .where(_.and([
      { _openid: openid },
      _.or([
        { nextReviewTime: _.lte(new Date()) },
        { nextReviewTime: _.exists(false), mastery: _.lt(5) }
      ])
    ]))
    .count();

  // 2. 按学科统计
  const subjectAgg = await errQuesCol
    .aggregate()
    .match({ _openid: openid })
    .group({
      _id: '$subject',
      count: $.sum(1),
    })
    .sort({ count: -1 })
    .end();

  const bySubject = subjectAgg.list.map((item) => ({
    subject: item._id,
    count: item.count,
  }));

  // 3. 按掌握程度统计
  const masteryAgg = await errQuesCol
    .aggregate()
    .match({ _openid: openid })
    .group({
      _id: '$mastery',
      count: $.sum(1),
    })
    .sort({ _id: 1 })
    .end();

  const masteryLabels = { 1: '未掌握', 3: '模糊', 5: '已掌握' };
  const byMastery = masteryAgg.list.map((item) => ({
    mastery: item._id,
    label: masteryLabels[item._id] || `程度${item._id}`,
    count: item.count,
  }));

  // 4. 已掌握比例
  const masteredCount = masteryAgg.list
    .filter((item) => item._id === 5)
    .reduce((sum, item) => sum + item.count, 0);
  const masteredRate = totalCount > 0
    ? Math.round((masteredCount / totalCount) * 100)
    : 0;

  // 5. 最近 7 天每日新增趋势
  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);
  sevenDaysAgo.setHours(0, 0, 0, 0);

  const recentAgg = await errQuesCol
    .aggregate()
    .match({
      _openid: openid,
      createdAt: _.gte(sevenDaysAgo),
    })
    .project({
      dateStr: $.dateToString({
        date: '$createdAt',
        format: '%Y-%m-%d',
        timezone: 'Asia/Shanghai',
      }),
    })
    .group({
      _id: '$dateStr',
      count: $.sum(1),
    })
    .sort({ _id: 1 })
    .end();

  // 补全 7 天（无数据的天填 0）
  const recentDays = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const dateStr = d.toISOString().slice(0, 10);
    const found = recentAgg.list.find((item) => item._id === dateStr);
    recentDays.push({
      date: dateStr,
      count: found ? found.count : 0,
    });
  }

  return success({
    totalCount,
    todayReviewCount,
    bySubject,
    byMastery,
    recentDays,
    masteredRate,
  }, '统计查询成功');
}

// ================================================================
//  提交意见反馈
// ================================================================
async function handleSubmitFeedback(openid, event) {
  const { content = '', contact = '', type = 'other' } = event;

  if (!content || content.trim().length === 0) {
    return fail('反馈内容不能为空');
  }

  if (content.length > 1000) {
    return fail('反馈内容不能超过 1000 字');
  }

  const validTypes = ['bug', 'feature', 'other'];
  const feedbackType = validTypes.includes(type) ? type : 'other';

  const { _id } = await feedbackCol.add({
    data: {
      _openid: openid,
      type: feedbackType,
      content: content.trim(),
      contact: contact.trim(),
      status: 'pending',
      createdAt: db.serverDate(),
    },
  });

  return success({ _id }, '反馈提交成功，感谢您的意见');
}

// ================================================================
//  获取我的反馈列表
// ================================================================
async function handleGetFeedbackList(openid, event) {
  const { page = 1, pageSize = 20 } = event;

  const { total } = await feedbackCol
    .where({ _openid: openid })
    .count();

  const skip = (page - 1) * pageSize;
  const { data: list } = await feedbackCol
    .where({ _openid: openid })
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
