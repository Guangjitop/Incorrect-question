/**
 * 错题录入 OCR 后处理模块 (MVP)
 * 功能：
 * 1. 计算整体置信度
 * 2. 识别低置信度文本块
 * 3. 基础版面解析与规则纠错
 */

function processOcrResult(textDetections, confThreshold = 85) {
  if (!textDetections || textDetections.length === 0) {
    return {
      fullText: '',
      overallConfidence: 0,
      layoutBlocks: [],
      needsReview: true
    };
  }

  let totalConfidence = 0;
  const layoutBlocks = textDetections.map((item, index) => {
    // 兼容通用版(没有直接提供字级，取行级置信度)
    // 某些接口可能无Confidence字段，默认给100
    const conf = item.Confidence !== undefined ? item.Confidence : 100;
    const isLowConf = conf < confThreshold;
    totalConfidence += conf;
    let text = item.DetectedText || '';

    // 简单规则后处理/净化 (举例：将类似英文的 i 转化为 1 等错位修复)
    const originalText = text;
    text = text.replace(/^[i|l|\|][\.、,，]/i, '1.');
    text = text.replace(/^[zZ][\.、,，]/i, '2.');
    
    // 中英文标点统一
    text = text.replace(/,/g, '，').replace(/\(/g, '（').replace(/\)/g, '）');
    
    return {
      id: index,
      confidence: conf,
      isLowConf,
      polygon: item.Polygon || [], // 返回的多边形坐标
      originalText,
      text, // 修正后文本
      advancedCoords: item.AdvancedInfo ? JSON.parse(item.AdvancedInfo) : null
    };
  });

  const overallConfidence = Math.floor(totalConfidence / textDetections.length);
  const needsReview = overallConfidence < confThreshold || layoutBlocks.some(b => b.isLowConf);
  
  // 按照换行组装完整文本
  const fullText = layoutBlocks.map(b => b.text).join('\n');

  return {
    fullText,
    overallConfidence,
    layoutBlocks,
    needsReview
  };
}

module.exports = {
  processOcrResult
};
