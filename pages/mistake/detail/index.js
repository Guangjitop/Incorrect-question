Page({
  data: {
    detail: null,
    isEditing: false,
    editData: {}
  },
  
  onLoad(options) {
    const item = wx.getStorageSync('current_mistake_detail');
    if (item) {
      const formatHtml = (text) => text ? text.replace(/\n/g, '<br/>') : '';
      if (item.formatVersion === 2 && item.structuredData) {
        item.formattedStem = formatHtml(item.structuredData.stem || '-');
        item.formattedAnswer = formatHtml(item.structuredData.answer || item.answer || '-');
        item.formattedAnalysis = formatHtml(item.structuredData.analysis || item.analysis || '暂无解析');
        if (item.structuredData.options) item.formattedOptions = item.structuredData.options.map(opt => formatHtml(opt));
      } else {
        item.formattedContent = formatHtml(item.content);
      }
      this.setData({ 
        detail: item,
        editData: {
          content: item.content || '',
          stem: item.structuredData?.stem || '',
          options: item.structuredData?.options ? [...item.structuredData.options] : [],
          answer: item.structuredData?.answer || item.answer || '',
          analysis: item.structuredData?.analysis || item.analysis || ''
        }
      });
    } else {
      wx.showToast({ title: '获取详情失败', icon: 'none' });
      setTimeout(() => wx.navigateBack(), 1500);
    }
  },

  previewImage() {
    if (this.data.detail && this.data.detail.imageFileID) {
      wx.previewImage({ urls: [this.data.detail.imageFileID] });
    }
  },
  
  goBack() {
    wx.navigateBack();
  },

  toggleEdit() {
    this.setData({ isEditing: !this.data.isEditing });
  },

  markRed(e) {
    if (this._isExtracting) return;
    this._isExtracting = true;
    setTimeout(() => { this._isExtracting = false; }, 300);

    const field = e.currentTarget.dataset.field;
    const index = e.currentTarget.dataset.index;
    
    wx.getSelectedTextRange({
      success: (res) => {
        if (res.start >= 0 && res.end > res.start) {
          this._applyMarkRed(field, index, res.start, res.end);
        } else {
          wx.showToast({ title: '请先选中文本', icon: 'none' });
        }
      },
      fail: (err) => {
        wx.getClipboardData({
          success: (info) => {
            const clipboardText = (info.data || '').trim();
            if (clipboardText) {
              const currentText = this._getFieldValue(field, index);
              const start = currentText.indexOf(clipboardText);
              if (start !== -1) {
                this._applyMarkRed(field, index, start, start + clipboardText.length);
                return;
              }
            }
            wx.showToast({ title: '电脑端请先复制文本', icon: 'none', duration: 2500 });
          },
          fail: () => {
            wx.showToast({ title: '电脑端请先复制文本', icon: 'none', duration: 2500 });
          }
        });
      }
    });
  },

  _getFieldValue(field, index) {
    if (field === 'options' && index !== undefined) {
      return this.data.editData.options[index] || '';
    }
    return this.data.editData[field] || '';
  },

  _applyMarkRed(field, index, start, end) {
    const currentText = this._getFieldValue(field, index);
    const text = currentText.substring(start, end);
    const wrappedText = `<span style="color:#c62828;background:#ffebef;padding:0 2px;border-radius:2px;font-weight:bold;">${text}</span>`;
    const newText = currentText.substring(0, start) + wrappedText + currentText.substring(end);

    if (field === 'options' && index !== undefined) {
      const { options } = this.data.editData;
      options[index] = newText;
      this.setData({ 'editData.options': options });
    } else {
      this.setData({ [`editData.${field}`]: newText });
    }
    wx.showToast({ title: '已标注红底', icon: 'success' });
  },

  onInputContent(e) { this.setData({ 'editData.content': e.detail.value }); },
  onInputStem(e) { this.setData({ 'editData.stem': e.detail.value }); },
  onInputOption(e) {
    const idx = e.currentTarget.dataset.index;
    const { options } = this.data.editData;
    options[idx] = e.detail.value;
    this.setData({ 'editData.options': options });
  },
  onInputAnswer(e) { this.setData({ 'editData.answer': e.detail.value }); },
  onInputAnalysis(e) { this.setData({ 'editData.analysis': e.detail.value }); },

  async saveEdit() {
    const { detail, editData } = this.data;
    wx.showLoading({ title: '保存中...' });

    let updateData = {};
    if (detail.formatVersion === 2) {
      // V2版本：更新 structureData 以及兼容的 content
      const sd = { ...detail.structuredData, ...editData };
      updateData.structuredData = {
        stem: sd.stem,
        options: sd.options,
        answer: sd.answer,
        analysis: sd.analysis,
        knowledge_points: sd.knowledge_points,
        tags: sd.tags,
        difficulty: sd.difficulty
      };
      // 更新外层引用
      updateData.answer = sd.answer;
      updateData.analysis = sd.analysis;
      
      // 组装 fallback content
      let fallbackContent = sd.stem.trim();
      if (sd.options && sd.options.length > 0) {
        fallbackContent += '\n\n' + sd.options.filter(Boolean).join('\n');
      }
      if (sd.answer.trim()) fallbackContent += `\n\n【答案】\n${sd.answer.trim()}`;
      if (sd.analysis.trim()) fallbackContent += `\n\n【解析】\n${sd.analysis.trim()}`;
      updateData.content = fallbackContent;
    } else {
      // 旧版本：只更新 content
      updateData.content = editData.content.trim();
    }

    try {
      const res = await wx.cloud.callFunction({
        name: 'errorQuestion',
        data: {
          action: 'update',
          id: detail._id,
          updateData
        }
      });
      wx.hideLoading();
      if (res.result && res.result.code === 0) {
        wx.showToast({ title: '更新成功', icon: 'success' });
        // 更新本地数据
        const formatHtml = (text) => text ? text.replace(/\n/g, '<br/>') : '';
        const sd = updateData.structuredData || detail.structuredData;
        const fmtStem = formatHtml(sd?.stem || '-');
        const fmtAns = formatHtml(updateData.answer || detail.answer || '-');
        const fmtAna = formatHtml(updateData.analysis || detail.analysis || '暂无解析');
        const fmtOpts = sd?.options ? sd.options.map(o => formatHtml(o)) : null;
        const fmtCt = formatHtml(updateData.content || detail.content);

        this.setData({ 
          isEditing: false,
          'detail.content': updateData.content,
          'detail.structuredData': sd,
          'detail.answer': updateData.answer || detail.answer,
          'detail.analysis': updateData.analysis || detail.analysis,
          'detail.formattedStem': fmtStem,
          'detail.formattedAnswer': fmtAns,
          'detail.formattedAnalysis': fmtAna,
          'detail.formattedOptions': fmtOpts,
          'detail.formattedContent': fmtCt
        });
        wx.setStorageSync('current_mistake_detail', this.data.detail);
      } else {
        wx.showToast({ title: res.result.message || '更新失败', icon: 'none' });
      }
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: '网络报错', icon: 'none' });
    }
  }
});