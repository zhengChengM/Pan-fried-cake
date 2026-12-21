/**
 * 煎饼堆视图：负责布局、点击命中、翻转动画与过关高亮。
 * 只关心「第几个槽位放着哪块煎饼」，玩法规则全部交给 PancakeGame。
 */

import { _decorator, Component, Node, Tween, tween, UITransform, Vec3 } from 'cc';
import { createNode } from '../ui/UIFactory';
import { PancakeNode } from './PancakeNode';

const { ccclass } = _decorator;

/** 相邻煎饼的垂直重叠量，让整叠看起来是「叠在一起」而不是分开的 */
const SLOT_OVERLAP = 14;
/** 翻转单程时长，来回共 0.30s，符合 0.25~0.35s 的设计要求 */
const HALF_FLIP = 0.14;

@ccclass('PancakeStackView')
export class PancakeStackView extends Component {
    /** 点击某块煎饼时回调，k 为从顶部数的个数（1 表示只翻最顶上那块） */
    onTap: ((k: number) => void) | null = null;

    private pancakes: PancakeNode[] = [];
    private areaHeight = 700;
    private interactive = false;

    setArea(width: number, height: number): void {
        const tr = this.node.getComponent(UITransform) ?? this.node.addComponent(UITransform);
        tr.setContentSize(width, height);
        this.areaHeight = height;
        this.layout();
    }

    /** 按当前局面重建整叠煎饼（values[0] 为最顶上） */
    build(values: readonly number[]): void {
        this.unscheduleAllCallbacks();
        for (const pancake of this.pancakes) {
            Tween.stopAllByTarget(pancake.node);
            pancake.node.destroy();
        }
        this.pancakes = [];

        const total = values.length;
        for (let slot = 0; slot < total; slot++) {
            const node = createNode('Pancake_' + values[slot], this.node);
            const pancake = node.addComponent(PancakeNode);
            pancake.init(values[slot], total);
            node.on(Node.EventType.TOUCH_END, () => this.handleTap(pancake), this);
            this.pancakes.push(pancake);
        }
        this.layout();
    }

    setInteractive(value: boolean): void {
        this.interactive = value;
    }

    /** 高亮前 k 块（点击反馈，0.1s 后由外部触发翻转动画） */
    highlightTop(k: number, on: boolean): void {
        for (let i = 0; i < k && i < this.pancakes.length; i++) {
            this.pancakes[i].setHighlight(on);
        }
    }

    clearHighlight(): void {
        for (const pancake of this.pancakes) {
            pancake.setHighlight(false);
        }
    }

    /**
     * 播放翻转前 k 块的动画，结束时回调。
     * 视觉上每块饼先压扁（模拟绕水平轴转到侧面），换槽位后再展开。
     */
    playFlip(k: number, done: () => void): void {
        const count = Math.min(k, this.pancakes.length);
        const moving = this.pancakes.slice(0, count);

        // 逻辑顺序先改好，动画只是表现
        this.pancakes = moving.slice().reverse().concat(this.pancakes.slice(count));

        const slotPositions = this.computeSlotPositions();
        const total = HALF_FLIP * 2 + count * 0.012 + 0.02;

        for (let oldSlot = 0; oldSlot < count; oldSlot++) {
            const pancake = moving[oldSlot];
            const target = slotPositions[count - 1 - oldSlot];
            const from = pancake.node.position.clone();
            const arc = 20 + Math.abs(from.y - target.y) * 0.08;
            const mid = new Vec3((from.x + target.x) / 2, (from.y + target.y) / 2 + arc, 0);
            Tween.stopAllByTarget(pancake.node);
            tween(pancake.node)
                .delay(oldSlot * 0.012)
                .to(HALF_FLIP, { position: mid, scale: new Vec3(1, 0.1, 1) }, { easing: 'quadIn' })
                .to(HALF_FLIP, { position: target, scale: new Vec3(1, 1, 1) }, { easing: 'quadOut' })
                .start();
        }

        this.applySlots();
        this.scheduleOnce(() => {
            this.snapToSlots();
            this.clearHighlight();
            done();
        }, total);
    }

    /** 过关演出：从下往上依次变绿 */
    playWin(done: () => void): void {
        const n = this.pancakes.length;
        for (let i = n - 1; i >= 0; i--) {
            const pancake = this.pancakes[i];
            this.scheduleOnce(() => pancake.setHighlight(true), (n - 1 - i) * 0.07);
        }
        this.scheduleOnce(done, n * 0.07 + 0.1);
    }

    private handleTap(pancake: PancakeNode): void {
        if (!this.interactive) {
            return;
        }
        if (this.onTap) {
            this.onTap(pancake.slot + 1);
        }
    }

    /** 重新计算各槽位的坐标（以容器中心为原点，整叠底部对齐） */
    private computeSlotPositions(): Vec3[] {
        const n = this.pancakes.length;
        const positions: Vec3[] = new Array(n);
        if (n === 0) {
            return positions;
        }
        let stackHeight = 0;
        for (const pancake of this.pancakes) {
            stackHeight += pancake.radiusY * 2;
        }
        stackHeight -= SLOT_OVERLAP * (n - 1);

        const bottomEdge = -this.areaHeight / 2 + 24;
        let cursor = bottomEdge;
        for (let slot = n - 1; slot >= 0; slot--) {
            const pancake = this.pancakes[slot];
            const height = pancake.radiusY * 2;
            positions[slot] = new Vec3(0, cursor + height / 2, 0);
            cursor += height - SLOT_OVERLAP;
        }
        // 整叠比可视区域还高时，把整叠往中间收一点，避免顶部被顶栏压住
        const overflow = bottomEdge + stackHeight - (this.areaHeight / 2 - 12);
        if (overflow > 0) {
            for (const p of positions) {
                p.y -= overflow;
            }
        }
        return positions;
    }

    private layout(): void {
        const positions = this.computeSlotPositions();
        for (let i = 0; i < this.pancakes.length; i++) {
            this.pancakes[i].node.setPosition(positions[i]);
            this.pancakes[i].node.setScale(1, 1, 1);
        }
        this.applySlots();
    }

    private applySlots(): void {
        for (let i = 0; i < this.pancakes.length; i++) {
            this.pancakes[i].slot = i;
            // 槽位越靠上，渲染层级越靠前，避免被下方的大煎饼盖住
            this.pancakes[i].node.setSiblingIndex(this.pancakes.length - 1 - i);
        }
    }

    private snapToSlots(): void {
        const positions = this.computeSlotPositions();
        for (let i = 0; i < this.pancakes.length; i++) {
            Tween.stopAllByTarget(this.pancakes[i].node);
            this.pancakes[i].node.setPosition(positions[i]);
            this.pancakes[i].node.setScale(1, 1, 1);
        }
        this.applySlots();
    }
}
