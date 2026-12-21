/**
 * 极简状态机：把「能不能接受点击」这件事收敛到一处，
 * 避免动画期间连点导致的状态错乱（比如边翻转边撤销）。
 */
export type GamePhase =
    /** 等待玩家点击 */
    | 'idle'
    /** 高亮/翻转/过关演出中，锁输入 */
    | 'busy'
    /** 已过关，等玩家操作弹窗 */
    | 'won'
    /** 限步挑战失败 */
    | 'failed'
    /** 难度选择界面 */
    | 'menu';

export class StateMachine {
    private _phase: GamePhase = 'menu';
    private _listeners: Array<(next: GamePhase, prev: GamePhase) => void> = [];

    get phase(): GamePhase {
        return this._phase;
    }

    /** 只有 idle 状态才允许点击煎饼、撤销、重开 */
    get canInteract(): boolean {
        return this._phase === 'idle';
    }

    set(next: GamePhase): void {
        if (next === this._phase) {
            return;
        }
        const prev = this._phase;
        this._phase = next;
        for (const cb of this._listeners) {
            cb(next, prev);
        }
    }

    onChange(cb: (next: GamePhase, prev: GamePhase) => void): void {
        this._listeners.push(cb);
    }
}
