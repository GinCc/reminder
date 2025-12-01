// WebView 配置页面

import * as vscode from 'vscode';
import { Reminder, ReminderConfig, generateId, formatReminderSchedule, getReminderTypeLabel } from './types';
import { ReminderScheduler } from './scheduler';

export class ReminderSettingsPanel {
  public static currentPanel: ReminderSettingsPanel | undefined;
  private readonly panel: vscode.WebviewPanel;
  private readonly scheduler: ReminderScheduler;
  private readonly onDataChanged: () => void;
  private disposables: vscode.Disposable[] = [];

  private constructor(panel: vscode.WebviewPanel, scheduler: ReminderScheduler, onDataChanged: () => void) {
    this.panel = panel;
    this.scheduler = scheduler;
    this.onDataChanged = onDataChanged;

    this.panel.webview.html = this.getHtmlContent();

    this.panel.onDidDispose(() => this.dispose(), null, this.disposables);

    this.panel.webview.onDidReceiveMessage(
      async (message) => {
        switch (message.command) {
          case 'getReminders':
            this.sendReminders();
            break;
          case 'addReminder':
            await this.addReminder(message.reminder);
            break;
          case 'updateReminder':
            await this.updateReminder(message.reminder);
            break;
          case 'deleteReminder':
            await this.confirmAndDeleteReminder(message.id, message.name);
            break;
          case 'toggleReminder':
            await this.toggleReminder(message.id);
            break;
        }
      },
      null,
      this.disposables
    );
  }

  public static createOrShow(extensionUri: vscode.Uri, scheduler: ReminderScheduler, onDataChanged?: () => void): void {
    const column = vscode.window.activeTextEditor
      ? vscode.window.activeTextEditor.viewColumn
      : undefined;

    if (ReminderSettingsPanel.currentPanel) {
      ReminderSettingsPanel.currentPanel.panel.reveal(column);
      return;
    }

    const panel = vscode.window.createWebviewPanel(
      'reminderSettings',
      '定时提醒设置',
      column || vscode.ViewColumn.One,
      {
        enableScripts: true,
        retainContextWhenHidden: true
      }
    );

    ReminderSettingsPanel.currentPanel = new ReminderSettingsPanel(panel, scheduler, onDataChanged || (() => {}));
  }

  private sendReminders(): void {
    const reminders = this.scheduler.getReminders();
    this.panel.webview.postMessage({
      command: 'reminders',
      reminders: reminders.map(r => ({
        ...r,
        scheduleText: formatReminderSchedule(r.config),
        typeLabel: getReminderTypeLabel(r.config.type)
      }))
    });
  }

  private async addReminder(reminderData: any): Promise<void> {
    const reminder: Reminder = {
      id: generateId(),
      name: reminderData.name,
      message: reminderData.message,
      config: reminderData.config,
      enabled: true,
      createdAt: Date.now()
    };
    await this.scheduler.addReminder(reminder);
    this.sendReminders();
    this.onDataChanged();
    vscode.window.showInformationMessage(`已添加提醒: ${reminder.name}`);
  }

  private async updateReminder(reminderData: Reminder): Promise<void> {
    await this.scheduler.updateReminder(reminderData);
    this.sendReminders();
    this.onDataChanged();
  }

  private async deleteReminder(id: string): Promise<void> {
    await this.scheduler.deleteReminder(id);
    this.sendReminders();
    this.onDataChanged();
    vscode.window.showInformationMessage('提醒已删除');
  }

  private async confirmAndDeleteReminder(id: string, name: string): Promise<void> {
    const confirm = await vscode.window.showWarningMessage(
      `确定要删除提醒 "${name}" 吗？`,
      '确定',
      '取消'
    );
    if (confirm === '确定') {
      await this.deleteReminder(id);
    }
  }

  private async toggleReminder(id: string): Promise<void> {
    const reminders = this.scheduler.getReminders();
    const reminder = reminders.find(r => r.id === id);
    if (reminder) {
      reminder.enabled = !reminder.enabled;
      await this.scheduler.updateReminder(reminder);
      this.sendReminders();
      this.onDataChanged();
    }
  }

  private dispose(): void {
    ReminderSettingsPanel.currentPanel = undefined;
    this.panel.dispose();
    while (this.disposables.length) {
      const disposable = this.disposables.pop();
      if (disposable) {
        disposable.dispose();
      }
    }
  }

  private getHtmlContent(): string {
    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>定时提醒设置</title>
  <style>
    :root {
      --vscode-font-family: var(--vscode-editor-font-family, 'Segoe UI', sans-serif);
    }
    * {
      box-sizing: border-box;
    }
    body {
      font-family: var(--vscode-font-family);
      padding: 20px;
      color: var(--vscode-foreground);
      background-color: var(--vscode-editor-background);
    }
    h1 {
      font-size: 24px;
      margin-bottom: 20px;
      border-bottom: 1px solid var(--vscode-panel-border);
      padding-bottom: 10px;
    }
    .section {
      margin-bottom: 30px;
    }
    .section-title {
      font-size: 18px;
      margin-bottom: 15px;
      color: var(--vscode-textLink-foreground);
    }
    .reminder-list {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .reminder-item {
      background: var(--vscode-input-background);
      border: 1px solid var(--vscode-input-border);
      border-radius: 6px;
      padding: 15px;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .reminder-item.disabled {
      opacity: 0.5;
    }
    .reminder-info {
      flex: 1;
    }
    .reminder-name {
      font-weight: bold;
      font-size: 16px;
      margin-bottom: 5px;
    }
    .reminder-schedule {
      color: var(--vscode-descriptionForeground);
      font-size: 13px;
      margin-bottom: 3px;
    }
    .reminder-message {
      color: var(--vscode-descriptionForeground);
      font-size: 12px;
      font-style: italic;
    }
    .reminder-actions {
      display: flex;
      gap: 8px;
    }
    button {
      background: var(--vscode-button-background);
      color: var(--vscode-button-foreground);
      border: none;
      padding: 8px 16px;
      border-radius: 4px;
      cursor: pointer;
      font-size: 13px;
    }
    button:hover {
      background: var(--vscode-button-hoverBackground);
    }
    button.secondary {
      background: var(--vscode-button-secondaryBackground);
      color: var(--vscode-button-secondaryForeground);
    }
    button.danger {
      background: var(--vscode-errorForeground);
    }
    .form-group {
      margin-bottom: 15px;
    }
    label {
      display: block;
      margin-bottom: 5px;
      font-weight: 500;
    }
    input, select, textarea {
      width: 100%;
      padding: 8px 12px;
      background: var(--vscode-input-background);
      color: var(--vscode-input-foreground);
      border: 1px solid var(--vscode-input-border);
      border-radius: 4px;
      font-size: 14px;
    }
    input:focus, select:focus, textarea:focus {
      outline: none;
      border-color: var(--vscode-focusBorder);
    }
    textarea {
      resize: vertical;
      min-height: 60px;
    }
    .form-row {
      display: flex;
      gap: 15px;
    }
    .form-row .form-group {
      flex: 1;
    }
    .config-section {
      background: var(--vscode-input-background);
      padding: 15px;
      border-radius: 6px;
      margin-top: 10px;
    }
    .empty-state {
      text-align: center;
      padding: 40px;
      color: var(--vscode-descriptionForeground);
    }
    .modal {
      display: none;
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
      background: rgba(0, 0, 0, 0.5);
      z-index: 1000;
      justify-content: center;
      align-items: center;
    }
    .modal.active {
      display: flex;
    }
    .modal-content {
      background: var(--vscode-editor-background);
      border: 1px solid var(--vscode-panel-border);
      border-radius: 8px;
      padding: 25px;
      max-width: 500px;
      width: 90%;
      max-height: 80vh;
      overflow-y: auto;
    }
    .modal-title {
      font-size: 20px;
      margin-bottom: 20px;
    }
    .modal-actions {
      display: flex;
      justify-content: flex-end;
      gap: 10px;
      margin-top: 20px;
    }
    .type-badge {
      display: inline-block;
      background: var(--vscode-badge-background);
      color: var(--vscode-badge-foreground);
      padding: 2px 8px;
      border-radius: 10px;
      font-size: 11px;
      margin-left: 8px;
    }
    .checkbox-label {
      display: flex;
      align-items: center;
      gap: 8px;
      cursor: pointer;
    }
    .checkbox-label input[type="checkbox"] {
      width: 16px;
      height: 16px;
      margin: 0;
      cursor: pointer;
    }
  </style>
</head>
<body>
  <h1>⏰ 定时提醒设置</h1>

  <div class="section">
    <div class="section-title">我的提醒</div>
    <div id="reminderList" class="reminder-list">
      <div class="empty-state">暂无提醒，点击下方按钮添加</div>
    </div>
    <div style="margin-top: 15px;">
      <button onclick="showAddModal()">+ 添加新提醒</button>
    </div>
  </div>

  <!-- 添加/编辑提醒的模态框 -->
  <div id="modal" class="modal">
    <div class="modal-content">
      <div class="modal-title" id="modalTitle">添加提醒</div>
      <form id="reminderForm">
        <input type="hidden" id="reminderId">

        <div class="form-group">
          <label for="reminderName">提醒名称</label>
          <input type="text" id="reminderName" placeholder="例如：喝水提醒" required>
        </div>

        <div class="form-group">
          <label for="reminderMessage">提醒内容</label>
          <textarea id="reminderMessage" placeholder="提醒时显示的消息内容" required></textarea>
        </div>

        <div class="form-group">
          <label for="reminderType">提醒类型</label>
          <select id="reminderType" onchange="onTypeChange()">
            <option value="interval">间隔时间</option>
            <option value="daily">每天</option>
            <option value="weekly">每周</option>
            <option value="monthly">每月</option>
            <option value="yearly">每年</option>
            <option value="yearly_lunar">农历每年</option>
            <option value="once">一次性定时</option>
          </select>
        </div>

        <div class="config-section" id="configSection">
          <!-- 动态内容 -->
        </div>

        <div class="modal-actions">
          <button type="button" class="secondary" onclick="hideModal()">取消</button>
          <button type="submit">保存</button>
        </div>
      </form>
    </div>
  </div>

  <script>
    const vscode = acquireVsCodeApi();
    let reminders = [];

    // 初始化
    window.addEventListener('load', () => {
      vscode.postMessage({ command: 'getReminders' });
      onTypeChange();
    });

    // 接收消息
    window.addEventListener('message', (event) => {
      const message = event.data;
      if (message.command === 'reminders') {
        reminders = message.reminders;
        renderReminders();
      }
    });

    // 渲染提醒列表
    function renderReminders() {
      const list = document.getElementById('reminderList');
      if (reminders.length === 0) {
        list.innerHTML = '<div class="empty-state">暂无提醒，点击下方按钮添加</div>';
        return;
      }

      list.innerHTML = reminders.map(r => \`
        <div class="reminder-item \${r.enabled ? '' : 'disabled'}">
          <div class="reminder-info">
            <div class="reminder-name">
              \${escapeHtml(r.name)}
              <span class="type-badge">\${escapeHtml(r.typeLabel)}</span>
            </div>
            <div class="reminder-schedule">\${escapeHtml(r.scheduleText)}</div>
            <div class="reminder-message">"\${escapeHtml(r.message)}"</div>
          </div>
          <div class="reminder-actions">
            <button class="secondary" onclick="toggleReminder('\${r.id}')">\${r.enabled ? '禁用' : '启用'}</button>
            <button class="secondary" onclick="editReminder('\${r.id}')">编辑</button>
            <button class="danger" onclick="deleteReminder('\${r.id}', '\${escapeHtml(r.name).replace(/'/g, "\\\\'")}')">删除</button>
          </div>
        </div>
      \`).join('');
    }

    function escapeHtml(text) {
      const div = document.createElement('div');
      div.textContent = text;
      return div.innerHTML;
    }

    // 类型改变时更新配置表单
    function onTypeChange() {
      const type = document.getElementById('reminderType').value;
      const section = document.getElementById('configSection');

      let html = '';
      switch (type) {
        case 'interval':
          html = \`
            <div class="form-group">
              <label for="intervalMinutes">间隔时间（分钟）</label>
              <input type="number" id="intervalMinutes" min="1" value="30" required>
            </div>
          \`;
          break;

        case 'daily':
          html = \`
            <div class="form-row">
              <div class="form-group">
                <label for="dailyHour">小时</label>
                <input type="number" id="dailyHour" min="0" max="23" value="9" required>
              </div>
              <div class="form-group">
                <label for="dailyMinute">分钟</label>
                <input type="number" id="dailyMinute" min="0" max="59" value="0" required>
              </div>
            </div>
          \`;
          break;

        case 'weekly':
          html = \`
            <div class="form-group">
              <label for="weekDay">星期</label>
              <select id="weekDay">
                <option value="1">周一</option>
                <option value="2">周二</option>
                <option value="3">周三</option>
                <option value="4">周四</option>
                <option value="5">周五</option>
                <option value="6">周六</option>
                <option value="0">周日</option>
              </select>
            </div>
            <div class="form-row">
              <div class="form-group">
                <label for="weeklyHour">小时</label>
                <input type="number" id="weeklyHour" min="0" max="23" value="9" required>
              </div>
              <div class="form-group">
                <label for="weeklyMinute">分钟</label>
                <input type="number" id="weeklyMinute" min="0" max="59" value="0" required>
              </div>
            </div>
          \`;
          break;

        case 'monthly':
          html = \`
            <div class="form-group">
              <label for="monthDay">日期</label>
              <input type="number" id="monthDay" min="1" max="31" value="1" required>
            </div>
            <div class="form-row">
              <div class="form-group">
                <label for="monthlyHour">小时</label>
                <input type="number" id="monthlyHour" min="0" max="23" value="9" required>
              </div>
              <div class="form-group">
                <label for="monthlyMinute">分钟</label>
                <input type="number" id="monthlyMinute" min="0" max="59" value="0" required>
              </div>
            </div>
          \`;
          break;

        case 'yearly':
          html = \`
            <div class="form-row">
              <div class="form-group">
                <label for="yearMonth">月份</label>
                <input type="number" id="yearMonth" min="1" max="12" value="1" required>
              </div>
              <div class="form-group">
                <label for="yearDay">日期</label>
                <input type="number" id="yearDay" min="1" max="31" value="1" required>
              </div>
            </div>
            <div class="form-row">
              <div class="form-group">
                <label for="yearlyHour">小时</label>
                <input type="number" id="yearlyHour" min="0" max="23" value="9" required>
              </div>
              <div class="form-group">
                <label for="yearlyMinute">分钟</label>
                <input type="number" id="yearlyMinute" min="0" max="59" value="0" required>
              </div>
            </div>
          \`;
          break;

        case 'yearly_lunar':
          html = \`
            <div class="form-row">
              <div class="form-group">
                <label for="lunarMonth">农历月份</label>
                <select id="lunarMonth">
                  <option value="1">正月</option>
                  <option value="2">二月</option>
                  <option value="3">三月</option>
                  <option value="4">四月</option>
                  <option value="5">五月</option>
                  <option value="6">六月</option>
                  <option value="7">七月</option>
                  <option value="8">八月</option>
                  <option value="9">九月</option>
                  <option value="10">十月</option>
                  <option value="11">冬月</option>
                  <option value="12">腊月</option>
                </select>
              </div>
              <div class="form-group">
                <label for="lunarDay">农历日期</label>
                <input type="number" id="lunarDay" min="1" max="30" value="1" required>
              </div>
            </div>
            <div class="form-group">
              <label class="checkbox-label">
                <input type="checkbox" id="isLeapMonth">
                <span>闰月</span>
              </label>
            </div>
            <div class="form-row">
              <div class="form-group">
                <label for="lunarHour">小时</label>
                <input type="number" id="lunarHour" min="0" max="23" value="9" required>
              </div>
              <div class="form-group">
                <label for="lunarMinute">分钟</label>
                <input type="number" id="lunarMinute" min="0" max="59" value="0" required>
              </div>
            </div>
          \`;
          break;

        case 'once':
          // 获取当前时间作为默认值，往后推1小时
          const now = new Date();
          now.setHours(now.getHours() + 1);
          now.setMinutes(0);
          const defaultDate = now.toISOString().slice(0, 10);
          const defaultHour = now.getHours();
          html = \`
            <div class="form-group">
              <label for="onceDate">日期</label>
              <input type="date" id="onceDate" value="\${defaultDate}" required>
            </div>
            <div class="form-row">
              <div class="form-group">
                <label for="onceHour">小时</label>
                <input type="number" id="onceHour" min="0" max="23" value="\${defaultHour}" required>
              </div>
              <div class="form-group">
                <label for="onceMinute">分钟</label>
                <input type="number" id="onceMinute" min="0" max="59" value="0" required>
              </div>
            </div>
            <div class="form-group">
              <label for="repeatInterval">未确认时重复提醒间隔（分钟，0表示不重复）</label>
              <input type="number" id="repeatInterval" min="0" value="5" required>
              <div style="font-size: 12px; color: var(--vscode-descriptionForeground); margin-top: 4px;">
                类似闹钟贪睡功能，未确认时会按此间隔重复提醒
              </div>
            </div>
            <div class="form-group">
              <label class="checkbox-label">
                <input type="checkbox" id="autoDisable" checked>
                <span>确认后自动禁用（单次执行）</span>
              </label>
              <div style="font-size: 12px; color: var(--vscode-descriptionForeground); margin-top: 4px;">
                勾选后，确认提醒后此任务将自动禁用，不再触发
              </div>
            </div>
          \`;
          break;
      }

      section.innerHTML = html;
    }

    // 获取配置
    function getConfig() {
      const type = document.getElementById('reminderType').value;

      switch (type) {
        case 'interval':
          return {
            type: 'interval',
            minutes: parseInt(document.getElementById('intervalMinutes').value)
          };

        case 'daily':
          return {
            type: 'daily',
            hour: parseInt(document.getElementById('dailyHour').value),
            minute: parseInt(document.getElementById('dailyMinute').value)
          };

        case 'weekly':
          return {
            type: 'weekly',
            weekDay: parseInt(document.getElementById('weekDay').value),
            hour: parseInt(document.getElementById('weeklyHour').value),
            minute: parseInt(document.getElementById('weeklyMinute').value)
          };

        case 'monthly':
          return {
            type: 'monthly',
            day: parseInt(document.getElementById('monthDay').value),
            hour: parseInt(document.getElementById('monthlyHour').value),
            minute: parseInt(document.getElementById('monthlyMinute').value)
          };

        case 'yearly':
          return {
            type: 'yearly',
            month: parseInt(document.getElementById('yearMonth').value),
            day: parseInt(document.getElementById('yearDay').value),
            hour: parseInt(document.getElementById('yearlyHour').value),
            minute: parseInt(document.getElementById('yearlyMinute').value)
          };

        case 'yearly_lunar':
          return {
            type: 'yearly_lunar',
            lunarMonth: parseInt(document.getElementById('lunarMonth').value),
            lunarDay: parseInt(document.getElementById('lunarDay').value),
            hour: parseInt(document.getElementById('lunarHour').value),
            minute: parseInt(document.getElementById('lunarMinute').value),
            isLeapMonth: document.getElementById('isLeapMonth').checked
          };

        case 'once':
          const dateValue = document.getElementById('onceDate').value;
          const hourValue = parseInt(document.getElementById('onceHour').value);
          const minuteValue = parseInt(document.getElementById('onceMinute').value);
          const targetDate = new Date(dateValue);
          targetDate.setHours(hourValue, minuteValue, 0, 0);
          return {
            type: 'once',
            targetTime: targetDate.getTime(),
            repeatInterval: parseInt(document.getElementById('repeatInterval').value),
            autoDisable: document.getElementById('autoDisable').checked
          };
      }
    }

    // 显示添加模态框
    function showAddModal() {
      document.getElementById('modalTitle').textContent = '添加提醒';
      document.getElementById('reminderId').value = '';
      document.getElementById('reminderName').value = '';
      document.getElementById('reminderMessage').value = '';
      document.getElementById('reminderType').value = 'interval';
      onTypeChange();
      document.getElementById('modal').classList.add('active');
    }

    // 隐藏模态框
    function hideModal() {
      document.getElementById('modal').classList.remove('active');
    }

    // 编辑提醒
    function editReminder(id) {
      const reminder = reminders.find(r => r.id === id);
      if (!reminder) return;

      document.getElementById('modalTitle').textContent = '编辑提醒';
      document.getElementById('reminderId').value = reminder.id;
      document.getElementById('reminderName').value = reminder.name;
      document.getElementById('reminderMessage').value = reminder.message;
      document.getElementById('reminderType').value = reminder.config.type;
      onTypeChange();

      // 填充配置值
      setTimeout(() => {
        const config = reminder.config;
        switch (config.type) {
          case 'interval':
            document.getElementById('intervalMinutes').value = config.minutes;
            break;
          case 'daily':
            document.getElementById('dailyHour').value = config.hour;
            document.getElementById('dailyMinute').value = config.minute;
            break;
          case 'weekly':
            document.getElementById('weekDay').value = config.weekDay;
            document.getElementById('weeklyHour').value = config.hour;
            document.getElementById('weeklyMinute').value = config.minute;
            break;
          case 'monthly':
            document.getElementById('monthDay').value = config.day;
            document.getElementById('monthlyHour').value = config.hour;
            document.getElementById('monthlyMinute').value = config.minute;
            break;
          case 'yearly':
            document.getElementById('yearMonth').value = config.month;
            document.getElementById('yearDay').value = config.day;
            document.getElementById('yearlyHour').value = config.hour;
            document.getElementById('yearlyMinute').value = config.minute;
            break;
          case 'yearly_lunar':
            document.getElementById('lunarMonth').value = config.lunarMonth;
            document.getElementById('lunarDay').value = config.lunarDay;
            document.getElementById('lunarHour').value = config.hour;
            document.getElementById('lunarMinute').value = config.minute;
            document.getElementById('isLeapMonth').checked = config.isLeapMonth || false;
            break;
          case 'once':
            const targetDate = new Date(config.targetTime);
            document.getElementById('onceDate').value = targetDate.toISOString().slice(0, 10);
            document.getElementById('onceHour').value = targetDate.getHours();
            document.getElementById('onceMinute').value = targetDate.getMinutes();
            document.getElementById('repeatInterval').value = config.repeatInterval;
            document.getElementById('autoDisable').checked = config.autoDisable;
            break;
        }
      }, 0);

      document.getElementById('modal').classList.add('active');
    }

    // 删除提醒
    function deleteReminder(id, name) {
      vscode.postMessage({ command: 'deleteReminder', id, name });
    }

    // 切换提醒状态
    function toggleReminder(id) {
      vscode.postMessage({ command: 'toggleReminder', id });
    }

    // 表单提交
    document.getElementById('reminderForm').addEventListener('submit', (e) => {
      e.preventDefault();

      const id = document.getElementById('reminderId').value;
      const name = document.getElementById('reminderName').value;
      const message = document.getElementById('reminderMessage').value;
      const config = getConfig();

      if (id) {
        // 更新
        const existing = reminders.find(r => r.id === id);
        vscode.postMessage({
          command: 'updateReminder',
          reminder: { ...existing, name, message, config }
        });
      } else {
        // 添加
        vscode.postMessage({
          command: 'addReminder',
          reminder: { name, message, config }
        });
      }

      hideModal();
    });
  </script>
</body>
</html>`;
  }
}
