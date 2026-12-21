/**
 * 单个煎饼节点：用 Graphics 画一个带厚度和高光的圆片，中间显示数字。
 * 不使用任何图片资源，尺寸/颜色全部由数值决定。
 */

import { _decorator, Color, Component, Graphics, Label, Node, UITransform, Vec3 } from 'cc';
import { createLabel, darken, hexColor, lighten, luminance, UI_LAYER } from '../ui/UIFactory';

const { ccclass } = _decorator;

/** 10 种煎饼配色（按数值从小到大，暖色 → 冷色，保证相邻数值也能区分） */
const PALETTE: string[] = [
    '#F7C873',
    '#F0A85C',
    '#E88B4A',
    '#DE6E44',
    '#D2555A',
    '#C05C8A',
    '#9A63B8',
    '#6C7BD1',
    '#4E9BC4',
    '#3FAF9A',
];

const HIGHLIGHT_GREEN = '#7BE495';

@ccclass('PancakeNode')
export class PancakeNode extends Component {
    /** 煎饼数值：1 最小 */
    value = 1;
    /** 当前所处槽位：0 表示最顶上 */
    slot = 0;
    /** 椭圆横向半径 */
    radiusX = 110;
    /** 椭圆纵向半径 */
    radiusY = 24;

    private graphics!: Graphics;
    private label!: Label;
    private baseColor: Color = new Color(247, 200, 115, 255);
    private highlighted = false;

    init(value: number, total: number): void {
        this.value = value;
        this.node.layer = UI_LAYER;

        const t = total > 1 ? (value - 1) / (total - 1) : 0;
        this.radiusX = 110 + t * 175;
        this.radiusY = 22 + t * 12;
        this.baseColor = hexColor(PALETTE[(value - 1) % PALETTE.length]);

        const transform = this.node.getComponent(UITransform) ?? this.node.addComponent(UITransform);
        // 命中区域比可视区域略大一点，手指点击更跟手
        transform.setContentSize(this.radiusX * 2 + 16, this.radiusY * 2 + 18);

        this.graphics = this.node.getComponent(Graphics) ?? this.node.addComponent(Graphics);
        this.label = createLabel(this.node, String(value), Math.round(this.radiusY * 0.9), new Color(60, 40, 20, 255), {
            bold: true,
        });
        this.label.node.setPosition(new Vec3(0, 2, 0));

        this.redraw();
    }

    setHighlight(on: boolean): void {
        if (this.highlighted === on) {
            return;
        }
        this.highlighted = on;
        this.redraw();
    }

    private redraw(): void {
        const g = this.graphics;
        const rx = this.radiusX;
        const ry = this.radiusY;
        const main = this.highlighted ? hexColor(HIGHLIGHT_GREEN) : this.baseColor;

        g.clear();

        // 底部厚度（饼身侧面）
        g.fillColor = darken(main, 0.4);
        g.ellipse(0, -7, rx, ry);
        g.fill();

        // 正面
        g.fillColor = main;
        g.ellipse(0, 0, rx, ry);
        g.fill();

        // 顶部高光，制造微微鼓起的立体感
        g.fillColor = lighten(main, 0.32);
        g.ellipse(0, ry * 0.2, rx * 0.86, ry * 0.6);
        g.fill();

        // 外圈描边
        g.lineWidth = 3;
        g.strokeColor = this.highlighted ? new Color(255, 255, 255, 235) : darken(main, 0.45);
        g.ellipse(0, 0, rx, ry);
        g.stroke();

        if (this.label) {
            this.label.color = luminance(main) > 0.62 ? new Color(58, 36, 16, 255) : new Color(255, 255, 255, 255);
        }
    }
}
