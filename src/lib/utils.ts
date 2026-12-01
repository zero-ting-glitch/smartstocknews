import { SPECIES } from './taxonomy';

/**
 * 相对时间格式化
 */
export function timeAgo(date: Date | string | null): string {
  if (!date) return '';
  const d = typeof date === 'string' ? new Date(date) : date;
  if (isNaN(d.getTime())) return '';
  const now = new Date();
  const seconds = Math.floor((now.getTime() - d.getTime()) / 1000);

  if (seconds < 60) return '刚刚';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}分钟前`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}小时前`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)}天前`;
  return `${Math.floor(seconds / 604800)}周前`;
}

/**
 * 时间格式化 HH:MM
 */
export function formatTime(date: Date | string | null): string {
  if (!date) return '--:--';
  const d = typeof date === 'string' ? new Date(date) : date;
  if (isNaN(d.getTime())) return '--:--';
  return d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
}

/**
 * 短日期格式化
 */
export function formatDateShort(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  const month = d.getMonth() + 1;
  const day = d.getDate();
  const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const weekday = weekdays[d.getDay()];
  return `${month}月${day}日 ${weekday}`;
}

/**
 * 日期格式化（中文）
 */
export function formatDate(date: Date): string {
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const weekday = weekdays[date.getDay()];
  return `${month}月${day}日 ${weekday}`;
}

/**
 * 判断是否是今天
 */
export function isToday(date: Date): boolean {
  const today = new Date();
  return (
    date.getDate() === today.getDate() &&
    date.getMonth() === today.getMonth() &&
    date.getFullYear() === today.getFullYear()
  );
}

/**
 * 判断是否是昨天
 */
export function isYesterday(date: Date): boolean {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  return (
    date.getDate() === yesterday.getDate() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getFullYear() === yesterday.getFullYear()
  );
}

/**
 * 获取日期标签（今天/昨天/具体日期）
 */
export function getDateLabel(date: Date): { main: string; sub: string } {
  if (date.getTime() === 0) return { main: '其他', sub: '' };
  if (isToday(date)) {
    return { main: '今天', sub: formatDate(date) };
  }
  if (isYesterday(date)) {
    return { main: '昨天', sub: formatDate(date) };
  }
  return { main: formatDate(date), sub: '' };
}

/**
 * 物种标签颜色映射
 *
 * 唯一来源是 taxonomy.ts 的 SPECIES，这里只做扁平化导出，
 * 避免出现「加了一个物种但 CSS/映射没跟上」的两处维护。
 */
export const speciesColors: Record<string, string> = Object.fromEntries(
  Object.entries(SPECIES).map(([key, def]) => [key, def.color]),
);

/**
 * 物种中文名映射
 */
export const speciesNames: Record<string, string> = Object.fromEntries(
  Object.entries(SPECIES).map(([key, def]) => [key, def.name]),
);

/** 取物种主题色，未知值回落为中性灰 */
export function speciesColor(key: string): string {
  return SPECIES[key]?.color ?? '#94a3b8';
}

/**
 * 主题色 → 低透明度底色。
 * 标签改用内联取色后，新增物种不必再往 globals.css 里补一条 .tag-xxx。
 */
export function tint(hex: string, alpha = 0.08): string {
  const value = hex.replace('#', '');
  if (value.length !== 6) return `rgba(148, 163, 184, ${alpha})`;
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** 主题色压暗，保证 11px 小字在白底上可读 */
export function shade(hex: string, factor = 0.72): string {
  const value = hex.replace('#', '');
  if (value.length !== 6) return '#475569';
  const channel = (start: number) => {
    const next = Math.round(parseInt(value.slice(start, start + 2), 16) * factor);
    return Math.min(255, Math.max(0, next)).toString(16).padStart(2, '0');
  };
  return `#${channel(0)}${channel(2)}${channel(4)}`;
}

/**
 * 信源等级标签颜色
 */
export const tierColors: Record<string, string> = {
  'T1': '#34d399',
  'T1.5': '#22d3ee',
  'T2': '#94a3b8',
};

/**
 * 信源分类 Emoji 映射
 */
export const sourceTypeEmoji: Record<string, string> = {
  '微信公众号': '💬',
  '行业新闻站': '📰',
  '技术博客': '📝',
  '厂商官网': '🏭',
  '政府/协会/政策公告': '📋',
  'X/Twitter': '🐦',
};
