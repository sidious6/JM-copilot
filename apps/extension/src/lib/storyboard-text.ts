import type { ShotItem } from '@aigc/shared';

/** 分镜块之间的分隔，便于在即梦正文里区分各镜 */
export const STORYBOARD_SHOT_BLOCK_SEP = '\n\n————————\n\n';

/**
 * 拼即梦用的分镜正文。可选 atIndexByShot：某镜有关键帧时写入「@图片N作为本镜画面参考」（与即梦手册「@素材名」一致，编号=上传顺序）。
 */
export function formatStoryboardShotsBlock(
  shots: ShotItem[] | undefined,
  isZh: boolean,
  atIndexByShot?: Record<number, number>,
): string {
  if (!shots || shots.length === 0) return '';
  const sorted = [...shots].sort((a, b) => a.shot - b.shot);
  return sorted
    .map((s) => {
      const atN = atIndexByShot?.[s.shot];
      const atLead =
        atN != null
          ? isZh
            ? `@图片${atN}作为本镜画面参考，`
            : `@图片${atN} as this shot's visual reference, `
          : '';
      const lines = isZh
        ? [`[镜头${s.shot}] ${atLead}${s.description}`, `景别: ${s.scale} | 运镜: ${s.camera} | 时长: ${s.duration}`]
        : [`[Shot ${s.shot}] ${atLead}${s.description}`, `Scale: ${s.scale} | Camera: ${s.camera} | Duration: ${s.duration}`];
      if (s.voiceover) {
        lines.push(`${isZh ? '旁白' : 'Voiceover'}: ${s.voiceover}`);
      }
      if (s.sound) {
        lines.push(`${isZh ? '音乐/音效' : 'Sound'}: ${s.sound}`);
      }
      return lines.join('\n');
    })
    .join(STORYBOARD_SHOT_BLOCK_SEP);
}

export function buildKeyframeAtIndexByShot(
  userRefCount: number,
  shotOrder: number[],
): Record<number, number> {
  const map: Record<number, number> = {};
  shotOrder.forEach((shotNo, i) => {
    map[shotNo] = userRefCount + i + 1;
  });
  return map;
}
