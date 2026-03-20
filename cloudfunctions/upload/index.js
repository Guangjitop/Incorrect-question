// 云函数：upload
// 功能：接收前端云存储图片 fileID，调用【腾讯云】通用文字识别（高精度版）

const cloud = require('wx-server-sdk');
const tencentcloud = require("tencentcloud-sdk-nodejs-ocr");

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

// 优先从云函数环境变量读取，避免把密钥硬编码进代码仓库
// 兼容两套命名：
// 1) TENCENT_SECRET_ID / TENCENT_SECRET_KEY（本项目）
// 2) TENCENTCLOUD_SECRET_ID / TENCENTCLOUD_SECRET_KEY（腾讯云官方 SDK 示例）
const TENCENT_SECRET_ID = (process.env.TENCENT_SECRET_ID || process.env.TENCENTCLOUD_SECRET_ID || '').trim();
const TENCENT_SECRET_KEY = (process.env.TENCENT_SECRET_KEY || process.env.TENCENTCLOUD_SECRET_KEY || '').trim();
const TENCENT_REGION = (process.env.TENCENT_REGION || 'ap-guangzhou').trim();

const OcrClient = tencentcloud.ocr.v20181119.Client;

// ========== 统一响应格式 ==========
const success = (data = {}, message = '操作成功') => ({ code: 0, data, message });
const fail = (message = '操作失败', code = -1) => ({ code, data: null, message });

exports.main = async (event, context) => {
  const { action } = event;

  try {
    switch (action) {
      case 'ocr':
        return await handleOcrByTencent(event);
      case 'ocrHealthCheck':
        return await handleOcrHealthCheck();
      default:
        return fail(`未知操作: ${action}`);
    }
  } catch (err) {
    console.error('【upload 云函数异常】', err);
    return fail(err.message || '服务器内部错误');
  }
};

function hasCredential() {
  return Boolean(TENCENT_SECRET_ID && TENCENT_SECRET_KEY);
}

function createClient() {
  const clientConfig = {
    credential: {
      secretId: TENCENT_SECRET_ID,
      secretKey: TENCENT_SECRET_KEY,
    },
    region: TENCENT_REGION,
    profile: {
      httpProfile: {
        endpoint: "ocr.tencentcloudapi.com",
      },
    },
  };
  return new OcrClient(clientConfig);
}

function maskSecretId(secretId) {
  if (!secretId) return '';
  if (secretId.length <= 8) return '****';
  return `${secretId.slice(0, 4)}****${secretId.slice(-4)}`;
}

/**
 * 核心：调用腾讯云通用文字识别（高精度版） GeneralAccurateOCR
 */
async function handleOcrByTencent(event) {
  const { fileID } = event;
  if (!fileID) return fail('缺少参数: fileID');

  if (!hasCredential()) {
    return fail('缺少腾讯云密钥，请在云函数环境变量配置 TENCENT_SECRET_ID / TENCENT_SECRET_KEY');
  }

  try {
    // 1. 获取微信云存储的图片 Buffer
    const downloadRes = await cloud.downloadFile({ fileID });
    const imgBuffer = downloadRes.fileContent;
    
    // 腾讯云 SDK 要求传入图片的 Base64 编码字符串
    const imageBase64 = imgBuffer.toString('base64');

    // 2. 实例化腾讯云 OCR 客户端
    const client = createClient();

    // 3. 构建请求参数并调用
    const params = {
      "ImageBase64": imageBase64
    };

    // 使用 SDK 发起通用文字识别（高精度版）请求
    // 某些图片在高精度接口上可能报系统级错误，自动降级到基础版兜底。
    let ocrRes = null;
    let channelUsed = 'tencent-sdk:GeneralAccurateOCR';
    try {
      ocrRes = await client.GeneralAccurateOCR(params);
    } catch (accurateErr) {
      console.warn('GeneralAccurateOCR 失败，尝试 GeneralBasicOCR 兜底:', accurateErr);
      channelUsed = 'tencent-sdk:GeneralBasicOCR(fallback)';
      ocrRes = await client.GeneralBasicOCR(params);
    }
    
    // 4. 解析结果 (腾讯云返回的文本在 TextDetections 数组的 DetectedText 字段里)
    const textDetections = ocrRes.TextDetections || [];
    
    // 引入后处理模块解析置信度与排版
    const { processOcrResult } = require('./postprocess');
    const processedData = processOcrResult(textDetections, 85);

    return success({
      fullText: processedData.fullText,
      fileID,
      channelUsed,
      requestId: ocrRes.RequestId || '',
      // 新增错题质量优化分析数据
      overallConfidence: processedData.overallConfidence,
      needsReview: processedData.needsReview,
      layoutBlocks: processedData.layoutBlocks
    }, '腾讯云 OCR 识别成功');

  } catch (e) {
    console.error('腾讯云 OCR 链路异常:', e);
    // 腾讯云报错格式带有 code 和 message；微信云调用异常常见为 -604101
    const code = e.code || '';
    const message = e.message || '未知错误';
    const errText = code ? `[${code}] ${message}` : message;

    if (String(message).includes('-604101')) {
      return fail('OCR 云调用权限异常(-604101)：请确认 upload/config.json 已配置 openapi 权限并重新上传部署云函数');
    }

    return fail(`OCR 处理异常: ${errText}`);
  }
}

/**
 * 接入健康检查：
 * 1) 校验密钥是否配置
 * 2) 发起一次真实 OCR 请求，验证网络、鉴权与接口可用性
 */
async function handleOcrHealthCheck() {
  if (!hasCredential()) {
    return fail('缺少腾讯云密钥，请在云函数环境变量配置 TENCENT_SECRET_ID / TENCENT_SECRET_KEY');
  }

  try {
    const client = createClient();

    // 1x1 PNG，用于低成本连通性验证
    const tinyPngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAoMBgQwMvVYAAAAASUVORK5CYII=';
    const res = await client.GeneralAccurateOCR({
      ImageBase64: tinyPngBase64,
    });

    const detections = res.TextDetections || [];
    return success({
      credential: maskSecretId(TENCENT_SECRET_ID),
      detectedCount: detections.length,
      requestId: res.RequestId || '',
    }, 'OCR 接入健康检查通过');
  } catch (e) {
    const code = e.code || '';
    const message = e.message || '未知错误';

    if (code.startsWith('AuthFailure')) {
      return fail(`OCR 鉴权失败: [${code}] ${message}`);
    }
    if (code.startsWith('FailedOperation') || code.startsWith('InvalidParameter')) {
      // 这类错误说明鉴权大概率已通过，接口已接通
      return success({
        credential: maskSecretId(TENCENT_SECRET_ID),
        warning: `[${code}] ${message}`,
      }, 'OCR 接口可达，鉴权通过（请求参数或图片内容需调整）');
    }

    return fail(`OCR 健康检查失败: [${code || 'UnknownError'}] ${message}`);
  }
}
