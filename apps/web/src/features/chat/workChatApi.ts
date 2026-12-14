import { api } from '../../lib/api';

export type WorkChatMessage = {
  id: string;
  body: string;
  createdAt: string;
  authorId: string;
  authorName: string;
  mine: boolean;
};

export type EmpChatThread = {
  employeeId: string;
  messages: WorkChatMessage[];
};

export type TaskChatThread = {
  taskId: string;
  taskNumber?: string | null;
  title?: string;
  messages: WorkChatMessage[];
};

export function fetchEmployeeChat(employeeId: string) {
  return api<EmpChatThread>(`/employees/${employeeId}/chat`);
}

export function sendEmployeeChat(employeeId: string, body: string) {
  return api<WorkChatMessage>(`/employees/${employeeId}/chat`, {
    method: 'POST',
    body: JSON.stringify({ body }),
  });
}

export function fetchEmployeeChatUnread(employeeIds?: string[]) {
  const q =
    employeeIds && employeeIds.length
      ? `?employeeIds=${encodeURIComponent(employeeIds.join(','))}`
      : '';
  return api<{ byEmployeeId: Record<string, number>; total: number }>(
    `/employees/chat/unread${q}`,
  );
}

export function fetchTaskChat(taskId: string) {
  return api<TaskChatThread>(`/it/tasks/${taskId}/comments`);
}

export function sendTaskChat(taskId: string, body: string) {
  return api<WorkChatMessage>(`/it/tasks/${taskId}/comments`, {
    method: 'POST',
    body: JSON.stringify({ body }),
  });
}

export function fetchTaskChatUnread(taskIds?: string[]) {
  const q =
    taskIds && taskIds.length
      ? `?taskIds=${encodeURIComponent(taskIds.join(','))}`
      : '';
  return api<{ byTaskId: Record<string, number>; total: number }>(
    `/it/tasks/chat/unread${q}`,
  );
}
