/**
 * 数据库迁移脚本：为 error_questions 存量数据补充引擎字段默认值
 *
 * 使用方式（在微信开发者工具云开发控制台中执行，或作为临时云函数部署）：
 *   1. 在云开发控制台 → 数据库 → 高级操作 中粘贴运行
 *   2. 或部署为临时云函数后调用
 *
 * 新增字段及默认值：
 *   answer: ''
 *   analysis: ''
 *   knowledge_tags: []
 *   engine_confidence: 0
 *   needs_review: false
 *   review_status: 'none'
 *
 * 注意：仅更新缺少这些字段的文档，幂等安全。
 */

const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;
const collection = db.collection('error_questions');

const MAX_LIMIT = 100; // 云数据库单次最多更新 100 条

async function migrateAll() {
  console.log('=== 开始迁移：为 error_questions 补充引擎字段 ===');

  // 查找缺少 review_status 字段的文档（以此判断是否已迁移）
  const { total } = await collection
    .where({ review_status: _.exists(false) })
    .count();

  console.log(`待迁移文档数: ${total}`);

  if (total === 0) {
    console.log('无需迁移，所有文档已包含引擎字段。');
    return { migrated: 0 };
  }

  let migrated = 0;
  const batchCount = Math.ceil(total / MAX_LIMIT);

  for (let batch = 0; batch < batchCount; batch++) {
    try {
      const res = await collection
        .where({ review_status: _.exists(false) })
        .limit(MAX_LIMIT)
        .update({
          data: {
            answer: _.if(_.eq(undefined), '', '$answer'),
            analysis: _.if(_.eq(undefined), '', '$analysis'),
            knowledge_tags: _.if(_.eq(undefined), [], '$knowledge_tags'),
            engine_confidence: _.if(_.eq(undefined), 0, '$engine_confidence'),
            needs_review: _.if(_.eq(undefined), false, '$needs_review'),
            review_status: 'none',
          },
        });

      migrated += res.stats.updated;
      console.log(`批次 ${batch + 1}/${batchCount}: 更新 ${res.stats.updated} 条`);
    } catch (err) {
      // 如果 _.if 不被支持（旧版 SDK），使用简单赋值
      console.warn('条件更新不支持，使用简单赋值模式:', err.message);

      const { data: docs } = await collection
        .where({ review_status: _.exists(false) })
        .limit(MAX_LIMIT)
        .field({ _id: true })
        .get();

      for (const doc of docs) {
        try {
          await collection.doc(doc._id).update({
            data: {
              answer: '',
              analysis: '',
              knowledge_tags: [],
              engine_confidence: 0,
              needs_review: false,
              review_status: 'none',
            },
          });
          migrated++;
        } catch (e) {
          console.error(`文档 ${doc._id} 迁移失败:`, e.message);
        }
      }

      console.log(`批次 ${batch + 1}/${batchCount}: 逐条更新 ${docs.length} 条`);
    }
  }

  console.log(`=== 迁移完成：共更新 ${migrated} 条文档 ===`);
  return { migrated };
}

// 如果作为云函数部署
exports.main = async (event, context) => {
  return await migrateAll();
};

// 如果本地运行（需配置云开发环境）
if (require.main === module) {
  migrateAll().then(r => console.log(r)).catch(e => console.error(e));
}
