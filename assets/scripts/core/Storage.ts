/**
 * 本地存档：各难度 / 各模式的历史最佳星级与最少步数。
 * 使用 sys.localStorage，微信、抖音小游戏与浏览器预览都可用。
 */

import { sys } from 'cc';
import { DifficultyKey, GameMode } from './PancakeGame';

export interface BestRecord {
    stars: number;
    steps: number;
    /** 最快通关耗时（毫秒），旧存档可能没有该字段 */
    timeMs?: number;
}

const PREFIX = 'pancake-sort.v1';

function bestKey(diff: DifficultyKey, mode: GameMode): string {
    return `${PREFIX}.best.${mode}.${diff}`;
}

function readJson(key: string): any {
    try {
        const raw = sys.localStorage.getItem(key);
        return raw ? JSON.parse(raw) : null;
    } catch (e) {
        return null;
    }
}

function writeJson(key: string, value: any): void {
    try {
        sys.localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
        // 存储失败（隐私模式、空间不足）不影响游戏本身，忽略即可
    }
}

export function loadBest(diff: DifficultyKey, mode: GameMode): BestRecord | null {
    const data = readJson(bestKey(diff, mode));
    if (!data || typeof data.steps !== 'number' || typeof data.stars !== 'number') {
        return null;
    }
    return {
        stars: data.stars,
        steps: data.steps,
        timeMs: typeof data.timeMs === 'number' ? data.timeMs : undefined,
    };
}

/** 记录成绩，只有变好才覆盖。返回本次是否刷新了纪录。 */
export function saveBest(diff: DifficultyKey, mode: GameMode, record: BestRecord): boolean {
    const prev = loadBest(diff, mode);
    const isBetter = !prev || record.stars > prev.stars || (record.stars === prev.stars && record.steps < prev.steps);
    if (!isBetter) {
        return false;
    }
    writeJson(bestKey(diff, mode), record);
    return true;
}

/** 取该难度两种模式里最高的星级，用于难度卡片上的展示。 */
export function loadBestStars(diff: DifficultyKey): number {
    const classic = loadBest(diff, 'classic');
    const limited = loadBest(diff, 'limited');
    return Math.max(classic ? classic.stars : 0, limited ? limited.stars : 0);
}
