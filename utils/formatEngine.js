/**
 * 错题格式化规则引擎
 * 用于清理 OCR 获取的杂乱文本并转化为规范格式
 */

// 清除常见由于OCR产生的冗余空白和换行
export function cleanSpaces(text) {
  if (!text) return '';
  return text
    .replace(/[\u200B-\u200D\uFEFF]/g, '') // 移除零宽字符
    .replace(/ {2,}/g, ' ')               // 多个连续空格合并为1个
    .replace(/\n\s*\n\s*/g, '\n')         // 多个连续换行合并为1个
    .replace(/([A-D])\s*[,，．.\\]+/gi, '$1. ') // 强化标点修复: "A ," -> "A. "
    .trim();
}

// 识别选项并进行换行和格式化
// 识别形如 A . 或 B 、或 C) 或 D。的结构，统一为 A. 
export function standardizeOptions(text) {
  if (!text) return '';
  
  // 匹配各种残缺或非标准的选项头 (例如: A . A、 A) A。 A : A ；)
  const optionRegex = /([A-F]|[①②③④⑤⑥⑦⑧⑨⑩])\s*[.、)。:：；;]/gi;
  
  return text.replace(optionRegex, (match, letter) => {
    // 将字母转为大写，并统一加上 点加空格
    const upperLetter = letter.toUpperCase();
    return `\n${upperLetter}. `;
  });
}

// 通用一键整理方法
export function normalizeText(text) {
  let processed = text;
  processed = cleanSpaces(processed);
  processed = standardizeOptions(processed);
  
  // 选项格式化后可能会在开头多出不必要的换行
  return processed.replace(/^\n+/, '').trim();
}

// 从文本中简单拆分出题干和答案部分 (启发式，依据明显的“答案：”分割)
export function parseStructuredData(text) {
  let stem = text;
  let answer = '';
  let analysis = '';
  let options = [];

  const answerMatch = text.match(/【?(参考)?答案】?[:：\s]*([\s\S]*?)(?=【?解析】?[:：\s]*|$)/i);
  if (answerMatch) {
    answer = answerMatch[2].trim();
    stem = text.substring(0, answerMatch.index).trim();
  }

  const analysisMatch = text.match(/【?解析】?[:：\s]*([\s\S]*)/i);
  if (analysisMatch) {
    analysis = analysisMatch[1].trim();
    if (!answerMatch) {
      stem = text.substring(0, analysisMatch.index).trim();
    }
  }

  // 尝试从留下的 stem 中提取选项 (A. B. C. D.)
  // 匹配 A. 开始直到末尾的文本，或者直到下一个选项
  const optionsMatch = stem.match(/([A-D][.、][\s\S]*?)(?=(?:[A-D][.、])|$)/gi);
  if (optionsMatch && optionsMatch.length > 0) {
    // 只有当至少匹配到两个选项时才认为是真正的选择题
    if (optionsMatch.length >= 2) {
      options = optionsMatch.map(opt => opt.trim());
      // 从主干中移除选项部分
      stem = stem.replace(/([A-D][.、][\s\S]*)/i, '').trim();
    }
  }

  return { stem, options, answer, analysis };
}
