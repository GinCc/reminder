// 定时提醒插件主入口

import * as vscode from 'vscode';
import { ReminderScheduler } from './scheduler';
import { ReminderSettingsPanel } from './webview';
import { ReminderTreeDataProvider, ReminderTreeItem, PendingTreeItem } from './treeView';
import { Reminder, generateId, formatReminderSchedule } from './types';

let scheduler: ReminderScheduler;
let treeDataProvider: ReminderTreeDataProvider;
let statusBarItem: vscode.StatusBarItem;
let treeView: vscode.TreeView<any>;
let isActivated = false;

// 活跃的提醒超时定时器
const pendingTimeouts: Map<string, NodeJS.Timeout> = new Map();

export function activate(context: vscode.ExtensionContext) {
  // 防止重复激活
  if (isActivated) {
    console.log('定时提醒插件已经激活，跳过');
    return;
  }
  isActivated = true;
  console.log('定时提醒插件已激活');

  // 创建状态栏项
  statusBarItem = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Right,
    100
  );
  statusBarItem.command = 'reminder.openSettings';
  statusBarItem.show();
  context.subscriptions.push(statusBarItem);

  // 初始化调度器
  scheduler = new ReminderScheduler(
    context,
    (reminder, pendingId) => {
      showReminder(reminder, pendingId);
    },
    () => {
      // 待确认提醒变化时刷新
      treeDataProvider.refresh();
      updateStatusBar();
    }
  );

  // 启动调度器
  scheduler.start();

  // 初始化 TreeView
  treeDataProvider = new ReminderTreeDataProvider(scheduler);
  treeView = vscode.window.createTreeView('reminderList', {
    treeDataProvider,
    showCollapseAll: false
  });
  context.subscriptions.push(treeView);

  // 初始化状态栏
  updateStatusBar();

  // 监听窗口焦点变化，切换回来时更新角标
  const windowStateListener = vscode.window.onDidChangeWindowState((state) => {
    if (state.focused) {
      treeDataProvider.refresh();
      updateStatusBar();
    }
  });
  context.subscriptions.push(windowStateListener);

  // 注册命令：打开设置页面
  const openSettingsCommand = vscode.commands.registerCommand(
    'reminder.openSettings',
    () => {
      ReminderSettingsPanel.createOrShow(context.extensionUri, scheduler, () => {
        treeDataProvider.refresh();
      });
    }
  );

  // 注册命令：快速添加提醒
  const addReminderCommand = vscode.commands.registerCommand(
    'reminder.addReminder',
    async () => {
      await quickAddReminder();
      treeDataProvider.refresh();
    }
  );

  // 注册命令：列出所有提醒
  const listRemindersCommand = vscode.commands.registerCommand(
    'reminder.listReminders',
    async () => {
      await showRemindersList();
    }
  );

  // 注册命令：刷新列表
  const refreshListCommand = vscode.commands.registerCommand(
    'reminder.refreshList',
    () => {
      treeDataProvider.refresh();
      updateStatusBar();
    }
  );

  // 注册命令：切换提醒状态
  const toggleReminderCommand = vscode.commands.registerCommand(
    'reminder.toggleReminder',
    async (item: ReminderTreeItem) => {
      if (item && item.reminder) {
        item.reminder.enabled = !item.reminder.enabled;
        await scheduler.updateReminder(item.reminder);
        treeDataProvider.refresh();
        const status = item.reminder.enabled ? '启用' : '禁用';
        vscode.window.showInformationMessage(`已${status}提醒: ${item.reminder.name}`);
      }
    }
  );

  // 注册命令：删除提醒
  const deleteReminderCommand = vscode.commands.registerCommand(
    'reminder.deleteReminder',
    async (item: ReminderTreeItem) => {
      if (item && item.reminder) {
        const confirm = await vscode.window.showWarningMessage(
          `确定要删除提醒 "${item.reminder.name}" 吗？`,
          '确定',
          '取消'
        );
        if (confirm === '确定') {
          await scheduler.deleteReminder(item.reminder.id);
          treeDataProvider.refresh();
          vscode.window.showInformationMessage('提醒已删除');
        }
      }
    }
  );

  // 注册命令：编辑提醒
  const editReminderCommand = vscode.commands.registerCommand(
    'reminder.editReminder',
    (item: ReminderTreeItem) => {
      if (item && item.reminder) {
        ReminderSettingsPanel.createOrShow(context.extensionUri, scheduler, () => {
          treeDataProvider.refresh();
        });
      }
    }
  );

  // 注册命令：确认待处理提醒
  const confirmPendingCommand = vscode.commands.registerCommand(
    'reminder.confirmPending',
    async (item: PendingTreeItem) => {
      if (item && item.pending) {
        await scheduler.confirmPendingReminder(item.pending.id);
        // 清除该提醒的超时定时器
        const timeout = pendingTimeouts.get(item.pending.id);
        if (timeout) {
          clearTimeout(timeout);
          pendingTimeouts.delete(item.pending.id);
        }

        // 检查是否是一次性任务且需要自动禁用
        const reminders = scheduler.getReminders();
        const reminder = reminders.find(r => r.id === item.pending.reminderId);
        if (reminder && reminder.config.type === 'once' && reminder.config.autoDisable) {
          reminder.enabled = false;
          await scheduler.updateReminder(reminder);
          vscode.window.showInformationMessage(`一次性提醒 "${reminder.name}" 已完成并自动禁用`);
        } else {
          vscode.window.showInformationMessage('提醒已确认');
        }

        treeDataProvider.refresh();
        updateStatusBar();
      }
    }
  );

  // 注册命令：一键清除所有待确认提醒
  const clearAllPendingCommand = vscode.commands.registerCommand(
    'reminder.clearAllPending',
    async () => {
      const count = await scheduler.clearAllPendingReminders();
      // 清除所有超时定时器
      for (const timeout of pendingTimeouts.values()) {
        clearTimeout(timeout);
      }
      pendingTimeouts.clear();
      treeDataProvider.refresh();
      updateStatusBar();
      if (count > 0) {
        vscode.window.showInformationMessage(`已清除 ${count} 条待确认提醒`);
      } else {
        vscode.window.showInformationMessage('没有待确认的提醒');
      }
    }
  );

  context.subscriptions.push(
    openSettingsCommand,
    addReminderCommand,
    listRemindersCommand,
    refreshListCommand,
    toggleReminderCommand,
    deleteReminderCommand,
    editReminderCommand,
    confirmPendingCommand,
    clearAllPendingCommand
  );
}

export function deactivate() {
  isActivated = false;

  if (scheduler) {
    scheduler.stop();
  }

  // 清除所有超时定时器
  for (const timeout of pendingTimeouts.values()) {
    clearTimeout(timeout);
  }
  pendingTimeouts.clear();
}

/**
 * 更新状态栏和角标显示
 */
function updateStatusBar(): void {
  if (!scheduler || !statusBarItem || !treeView) {
    return;
  }
  const pendingCount = scheduler.getPendingCount();

  // 更新状态栏
  if (pendingCount > 0) {
    statusBarItem.text = `$(bell-dot) 提醒 (${pendingCount})`;
    statusBarItem.tooltip = `有 ${pendingCount} 条待确认提醒，点击查看`;
    statusBarItem.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
  } else {
    statusBarItem.text = '$(bell) 提醒';
    statusBarItem.tooltip = '点击打开提醒设置';
    statusBarItem.backgroundColor = undefined;
  }

  // 更新侧边栏视图角标
  if (treeView) {
    if (pendingCount > 0) {
      treeView.badge = {
        value: pendingCount,
        tooltip: `${pendingCount} 条待确认提醒`
      };
    } else {
      treeView.badge = undefined;
    }
  }
}

/**
 * 显示提醒通知
 */
function showReminder(reminder: Reminder, pendingId: string): void {
  const config = vscode.workspace.getConfiguration('reminder');
  const timeoutSeconds = config.get<number>('notificationTimeout', 30);

  // 设置超时定时器
  const timeout = setTimeout(async () => {
    // 超时后，提醒仍在待确认列表中，更新状态栏显示角标
    pendingTimeouts.delete(pendingId);
    treeDataProvider.refresh();
    updateStatusBar();
  }, timeoutSeconds * 1000);

  pendingTimeouts.set(pendingId, timeout);

  const actions = ['知道了', '暂停此提醒'];

  vscode.window
    .showInformationMessage(
      `⏰ ${reminder.name}: ${reminder.message}`,
      ...actions
    )
    .then(async (action) => {
      // 用户点击了按钮，清除超时定时器
      const existingTimeout = pendingTimeouts.get(pendingId);
      if (existingTimeout) {
        clearTimeout(existingTimeout);
        pendingTimeouts.delete(pendingId);
      }

      if (action === '知道了') {
        // 确认提醒
        await scheduler.confirmPendingReminder(pendingId);

        // 如果是一次性任务且配置了自动禁用，则禁用该提醒
        if (reminder.config.type === 'once' && reminder.config.autoDisable) {
          reminder.enabled = false;
          await scheduler.updateReminder(reminder);
          vscode.window.showInformationMessage(`一次性提醒 "${reminder.name}" 已完成并自动禁用`);
        }

        treeDataProvider.refresh();
        updateStatusBar();
      } else if (action === '暂停此提醒') {
        // 确认并暂停
        await scheduler.confirmPendingReminder(pendingId);
        reminder.enabled = false;
        await scheduler.updateReminder(reminder);
        treeDataProvider.refresh();
        updateStatusBar();
        vscode.window.showInformationMessage(`已暂停提醒: ${reminder.name}`);
      }
      // 如果用户没有点击任何按钮（关闭通知），提醒将保留在待确认列表中
    });
}

/**
 * 快速添加提醒
 */
async function quickAddReminder(): Promise<void> {
  // 输入提醒名称
  const name = await vscode.window.showInputBox({
    prompt: '输入提醒名称',
    placeHolder: '例如：喝水提醒'
  });

  if (!name) {
    return;
  }

  // 输入提醒内容
  const message = await vscode.window.showInputBox({
    prompt: '输入提醒内容',
    placeHolder: '提醒时显示的消息'
  });

  if (!message) {
    return;
  }

  // 选择提醒类型
  const typeOptions = [
    { label: '每30分钟', value: { type: 'interval' as const, minutes: 30 } },
    { label: '每小时', value: { type: 'interval' as const, minutes: 60 } },
    { label: '每2小时', value: { type: 'interval' as const, minutes: 120 } },
    { label: '每天上午9点', value: { type: 'daily' as const, hour: 9, minute: 0 } },
    { label: '每天下午6点', value: { type: 'daily' as const, hour: 18, minute: 0 } },
    { label: '自定义...', value: null }
  ];

  const selectedType = await vscode.window.showQuickPick(typeOptions, {
    placeHolder: '选择提醒频率'
  });

  if (!selectedType) {
    return;
  }

  if (selectedType.value === null) {
    // 打开设置页面进行更详细的配置
    vscode.commands.executeCommand('reminder.openSettings');
    return;
  }

  // 创建提醒
  const reminderToAdd: Reminder = {
    id: generateId(),
    name,
    message,
    config: selectedType.value,
    enabled: true,
    createdAt: Date.now()
  };

  await scheduler.addReminder(reminderToAdd);
  vscode.window.showInformationMessage(`已添加提醒: ${name}`);
}

/**
 * 显示提醒列表
 */
async function showRemindersList(): Promise<void> {
  const reminders = scheduler.getReminders();

  if (reminders.length === 0) {
    const action = await vscode.window.showInformationMessage(
      '暂无提醒',
      '添加提醒'
    );
    if (action === '添加提醒') {
      vscode.commands.executeCommand('reminder.addReminder');
    }
    return;
  }

  const items = reminders.map((r) => ({
    label: `${r.enabled ? '$(bell)' : '$(bell-slash)'} ${r.name}`,
    description: formatReminderSchedule(r.config),
    detail: r.message,
    reminder: r
  }));

  const selected = await vscode.window.showQuickPick(items, {
    placeHolder: '选择要管理的提醒'
  });

  if (!selected) {
    return;
  }

  const actions = [
    selected.reminder.enabled ? '禁用' : '启用',
    '删除',
    '编辑（打开设置）'
  ];

  const action = await vscode.window.showQuickPick(actions, {
    placeHolder: `管理: ${selected.reminder.name}`
  });

  if (!action) {
    return;
  }

  switch (action) {
    case '启用':
    case '禁用':
      selected.reminder.enabled = !selected.reminder.enabled;
      await scheduler.updateReminder(selected.reminder);
      vscode.window.showInformationMessage(
        `已${action}提醒: ${selected.reminder.name}`
      );
      break;

    case '删除':
      const confirm = await vscode.window.showWarningMessage(
        `确定要删除提醒 "${selected.reminder.name}" 吗？`,
        '确定',
        '取消'
      );
      if (confirm === '确定') {
        await scheduler.deleteReminder(selected.reminder.id);
        vscode.window.showInformationMessage('提醒已删除');
      }
      break;

    case '编辑（打开设置）':
      vscode.commands.executeCommand('reminder.openSettings');
      break;
  }
}
