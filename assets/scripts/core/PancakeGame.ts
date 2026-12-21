/**
 * 煎饼排序核心玩法（纯 TypeScript，无引擎依赖）
 *
 * 数据结构约定：stack[0] 是最顶上的煎饼，stack值 1..n，1 最小。
 * 目标状态：stack = [1, 2, 3, ..., n]，即小在上、大在下。
 */

import { flipTop, isSorted, optimalSteps } from './OptimalTable';

export type DifficultyKey = 'easy' | 'normal' | 'hard' | 'expert';

/** 基础翻转 / 限步挑战 */
export type GameMode = 'classic' | 'limited';

export interface DifficultyConfig {
    key: DifficultyKey;
    name: string;
    /** 最少煎饼数 */
    minCount: number;
    /** 最多煎饼数 */
    maxCount: number;
    /** 最优步数下限，低于该值的局面直接丢弃，避免「一翻就好」的无聊关卡 */
    minOptimal: number;
    /** 最优步数上限，高于该值的局面同样丢弃，保证每个难度的手感稳定 */
    maxOptimal: number;
    /** 卡片用的颜色（十六进制字符串，渲染层自行解析） */
    accent: string;
}

export const DIFFICULTIES: DifficultyConfig[] = [
    { key: 'easy', name: '入门', minCount: 3, maxCount: 4, minOptimal: 2, maxOptimal: 3, accent: '#7ED0A0' },
    { key: 'normal', name: '普通', minCount: 5, maxCount: 6, minOptimal: 3, maxOptimal: 5, accent: '#7FB6F0' },
    { key: 'hard', name: '困难', minCount: 7, maxCount: 8, minOptimal: 4, maxOptimal: 6, accent: '#F0A85C' },
    { key: 'expert', name: '专家', minCount: 9, maxCount: 10, minOptimal: 5, maxOptimal: 8, accent: '#E2707E' },
];

export function getDifficulty(key: DifficultyKey): DifficultyConfig {
    for (const cfg of DIFFICULTIES) {
        if (cfg.key === key) {
            return cfg;
        }
    }
    return DIFFICULTIES[0];
}

/** 星级评价：3 星 = 最优，2 星 = 最优 + 1，1 星 = 最优 + 2，否则 0 星。 */
export function starRating(moves: number, optimal: number): number {
    if (moves <= optimal) {
        return 3;
    }
    if (moves <= optimal + 1) {
        return 2;
    }
    if (moves <= optimal + 2) {
        return 1;
    }
    return 0;
}

/**
 * 随机生成一局符合难度要求的局面。
 * 规则：煎饼数量在难度区间内均匀随机，排列用 Fisher-Yates 完全随机打乱，
 * 再用最优解求解器筛掉最优步数不在 [minOptimal, maxOptimal] 区间的局面。
 * 这样同一难度内每个合法局面出现的概率相同，不会偏向简单或困难的排列；
 * 同时尽量避开与上一局完全相同的排列，减少连续重复的观感。
 */
export function generatePuzzle(diff: DifficultyKey, rng: () => number = Math.random, avoid?: readonly number[] | null): number[] {
    const cfg = getDifficulty(diff);
    const span = cfg.maxCount - cfg.minCount + 1;

    // 兜底：记录最接近目标区间的局面，避免极端情况下返回一步可解的排列
    let closest: number[] | null = null;
    let closestDistance = Number.POSITIVE_INFINITY;

    for (let guard = 0; guard < 3000; guard++) {
        const n = cfg.minCount + Math.floor(rng() * span);
        const stack = shuffle(n, rng);
        if (isSorted(stack)) {
            continue;
        }
        // 尽量不和上一局完全相同，避免连续两局摆出一模一样的煎饼堆
        if (avoid && sameStack(stack, avoid)) {
            continue;
        }
        const steps = optimalSteps(stack);
        if (steps >= cfg.minOptimal && steps <= cfg.maxOptimal) {
            return stack;
        }
        const distance = steps < cfg.minOptimal ? cfg.minOptimal - steps : steps - cfg.maxOptimal;
        if (distance < closestDistance) {
            closestDistance = distance;
            closest = stack;
        }
    }

    return closest ?? descendingStack(cfg.maxCount);
}

/** 判断两个煎饼堆是否完全一致 */
function sameStack(a: readonly number[], b: readonly number[]): boolean {
    if (a.length !== b.length) {
        return false;
    }
    for (let i = 0; i < a.length; i++) {
        if (a[i] !== b[i]) {
            return false;
        }
    }
    return true;
}

/** 从大到小排列，仅作为生成器的最终兜底 */
function descendingStack(n: number): number[] {
    const stack: number[] = [];
    for (let i = n; i >= 1; i--) {
        stack.push(i);
    }
    return stack;
}

/** Fisher-Yates 洗牌，复制后返回，不修改入参。 */
export function shuffle(n: number, rng: () => number = Math.random): number[] {
    const arr: number[] = [];
    for (let i = 1; i <= n; i++) {
        arr.push(i);
    }
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = arr[i];
        arr[i] = arr[j];
        arr[j] = tmp;
    }
    return arr;
}

/** 单局对局：负责状态变更、步数统计、撤销、胜负判定。动画由渲染层负责。 */
export class PancakeGame {
    readonly mode: GameMode;
    readonly size: number;
    /** 开局局面的最优步数 */
    readonly optimal: number;
    /** 限步挑战的步数预算；经典模式为 Infinity */
    readonly baseBudget: number;

    private readonly initial: number[];
    private _stack: number[];
    private _history: number[][] = [];
    private _moves = 0;
    private _extraBudget = 0;

    constructor(stack: number[], mode: GameMode = 'classic') {
        this.initial = stack.slice();
        this._stack = stack.slice();
        this.size = stack.length;
        this.mode = mode;
        this.optimal = optimalSteps(this.initial);
        this.baseBudget = mode === 'limited' ? this.optimal + 1 : Number.POSITIVE_INFINITY;
    }

    /** 当前总预算：基础预算 + 看广告获得的额外步数 */
    get budget(): number {
        return Number.isFinite(this.baseBudget) ? this.baseBudget + this._extraBudget : Number.POSITIVE_INFINITY;
    }

    /** 看广告复活：增加可用步数 */
    addBudget(steps: number): void {
        if (Number.isFinite(this.baseBudget)) {
            this._extraBudget += Math.max(0, steps);
        }
    }

    /** 本局是否已经用广告加过步数 */
    get revived(): boolean {
        return this._extraBudget > 0;
    }

    get stack(): readonly number[] {
        return this._stack;
    }

    get moves(): number {
        return this._moves;
    }

    get solved(): boolean {
        return isSorted(this._stack);
    }

    get canUndo(): boolean {
        return this._history.length > 0;
    }

    /** 限步模式：步数用超即挑战失败 */
    get outOfBudget(): boolean {
        return this._moves > this.budget;
    }

    get stars(): number {
        return starRating(this._moves, this.optimal);
    }

    /**
     * 翻转前 k 个煎饼（k 从 1 开始）。
     * 返回 false 表示这是一次无效操作：k < 2（点最顶上那块不翻转、不计步）或已经过关。
     */
    flip(k: number): boolean {
        if (k < 2 || k > this.size) {
            return false;
        }
        if (this.solved) {
            return false;
        }
        this._history.push(this._stack.slice());
        this._stack = flipTop(this._stack, k);
        this._moves += 1;
        return true;
    }

    /** 撤销上一步，步数同步减 1。 */
    undo(): boolean {
        const prev = this._history.pop();
        if (!prev) {
            return false;
        }
        this._stack = prev;
        this._moves -= 1;
        return true;
    }

    /** 重开：回到本局初始局面，步数归零。 */
    reset(): void {
        this._stack = this.initial.slice();
        this._history = [];
        this._moves = 0;
        this._extraBudget = 0;
    }
}
