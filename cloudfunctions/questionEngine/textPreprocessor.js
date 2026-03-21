/**
 * textPreprocessor.js — OCR 脏数据深度清洗模块 v2
 * 
 * 功能：
 * 1. 零宽字符/BOM 清除
 * 2. 全半角统一（标点、数字、字母）
 * 3. OCR 常见错别字映射修正
 * 4. 多余空白/换行归一化
 * 5. 编号修复（i. → 1. 等）
 * 6. 数学符号上下文修复
 * 7. 选项编号统一（A．/A)/A、 → A.）
 * 
 * v2 变更：clean_actions 输出为人类可读的 string[]
 */

const typoData = require('./dictionaries/typo_corrections.json');

// ==================== 全半角映射表 ====================
const FULLWIDTH_TO_HALFWIDTH = {
  '０': '0', '１': '1', '２': '2', '３': '3', '４': '4',
  '５': '5', '６': '6', '７': '7', '８': '8', '９': '9',
  'Ａ': 'A', 'Ｂ': 'B', 'Ｃ': 'C', 'Ｄ': 'D', 'Ｅ': 'E', 'Ｆ': 'F',
  'Ｇ': 'G', 'Ｈ': 'H', 'Ｉ': 'I', 'Ｊ': 'J', 'Ｋ': 'K', 'Ｌ': 'L',
  'Ｍ': 'M', 'Ｎ': 'N', 'Ｏ': 'O', 'Ｐ': 'P', 'Ｑ': 'Q', 'Ｒ': 'R',
  'Ｓ': 'S', 'Ｔ': 'T', 'Ｕ': 'U', 'Ｖ': 'V', 'Ｗ': 'W', 'Ｘ': 'X',
  'Ｙ': 'Y', 'Ｚ': 'Z',
  'ａ': 'a', 'ｂ': 'b', 'ｃ': 'c', 'ｄ': 'd', 'ｅ': 'e', 'ｆ': 'f',
  'ｇ': 'g', 'ｈ': 'h', 'ｉ': 'i', 'ｊ': 'j', 'ｋ': 'k', 'ｌ': 'l',
  'ｍ': 'm', 'ｎ': 'n', 'ｏ': 'o', 'ｐ': 'p', 'ｑ': 'q', 'ｒ': 'r',
  'ｓ': 's', 'ｔ': 't', 'ｕ': 'u', 'ｖ': 'v', 'ｗ': 'w', 'ｘ': 'x',
  'ｙ': 'y', 'ｚ': 'z',
};

// 中文标点 → 统一标点
const PUNCTUATION_NORMALIZE = {
  '，': ',',
  '。': '。',
  '；': ';',
  '！': '!',
  '？': '?',
  '（': '(',
  '）': ')',
  '～': '~',
  '＝': '=',
  '＋': '+',
  '－': '-',
  '＊': '*',
  '／': '/',
  '＜': '<',
  '＞': '>',
  '≤': '≤',
  '≥': '≥',
  '≠': '≠',
};

/**
 * 步骤1：移除零宽字符和BOM
 */
function removeInvisibleChars(text) {
  return text
    .replace(/^\uFEFF/, '')
    .replace(/[\u200B-\u200D\u200E\u200F]/g, '')
    .replace(/[\u2028\u2029]/g, '\n')
    .replace(/\u00A0/g, ' ');
}

/**
 * 步骤2：全半角字符统一
 */
function normalizeFullHalfWidth(text) {
  let result = '';
  for (const ch of text) {
    if (FULLWIDTH_TO_HALFWIDTH[ch]) {
      result += FULLWIDTH_TO_HALFWIDTH[ch];
    } else if (PUNCTUATION_NORMALIZE[ch]) {
      result += PUNCTUATION_NORMALIZE[ch];
    } else {
      result += ch;
    }
  }
  return result;
}

/**
 * 步骤3：OCR 常见错别字/形近字修正
 */
function fixTyposWithActions(text) {
  let result = text;
  const actions = [];

  const mappings = typoData.mappings || {};
  for (const [wrong, correct] of Object.entries(mappings)) {
    const count = result.split(wrong).length - 1;
    if (count > 0) {
      result = result.split(wrong).join(correct);
      actions.push(`修正OCR错字: ${wrong}→${correct}${count > 1 ? `（${count}处）` : ''}`);
    }
  }

  const charCorrections = typoData.char_corrections || {};
  for (const [ch, rule] of Object.entries(charCorrections)) {
    if (rule.context_numeric) {
      const regex = new RegExp(`(\\d)${escapeRegex(ch)}`, 'g');
      let replaceCount = 0;
      result = result.replace(regex, (_m, g1) => {
        replaceCount++;
        return `${g1}${rule.context_numeric}`;
      });
      const regex2 = new RegExp(`${escapeRegex(ch)}(\\d)`, 'g');
      result = result.replace(regex2, (_m, g1) => {
        replaceCount++;
        return `${rule.context_numeric}${g1}`;
      });
      if (replaceCount > 0) {
        actions.push(`修正数字邻域字符: ${ch}→${rule.context_numeric}${replaceCount > 1 ? `（${replaceCount}处）` : ''}`);
      }
    }
  }

  return { text: result, actions };
}

function fixTypos(text) {
  return fixTyposWithActions(text).text;
}

/**
 * 步骤4：空白与换行归一化
 */
function normalizeWhitespace(text) {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * 步骤5：编号修复
 */
function fixNumbering(text) {
  return text
    .replace(/^[iIlL|]\s*[.、,，]/gm, '1.')
    .replace(/^[zZ]\s*[.、,，]/gm, '2.')
    .replace(/^[E]\s*[.、,，](?=\s*\S)/gm, '3.')
    .replace(/^(\d+)\s*[、，,]\s*/gm, '$1. ')
    ;
}

/**
 * 步骤6：数学符号修复（上下文相关）
 */
function fixMathSymbols(text) {
  return text
    .replace(/(\d)\s*[xX]\s*(\d)/g, '$1×$2')
    .replace(/(\d)\s*[÷]\s*(\d)/g, '$1÷$2')
    .replace(/(\d)\s*[一]\s*(\d)/g, '$1-$2')
    ;
}

/**
 * 步骤7：选项编号统一（A．/A)/A、/A） → A.）
 */
function normalizeOptionLabels(text) {
  return text.replace(/^([A-H])\s*[．、\)）]\s*/gmi, (_, letter) => `${letter.toUpperCase()}. `);
}

/**
 * 主入口：完整的预处理管道
 * @param {string} rawText - OCR 原始文本
 * @returns {{ cleanedText: string, clean_actions: string[] }}
 */
function preprocessText(rawText) {
  if (!rawText || typeof rawText !== 'string') {
    return { cleanedText: '', clean_actions: [] };
  }

  const clean_actions = [];
  let text = rawText;

  const track = (desc, before, after) => {
    if (before !== after) {
      clean_actions.push(desc);
    }
  };

  let prev;

  prev = text;
  text = removeInvisibleChars(text);
  track('清除零宽字符和BOM标记', prev, text);

  prev = text;
  text = normalizeFullHalfWidth(text);
  track('统一全半角字符（数字、字母、标点）', prev, text);

  prev = text;
  const typoFixResult = fixTyposWithActions(text);
  text = typoFixResult.text;
  if (typoFixResult.actions.length > 0) {
    clean_actions.push(...typoFixResult.actions);
  } else {
    track('修正OCR常见错别字和形近字', prev, text);
  }

  prev = text;
  text = normalizeWhitespace(text);
  track('归一化空白与换行', prev, text);

  prev = text;
  text = fixNumbering(text);
  track('修复编号格式（如 i.→1.）', prev, text);

  prev = text;
  text = fixMathSymbols(text);
  track('修复数学符号（如 x→×）', prev, text);

  prev = text;
  text = normalizeOptionLabels(text);
  track('统一选项编号格式（A．/A)/A、→A.）', prev, text);

  return {
    cleanedText: text,
    clean_actions,
  };
}

// ==================== 工具函数 ====================
function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

module.exports = {
  preprocessText,
  removeInvisibleChars,
  normalizeFullHalfWidth,
  fixTypos,
  fixTyposWithActions,
  normalizeWhitespace,
  fixNumbering,
  fixMathSymbols,
  normalizeOptionLabels,
};
