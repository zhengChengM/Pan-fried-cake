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
    /** 局面最优步数下限，低于该值的局面会被丢弃，避免「一翻就好」的无聊关卡 */
    minOptimal: number;
    /** 卡片用的颜色（十六进制字符串，渲染层自行解析） */
    accent: string;
}

export const DIFFICULTIES: DifficultyConfig[] = [
    { key: 'easy', name: '入门', minCount: 3, maxCount: 4, minOptimal: 2, accent: '#7ED0A0' },
    { key: 'normal', name: '普通', minCount: 5, maxCount: 6, minOptimal: 3, accent: '#7FB6F0' },
    { key: 'hard', name: '困难', minCount: 7, maxCount: 8, minOptimal: 4, accent: '#F0A85C' },
    { key: 'expert', name: '专家', minCount: 9, maxCount: 10, minOptimal: 5, accent: '#E2707E' },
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
 * 规则：先随机排列，再用最优解求解器过滤掉低于 minOptimal 的「无效局面」。
 */
export function generatePuzzle(diff: DifficultyKey, rng: () => number = Math.random): number[] {
    const cfg = getDifficulty(diff);
    const span = cfg.maxCount - cfg.minCount + 1;

    for (let guard = 0; guard < 500; guard++) {
        const n = cfg.minCount + Math.floor(rng() * span);
        const stack = shuffle(n, rng);
        if (isSorted(stack)) {
            continue;
        }
        if (optimalSteps(stack) >= cfg.minOptimal) {
            return stack;
        }
    }

    // 极端兜底（正常随机几乎不可能走到这里）：用倒序局面保证可玩且非一步可解
    const n = cfg.maxCount;
    const fallback: number[] = [];
    for (let i = n; i >= 1; i--) {
        fallback.push(i);
    }
    return fallback;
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
    readonly budget: number;

    private readonly initial: number[];
    private _stack: number[];
    private _history: number[][] = [];
    private _moves = 0;

    constructor(stack: number[], mode: GameMode = 'classic') {
        this.initial = stack.slice();
        this._stack = stack.slice();
        this.size = stack.length;
        this.mode = mode;
        this.optimal = optimalSteps(this.initial);
        this.budget = mode === 'limited' ? this.optimal + 1 : Number.POSITIVE_INFINITY;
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
    }
}
