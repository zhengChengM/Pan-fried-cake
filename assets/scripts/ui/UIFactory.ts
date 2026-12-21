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

export type ButtonVariant = 'solid' | 'gradient' | 'soft' | 'outline' | 'tab' | 'text';

export interface ButtonStyle {
    fill: string;
    textColor?: string;
    fontSize?: number;
    radius?: number;
    bold?: boolean;
    /** 视觉变体：实心 / 高光渐变 / 半透明 / 描边 / 选项卡 */
    variant?: ButtonVariant;
    /** 描边颜色，soft / outline 不填时自动由 fill 推导 */
    stroke?: string;
    /** 选中态填充色，配合 setActive 使用 */
    activeFill?: string;
    /** 选中态文字颜色 */
    activeTextColor?: string;
    /** 是否绘制投影 */
    shadow?: boolean;
    /** 文字前的小图标字符，例如 '×'、'‹'、'›'、'↺' */
    icon?: string;
}

/** 纯代码按钮：支持多种视觉变体、按下缩放与选中态 */
export class ButtonView {
    readonly node: Node;
    readonly label: Label;

    private readonly graphics: Graphics;
    private readonly width: number;
    private readonly height: number;
    private readonly radius: number;
    private readonly style: ButtonStyle;
    private _text: string;
    private _enabled = true;
    private _active = false;
    private _handler: (() => void) | null = null;

    constructor(parent: Node, text: string, width: number, height: number, style: ButtonStyle) {
        this.width = width;
        this.height = height;
        this.radius = style.radius ?? height / 2;
        this.style = style;
        this._text = text;

        this.node = createNode('Button', parent, width, height);
        this.graphics = this.node.addComponent(Graphics);

        this.label = createLabel(this.node, this.displayText(), style.fontSize ?? 30, hexColor(style.textColor ?? '#FFFFFF'), {
            bold: style.bold ?? true,
        });
        this.redraw();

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
        this.redraw();
    }

    setText(text: string): void {
        this._text = text;
        this.label.string = this.displayText();
    }

    /** 切换选中态（选项卡、模式切换等） */
    setActive(active: boolean): void {
        if (this._active === active) {
            return;
        }
        this._active = active;
        this.redraw();
    }

    private displayText(): string {
        const icon = this.style.icon;
        if (!icon) {
            return this._text;
        }
        return this._text ? `${icon} ${this._text}` : icon;
    }

    private redraw(): void {
        const g = this.graphics;
        g.clear();

        const variant = this.style.variant ?? 'solid';
        const active = this._active && this._enabled;
        const fillHex = this._enabled
            ? (active && this.style.activeFill ? this.style.activeFill : this.style.fill)
            : '#4A4A52';
        const fill = hexColor(fillHex);

        // 投影：让主按钮从背景里“浮”起来
        if (this.style.shadow && this._enabled) {
            g.fillColor = new Color(0, 0, 0, 80);
            g.roundRect(-this.width / 2, -this.height / 2 - 5, this.width, this.height, this.radius);
            g.fill();
        }

        // 半透明 / 描边 / 纯文字变体降低底色存在感
        const alpha = variant === 'outline' ? 46 : variant === 'soft' ? 150 : variant === 'text' ? 0 : 255;
        drawRoundRect(g, this.width, this.height, this.radius, new Color(fill.r, fill.g, fill.b, alpha));

        // 顶部高光：实心按钮做出微微隆起的感觉，主按钮更明显
        if (variant === 'solid' || variant === 'gradient' || variant === 'tab') {
            g.fillColor = new Color(255, 255, 255, variant === 'gradient' ? 52 : 24);
            g.roundRect(-this.width / 2 + 4, this.height * 0.08, this.width - 8, this.height * 0.32, this.radius * 0.7);
            g.fill();
        }

        // 描边：浅色内描边让按钮边界更清晰；选中态用更亮的描边
        if (this._enabled && variant !== 'text') {
            let strokeColor: Color;
            if (active) {
                strokeColor = lighten(fill, 0.32);
            } else if (this.style.stroke) {
                strokeColor = hexColor(this.style.stroke);
            } else {
                strokeColor = lighten(fill, 0.24);
            }
            strokeColor.a = variant === 'outline' ? 235 : variant === 'soft' ? 200 : 150;
            g.lineWidth = variant === 'outline' ? 2.5 : 2;
            g.strokeColor = strokeColor;
            g.roundRect(-this.width / 2, -this.height / 2, this.width, this.height, this.radius);
            g.stroke();
        }

        // 选项卡 / 文字页签选中时在底部加一条指示条
        if ((variant === 'tab' || variant === 'text') && active) {
            g.fillColor = hexColor(this.style.activeFill ?? '#FFC94D');
            const barW = variant === 'text' ? 40 : 52;
            const barH = variant === 'text' ? 4 : 6;
            g.roundRect(-barW / 2, -this.height / 2 + (variant === 'text' ? 2 : 7), barW, barH, barH / 2);
            g.fill();
        }

        if (this.label) {
            if (!this._enabled) {
                this.label.color = hexColor('#FFFFFF', 120);
            } else if (active && this.style.activeTextColor) {
                this.label.color = hexColor(this.style.activeTextColor);
            } else {
                this.label.color = hexColor(this.style.textColor ?? '#FFFFFF');
            }
        }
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
