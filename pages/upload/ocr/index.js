import { normalizeText, parseStructuredData } from '../../../utils/formatEngine';

Page({
  data: {
    tempFilePath: '',
    status: 'loading',     // 'loading' | 'ready'
    loadingText: '正在提取文字...',
    ocrSuccess: true,
    fileID: '',

    // 核心文本状态
    rawText: '',
    stem: '',
    options: [],
    answer: '',
    analysis: '',
    knowledge_points: '',
    tags: '',

    // 引擎自动填充字段
    engineConfidence: 0,
    engineNeedsReview: false,
    engineReviewReasons: [],
    engineTags: [],
    engineLoading: false,
    engineDone: false,

    // 编辑历史（首项为初始图片OCR结果）
    history: [],

    // 选项配置
    subjects: [
      { label: '语文', type: 'chinese' },
      { label: '数学', type: 'math' },
      { label: '英语', type: 'english' },
      { label: '物理', type: 'physics' },
      { label: '化学', type: 'chemistry' },
      { label: '生物', type: 'biology' }
    ],
    subjectIndex: 0, // 默认高亮第一个
    
    questionTypes: [
      { label: '选择题', value: 'choice' },
      { label: '填空题', value: 'blank' },
      { label: '解答题', value: 'essay' }
    ],
    typeIndex: 0,

    masteryLevels: [
      { label: '未掌握 (1星)', value: 1 },
      { label: '模糊 (3星)', value: 3 },
      { label: '已掌握 (5星)', value: 5 }
    ],
    masteryIndex: 0,
    
    difficulties: ['简单', '中等', '困难'],
    difficultyIndex: 1, // 默认中等
  },

  onLoad(options) {
    if (options.filePath) {
      this.setData({ tempFilePath: decodeURIComponent(options.filePath) });
      this.processImage(this.data.tempFilePath);
    } else {
      wx.showToast({ title: '无图片参数，请手动输入', icon: 'none' });
      this.setData({ status: 'ready', ocrSuccess: false });
      this.pushHistory();
    }
  },

  async processImage(filePath) {
    this.setData({ status: 'loading', loadingText: '正在上传图片...' });
    try {
      const uploadRes = await wx.cloud.uploadFile({
        cloudPath: `error_images/${Date.now()}-${Math.random().toString(36).slice(2)}.png`,
        filePath: filePath,
      });
      const fileID = uploadRes.fileID;
      this.setData({ fileID, loadingText: '正在提取题目文字...' });

      const ocrRes = await wx.cloud.callFunction({
        name: 'upload',
        data: { action: 'ocr', fileID },
      });

      if (ocrRes.result && ocrRes.result.code === 0) {
        const fullText = (ocrRes.result.data && ocrRes.result.data.fullText) || '';
        if (fullText.trim()) {
          const { stem, options, answer, analysis } = parseStructuredData(fullText);
          const isChoice = options && options.length > 0;
          this.setData({
            rawText: fullText,
            stem, options, answer, analysis,
            typeIndex: isChoice ? 0 : 2, // 自动切到选择或解答
            status: 'ready', ocrSuccess: true
          });
          this.pushHistory(); // 记录初版
          // OCR 成功后自动调用结构化引擎
          this.autoEnrich(fullText);
        } else {
          this.setData({ status: 'ready', ocrSuccess: false });
          this.pushHistory();
        }
      } else {
        this.setData({ status: 'ready', ocrSuccess: false });
        wx.showToast({ title: '识别失败，请手动输入', icon: 'none' });
        this.pushHistory();
      }
    } catch (err) {
      console.error(err);
      this.setData({ status: 'ready', ocrSuccess: false });
      wx.showToast({ title: '网络异常，请手动输入', icon: 'none' });
      this.pushHistory();
    }
  },

  previewImage() {
    wx.previewImage({ urls: [this.data.tempFilePath] });
  },

  // 输入绑定
  onInputStem(e) { this.setData({ stem: e.detail.value }); },
  onInputOption(e) {
    const idx = e.currentTarget.dataset.index;
    const { options } = this.data;
    options[idx] = e.detail.value;
    this.setData({ options });
  },
  onInputAnswer(e) { this.setData({ answer: e.detail.value }); },
  onInputAnalysis(e) { this.setData({ analysis: e.detail.value }); },
  onInputKnowledge(e) { this.setData({ knowledge_points: e.detail.value }); },
  onInputTags(e) { this.setData({ tags: e.detail.value }); },
  
  onBlurField() {
    this.pushHistory();
  },

  // 点击横向学科Tab
  onSelectSubject(e) {
    this.setData({ subjectIndex: e.currentTarget.dataset.index });
  },

  onTypeChange(e) { this.setData({ typeIndex: e.detail.value }); },
  onMasteryChange(e) { this.setData({ masteryIndex: e.detail.value }); },
  onDifficultyChange(e) { this.setData({ difficultyIndex: e.detail.value }); },

  // 工具栏：一键格式整理
  formatText() {
    const { stem, options, answer, analysis } = this.data;
    this.setData({
      stem: normalizeText(stem),
      options: options.map(o => normalizeText(o)),
      answer: normalizeText(answer),
      analysis: normalizeText(analysis)
    });
    wx.showToast({ title: '已格式化', icon: 'success' });
    this.pushHistory();
  },

  // === 题干片段快速提取逻辑 ===
  extractTextFromStem(callback) {
    if (this._isExtracting) return;
    this._isExtracting = true;
    setTimeout(() => { this._isExtracting = false; }, 300);

    wx.getSelectedTextRange({
      success: (res) => {
        if (res.start >= 0 && res.end > res.start) {
          const selectedText = this.data.stem.substring(res.start, res.end);
          callback(selectedText, res.start, res.end);
        } else {
          wx.showToast({ title: '请先在题干中选中文本', icon: 'none' });
        }
      },
      fail: (err) => {
        console.warn('提取文字失败', err);
        // PC端或者部分模拟器由于事件机制不同容易导致焦点丢失
        // 增加兜底方案：尝试读取剪贴板
        wx.getClipboardData({
          success: (info) => {
            const clipboardText = (info.data || '').trim();
            if (clipboardText && this.data.stem.includes(clipboardText)) {
              const start = this.data.stem.indexOf(clipboardText);
              callback(clipboardText, start, start + clipboardText.length);
            } else {
              wx.showToast({ title: '无法获取。如果是电脑端，请先“复制”该文本再点击提取', icon: 'none', duration: 3000 });
            }
          },
          fail: () => {
            wx.showToast({ title: '无法获取。如果是电脑端，请先“复制”该文本再点击提取', icon: 'none', duration: 3000 });
          }
        });
      }
    });
  },

  extractToOption(e) {
    const idx = e.currentTarget.dataset.index;
    this.extractTextFromStem((text) => {
      const { options } = this.data;
      options[idx] = (options[idx] || '') + text;
      this.setData({ options });
      wx.showToast({ title: '已提取到选项', icon: 'success' });
      this.pushHistory();
    });
  },

  extractToAnswer() {
    this.extractTextFromStem((text) => {
      this.setData({ answer: (this.data.answer || '') + text });
      wx.showToast({ title: '已提取到答案', icon: 'success' });
      this.pushHistory();
    });
  },

  extractToAnalysis() {
    this.extractTextFromStem((text) => {
      this.setData({ analysis: (this.data.analysis || '') + text });
      wx.showToast({ title: '已提取到解析', icon: 'success' });
      this.pushHistory();
    });
  },

  extractToKnowledge() {
    this.extractTextFromStem((text) => {
      const old = this.data.knowledge_points ? this.data.knowledge_points + ',' : '';
      this.setData({ knowledge_points: old + text });
      wx.showToast({ title: '已提取到知识点', icon: 'success' });
      this.pushHistory();
    });
  },

  markRedInStem() {
    this.extractTextFromStem((text, start, end) => {
      const { stem } = this.data;
      const wrappedText = `<span style="color:#c62828;background:#ffebef;padding:0 2px;border-radius:2px;font-weight:bold;">${text}</span>`;
      const newStem = stem.substring(0, start) + wrappedText + stem.substring(end);
      this.setData({ stem: newStem });
      wx.showToast({ title: '已标注红底', icon: 'success' });
      this.pushHistory();
    });
  },


  /**
   * 自动调用结构化引擎填充答案/解析/知识点
   */
  async autoEnrich(fullText) {
    const { subjectIndex, subjects, questionTypes, typeIndex } = this.data;
    const subject = subjects[subjectIndex] ? subjects[subjectIndex].type : 'math';
    const questionType = questionTypes[typeIndex] ? questionTypes[typeIndex].value : undefined;

    this.setData({ engineLoading: true });

    try {
      const res = await wx.cloud.callFunction({
        name: 'questionEngine',
        data: {
          action: 'processOne',
          text: fullText,
          subject,
          questionType,
        },
      });

      if (res.result && res.result.code === 0) {
        const d = res.result.data;

        // 用引擎结果填充空字段（不覆盖用户已编辑的内容）
        const updates = {};
        if (!this.data.answer && d.answer) updates.answer = d.answer;
        if (!this.data.analysis && d.analysis) updates.analysis = d.analysis;
        if (d.question && !this.data.stem) updates.stem = d.question;
        if (d.options && d.options.length > 0 && this.data.options.length === 0) {
          updates.options = d.options;
        }
        if (d.knowledge_tags && d.knowledge_tags.length > 0 && !this.data.knowledge_points) {
          updates.knowledge_points = d.knowledge_tags.map(t => t.tag).join(',');
        }

        // 引擎元数据
        updates.engineConfidence = d.engine_confidence || 0;
        updates.engineNeedsReview = d.needs_review || false;
        updates.engineReviewReasons = d.review_reasons || [];
        updates.engineTags = d.knowledge_tags || [];
        updates.engineDone = true;
        updates.engineLoading = false;

        this.setData(updates);
        this.pushHistory();

        if (d.needs_review) {
          wx.showToast({ title: '建议人工复核', icon: 'none', duration: 2000 });
        } else {
          wx.showToast({ title: '智能填充完成', icon: 'success' });
        }
      } else {
        this.setData({ engineLoading: false, engineDone: false });
      }
    } catch (err) {
      console.warn('结构化引擎调用失败（不影响主流程）:', err);
      this.setData({ engineLoading: false, engineDone: false });
    }
  },

  // 工具栏：恢复原文
  restoreText() {
    const init = this.data.history[0];
    if (init) {
      this.setData({ stem: init.stem, options: [...(init.options || [])], answer: init.answer, analysis: init.analysis });
      wx.showToast({ title: '已恢复 OCR 原文', icon: 'none' });
      this.pushHistory();
    }
  },

  // 工具栏：撤销
  undoText() {
    const { history } = this.data;
    if (history.length > 1) {
      history.pop(); // 弹出当前状态
      const prev = history[history.length - 1]; // 上一个状态
      this.setData({ stem: prev.stem, options: [...(prev.options || [])], answer: prev.answer, analysis: prev.analysis, history });
      wx.showToast({ title: '已撤销', icon: 'none' });
    } else {
      wx.showToast({ title: '无法再撤销了', icon: 'none' });
    }
  },

  pushHistory() {
    const { stem, options, answer, analysis, history } = this.data;
    const current = { stem, options: [...(options || [])], answer, analysis };
    
    // 如果和上一个记录一模一样则不存
    if (history.length > 0) {
      const last = history[history.length - 1];
      if (last.stem === stem && JSON.stringify(last.options) === JSON.stringify(options) && last.answer === answer && last.analysis === analysis) return;
    }
    
    history.push(current);
    if (history.length > 10) history.shift(); // 最多保存10步
    this.setData({ history });
  },

  async submit() {
    const { stem, options, answer, analysis, rawText, history } = this.data;
    const { knowledge_points, tags, difficultyIndex, difficulties } = this.data;
    const { subjectIndex, subjects, masteryLevels, masteryIndex, fileID, questionTypes, typeIndex } = this.data;
    
    if (subjectIndex < 0) return wx.showToast({ title: '请选择所属学科', icon: 'none' });
    if (!stem.trim()) return wx.showToast({ title: '题干内容不能为空', icon: 'none' });

    // 组装向下兼容的 fallback content
    let fallbackContent = stem.trim();
    if (options && options.length > 0) {
      const validOptions = options.filter(o => o.trim());
      if (validOptions.length > 0) {
        fallbackContent += '\n\n' + validOptions.join('\n');
      }
    }
    if (answer.trim()) fallbackContent += `\n\n【答案】\n${answer.trim()}`;
    if (analysis.trim()) fallbackContent += `\n\n【解析】\n${analysis.trim()}`;

    wx.showLoading({ title: '保存中...' });
    try {
      const addRes = await wx.cloud.callFunction({
        name: 'errorQuestion',
        data: {
          action: 'add',
          subject: subjects[subjectIndex].label,
          subjectType: subjects[subjectIndex].type,
          content: fallbackContent,           // 满足老详情展示逻辑
          imageFileID: fileID,
          mastery: masteryLevels[masteryIndex].value,
          // 结构化和质量字段
          raw_text: rawText,
          questionType: questionTypes[typeIndex].value,
          structuredData: {
            stem: stem.trim(),
            options: (options || []).map(o => o.trim()).filter(Boolean),
            answer: answer.trim(),
            analysis: analysis.trim(),
            knowledge_points: knowledge_points.trim(),
            tags: tags.split(/[,，\s]+/).filter(Boolean),
            difficulty: difficulties[difficultyIndex]
          },
          formatVersion: 2,
          // 引擎自动填充字段
          answer: answer.trim(),
          analysis: analysis.trim(),
          knowledge_tags: this.data.engineTags || [],
          engine_confidence: this.data.engineConfidence || 0,
          needs_review: this.data.engineNeedsReview || false,
          review_status: this.data.engineNeedsReview ? 'pending' : 'none',
        },
      });
      wx.hideLoading();
      if (addRes.result && addRes.result.code === 0) {
        wx.showToast({ title: '保存成功', icon: 'success' });
        setTimeout(() => {
          wx.reLaunch({ url: '/pages/mistake/list/index' });
        }, 1500);
      } else {
        wx.showToast({ title: addRes.result.message || '保存失败', icon: 'none' });
      }
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: '网络报错', icon: 'none' });
    }
  }
});