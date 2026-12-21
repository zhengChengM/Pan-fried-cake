/**
 * 纯代码搭建 UI 的小工具集。
 * 之所以不用预制体：工程骨架里不依赖任何美术资源，全部用 Graphics + Label 画出来，
 * 主包体积几乎为 0，也方便用代码统一控制样式。
 */

import { Color, Graphics, Label, Layers, Node, Tween, tween, UITransform, Vec3 } from 'cc';

export const UI_LAYER = Layers.Enum.UI_2D;

export function hexColor(hex: string, alpha = 255): Color {
    const clean = hex.replace('#', '');
    const r = parseInt(clean.substring(0, 2), 16);
    const g = parseInt(clean.substring(2, 4), 16);
    const b = parseInt(clean.substring(4, 6), 16);
    return new Color(r, g, b, alpha);
}

/** 向白色靠近，amount 取 0~1 */
export function lighten(color: Color, amount: number): Color {
    return new Color(
        Math.round(color.r + (255 - color.r) * amount),
        Math.round(color.g + (255 - color.g) * amount),
        Math.round(color.b + (255 - color.b) * amount),
        color.a,
    );
}

/** 向黑色靠近，amount 取 0~1 */
export function darken(color: Color, amount: number): Color {
    return new Color(
        Math.round(color.r * (1 - amount)),
        Math.round(color.g * (1 - amount)),
        Math.round(color.b * (1 - amount)),
        color.a,
    );
}

/** 按 0.299/0.587/0.114 计算亮度，用于决定文字用深色还是浅色 */
export function luminance(color: Color): number {
    return (color.r * 0.299 + color.g * 0.587 + color.b * 0.114) / 255;
}

/** 毫秒 → 「12.3s」/「1:05」，榜单里可传 digits=2 提高区分度 */
export function formatDuration(ms: number, digits = 1): string {
    if (!Number.isFinite(ms) || ms < 0) {
        return '--';
    }
    const total = ms / 1000;
    if (total < 60) {
        return `${total.toFixed(digits)}s`;
    }
    const minutes = Math.floor(total / 60);
    const seconds = Math.floor(total % 60);
    return `${minutes}:${seconds < 10 ? '0' : ''}${seconds}`;
}

export function createNode(name: string, parent: Node | null, width = 0, height = 0): Node {
    const node = new Node(name);
    node.layer = UI_LAYER;
    const tr = node.addComponent(UITransform);
    tr.setContentSize(width, height);
    if (parent) {
        parent.addChild(node);
    }
    return node;
}

export interface LabelOptions {
    bold?: boolean;
    align?: 'left' | 'center' | 'right';
    /** 固定文本宽度：设置后左对齐/右对齐才会真正生效 */
    width?: number;
}

export function createLabel(parent: Node, text: string, fontSize: number, color: Color, options: LabelOptions = {}): Label {
    const node = createNode('Label', parent);
    const label = node.addComponent(Label);
    label.string = text;
    label.fontSize = fontSize;
    label.lineHeight = Math.round(fontSize * 1.25);
    label.color = color;
    label.isBold = !!options.bold;
    label.useSystemFont = true;
    if (options.width) {
        node.getComponent(UITransform)!.setContentSize(options.width, Math.round(fontSize * 1.6));
        label.overflow = Label.Overflow.CLAMP;
    }
    const align = options.align ?? 'center';
    label.horizontalAlign = align === 'left'
        ? Label.HorizontalAlign.LEFT
        : align === 'right'
            ? Label.HorizontalAlign.RIGHT
            : Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    return label;
}

/** 圆角矩形填充（可选描边），坐标系以节点锚点（默认中心）为原点 */
export function drawRoundRect(
    g: Graphics,
    width: number,
    height: number,
    radius: number,
    fill: Color,
    stroke?: Color,
    lineWidth = 2,
): void {
    g.roundRect(-width / 2, -height / 2, width, height, radius);
    g.fillColor = fill;
    g.fill();
    if (stroke) {
        g.lineWidth = lineWidth;
        g.strokeColor = stroke;
        g.roundRect(-width / 2, -height / 2, width, height, radius);
        g.stroke();
    }
}

/** 竖直渐变：用一条条横带近似，避免依赖纹理资源 */
export function drawVerticalGradient(g: Graphics, width: number, height: number, top: Color, bottom: Color, bands = 48): void {
    const bandHeight = height / bands;
    for (let i = 0; i < bands; i++) {
        const t = i / (bands - 1);
        g.fillColor = new Color(
            Math.round(top.r + (bottom.r - top.r) * t),
            Math.round(top.g + (bottom.g - top.g) * t),
            Math.round(top.b + (bottom.b - top.b) * t),
            255,
        );
        // 多加 1px 高度，避免相邻色带之间出现缝隙
        g.rect(-width / 2, height / 2 - bandHeight * (i + 1), width, bandHeight + 1);
        g.fill();
    }
}

/** 带圆角背景的面板节点 */
export function createPanel(
    parent: Node,
    width: number,
    height: number,
    radius: number,
    fill: Color,
    stroke?: Color,
): Node {
    const node = createNode('Panel', parent, width, height);
    const g = node.addComponent(Graphics);
    drawRoundRect(g, width, height, radius, fill, stroke);
    return node;
}

export interface ButtonStyle {
    fill: string;
    textColor?: string;
    fontSize?: number;
    radius?: number;
    bold?: boolean;
}

/** 纯代码按钮：圆角背景 + 文字 + 按下缩放反馈 */
export class ButtonView {
    readonly node: Node;
    readonly label: Label;

    private readonly graphics: Graphics;
    private readonly width: number;
    private readonly height: number;
    private readonly radius: number;
    private readonly style: ButtonStyle;
    private _enabled = true;
    private _handler: (() => void) | null = null;

    constructor(parent: Node, text: string, width: number, height: number, style: ButtonStyle) {
        this.width = width;
        this.height = height;
        this.radius = style.radius ?? height / 2;
        this.style = style;

        this.node = createNode('Button', parent, width, height);
        this.graphics = this.node.addComponent(Graphics);
        this.redraw(style.fill);

        this.label = createLabel(this.node, text, style.fontSize ?? 30, hexColor(style.textColor ?? '#FFFFFF'), {
            bold: style.bold ?? true,
        });

        this.node.on(Node.EventType.TOUCH_START, this.onTouchStart, this);
        this.node.on(Node.EventType.TOUCH_END, this.onTouchEnd, this);
        this.node.on(Node.EventType.TOUCH_CANCEL, this.onTouchCancel, this);
    }

    onClick(handler: () => void): this {
        this._handler = handler;
        return this;
    }

    setEnabled(enabled: boolean): void {
        if (this._enabled === enabled) {
            return;
        }
        this._enabled = enabled;
        this.redraw(enabled ? this.style.fill : this.disabledFill());
        this.label.color = hexColor(enabled ? (this.style.textColor ?? '#FFFFFF') : '#FFFFFF', enabled ? 255 : 130);
    }

    setText(text: string): void {
        this.label.string = text;
    }

    setFill(hex: string): void {
        this.style.fill = hex;
        this.redraw(hex);
    }

    private disabledFill(): string {
        return '#4A4A52';
    }

    private redraw(fillHex: string): void {
        this.graphics.clear();
        drawRoundRect(this.graphics, this.width, this.height, this.radius, hexColor(fillHex));
    }

    private onTouchStart(): void {
        if (!this._enabled) {
            return;
        }
        Tween.stopAllByTarget(this.node);
        tween(this.node).to(0.06, { scale: new Vec3(0.95, 0.95, 1) }).start();
    }

    private onTouchEnd(): void {
        Tween.stopAllByTarget(this.node);
        tween(this.node).to(0.08, { scale: new Vec3(1, 1, 1) }).start();
        if (!this._enabled) {
            return;
        }
        if (this._handler) {
            this._handler();
        }
    }

    private onTouchCancel(): void {
        Tween.stopAllByTarget(this.node);
        tween(this.node).to(0.08, { scale: new Vec3(1, 1, 1) }).start();
    }
}
