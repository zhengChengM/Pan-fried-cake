/**
 * 煎饼排序「最优步数」求解器
 *
 * 纯 TypeScript 实现，不依赖 Cocos 引擎，可以直接在 Node 里跑单测。
 * 搜索算法：IDA*（迭代加深 + 启发式剪枝）。
 *
 * 为什么不用 BFS 打表？
 * n = 10 时全排列有 10! = 3628800 个状态，开局前跑一遍要几秒还占几十 MB 内存，
 * 小游戏首屏加载直接超标。IDA* 对单个局面通常只需毫秒级，随用随算 + 少量缓存即可。
 */

/** 相邻编号断裂数：每翻一次最多让该值减少 1，因此它永远不会高估剩余步数（可采纳启发式）。 */
export function heuristic(stack: readonly number[]): number {
    const n = stack.length;
    if (n === 0) {
        return 0;
    }
    let h = 0;
    // 底部必须是最小值在下、最大值在底：最下面的煎饼不是 n 就至少还要动一次
    if (stack[n - 1] !== n) {
        h += 1;
    }
    for (let i = 0; i < n - 1; i++) {
        if (Math.abs(stack[i] - stack[i + 1]) !== 1) {
            h += 1;
        }
    }
    return h;
}

/** 是否已经从小到大排好（下标 0 为最顶上，值 1 为最小煎饼）。 */
export function isSorted(stack: readonly number[]): boolean {
    for (let i = 0; i < stack.length; i++) {
        if (stack[i] !== i + 1) {
            return false;
        }
    }
    return true;
}

/** 反转前 k 个元素（k 从 1 开始），返回新数组，不修改入参。 */
export function flipTop(stack: readonly number[], k: number): number[] {
    const out = stack.slice();
    for (let i = 0; i < k; i++) {
        out[i] = stack[k - 1 - i];
    }
    return out;
}

const FOUND = -1;

/** 结果缓存：随机生成局面时会反复查询，命中后能省掉大量重复搜索。 */
const cache = new Map<string, number>();
const CACHE_LIMIT = 4096;

/**
 * 求把 stack 排好序所需的最少翻转次数。
 * 已有序返回 0；出现异常（不该发生）返回 -1。
 */
export function optimalSteps(stack: readonly number[]): number {
    const key = stack.join(',');
    const cached = cache.get(key);
    if (cached !== undefined) {
        return cached;
    }

    const n = stack.length;
    const answer = solve(stack.slice());
    if (answer < 0) {
        return answer;
    }

    if (cache.size >= CACHE_LIMIT) {
        cache.clear();
    }
    cache.set(key, answer);
    return answer;
}

function solve(stack: number[]): number {
    if (isSorted(stack)) {
        return 0;
    }
    const n = stack.length;
    if (n < 2) {
        return 0;
    }

    // 任意排列都能用「选中最大、翻到顶上、再翻到目标位置」的方式排好，步数上界为 2n-3
    const upperBound = 2 * n - 3;
    let bound = heuristic(stack);

    while (bound <= upperBound) {
        let nextBound = Infinity;
        const reached = search(stack, 0, bound, 0, '', (f) => {
            if (f < nextBound) {
                nextBound = f;
            }
        });
        if (reached) {
            return bound;
        }
        if (nextBound === Infinity) {
            break;
        }
        bound = nextBound;
    }
    return -1;
}

/**
 * 深度优先 + 阈值剪枝。
 * @param depth 已经翻了几次
 * @param bound 本轮迭代允许的最大「步数 + 启发值」
 * @param lastK 上一步翻了多少个（连续翻同一个 k 会互相抵消，直接剪掉）
 * @param prevKey 父状态编码，用于剪掉「翻完原地踏步」的走法
 * @param onExceed 记录超出阈值的最小 f 值，用于下一轮加深
 */
function search(
    stack: number[],
    depth: number,
    bound: number,
    lastK: number,
    prevKey: string,
    onExceed: (f: number) => void,
): boolean {
    const h = heuristic(stack);
    const f = depth + h;
    if (f > bound) {
        onExceed(f);
        return false;
    }
    if (h === 0) {
        return true;
    }

    const key = stack.join(',');
    const n = stack.length;
    for (let k = 2; k <= n; k++) {
        if (k === lastK) {
            continue;
        }
        const next = flipTop(stack, k);
        // 翻转后状态与上一步完全相同，说明这一步白翻了
        if (next.join(',') === prevKey) {
            continue;
        }
        if (search(next, depth + 1, bound, k, key, onExceed)) {
            return true;
        }
    }
    return false;
}

/** 仅供调试/打表使用：清空内部缓存。 */
export function clearOptimalCache(): void {
    cache.clear();
}

/**
 * 给出一步最优走法（返回翻转前 k 个，k 从 2 开始）。
 * 用于「看广告提示」：只返回最优解路径的第一步，0 表示无需翻转或找不到。
 */
export function nextOptimalFlip(stack: readonly number[]): number {
    if (stack.length < 2 || isSorted(stack)) {
        return 0;
    }
    const limit = optimalSteps(stack);
    if (limit <= 0) {
        return 0;
    }
    const path: number[] = [];
    return searchPath(stack.slice(), limit, path) && path.length > 0 ? path[0] : 0;
}

function searchPath(stack: number[], remaining: number, path: number[]): boolean {
    if (isSorted(stack)) {
        return true;
    }
    if (remaining <= 0) {
        return false;
    }
    const n = stack.length;
    const lastK = path.length > 0 ? path[path.length - 1] : 0;
    for (let k = 2; k <= n; k++) {
        if (k === lastK) {
            continue;
        }
        const next = flipTop(stack, k);
        // 剩余步数必须至少覆盖剩余启发值，否则这条路一定不是最优解
        if (heuristic(next) > remaining - 1) {
            continue;
        }
        path.push(k);
        if (searchPath(next, remaining - 1, path)) {
            return true;
        }
        path.pop();
    }
    return false;
}
