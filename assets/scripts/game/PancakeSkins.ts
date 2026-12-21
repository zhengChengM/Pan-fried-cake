/**
 * 煎饼口味素材表：数值 1–10 对应不同口味，主色与表面纹理都由 Graphics 实时绘制，
 * 不依赖任何图片资源。数值越大，煎饼越大，口味也越「豪华」。
 */

import { Color, Graphics } from 'cc';
import { hexColor } from '../ui/UIFactory';

export type ToppingKind =
    | 'bubbles'
    | 'berries'
    | 'seeds'
    | 'matcha'
    | 'chips'
    | 'caramel'
    | 'cheese'
    | 'bacon'
    | 'seaweed'
    | 'chili';

export interface PancakeSkin {
    /** 口味名，仅用于代码可读性与后续扩展 */
    name: string;
    /** 饼身主色 */
    base: string;
    /** 表面纹理类型 */
    topping: ToppingKind;
    /** 纹理主色 */
    accent: string;
}

/** 10 种口味：1 最小、10 最大，颜色与纹理两两不同，相邻大小也能一眼区分 */
export const PANCAKE_SKINS: PancakeSkin[] = [
    { name: '黄油原味', base: '#F7D08A', topping: 'bubbles', accent: '#FFF3C4' },
    { name: '蓝莓', base: '#B39DDB', topping: 'berries', accent: '#4A3C8C' },
    { name: '草莓', base: '#F29BA8', topping: 'seeds', accent: '#B83A52' },
    { name: '抹茶', base: '#A5CE8E', topping: 'matcha', accent: '#4E7A46' },
    { name: '巧克力', base: '#9C6B4A', topping: 'chips', accent: '#4A2C1B' },
    { name: '焦糖', base: '#E3A85F', topping: 'caramel', accent: '#8A4B1E' },
    { name: '芝士', base: '#F2C94C', topping: 'cheese', accent: '#B8862E' },
    { name: '培根', base: '#D97B5A', topping: 'bacon', accent: '#8C3B2C' },
    { name: '海苔', base: '#8FA184', topping: 'seaweed', accent: '#2F4A33' },
    { name: '香辣', base: '#E05A3A', topping: 'chili', accent: '#FFD166' },
];

export function getSkin(value: number): PancakeSkin {
    return PANCAKE_SKINS[(value - 1) % PANCAKE_SKINS.length];
}

/** 在饼身椭圆内画纹理；坐标按半径比例摆放，保证不同大小的煎饼纹理比例一致 */
export function drawTopping(g: Graphics, skin: PancakeSkin, rx: number, ry: number): void {
    const accent = hexColor(skin.accent);
    const soft = new Color(accent.r, accent.g, accent.b, 210);

    switch (skin.topping) {
        case 'bubbles': {
            // 黄油煎出的气泡：白色小圆点
            g.fillColor = new Color(255, 255, 255, 165);
            for (const [x, y, s] of BUBBLES) {
                g.circle(x * rx, y * ry, Math.max(2, ry * 0.26 * s));
                g.fill();
            }
            break;
        }
        case 'berries': {
            g.fillColor = soft;
            for (const [x, y, s] of BERRIES) {
                const r = Math.max(2.5, ry * 0.3 * s);
                g.circle(x * rx, y * ry, r);
                g.fill();
            }
            // 蓝莓高光
            g.fillColor = new Color(255, 255, 255, 130);
            for (const [x, y, s] of BERRIES) {
                g.circle(x * rx - ry * 0.1, y * ry + ry * 0.1, Math.max(1, ry * 0.09 * s));
                g.fill();
            }
            break;
        }
        case 'seeds': {
            g.fillColor = soft;
            for (const [x, y] of SEEDS) {
                g.circle(x * rx, y * ry, Math.max(1.5, ry * 0.1));
                g.fill();
            }
            break;
        }
        case 'matcha': {
            g.fillColor = new Color(accent.r, accent.g, accent.b, 175);
            for (const x of [-0.75, -0.5, -0.25, 0.25, 0.5, 0.75]) {
                for (const y of [-0.34, 0.34]) {
                    g.circle(x * rx, y * ry, Math.max(1.2, ry * 0.07));
                    g.fill();
                }
            }
            break;
        }
        case 'chips': {
            const size = Math.max(5, ry * 0.26);
            g.fillColor = soft;
            for (const [x, y] of CHIPS) {
                g.rect(x * rx - size / 2, y * ry - size / 2, size, size);
                g.fill();
            }
            break;
        }
        case 'caramel': {
            g.strokeColor = soft;
            g.lineWidth = Math.max(2, ry * 0.12);
            wavyLine(g, rx, ry, -0.34);
            wavyLine(g, rx, ry, 0.02);
            wavyLine(g, rx, ry, 0.36);
            break;
        }
        case 'cheese': {
            g.fillColor = new Color(accent.r, accent.g, accent.b, 220);
            for (const [x, y] of CHEESE_HOLES) {
                g.ellipse(x * rx, y * ry, Math.max(3, ry * 0.28), Math.max(2, ry * 0.2));
                g.fill();
            }
            break;
        }
        case 'bacon': {
            g.strokeColor = soft;
            g.lineWidth = Math.max(4, ry * 0.24);
            wavyLine(g, rx, ry, -0.3, 6, 0.1);
            wavyLine(g, rx, ry, 0.3, 6, 0.1);
            break;
        }
        case 'seaweed': {
            g.fillColor = new Color(accent.r, accent.g, accent.b, 225);
            for (const [x, y] of SEAWEED) {
                g.rect(x * rx - rx * 0.035, y * ry - ry * 0.22, rx * 0.07, ry * 0.44);
                g.fill();
            }
            break;
        }
        case 'chili': {
            g.strokeColor = new Color(accent.r, accent.g, accent.b, 230);
            g.lineWidth = Math.max(2, ry * 0.1);
            zigzagLine(g, rx, ry, -0.26);
            zigzagLine(g, rx, ry, 0.28);
            break;
        }
        default:
            break;
    }
}

// 各纹理的固定坐标（x / y 为半径比例，s 为大小系数），刻意避开中间的数字区域
const BUBBLES: Array<[number, number, number]> = [
    [-0.72, 0.05, 1],
    [-0.48, 0.42, 0.7],
    [-0.22, 0.16, 0.55],
    [0.24, 0.46, 0.9],
    [0.52, 0.12, 0.65],
    [0.74, -0.16, 0.9],
    [-0.58, -0.3, 0.6],
];

const BERRIES: Array<[number, number, number]> = [
    [-0.68, 0.12, 1],
    [-0.4, -0.16, 0.85],
    [-0.16, 0.4, 0.7],
    [0.3, 0.36, 0.95],
    [0.56, -0.05, 0.8],
    [0.76, 0.18, 0.65],
];

const SEEDS: Array<[number, number]> = [
    [-0.66, 0.3],
    [-0.5, -0.18],
    [-0.32, 0.36],
    [-0.14, -0.32],
    [0.14, 0.32],
    [0.34, -0.2],
    [0.52, 0.34],
    [0.68, -0.12],
];

const CHIPS: Array<[number, number]> = [
    [-0.66, 0.16],
    [-0.44, -0.22],
    [-0.2, 0.38],
    [0.18, 0.3],
    [0.42, -0.18],
    [0.66, 0.14],
];

const CHEESE_HOLES: Array<[number, number]> = [
    [-0.62, 0.18],
    [-0.3, -0.2],
    [0.28, 0.22],
    [0.6, -0.14],
];

const SEAWEED: Array<[number, number]> = [
    [-0.68, 0.05],
    [-0.44, -0.2],
    [-0.2, 0.24],
    [0.24, 0.2],
    [0.48, -0.18],
    [0.7, 0.1],
];

function wavyLine(g: Graphics, rx: number, ry: number, yRatio: number, segments = 6, ampRatio = 0.12): void {
    const startX = -rx * 0.76;
    const endX = rx * 0.76;
    const baseY = yRatio * ry;
    const amp = Math.max(2, ry * ampRatio);
    g.moveTo(startX, baseY);
    for (let i = 1; i <= segments; i++) {
        const x = startX + ((endX - startX) * i) / segments;
        g.lineTo(x, baseY + (i % 2 === 0 ? amp : -amp));
    }
    g.stroke();
}

function zigzagLine(g: Graphics, rx: number, ry: number, yRatio: number, segments = 8): void {
    const startX = -rx * 0.72;
    const endX = rx * 0.72;
    const baseY = yRatio * ry;
    const amp = Math.max(2, ry * 0.14);
    g.moveTo(startX, baseY);
    for (let i = 1; i <= segments; i++) {
        const x = startX + ((endX - startX) * i) / segments;
        g.lineTo(x, baseY + (i % 2 === 0 ? amp : -amp));
    }
    g.stroke();
}
