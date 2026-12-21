/**
 * 过关撒花：用若干小色块节点 + tween 模拟粒子，避免引入粒子系统的资源依赖。
 */

import { Graphics, Node, tween, Vec3 } from 'cc';
import { createNode, hexColor } from '../ui/UIFactory';

const COLORS = ['#FFD166', '#EF476F', '#06D6A0', '#118AB2', '#F78C6B', '#B191FF'];

export function burstConfetti(parent: Node, width: number, height: number, count = 48): void {
    for (let i = 0; i < count; i++) {
        const size = 8 + Math.random() * 10;
        const node = createNode('Confetti', parent, size, size);
        const g = node.addComponent(Graphics);
        g.fillColor = hexColor(COLORS[i % COLORS.length]);
        g.roundRect(-size / 2, -size / 2, size, size, 2);
        g.fill();

        const startX = (Math.random() - 0.5) * width * 0.9;
        const startY = height * 0.5 + 40;
        node.setPosition(startX, startY, 0);
        node.angle = Math.random() * 360;

        const endX = startX + (Math.random() - 0.5) * width * 0.8;
        const endY = -height * 0.55 - Math.random() * 120;
        const duration = 1.1 + Math.random() * 0.7;

        tween(node)
            .delay(Math.random() * 0.25)
            .to(
                duration,
                {
                    position: new Vec3(endX, endY, 0),
                    angle: 360 + Math.random() * 540,
                },
                { easing: 'quadIn' },
            )
            .call(() => node.destroy())
            .start();
    }
}
