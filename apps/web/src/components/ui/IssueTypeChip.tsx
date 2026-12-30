import type { SVGAttributes } from 'react';
import styles from './IssueTypeChip.module.css';
import { DefectIcon, EpicIcon, StoryIcon, SubtaskIcon, TaskIcon } from './icons';

type IconComponent = (props: SVGAttributes<SVGSVGElement>) => JSX.Element;

export type IssueTypeTone =
  | 'story'
  | 'defect'
  | 'subtask'
  | 'task'
  | 'epic'
  | 'improvement'
  | 'default';

type IssueTypeMeta = {
  label: string;
  tone: IssueTypeTone;
  Icon: IconComponent | null;
};

const META: Record<IssueTypeTone, IssueTypeMeta> = {
  story: { label: 'Story', tone: 'story', Icon: StoryIcon },
  defect: { label: 'Defect', tone: 'defect', Icon: DefectIcon },
  subtask: { label: 'Sub-task', tone: 'subtask', Icon: SubtaskIcon },
  task: { label: 'Task', tone: 'task', Icon: TaskIcon },
  epic: { label: 'Epic', tone: 'epic', Icon: EpicIcon },
  improvement: { label: 'Improvement', tone: 'improvement', Icon: StoryIcon },
  default: { label: 'Issue', tone: 'default', Icon: null },
};

const ALIASES: Record<string, IssueTypeTone> = {
  story: 'story',
  defect: 'defect',
  bug: 'defect',
  'sub-task': 'subtask',
  subtask: 'subtask',
  'sub task': 'subtask',
  task: 'task',
  epic: 'epic',
  improvement: 'improvement',
};

/**
 * Maps a raw Jira issue type name to a tone and icon, following Jira's own colors.
 * Unrecognised types keep their original name with neutral styling.
 */
export function issueTypeMeta(type: string): IssueTypeMeta {
  const key = type.trim().toLowerCase();
  const tone = ALIASES[key];
  if (!tone) return { label: type, tone: 'default', Icon: null };
  return META[tone];
}

export function IssueTypeChip({ type, className }: { type: string; className?: string }) {
  const meta = issueTypeMeta(type);
  const Icon = meta.Icon;

  return (
    <span
      className={`${styles.chip} ${styles[`tone_${meta.tone}`]}${className ? ` ${className}` : ''}`}
    >
      {Icon ? <Icon width={11} height={11} className={styles.icon} /> : null}
      <span>{meta.label}</span>
    </span>
  );
}
