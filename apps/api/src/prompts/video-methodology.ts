import { loadTemplate } from './template-loader';

const VIDEO_MODE_TEMPLATE_MAP: Record<string, string> = {
  '首尾帧': 'system-video-first-last',
  '全能参考': 'system-video-universal',
  '智能多帧': 'system-video-multiframe',
  '主体参考': 'system-video-subject',
};

function getDurationGuide(duration?: string): string {
  if (!duration) return '';
  return `
### 时长匹配

当前视频时长设置为 ${duration}。
- 如果使用分时间段型结构，所有时间段的总和必须覆盖 0-${duration} 的完整区间
- 分镜数量和每个分镜的 duration 总和应与 ${duration} 匹配
- 视频延长场景下，生成时长是新增部分的时长，不是总时长
`;
}

export function buildVideoMethodology(
  videoMode?: string,
  duration?: string,
): string {
  const base = loadTemplate('system-video-base');

  const modeTemplateName = videoMode
    ? VIDEO_MODE_TEMPLATE_MAP[videoMode] || 'system-video-default'
    : 'system-video-default';
  const modeGuide = loadTemplate(modeTemplateName);

  return base + '\n' + modeGuide + getDurationGuide(duration);
}
